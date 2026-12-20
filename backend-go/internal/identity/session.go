package identity

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha1"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"

	"comparacel/backend/internal/database/dbgen"
	"comparacel/backend/internal/documents"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

var sessionID = regexp.MustCompile(`^[a-zA-Z0-9]{40}$`)

// The public site and the panel live on different hosts, each with its own
// session cookie. This shared cookie only says both belong to the same browser,
// so leaving one leaves the other. It grants no access by itself.
const browserCookie = "comparacel_browser"
const browserKey = "browser"

var browserID = regexp.MustCompile(`^[a-f0-9]{40}$`)
var guardKey = func() string {
	sum := sha1.Sum([]byte(`Illuminate\Auth\SessionGuard`))
	return "login_web_" + hex.EncodeToString(sum[:])
}()

type Sessions struct {
	Users              *Service
	Cipher             *CookieCipher
	CookieName, Domain string
	Secure             bool
	Lifetime           time.Duration
	Now                func() time.Time
	Encrypted          bool
	// Parent domain of both hosts; empty keeps the browser cookie on one host.
	BrowserDomain string
}
type Session struct {
	ID           string
	Data         map[string]any
	User         *User
	original     string
	originalData []byte
}

func RandomString() (string, error) {
	var b [20]byte
	_, e := rand.Read(b[:])
	return hex.EncodeToString(b[:]), e
}
func (s *Sessions) Load(ctx context.Context, r *http.Request) (*Session, error) {
	out := &Session{Data: map[string]any{}}
	cookie, e := r.Cookie(s.CookieName)
	if errors.Is(e, http.ErrNoCookie) {
		return out, nil
	}
	if e != nil {
		return nil, e
	}
	value, _ := url.QueryUnescape(cookie.Value)
	id, e := s.Cipher.Decrypt(s.CookieName, value)
	if e != nil || !sessionID.MatchString(id) {
		return out, nil
	}
	payload, e := dbgen.New(s.Users.Pool).ReadSession(ctx, dbgen.ReadSessionParams{ID: id, LastActivity: int32(s.Now().Add(-s.Lifetime).Unix())})
	if errors.Is(e, pgx.ErrNoRows) {
		return out, nil
	}
	if e != nil {
		return nil, e
	}
	if out.Data, e = s.decode(payload); e != nil {
		return nil, e
	}
	out.ID = id
	out.original = payload
	out.originalData = documents.JSON(out.Data)
	if value, ok := out.Data[guardKey]; ok {
		id, e := strconv.ParseInt(string(documents.JSON(value)), 10, 64)
		if e != nil {
			return nil, errors.New("invalid session principal")
		}
		user, e := s.Users.ByID(ctx, id)
		if e != nil && !NotFound(e) {
			return nil, e
		}
		if e == nil {
			out.User = &user
		}
	}
	return out, nil
}
func (s *Sessions) decode(payload string) (map[string]any, error) {
	raw, e := base64.StdEncoding.DecodeString(payload)
	if e != nil {
		return nil, errors.New("invalid stored Laravel session")
	}
	if s.Encrypted {
		plain, e := s.Cipher.DecryptRaw(string(raw))
		if e != nil {
			return nil, errors.New("invalid encrypted session")
		}
		raw, e = unserializeString(plain)
		if e != nil {
			return nil, e
		}
	}
	// Laravel 13 config/session.php explicitly uses JSON serialization. Never
	// unserialize PHP objects or silently reinterpret an encrypted legacy payload.
	data := map[string]any{}
	if e = documents.DecodeJSON(raw, &data); e != nil {
		return nil, errors.New("unsupported Laravel session serialization")
	}
	return data, nil
}
func (s *Sessions) Save(ctx context.Context, w http.ResponseWriter, r *http.Request, state *Session, rotate bool) error {
	if state.Data == nil {
		state.Data = map[string]any{}
	}
	old := state.ID
	if rotate || state.ID == "" {
		id, e := RandomString()
		if e != nil {
			return e
		}
		state.ID = id
	}
	if _, ok := state.Data["_token"].(string); !ok {
		token, e := RandomString()
		if e != nil {
			return e
		}
		state.Data["_token"] = token
	}
	var userID pgtype.Int8
	if state.User != nil {
		userID = pgtype.Int8{Int64: state.User.ID, Valid: true}
		state.Data[guardKey] = json.Number(strconv.FormatInt(state.User.ID, 10))
		// Only on login: an ordinary request must not change the stored payload.
		if rotate {
			if known, e := r.Cookie(browserCookie); e == nil && browserID.MatchString(known.Value) {
				state.Data[browserKey] = known.Value
			} else if _, ok := state.Data[browserKey].(string); !ok {
				id, e := RandomString()
				if e != nil {
					return e
				}
				state.Data[browserKey] = id
			}
		}
	}
	tx, e := s.Users.Pool.Begin(ctx)
	if e != nil {
		return e
	}
	defer tx.Rollback(ctx)
	q := dbgen.New(tx)
	if old != "" && old != state.ID {
		n, e := q.DeleteSession(ctx, dbgen.DeleteSessionParams{ID: old, Payload: state.original})
		if e != nil {
			return e
		}
		if n != 1 {
			return &documents.Error{Status: 409, Message: "Session changed; retry authentication"}
		}
	}
	ip, _, _ := net.SplitHostPort(r.RemoteAddr)
	if len(ip) > 45 {
		ip = ""
	}
	agent := r.UserAgent()
	if runes := []rune(agent); len(runes) > 500 {
		agent = string(runes[:500])
	}
	serialized := documents.JSON(state.Data)
	unchanged := old != "" && old == state.ID && bytes.Equal(serialized, state.originalData)
	if s.Encrypted && !unchanged {
		encrypted, e := s.Cipher.EncryptRaw(fmt.Sprintf("s:%d:\"%s\";", len(serialized), serialized))
		if e != nil {
			return e
		}
		serialized = []byte(encrypted)
	}
	payload := base64.StdEncoding.EncodeToString(serialized)
	var n int64
	if unchanged {
		payload = state.original
		n, e = q.TouchSession(ctx, dbgen.TouchSessionParams{ID: state.ID, Payload: state.original, LastActivity: int32(s.Now().Unix()), IpAddress: pgtype.Text{String: ip, Valid: ip != ""}, UserAgent: pgtype.Text{String: agent, Valid: agent != ""}})
	} else if old != "" && old == state.ID {
		n, e = q.ReplaceSession(ctx, dbgen.ReplaceSessionParams{ID: state.ID, UserID: userID, IpAddress: pgtype.Text{String: ip, Valid: ip != ""}, UserAgent: pgtype.Text{String: agent, Valid: agent != ""}, Payload: payload, LastActivity: int32(s.Now().Unix()), Payload_2: state.original})
	} else {
		n, e = q.CreateSession(ctx, dbgen.CreateSessionParams{ID: state.ID, UserID: userID, IpAddress: pgtype.Text{String: ip, Valid: ip != ""}, UserAgent: pgtype.Text{String: agent, Valid: agent != ""}, Payload: payload, LastActivity: int32(s.Now().Unix())})
	}
	if e != nil {
		return e
	}
	if n != 1 {
		return &documents.Error{Status: 409, Message: "Session changed; retry authentication"}
	}
	encrypted, e := s.Cipher.Encrypt(s.CookieName, state.ID)
	if e != nil {
		return e
	}
	if e = tx.Commit(ctx); e != nil {
		return e
	}
	state.original = payload
	state.originalData = documents.JSON(state.Data)
	http.SetCookie(w, &http.Cookie{Name: s.CookieName, Value: url.QueryEscape(encrypted), Path: "/", Domain: s.Domain, Secure: s.Secure, HttpOnly: true, SameSite: http.SameSiteLaxMode, MaxAge: int(s.Lifetime / time.Second)})
	if browser, ok := state.Data[browserKey].(string); ok && state.User != nil {
		http.SetCookie(w, &http.Cookie{Name: browserCookie, Value: browser, Path: "/", Domain: s.BrowserDomain, Secure: s.Secure, HttpOnly: true, SameSite: http.SameSiteLaxMode, MaxAge: int(s.Lifetime / time.Second)})
	}
	return nil
}
func unserializeString(value string) ([]byte, error) {
	invalid := errors.New("unsupported encrypted session serialization")
	if !strings.HasPrefix(value, "s:") || !strings.HasSuffix(value, "\";") {
		return nil, invalid
	}
	end := strings.Index(value[2:], ":\"")
	if end < 0 {
		return nil, invalid
	}
	end += 2
	length, e := strconv.Atoi(value[2:end])
	start := end + 2
	if e != nil || length < 0 || length != len(value)-start-2 {
		return nil, invalid
	}
	return []byte(value[start : len(value)-2]), nil
}
func (s *Sessions) Logout(ctx context.Context, w http.ResponseWriter, r *http.Request, state *Session) error {
	if state.User != nil {
		if e := s.leaveBrowser(ctx, state); e != nil {
			return e
		}
	}
	state.User = nil
	state.Data = map[string]any{}
	return s.Save(ctx, w, r, state, true)
}

