//go:build integration

package httpapi

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	"comparacel/backend/internal/config"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/identity"
	"comparacel/backend/internal/testsupport"
)

// This test runs the existing TypeScript worker compiled outside the source
// tree. Only local catalog/reference operations are invoked; no affiliate,
// Google, scraping or production cache endpoint is used.
func TestExistingTypeScriptServiceWithGoBackend(t *testing.T) {
	runtime := os.Getenv("TEST_ADMIN_RUNTIME_DIR")
	if runtime == "" {
		t.Skip("explicit isolated compiled TypeScript runtime required")
	}
	if !filepath.IsAbs(runtime) {
		t.Fatal("absolute test runtime required")
	}
	if _, e := os.Stat(filepath.Join(runtime, "server.cjs")); e != nil {
		t.Fatal("compiled runtime unavailable")
	}
	pool := testsupport.Database(t)
	ctx := context.Background()
	store := documents.New(pool, "fixture")
	now := time.Now().UTC()
	store.Now = func() time.Time { return now }
	users := &identity.Service{Pool: pool}
	user, e := users.Resolve(ctx, identity.GoogleIdentity{UID: "owner", Subject: "google-owner", Email: "owner@example.test"}, false, now)
	if e != nil {
		t.Fatal(e)
	}
	for _, write := range []documents.Write{{Path: "brands/samsung", Operation: "create", Data: map[string]any{"name": "Samsung", "slug": "samsung"}}, {Path: "stores/amazon", Operation: "create", Data: map[string]any{"name": "Amazon", "slug": "amazon"}}, {Path: "categories/celulares", Operation: "create", Data: map[string]any{"name": "Celulares", "slug": "celulares"}}, {Path: "products/phone", Operation: "create", Data: map[string]any{"name": "Galaxy S25", "brandId": "samsung", "categorySlug": "celulares", "isActive": true, "offers": []any{}, "specs": []any{}}}} {
		if e = store.Commit(ctx, []documents.Write{write}, nil); e != nil {
			t.Fatal(e)
		}
	}
	cipher, _ := identity.NewCookieCipher("base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")
	sessions := &identity.Sessions{Users: users, Cipher: cipher, CookieName: "session", Lifetime: time.Hour, Now: store.Now}
	login := httptest.NewRecorder()
	state := &identity.Session{User: &user, Data: map[string]any{"_token": "csrf-fixture"}}
	if e = sessions.Save(ctx, login, httptest.NewRequest("GET", "http://127.0.0.1/", nil), state, true); e != nil {
		t.Fatal(e)
	}
	cookie := login.Result().Cookies()[0]
	listener, e := net.Listen("tcp", "127.0.0.1:0")
	if e != nil {
		t.Fatal(e)
	}
	port := listener.Addr().(*net.TCPAddr).Port
	listener.Close()
	serviceURL := "http://127.0.0.1:" + strconv.Itoa(port)
	token := strings.Repeat("t", 40)
	serviceToken := strings.Repeat("a", 40)
	api := New(config.Config{ServiceToken: token, WritesEnabled: true, OperationTimeout: 5 * time.Second, PublicOrigin: "https://api.example.test", FrontendOrigin: "https://comparacel.com.br", LaravelKey: "base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=", SessionCookie: "session", SessionLifetime: time.Hour, AdminEnabled: true, AdminNativeProducts: true, AdminNativeCategories: true, AdminOwnerEmails: []string{"owner@example.test"}, AdminServiceURL: serviceURL, AdminServiceToken: serviceToken}, store, nil, slog.New(slog.NewTextHandler(io.Discard, nil)))
	backend := httptest.NewUnstartedServer(nil)
	api.Config.PublicOrigin = "http://" + backend.Listener.Addr().String()
	router := api.Router()
	backend.Config.Handler = router
	backend.Start()
	defer backend.Close()
	cache := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "POST" || r.Header.Get("Authorization") != "Bearer "+serviceToken {
			t.Error("cache contract differs")
		}
		w.WriteHeader(200)
	}))
	defer cache.Close()
	command := exec.Command("node", filepath.Join(runtime, "server.cjs"))
	command.Dir = runtime
	command.Env = []string{"PATH=" + os.Getenv("PATH"), "NODE_ENV=test", "ADMIN_SERVICE_PORT=" + strconv.Itoa(port), "ADMIN_SERVICE_TOKEN=" + serviceToken, "ADMIN_STATE_DIR=" + t.TempDir(), "ADMIN_CACHE_URL=" + cache.URL, "ADMIN_CACHE_TOKEN=" + serviceToken, "ADMIN_EMAILS=owner@example.test", "LARAVEL_BACKEND_URL=" + backend.URL, "LARAVEL_API_TOKEN=" + token, "LARAVEL_SESSION_COOKIE=session", "OPENSEARCH_ENABLED=false"}
	if script := os.Getenv("TEST_ADMIN_BROWSER_SCRIPT"); script != "" {
		fixture := filepath.Join(filepath.Dir(filepath.Dir(script)), "fixtures", "worker-network.cjs")
		if !filepath.IsAbs(fixture) {
			t.Fatal("absolute browser fixture required")
		}
		if _, e := os.Stat(fixture); e != nil {
			t.Fatal("worker network fixture unavailable")
		}
		command.Env = append(command.Env, "NODE_OPTIONS=--require="+fixture)
	}
	command.Stdout = io.Discard
	command.Stderr = io.Discard
	containerName := ""
	if image := os.Getenv("TEST_ADMIN_DOCKER_IMAGE"); image != "" {
		if !strings.HasPrefix(image, "comparacel-admin-candidate:") {
			t.Fatal("explicit local candidate image required")
		}
		containerName = "comparacel-admin-flow-" + strconv.FormatInt(time.Now().UnixNano(), 10)
		args := []string{"run", "--rm", "--pull=never", "--name", containerName, "--network=host", "--read-only", "--tmpfs", "/tmp", "--tmpfs", "/state:uid=1000,gid=1000,mode=0700"}
		for _, entry := range command.Env {
			if strings.HasPrefix(entry, "PATH=") || strings.HasPrefix(entry, "ADMIN_STATE_DIR=") {
				continue
			}
			if strings.HasPrefix(entry, "NODE_OPTIONS=--require=") {
				fixture := strings.TrimPrefix(entry, "NODE_OPTIONS=--require=")
				args = append(args, "-v", fixture+":/app/tests/worker-network.cjs:ro", "-e", "NODE_OPTIONS=--require=/app/tests/worker-network.cjs")
			} else {
				args = append(args, "-e", entry)
			}
		}
		args = append(args, image)
		command = exec.Command("docker", args...)
		command.Stdout = io.Discard
		command.Stderr = io.Discard
	}
	if e = command.Start(); e != nil {
		t.Fatal("isolated Node start failed")
	}
	defer func() {
		if containerName != "" {
			cleanup, cancel := context.WithTimeout(context.Background(), 10*time.Second)
			defer cancel()
			_ = exec.CommandContext(cleanup, "docker", "rm", "-f", containerName).Run()
		}
		_ = command.Process.Signal(os.Interrupt)
		_ = command.Process.Kill()
		_ = command.Wait()
	}()
	client := &http.Client{Timeout: time.Second}
	ready := false
	for deadline := time.Now().Add(10 * time.Second); time.Now().Before(deadline); {
		request, _ := http.NewRequest("GET", serviceURL+"/health", nil)
		request.Header.Set("X-Admin-Service", "Bearer "+serviceToken)
		response, e := client.Do(request)
		if e == nil {
			response.Body.Close()
			if response.StatusCode == 200 {
				ready = true
				break
			}
		}
		time.Sleep(25 * time.Millisecond)
	}
	if !ready {
		t.Fatal("isolated TypeScript service did not become ready")
	}
	request := func(method, path, body string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, "https://api.example.test/painel/servicos/"+path, strings.NewReader(body))
		r.AddCookie(cookie)
		r.Header.Set("Content-Type", "application/json")
		r.Header.Set("X-CSRF-TOKEN", "csrf-fixture")
		out := httptest.NewRecorder()
		router.ServeHTTP(out, r)
		return out
	}
	out := request("GET", "products", "")
	if out.Code != 200 || !strings.Contains(out.Body.String(), `"id":"phone"`) {
		t.Fatalf("TypeScript catalog read through Go failed: status=%d", out.Code)
	}
	out = request("POST", "references", `{"kind":"brands","name":"Marca de teste","slug":"marca-de-teste","website":"https://example.test"}`)
	if out.Code != 201 {
		t.Fatalf("TypeScript reference write through Go failed: status=%d", out.Code)
	}
	product := map[string]any{"id": "phone", "revision": 0, "name": "Celular Samsung Galaxy S25 128GB Preto", "description": "Descrição cadastrada de fixture", "brandId": "samsung", "category": "celulares", "imageUrl": "", "isActive": true, "overallScore": 0, "metaTitle": "Galaxy S25: compare ofertas", "metaDescription": "Compare preços e ofertas cadastradas.", "specs": []any{map[string]any{"slug": "armazenamento", "name": "Armazenamento", "group": "Memória", "type": "number", "value": "128", "unit": "GB", "higherIsBetter": true, "order": 0}}, "offers": []any{map[string]any{"id": "amazon-offer", "storeId": "amazon", "price": 1234.56, "url": "https://www.amazon.com.br/dp/B012345678?tag=fixture-20", "available": true, "externalId": "B012345678"}}, "highlights": []any{}}
	out = request("PATCH", "products/phone", string(documents.JSON(product)))
	if out.Code != 200 {
		t.Fatalf("TypeScript product update through Go failed: status=%d", out.Code)
	}
	productDoc, e := store.Get(ctx, []string{"products/phone"}, nil)
	if e != nil || productDoc[0].Data["slug"] != "phone" || productDoc[0].Data["meta_title"] != product["metaTitle"] || productDoc[0].Data["bestPriceCents"].(json.Number).String() != "123456" {
		t.Fatal("SEO, slug or price changed during TypeScript write", e)
	}
	out = request("PATCH", "products/phone", string(documents.JSON(product)))
	if out.Code != 409 {
		t.Fatalf("stale product revision accepted: %d", out.Code)
	}
	var histories int
	if e = pool.QueryRow(ctx, "SELECT count(*) FROM price_history").Scan(&histories); e != nil || histories != 1 {
		t.Fatal("price history duplicated or missing", histories, e)
	}
	saved, e := store.Get(ctx, []string{"brands/marca-de-teste"}, nil)
	if e != nil || saved[0].Data["name"] != "Marca de teste" {
		t.Fatal("TypeScript write did not persist through Go", e)
	}
	seedEditorial(t, request)
	exerciseCaptureImport(t, request, store)
	if script := os.Getenv("TEST_ADMIN_BROWSER_SCRIPT"); script != "" {
		if !filepath.IsAbs(script) {
			t.Fatal("absolute browser script required")
		}
		browserCtx, cancel := context.WithTimeout(ctx, 90*time.Second)
		defer cancel()
		if e = store.Commit(ctx, []documents.Write{{Path: "products/different", Operation: "create", Data: map[string]any{"name": "Celular Samsung Galaxy S25 256GB Azul", "brandId": "samsung", "categorySlug": "celulares"}}}, nil); e != nil {
			t.Fatal(e)
		}
		capture := map[string]any{"name": "Celular Samsung Galaxy S25 128GB Preto", "brand": "Samsung", "source": "amazon", "external_id": "B098765432"}
		decision := map[string]any{"score": 80, "candidates": []any{map[string]any{"product_id": "phone", "name": "Galaxy S25 128GB Preto", "score": 80}, map[string]any{"product_id": "different", "name": "Galaxy S25 256GB Azul", "score": 70}}}
		if _, e = pool.Exec(ctx, `INSERT INTO catalog_match_reviews(listing_hash,decision_id,status,capture,decision,created_at,updated_at) VALUES($1,'11111111-1111-4111-8111-111111111111','pending',$2,$3,$4,$4)`, strings.Repeat("b", 64), documents.JSON(capture), documents.JSON(decision), now); e != nil {
			t.Fatal(e)
		}
		employee, e := users.Resolve(ctx, identity.GoogleIdentity{UID: "browser-employee", Subject: "google-browser-employee", Email: "employee@example.test"}, false, now)
		if e != nil {
			t.Fatal(e)
		}
		if e = store.Commit(ctx, []documents.Write{{Path: "adminUserAccess/browser-employee", Operation: "create", Data: map[string]any{"role": "employee", "permissions": []any{"products.view"}}}}, nil); e != nil {
			t.Fatal(e)
		}
		employeeLogin := httptest.NewRecorder()
		if e = sessions.Save(ctx, employeeLogin, httptest.NewRequest("GET", backend.URL, nil), &identity.Session{User: &employee, Data: map[string]any{"_token": "employee-csrf"}}, true); e != nil {
			t.Fatal(e)
		}
		for _, browserScript := range []string{filepath.Join(filepath.Dir(script), "editorial.mjs"), script} {
			browser := exec.CommandContext(browserCtx, "node", browserScript)
			browser.Env = []string{"PATH=" + os.Getenv("PATH"), "HOME=" + os.Getenv("HOME"), "TEST_ADMIN_URL=" + backend.URL, "TEST_ADMIN_COOKIE=" + cookie.Value, "TEST_EMPLOYEE_COOKIE=" + employeeLogin.Result().Cookies()[0].Value}
			if output, e := browser.CombinedOutput(); e != nil {
				t.Fatalf("browser flow %s failed: %v\n%s", filepath.Base(browserScript), e, output)
			}
		}
		persisted, e := store.Get(ctx, []string{"products/phone"}, nil)
		if e != nil || persisted[0].Data["description"] != "Descrição salva pelo navegador" {
			t.Fatal("browser edit did not reach PostgreSQL", e)
		}
		created, e := store.Get(ctx, []string{"products/browser-product"}, nil)
		if e != nil || created[0].Data["name"] != "Produto criado no navegador" {
			t.Fatal("browser creation did not reach PostgreSQL", e)
		}
		if e = pool.QueryRow(ctx, "SELECT count(*) FROM price_history WHERE data->>'productSlug'='phone'").Scan(&histories); e != nil || histories != 1 {
			t.Fatal("browser saves duplicated unchanged price history", histories, e)
		}
		mapping, e := store.Get(ctx, []string{"adminImportSources/amazon-B098765432"}, nil)
		if e != nil || mapping[0].Data["productId"] != "phone" || mapping[0].Data["reviewedBy"] != "owner" {
			t.Fatal("browser review mapping or actor differs", e)
		}
		var reviewStatus string
		if e = pool.QueryRow(ctx, "SELECT status FROM catalog_match_reviews WHERE listing_hash=$1", strings.Repeat("b", 64)).Scan(&reviewStatus); e != nil || reviewStatus != "approved" {
			t.Fatal("browser review was not approved", reviewStatus, e)
		}
		editorial, e := store.Get(ctx, []string{"blogPosts/guia-de-fixture", "webStories/story-de-fixture"}, nil)
		if e != nil {
			t.Fatal(e)
		}
		for _, doc := range editorial {
			if doc.Data["status"] != "published" || doc.Data["reviewed"] != true || doc.Data["publishAt"] == "" {
				t.Fatal("browser publication did not persist", doc.Path)
			}
		}
	}
}
