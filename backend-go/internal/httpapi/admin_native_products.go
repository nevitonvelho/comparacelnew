package httpapi

import (
	"errors"
	"net/http"
	"strings"

	"comparacel/backend/internal/adminproducts"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/identity"
	"github.com/gin-gonic/gin"
)

// Session, origin, CSRF and the global write gate run in adminServiceRoutes.
// Operation permissions must also be checked here, replacing the TS check.
func (s *Server) nativeAdminProducts(c *gin.Context, path string, access identity.Access, user *identity.User) bool {
	parts := strings.Split(path, "/")
	create := len(parts) == 1 && parts[0] == "products" && c.Request.Method == http.MethodPost
	edit := len(parts) == 2 && parts[0] == "products" && c.Request.Method == http.MethodPatch
	remove := len(parts) == 2 && parts[0] == "products" && c.Request.Method == http.MethodDelete
	statusChange := len(parts) == 3 && parts[0] == "products" && parts[2] == "status" && c.Request.Method == http.MethodPatch
	referenceCreate := path == "references" && c.Request.Method == http.MethodPost
	if !create && !edit && !remove && !statusChange && !referenceCreate {
		return false
	}
	permission := "products.edit"
	if create {
		permission = "products.create"
	}
	if remove {
		permission = "products.delete"
	}
	if !referenceCreate && !access.Allows(permission) {
		c.JSON(403, gin.H{"error": "Sua conta não tem permissão para este módulo."})
		return true
	}
	if user == nil || user.Account.UID == nil {
		c.JSON(401, gin.H{"error": "Entre com Google para acessar o painel."})
		return true
	}
	raw, _, e := adminServiceBody(c, path)
	if e != nil {
		s.nativeProductFailure(c, e)
		return true
	}
	var value any
	if e = documents.DecodeJSON(raw, &value); e != nil {
		s.nativeProductFailure(c, &documents.Error{Status: 400, Message: "JSON inválido."})
		return true
	}
	object, _ := value.(map[string]any)
	if referenceCreate {
		permission := "stores.manage"
		if object["kind"] == "brands" {
			permission = "brands.manage"
		}
		if !access.Allows(permission) {
			c.JSON(403, gin.H{"error": "Sem permissão para este cadastro."})
			return true
		}
	}
	if edit && object["id"] != parts[1] {
		c.JSON(400, gin.H{"error": "A URL do produto não pode ser alterada."})
		return true
	}
	actor := adminproducts.Actor{UID: *user.Account.UID}
	if user.Account.Email != nil {
		actor.Email = *user.Account.Email
	}
	service := adminproducts.Service{Documents: s.Store, Now: s.Store.Now, AllowLocalImages: strings.HasPrefix(s.Config.PublicOrigin, "http://127.0.0.1:") || strings.HasPrefix(s.Config.PublicOrigin, "http://localhost:")}
	var product map[string]any
	if referenceCreate {
		item, e := service.CreateReference(c.Request.Context(), value, actor)
		if e != nil {
			s.nativeProductFailure(c, e)
		} else {
			c.JSON(201, gin.H{"item": item})
		}
		return true
	}
	if statusChange {
		product, e = service.SetActive(c.Request.Context(), parts[1], value, actor)
	} else if remove {
		product, e = service.Delete(c.Request.Context(), parts[1], object["revision"], actor)
	} else {
		product, e = service.Save(c.Request.Context(), value, create, actor, nil)
	}
	if e != nil {
		s.nativeProductFailure(c, e)
		return true
	}
	status := 200
	if create {
		status = 201
	}
	c.JSON(status, gin.H{"product": product})
	return true
}
func (s *Server) nativeProductFailure(c *gin.Context, e error) {
	var domain *documents.Error
	if errors.As(e, &domain) {
		c.JSON(domain.Status, gin.H{"error": domain.Message})
		return
	}
	s.Log.Error("native product operation failed; details redacted")
	c.JSON(503, gin.H{"error": "Não foi possível concluir a operação. Tente novamente."})
}
