package httpapi

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"runtime"
	"strings"
	"sync/atomic"
	"time"

	"comparacel/backend/internal/config"
	"comparacel/backend/internal/database"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/identity"
	"comparacel/backend/internal/media"
	"comparacel/backend/migrations"
	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/redis/go-redis/v9"
)

type Server struct {
	Config           config.Config
	Store            *documents.Store
	Redis            *redis.Client
	Log              *slog.Logger
	requests         atomic.Uint64
	failures         atomic.Uint64
	elapsed          atomic.Uint64
	latencyBuckets   [13]atomic.Uint64
	IdentityVerifier identity.TokenVerifier
	OAuthProvider    identity.OAuthProvider
	MatchingUUID     func() (string, error)
}

func New(c config.Config, store *documents.Store, cache *redis.Client, logger *slog.Logger) *Server {
	return &Server{Config: c, Store: store, Redis: cache, Log: logger}
}
func (s *Server) Router() *gin.Engine {
	gin.SetMode(gin.ReleaseMode)
	r := gin.New()
	if e := r.SetTrustedProxies(s.Config.TrustedProxies); e != nil {
		panic("invalid trusted proxy configuration")
	}
	r.RedirectTrailingSlash = false
	r.RedirectFixedPath = false
	r.HandleMethodNotAllowed = true
	r.Use(s.observe(), s.recover(), s.cors())
	get(r, "/", func(c *gin.Context) { c.JSON(200, gin.H{"service": "Comparacel API", "status": "ok"}) })
	get(r, "/up", func(c *gin.Context) { c.JSON(200, gin.H{"status": "ok"}) })
	get(r, "/healthz", func(c *gin.Context) { c.JSON(200, gin.H{"status": "ok"}) })
	get(r, "/readyz", s.ready)
	internal := r.Group("/api/v1/internal", s.authorize(), s.limit())
	for _, action := range []string{"get", "query", "count", "commit"} {
		internal.POST("/"+action, s.action(action))
	}
	get(internal, "/metrics", s.metrics)
	internal.POST("/auth-users", s.authUsers)
	internal.POST("/auth-mobile", s.authMobile)
	s.matchingRoutes(r, internal)
	s.authRoutes(r)
	images := &media.Service{Pool: s.Store.Pool, Root: s.Config.MediaRoot, Origin: s.Config.PublicOrigin}
	internal.POST("/images", func(c *gin.Context) {
		var input struct {
			Names []string `json:"names"`
		}
		if e := decode(c, &input); e != nil {
			s.failure(c, e)
			return
		}
		result, e := images.Map(c.Request.Context(), input.Names)
		if e != nil {
			s.failure(c, e)
			return
		}
		c.JSON(200, gin.H{"images": result})
	})
	internal.POST("/upload", func(c *gin.Context) {
		if !s.Config.WritesEnabled {
			s.failure(c, &documents.Error{Status: 503, Message: "Writes disabled during migration"})
			return
		}
		var input media.Upload
		if e := decode(c, &input); e != nil {
			s.failure(c, e)
			return
		}
		url, e := images.Upload(c.Request.Context(), input)
		if e != nil {
			s.failure(c, e)
			return
		}
		c.JSON(200, gin.H{"url": url})
	})
	get(r, "/api/v1/media/:hash", func(c *gin.Context) {
		file, e := images.Open(c.Request.Context(), c.Param("hash"))
		if e != nil {
			s.failure(c, e)
			return
		}
		defer file.Reader.Close()
		c.Header("Content-Type", file.MIME)
		c.Header("Cache-Control", "public, max-age=31536000, immutable")
		http.ServeContent(c.Writer, c.Request, file.Name, time.Time{}, file.Reader)
	})
	r.NoRoute(func(c *gin.Context) { c.JSON(404, gin.H{"message": "Not Found"}) })
	return r
}
func (s *Server) observe() gin.HandlerFunc {
	return func(c *gin.Context) {
		start := time.Now()
		c.Header("X-Content-Type-Options", "nosniff")
		c.Header("Cache-Control", "no-store, private")
		timeout := s.Config.OperationTimeout
		if strings.HasPrefix(c.Request.URL.Path, "/painel/servicos/") {
			timeout = 225 * time.Second
			// The original integration service allows 220 seconds for imports.
			// Other API routes retain their shorter operation deadline.
			_ = http.NewResponseController(c.Writer).SetWriteDeadline(start.Add(230 * time.Second))
		}
		ctx, cancel := context.WithTimeout(c.Request.Context(), timeout)
		defer cancel()
		c.Request = c.Request.WithContext(ctx)
		c.Next()
		elapsed := time.Since(start)
		s.requests.Add(1)
		s.elapsed.Add(uint64(elapsed.Microseconds()))
		for i, boundary := range latencyBoundaries {
			if elapsed.Seconds() <= boundary {
				s.latencyBuckets[i].Add(1)
			}
		}
		if c.Writer.Status() >= 500 {
			s.failures.Add(1)
		}
		s.Log.Info("http", "route", c.FullPath(), "method", c.Request.Method, "status", c.Writer.Status(), "duration_ms", elapsed.Milliseconds())
	}
}
func (s *Server) recover() gin.HandlerFunc {
	return func(c *gin.Context) {
		defer func() {
			if recover() != nil {
				s.Log.Error("request panic; details redacted")
				c.AbortWithStatusJSON(500, gin.H{"message": "Server Error"})
			}
		}()
		c.Next()
	}
}
func (s *Server) authorize() gin.HandlerFunc {
	return func(c *gin.Context) {
		expected := sha256.Sum256([]byte("Bearer " + s.Config.ServiceToken))
		actual := sha256.Sum256([]byte(c.GetHeader("Authorization")))
		if subtle.ConstantTimeCompare(expected[:], actual[:]) != 1 {
			c.AbortWithStatusJSON(401, gin.H{"message": ""})
			return
		}
		c.Next()
	}
}
func (s *Server) limit() gin.HandlerFunc {
	return func(c *gin.Context) {
		// These routes already require the private service token. Default parity
		// with Laravel has no arbitrary shared per-IP cap for Next/collectors.
		if s.Config.InternalRateLimit == 0 {
			c.Next()
			return
		}
		key := "comparacel:rate:internal:" + documents.Hash(c.RemoteIP()) + ":" + fmt.Sprint(time.Now().Unix()/60)
		value, e := s.Redis.Eval(c.Request.Context(), "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],120) end; return n", []string{key}).Int64()
		if e != nil {
			c.AbortWithStatusJSON(503, gin.H{"message": "Rate limiter unavailable"})
			return
		}
		if value > int64(s.Config.InternalRateLimit) {
			c.Header("Retry-After", "60")
			c.AbortWithStatusJSON(429, gin.H{"message": "Too Many Requests"})
			return
		}
		c.Next()
	}
}
func (s *Server) ready(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c.Request.Context(), 2*time.Second)
	defer cancel()
	if s.Store.Pool.Ping(ctx) != nil || s.Redis.Ping(ctx).Err() != nil {
		c.JSON(503, gin.H{"status": "unavailable"})
		return
	}
	if e := database.VerifyMigrations(ctx, s.Store.Pool, migrations.Files); e != nil {
		c.JSON(503, gin.H{"status": "migrations_required"})
		return
	}
	c.JSON(200, gin.H{"status": "ready", "migration_complete": false})
}
func (s *Server) metrics(c *gin.Context) {
	var mem runtime.MemStats
	runtime.ReadMemStats(&mem)
	var out strings.Builder
	fmt.Fprintf(&out, "comparacel_http_requests_total %d\ncomparacel_http_failures_total %d\ncomparacel_http_duration_microseconds_total %d\ncomparacel_heap_bytes %d\ncomparacel_goroutines %d\ncomparacel_pg_acquired_connections %d\n", s.requests.Load(), s.failures.Load(), s.elapsed.Load(), mem.HeapAlloc, runtime.NumGoroutine(), s.Store.Pool.Stat().AcquiredConns())
	out.WriteString("# TYPE comparacel_http_duration_seconds histogram\n")
	for i, boundary := range latencyBoundaries {
		fmt.Fprintf(&out, "comparacel_http_duration_seconds_bucket{le=\"%g\"} %d\n", boundary, s.latencyBuckets[i].Load())
	}
	count := s.requests.Load()
	fmt.Fprintf(&out, "comparacel_http_duration_seconds_bucket{le=\"+Inf\"} %d\ncomparacel_http_duration_seconds_count %d\ncomparacel_http_duration_seconds_sum %f\n", count, count, float64(s.elapsed.Load())/1e6)
	c.Data(200, "text/plain; version=0.0.4", []byte(out.String()))
}