// leaveBrowser ends the same account's other sessions in this browser. Other
// devices stay signed in. Sessions older than the browser mark cannot be told
// apart, so they end too; they disappear on their own within one lifetime.
func (s *Sessions) leaveBrowser(ctx context.Context, state *Session) error {
	browser, _ := state.Data[browserKey].(string)
	rows, e := s.Users.Pool.Query(ctx, "SELECT id,payload FROM sessions WHERE user_id=$1 AND id<>$2 AND last_activity>=$3", state.User.ID, state.ID, int32(s.Now().Add(-s.Lifetime).Unix()))
	if e != nil {
		return e
	}
	defer rows.Close()
	ended := []string{}
	for rows.Next() {
		var id, payload string
		if e = rows.Scan(&id, &payload); e != nil {
			return e
		}
		data, e := s.decode(payload)
		if e != nil {
			continue // Unreadable sessions cannot be loaded either.
		}
		other, _ := data[browserKey].(string)
		if browser == "" || other == "" || browser == other {
			ended = append(ended, id)
		}
	}
	if e = rows.Err(); e != nil || len(ended) == 0 {
		return e
	}
	_, e = s.Users.Pool.Exec(ctx, "DELETE FROM sessions WHERE id=ANY($1)", ended)
	return e
}
func (s *Sessions) CSRF(r *http.Request, state *Session) bool {
	expected, ok := state.Data["_token"].(string)
	if !ok || expected == "" {
		return false
	}
	supplied := r.Header.Get("X-CSRF-TOKEN")
	if supplied == "" {
		value, _ := url.QueryUnescape(r.Header.Get("X-XSRF-TOKEN"))
		supplied, _ = s.Cipher.Decrypt("XSRF-TOKEN", value)
	}
	return constantEqual(expected, supplied)
}
