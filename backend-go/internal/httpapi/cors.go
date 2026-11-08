package httpapi

import (
	"strings"

	"github.com/gin-gonic/gin"
)

func (s *Server) cors() gin.HandlerFunc {
	return func(c *gin.Context) {
		if !strings.HasPrefix(c.Request.URL.Path, "/auth/") && !strings.HasPrefix(c.Request.URL.Path, "/api/") {
			c.Next()
			return
		}
		origin := c.GetHeader("Origin")
		if origin != "" && origin == s.Config.FrontendOrigin {
			c.Header("Access-Control-Allow-Origin", origin)
			c.Header("Access-Control-Allow-Credentials", "true")
			c.Writer.Header().Add("Vary", "Origin")
		}
		if c.Request.Method == "OPTIONS" {
			if origin != "" && origin == s.Config.FrontendOrigin {
				c.Header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
				c.Header("Access-Control-Allow-Headers", "Accept, Content-Type, X-CSRF-TOKEN, X-XSRF-TOKEN")
				c.Header("Access-Control-Max-Age", "600")
			}
			c.AbortWithStatus(204)
			return
		}
		c.Next()
	}
}