// Fixed, global buckets avoid unbounded labels from product IDs/query strings.
var latencyBoundaries = [13]float64{.005, .01, .025, .05, .1, .25, .5, 1, 2.5, 5, 15, 60, 230}

func decode(c *gin.Context, destination any) error {
	return decodeLimit(c, destination, 8500000)
}
func decodeLimit(c *gin.Context, destination any, limit int64) error {
	if !strings.Contains(strings.ToLower(c.ContentType()), "application/json") {
		return &documents.Error{Status: 415, Message: "Unsupported Media Type"}
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, limit)
	defer c.Request.Body.Close()
	// Decode once with UseNumber and reject concatenated/trailing JSON.
	data, e := readBody(c.Request)
	if e != nil {
		return e
	}
	return documents.DecodeJSON(data, destination)
}
func (s *Server) action(action string) gin.HandlerFunc {
	return func(c *gin.Context) {
		ctx := c.Request.Context()
		switch action {
		case "get":
			var input struct {
				Paths  []string `json:"paths"`
				Fields []string `json:"fields"`
			}
			if e := decode(c, &input); e != nil {
				s.failure(c, e)
				return
			}
			result, e := s.Store.Get(ctx, input.Paths, input.Fields)
			if e != nil {
				s.failure(c, e)
				return
			}
			c.JSON(200, gin.H{"documents": result})
		case "query", "count":
			var input documents.Query
			if e := decode(c, &input); e != nil {
				s.failure(c, e)
				return
			}
			if action == "count" {
				count, e := s.Store.Count(ctx, input)
				if e != nil {
					s.failure(c, e)
					return
				}
				c.JSON(200, gin.H{"count": count})
			} else {
				result, e := s.Store.Query(ctx, input)
				if e != nil {
					s.failure(c, e)
					return
				}
				c.JSON(200, result)
			}
		case "commit":
			if !s.Config.WritesEnabled {
				s.failure(c, &documents.Error{Status: 503, Message: "Writes disabled during migration"})
				return
			}
			var input struct {
				Writes []documents.Write `json:"writes"`
				Checks []documents.Check `json:"checks"`
			}
			if e := decode(c, &input); e != nil {
				s.failure(c, e)
				return
			}
			if input.Writes == nil {
				s.failure(c, &documents.Error{Status: 422, Message: "writes must be an array"})
				return
			}
			if e := s.Store.Commit(ctx, input.Writes, input.Checks); e != nil {
				s.failure(c, e)
				return
			}
			c.JSON(200, gin.H{"committed": true})
		}
	}
}
func (s *Server) failure(c *gin.Context, e error) {
	status := 500
	message := "Server Error"
	var domain *documents.Error
	var pg *pgconn.PgError
	switch {
	case errors.As(e, &domain):
		status = domain.Status
		message = domain.Message
	case errors.Is(e, context.DeadlineExceeded) || errors.Is(e, context.Canceled):
		status = 504
		message = "Operation timed out"
	case errors.As(e, &pg):
		switch pg.Code {
		case "23505", "40001", "40P01":
			status = 409
			message = "Data changed during transaction."
		case "55P03", "57014":
			status = 503
			message = "Database busy"
		case "22P02", "22003", "23514":
			status = 422
			message = "Invalid data"
		}
	}
	if status >= 500 {
		s.Log.Error("operation failed", "type", fmt.Sprintf("%T", e))
	}
	c.AbortWithStatusJSON(status, gin.H{"message": message})
}
