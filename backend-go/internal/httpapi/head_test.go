package httpapi

import (
	"github.com/gin-gonic/gin"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestHeadPreservesStatusHeadersAndOriginalMethod(t *testing.T) {
	gin.SetMode(gin.ReleaseMode)
	r := gin.New()
	get(r, "/json", func(c *gin.Context) {
		c.Header("X-Fixture-Method", c.Request.Method)
		c.JSON(201, gin.H{"fixture": true})
	})
	get(r, "/media", func(c *gin.Context) {
		http.ServeContent(c.Writer, c.Request, "fixture.txt", time.Time{}, strings.NewReader("fixture bytes"))
	})
	get(r, "/redirect", func(c *gin.Context) { c.Redirect(302, "/json") })
	for _, tc := range []struct {
		path   string
		status int
	}{{"/json", 201}, {"/media", 200}, {"/redirect", 302}} {
		out := httptest.NewRecorder()
		r.ServeHTTP(out, httptest.NewRequest("HEAD", tc.path, nil))
		if out.Code != tc.status || out.Body.Len() != 0 {
			t.Fatal(tc.path, out.Code, out.Body.String())
		}
		if tc.path == "/json" && out.Header().Get("X-Fixture-Method") != "HEAD" {
			t.Fatal("handler method was rewritten")
		}
		if tc.path == "/media" && out.Header().Get("Content-Length") != "13" {
			t.Fatal("media length missing", out.Header())
		}
	}
	out := httptest.NewRecorder()
	r.ServeHTTP(out, httptest.NewRequest("GET", "/json", nil))
	if !strings.Contains(out.Body.String(), "fixture") {
		t.Fatal("GET body suppressed")
	}
}
