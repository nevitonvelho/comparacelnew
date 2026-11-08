package httpapi

import (
	"comparacel/backend/internal/adminproducts"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/identity"
	"github.com/gin-gonic/gin"
)

func (s *Server) nativeAdminCategories(c *gin.Context, access identity.Access, user *identity.User) {
	if !access.Allows("categories.manage") {
		c.JSON(403, gin.H{"error": "Sua conta não tem permissão para este módulo."})
		return
	}
	if user == nil || user.Account.UID == nil {
		c.JSON(401, gin.H{"error": "Entre com Google para acessar o painel."})
		return
	}
	raw, _, e := adminServiceBody(c, "categories")
	if e != nil {
		s.nativeProductFailure(c, e)
		return
	}
	var value any
	if documents.DecodeJSON(raw, &value) != nil {
		s.nativeProductFailure(c, &documents.Error{Status: 400, Message: "JSON inválido."})
		return
	}
	actor := adminproducts.Actor{UID: *user.Account.UID}
	if user.Account.Email != nil {
		actor.Email = *user.Account.Email
	}
	service := adminproducts.Service{Documents: s.Store, Now: s.Store.Now}
	if e = service.SaveCategories(c.Request.Context(), value, actor); e != nil {
		s.nativeProductFailure(c, e)
		return
	}
	c.Header("Cache-Control", "no-store, private")
	c.JSON(200, gin.H{"saved": true})
}
