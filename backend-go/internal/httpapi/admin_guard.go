package httpapi

import (
	"strings"

	"comparacel/backend/internal/identity"
	"github.com/gin-gonic/gin"
)

func (s *Server) adminGuard(sessions *identity.Sessions, permission string) gin.HandlerFunc {
	access := &identity.Authorization{Documents: s.Store, OwnerEmails: s.Config.AdminOwnerEmails}
	return func(c *gin.Context) {
		adminHeaders(c)
		if !s.Config.AdminEnabled {
			c.AbortWithStatus(404)
			return
		}
		state, e := sessions.Load(c.Request.Context(), c.Request)
		if e != nil {
			s.failure(c, e)
			return
		}
		if state.User == nil {
			if strings.Contains(c.GetHeader("Accept"), "application/json") || c.GetHeader("X-Requested-With") == "XMLHttpRequest" {
				c.AbortWithStatusJSON(401, gin.H{"error": "Sua sessão expirou. Entre com Google novamente."})
			} else {
				c.Redirect(302, "/painel/entrar")
				c.Abort()
			}
			return
		}
		staff, e := access.Resolve(c.Request.Context(), state.User)
		if e != nil {
			s.failure(c, e)
			return
		}
		if staff.Role == "user" || permission != "" && !staff.Allows(permission) {
			c.AbortWithStatusJSON(403, gin.H{"message": "Sua conta não tem permissão para este módulo."})
			return
		}
		if message, ok := state.Data["status"].(string); ok {
			c.Set("adminStatus", message)
			delete(state.Data, "status")
		}
		if s.Config.WritesEnabled {
			if e = sessions.Save(c.Request.Context(), c.Writer, c.Request, state, false); e != nil {
				s.failure(c, e)
				return
			}
		}
		c.Set("adminSession", state)
		c.Set("adminAccess", staff)
		c.Next()
	}
}
