package httpapi

import (
	"bytes"
	"mime/multipart"
	"net/http/httptest"
	"strings"
	"testing"

	"comparacel/backend/internal/documents"
	"github.com/gin-gonic/gin"
)

func TestAdminBodyRejectsOversizeMalformedAndNonImage(t *testing.T) {
	for _, test := range []struct {
		body, kind string
		status     int
	}{{`{"ok":true} trailing`, "application/json", 400}, {`"scalar"`, "application/json", 400}, {strings.Repeat("x", 400001), "application/json", 413}, {`x=1`, "application/x-www-form-urlencoded", 415}} {
		c, _ := gin.CreateTestContext(httptest.NewRecorder())
		c.Request = httptest.NewRequest("POST", "/", strings.NewReader(test.body))
		c.Request.Header.Set("Content-Type", test.kind)
		_, _, e := adminServiceBody(c, "products")
		domain, ok := e.(*documents.Error)
		if !ok || domain.Status != test.status {
			t.Fatalf("expected %d, got %v", test.status, e)
		}
	}
	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	part, _ := form.CreateFormFile("image", "fake.jpg")
	part.Write([]byte("not an image"))
	form.Close()
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest("POST", "/", &body)
	c.Request.Header.Set("Content-Type", form.FormDataContentType())
	if _, _, e := adminServiceBody(c, "upload"); e == nil {
		t.Fatal("non-image accepted")
	}
}
