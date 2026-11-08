package httpapi

import (
	"net/http"
	"strconv"
	"strings"

	"comparacel/backend/internal/adminui"
	"comparacel/backend/internal/database/dbgen"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/identity"
	"comparacel/backend/internal/matching"
	"github.com/gin-gonic/gin"
)

func stringsFrom(values any) []string {
	out := []string{}
	for _, value := range anySlice(values) {
		if s, ok := value.(string); ok {
			out = append(out, s)
		}
	}
	return out
}
func anySlice(value any) []any { out, _ := value.([]any); return out }

func (s *Server) adminReviewRoutes(r *gin.Engine, sessions *identity.Sessions) {
	q := dbgen.New(s.Store.Pool)
	service := matching.New(s.Store, s.Config.CatalogMatching)
	get(r, "/painel/integracoes", s.adminGuard(sessions, "products.view"), func(c *gin.Context) {
		page := s.adminPage(c)
		page.Module = "integracoes"
		page.Title = "Integrações e similaridade"
		number := 1
		if raw, ok := c.GetQuery("reviews_page"); ok {
			n, e := strconv.Atoi(raw)
			if e != nil || n < 1 || n > 2147483647 {
				c.Status(422)
				return
			}
			number = n
		}
		total, e := q.CountMatchingReviews(c.Request.Context())
		if e != nil {
			s.failure(c, e)
			return
		}
		rows, e := q.PendingAdminMatchingReviews(c.Request.Context(), int64(number-1)*20)
		if e != nil {
			s.failure(c, e)
			return
		}
		reviews := adminui.Reviews{Items: []adminui.Review{}, Page: number, Last: max(1, int((total+19)/20))}
		for _, row := range rows {
			var capture, decision map[string]any
			if e = documents.DecodeJSON(row.Capture, &capture); e != nil {
				s.failure(c, e)
				return
			}
			if e = documents.DecodeJSON(row.Decision, &decision); e != nil {
				s.failure(c, e)
				return
			}
			name, _ := capture["name"].(string)
			source, _ := capture["source"].(string)
			external, _ := capture["external_id"].(string)
			review := adminui.Review{ID: row.ListingHash, Name: name, Source: source, External: external, Score: decision["score"], Reasons: append(stringsFrom(decision["reasons"]), stringsFrom(decision["conflicts"])...), Unknown: strings.Join(stringsFrom(decision["unknown"]), ", "), Candidates: []map[string]any{}}
			for _, value := range anySlice(decision["candidates"]) {
				if candidate, ok := value.(map[string]any); ok {
					review.Candidates = append(review.Candidates, candidate)
				}
			}
			reviews.Items = append(reviews.Items, review)
		}
		if number > 1 {
			reviews.Previous = "/painel/integracoes?reviews_page=" + strconv.Itoa(number-1)
		}
		if number < reviews.Last {
			reviews.Next = "/painel/integracoes?reviews_page=" + strconv.Itoa(number+1)
		}
		page.Reviews = reviews
		s.renderAdmin(c, "integracoes", page)
	})
	r.POST("/painel/correspondencias/:id/aprovar", s.adminGuard(sessions, "import.manage"), func(c *gin.Context) {
		if !handoffNonce.MatchString(c.Param("id")) {
			c.Status(404)
			return
		}
		if !s.Config.WritesEnabled {
			s.failure(c, &documents.Error{Status: 503, Message: "Writes disabled during migration"})
			return
		}
		state := c.MustGet("adminSession").(*identity.Session)
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 65536)
		if e := c.Request.ParseForm(); e != nil {
			c.Status(413)
			return
		}
		if c.GetHeader("X-CSRF-TOKEN") == "" {
			c.Request.Header.Set("X-CSRF-TOKEN", c.Request.PostForm.Get("_token"))
		}
		origin := c.GetHeader("Origin")
		if origin != "" && origin != s.Config.PublicOrigin && origin != s.Config.FrontendOrigin && origin != s.Config.AdminManagementOrigin || !sessions.CSRF(c.Request, state) {
			c.Status(419)
			return
		}
		confirmed := c.Request.PostForm.Get("confirmed")
		if confirmed != "1" && confirmed != "true" && confirmed != "on" && confirmed != "yes" {
			s.failure(c, &documents.Error{Status: 422, Message: "Confirme os atributos do produto antes de vincular."})
			return
		}
		if e := service.Approve(c.Request.Context(), c.Param("id"), c.Request.PostForm.Get("product_id"), *state.User.Account.UID); e != nil {
			s.failure(c, e)
			return
		}
		state.Data["status"] = "Correspondência confirmada. Repita a coleta para salvar a oferta neste produto."
		if e := sessions.Save(c.Request.Context(), c.Writer, c.Request, state, false); e != nil {
			s.failure(c, e)
			return
		}
		c.Redirect(302, "/painel/integracoes")
	})
}
