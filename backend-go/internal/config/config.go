package config

import (
	"errors"
	"net"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"
)

type Config struct {
	Address, DatabaseURL, RedisURL, ServiceToken, MediaRoot, PublicOrigin, FirebaseProject string
	MaxConnections                                                                         int32
	OperationTimeout                                                                       time.Duration
	WritesEnabled                                                                          bool
	LaravelKey, LaravelPreviousKeys, SessionCookie, SessionDomain, FrontendOrigin          string
	GoogleClientID, GoogleClientSecret, GoogleRedirect                                     string
	SessionSecure                                                                          bool
	SessionLifetime                                                                        time.Duration
	SessionEncrypted                                                                       bool
	CatalogMatching                                                                        *CatalogMatching
	TrustedProxies                                                                         []string
	InternalRateLimit                                                                      int
	AdminEnabled                                                                           bool
	AdminNativeProducts                                                                    bool
	AdminNativeCategories                                                                  bool
	AdminServiceURL, AdminServiceToken                                                     string
	AdminOwnerEmails                                                                       []string
	AdminManagementOrigin                                                                  string
}

func Load() (Config, error) {
	c := Config{Address: env("HTTP_ADDR", "127.0.0.1:8080"), DatabaseURL: os.Getenv("DATABASE_URL"), RedisURL: env("REDIS_URL", "redis://127.0.0.1:6379/0"),
		ServiceToken: os.Getenv("FRONTEND_SERVICE_TOKEN"), MediaRoot: env("MEDIA_ROOT", "./var/media"), PublicOrigin: env("PUBLIC_ORIGIN", "https://api.comparacel.com.br"), FirebaseProject: env("FIREBASE_PROJECT_ID", "comparacel"), MaxConnections: 10, OperationTimeout: 15 * time.Second, WritesEnabled: os.Getenv("WRITES_ENABLED") == "true"}
	c.LaravelKey = os.Getenv("LARAVEL_APP_KEY")
	c.LaravelPreviousKeys = os.Getenv("LARAVEL_PREVIOUS_KEYS")
	c.SessionCookie = env("SESSION_COOKIE", "comparacel_backend_session")
	c.SessionDomain = os.Getenv("SESSION_DOMAIN")
	c.SessionSecure = os.Getenv("SESSION_SECURE_COOKIE") != "false"
	minutes, e := strconv.Atoi(env("SESSION_LIFETIME", "120"))
	if e != nil || minutes < 1 || minutes > 43200 {
		return c, errors.New("invalid SESSION_LIFETIME")
	}
	c.SessionLifetime = time.Duration(minutes) * time.Minute
	c.SessionEncrypted = os.Getenv("SESSION_ENCRYPT") == "true"
	c.FrontendOrigin = env("FRONTEND_ORIGIN", "https://comparacel.com.br")
	c.GoogleClientID = os.Getenv("GOOGLE_CLIENT_ID")
	c.GoogleClientSecret = os.Getenv("GOOGLE_CLIENT_SECRET")
	c.GoogleRedirect = os.Getenv("GOOGLE_REDIRECT_URI")
	c.AdminEnabled = os.Getenv("ADMIN_MVC_ENABLED") == "true"
	c.AdminNativeProducts = os.Getenv("ADMIN_NATIVE_PRODUCTS_ENABLED") == "true"
	c.AdminNativeCategories = os.Getenv("ADMIN_NATIVE_CATEGORIES_ENABLED") == "true"
	c.AdminServiceURL = env("ADMIN_SERVICE_URL", "http://127.0.0.1:3011")
	c.AdminServiceToken = os.Getenv("ADMIN_SERVICE_TOKEN")
	c.AdminManagementOrigin = strings.TrimRight(env("ADMIN_MANAGEMENT_URL", "https://gerencia.comparacel.com.br"), "/")
	management, managementErr := url.Parse(c.AdminManagementOrigin)
	if managementErr != nil || management.Host == "" || management.User != nil || management.Path != "" || management.RawQuery != "" || management.Fragment != "" || !(management.Scheme == "https" || management.Scheme == "http" && (management.Hostname() == "127.0.0.1" || management.Hostname() == "localhost")) {
		return c, errors.New("invalid ADMIN_MANAGEMENT_URL")
	}
	for _, email := range strings.Split(os.Getenv("ADMIN_EMAILS"), ",") {
		if email = strings.TrimSpace(email); email != "" {
			c.AdminOwnerEmails = append(c.AdminOwnerEmails, email)
		}
	}
	if configured := os.Getenv("TRUSTED_PROXIES"); configured != "" {
		for _, value := range strings.Split(configured, ",") {
			value = strings.TrimSpace(value)
			ip, network, e := net.ParseCIDR(value)
			if e != nil {
				ip = net.ParseIP(value)
				if ip == nil {
					return c, errors.New("invalid TRUSTED_PROXIES")
				}
			} else if ones, _ := network.Mask.Size(); ones == 0 {
				return c, errors.New("unrestricted trusted proxies are not allowed")
			}
			c.TrustedProxies = append(c.TrustedProxies, value)
		}
	}
	internalLimit, limitErr := strconv.Atoi(env("INTERNAL_RATE_LIMIT_PER_MINUTE", "0"))
	if limitErr != nil || internalLimit < 0 || internalLimit > 100000000 {
		return c, errors.New("invalid INTERNAL_RATE_LIMIT_PER_MINUTE")
	}
	c.InternalRateLimit = internalLimit
	matching, matchingErr := loadMatching()
	if matchingErr != nil {
		return c, matchingErr
	}
	c.CatalogMatching = &matching
	if c.DatabaseURL == "" || len(c.ServiceToken) < 32 {
		return c, errors.New("DATABASE_URL and FRONTEND_SERVICE_TOKEN (32+ bytes) are required")
	}
	if value := os.Getenv("PG_MAX_CONNECTIONS"); value != "" {
		n, e := strconv.Atoi(value)
		if e != nil || n < 1 || n > 100 {
			return c, errors.New("invalid PG_MAX_CONNECTIONS")
		}
		c.MaxConnections = int32(n)
	}
	if value := os.Getenv("OPERATION_TIMEOUT"); value != "" {
		d, e := time.ParseDuration(value)
		if e != nil || d < time.Second || d > 60*time.Second {
			return c, errors.New("invalid OPERATION_TIMEOUT")
		}
		c.OperationTimeout = d
	}
	u, e := url.Parse(c.PublicOrigin)
	if e != nil || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || !(u.Scheme == "https" || u.Scheme == "http" && (u.Hostname() == "localhost" || u.Hostname() == "127.0.0.1")) {
		return c, errors.New("invalid PUBLIC_ORIGIN")
	}
	c.PublicOrigin = strings.TrimRight(c.PublicOrigin, "/")
	return c, nil
}
func env(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
