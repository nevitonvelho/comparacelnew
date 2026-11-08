package httpapi

import "github.com/gin-gonic/gin"

// Laravel registers HEAD alongside GET. Keep the original method visible to
// handlers (notably ServeContent), while suppressing JSON/HTML response bodies.
func get(routes gin.IRoutes, path string, handlers ...gin.HandlerFunc) {
	routes.GET(path, handlers...)
	head := []gin.HandlerFunc{func(c *gin.Context) { c.Writer = &headWriter{ResponseWriter: c.Writer}; c.Next() }}
	routes.HEAD(path, append(head, handlers...)...)
}

type headWriter struct{ gin.ResponseWriter }

func (w *headWriter) Write(data []byte) (int, error)       { w.WriteHeaderNow(); return len(data), nil }
func (w *headWriter) WriteString(data string) (int, error) { w.WriteHeaderNow(); return len(data), nil }
