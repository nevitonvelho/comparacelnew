package identity

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"strconv"
	"strings"

	"comparacel/backend/internal/documents"
)

var Permissions = []string{"products.view", "products.create", "products.edit", "products.delete", "seo.manage", "blog.manage", "import.manage", "categories.manage", "brands.manage", "stores.manage", "audit.view"}

type Access struct {
	Role        string   `json:"role"`
	Owner       bool     `json:"owner"`
	Permissions []string `json:"permissions"`
}
type Authorization struct {
	Documents   *documents.Store
	OwnerEmails []string
}

func (a *Authorization) Resolve(ctx context.Context, user *User) (Access, error) {
	denied := Access{Role: "user", Permissions: []string{}}
	if user == nil || user.Account.Disabled || user.Account.UID == nil || !user.Account.EmailVerified {
		return denied, nil
	}
	google := false
	for _, provider := range user.Account.ProviderData {
		if provider.ProviderID == "google.com" {
			google = true
		}
	}
	if !google {
		return denied, nil
	}
	owner := false
	if claims, ok := user.Account.CustomClaims.(map[string]any); ok {
		owner, _ = claims["admin"].(bool)
	}
	if user.Account.Email != nil {
		for _, email := range a.OwnerEmails {
			if strings.EqualFold(*user.Account.Email, strings.TrimSpace(email)) {
				owner = true
			}
		}
	}
	if owner {
		return Access{Role: "administrator", Owner: true, Permissions: append([]string{}, Permissions...)}, nil
	}
	docs, e := a.Documents.Get(ctx, []string{"adminUserAccess/" + *user.Account.UID}, nil)
	if e != nil {
		return denied, e
	}
	data := docs[0].Data
	if data["role"] == "administrator" {
		return Access{Role: "administrator", Permissions: append([]string{}, Permissions...)}, nil
	}
	if data["role"] == "employee" {
		values, _ := data["permissions"].([]any)
		for _, allowed := range Permissions {
			for _, value := range values {
				if value == allowed {
					denied.Permissions = append(denied.Permissions, allowed)
					break
				}
			}
		}
		if len(denied.Permissions) > 0 {
			denied.Role = "employee"
		}
	}
	return denied, nil
}
func (a Access) Allows(permission string) bool {
	if permission == "users.manage" {
		return a.Role == "administrator"
	}
	for _, value := range a.Permissions {
		if value == permission {
			return true
		}
	}
	return false
}

type Handoff struct {
	Documents        *documents.Store
	Users            *Service
	Access           *Authorization
	ManagementOrigin string
}

func (h *Handoff) Issue(ctx context.Context, user User, nonce string) (string, error) {
	if !hex64(nonce) || user.Account.UID == nil {
		return "", &documents.Error{Status: 401, Message: "Login expirado."}
	}
	var random [32]byte
	if _, e := rand.Read(random[:]); e != nil {
		return "", e
	}
	ticket := hex.EncodeToString(random[:])
	path := "adminLoginTickets/" + documents.Hash(ticket)
	e := h.Documents.Commit(ctx, []documents.Write{{Path: path, Operation: "create", Data: map[string]any{"uid": *user.Account.UID, "nonceHash": documents.Hash(nonce), "origin": h.ManagementOrigin, "expires": json.Number(strconv.FormatInt(h.Documents.Now().Unix()+90, 10))}}}, nil)
	return ticket, e
}
func hex64(value string) bool {
	if len(value) != 64 {
		return false
	}
	for _, r := range value {
		if !(r >= 'a' && r <= 'f' || r >= '0' && r <= '9') {
			return false
		}
	}
	return true
}
func (h *Handoff) Consume(ctx context.Context, ticket, nonce string) (User, error) {
	invalid := &documents.Error{Status: 401, Message: "Login inválido ou expirado."}
	if !hex64(ticket) || !hex64(nonce) {
		return User{}, invalid
	}
	path := "adminLoginTickets/" + documents.Hash(ticket)
	docs, e := h.Documents.Get(ctx, []string{path}, nil)
	if e != nil {
		return User{}, e
	}
	doc := docs[0]
	data := doc.Data
	expires, _ := data["expires"].(json.Number)
	expiry, e := expires.Int64()
	if e != nil || expiry < h.Documents.Now().Unix() || data["origin"] != h.ManagementOrigin {
		return User{}, invalid
	}
	hash, _ := data["nonceHash"].(string)
	if !constantEqual(hash, documents.Hash(nonce)) {
		return User{}, invalid
	}
	uid, _ := data["uid"].(string)
	user, e := h.Users.ByUID(ctx, uid)
	if e != nil {
		return User{}, invalid
	}
	access, e := h.Access.Resolve(ctx, &user)
	if e != nil {
		return User{}, e
	}
	if access.Role == "user" {
		return User{}, &documents.Error{Status: 403, Message: "Conta sem acesso ao painel."}
	}
	if e = h.Documents.Commit(ctx, []documents.Write{{Path: path, Operation: "delete"}}, []documents.Check{{Path: path, Version: doc.Version}}); e != nil {
		return User{}, e
	}
	return user, nil
}
