package identity

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"strings"
	"time"
	"unicode"

	"comparacel/backend/internal/documents"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"golang.org/x/text/cases"
	"golang.org/x/text/unicode/norm"
)

// Conservative accent/case folding detects conflicts; this is never a merge key.
func EmailKey(email string) string {
	folded := norm.NFKD.String(cases.Fold().String(strings.TrimSpace(email)))
	return strings.Map(func(r rune) rune {
		if unicode.Is(unicode.Mn, r) {
			return -1
		}
		return r
	}, folded)
}
func RebuildEmailKeys(ctx context.Context, tx pgx.Tx) error {
	rows, e := tx.Query(ctx, "SELECT id,email FROM users WHERE email IS NOT NULL ORDER BY id")
	if e != nil {
		return e
	}
	type pair struct {
		id    int64
		email string
	}
	all := []pair{}
	seen := map[string]int64{}
	for rows.Next() {
		var p pair
		if e = rows.Scan(&p.id, &p.email); e != nil {
			rows.Close()
			return e
		}
		key := EmailKey(p.email)
		if previous, ok := seen[key]; ok && previous != p.id {
			rows.Close()
			return errors.New("email identity conflict; no rows merged")
		}
		seen[key] = p.id
		all = append(all, p)
	}
	e = rows.Err()
	rows.Close()
	if e != nil {
		return e
	}
	if _, e = tx.Exec(ctx, "DELETE FROM identity_email_keys"); e != nil {
		return e
	}
	for _, p := range all {
		if _, e = tx.Exec(ctx, "INSERT INTO identity_email_keys(email_key,user_id) VALUES($1,$2)", EmailKey(p.email), p.id); e != nil {
			return e
		}
	}
	return nil
}
func uuid() (string, error) {
	var b [16]byte
	if _, e := rand.Read(b[:]); e != nil {
		return "", e
	}
	b[6] = (b[6] & 15) | 64
	b[8] = (b[8] & 63) | 128
	s := hex.EncodeToString(b[:])
	return s[:8] + "-" + s[8:12] + "-" + s[12:16] + "-" + s[16:20] + "-" + s[20:], nil
}

// Resolve keeps Firebase login semantics distinct from direct OAuth login.
// OAuth finds by subject, Firebase by UID; email only blocks conflicting accounts.
func (s *Service) Resolve(ctx context.Context, identity GoogleIdentity, oauth bool, now time.Time) (User, error) {
	// Laravel's SQL grammar binds DateTimeInterface as Y-m-d H:i:s. Keep
	// account SQL timestamps compatible with the source TIMESTAMP(0) columns.
	now = now.UTC().Truncate(time.Second)
	if !validEmail(identity.Email) || oauth && !subjectPattern.MatchString(identity.Subject) || !oauth && (identity.UID == "" || len(identity.UID) > 128) {
		return User{}, ErrIdentity
	}
	tx, e := s.Pool.Begin(ctx)
	if e != nil {
		return User{}, e
	}
	defer tx.Rollback(ctx)
	// Auth writers serialize account linking, not the product/catalog workload.
	if _, e = tx.Exec(ctx, "SELECT pg_advisory_xact_lock(hashtextextended('comparacel:identity',0))"); e != nil {
		return User{}, e
	}
	var complete bool
	if e = tx.QueryRow(ctx, "SELECT NOT EXISTS(SELECT 1 FROM users u LEFT JOIN identity_email_keys k ON k.user_id=u.id WHERE u.email IS NOT NULL AND k.user_id IS NULL)").Scan(&complete); e != nil {
		return User{}, e
	}
	if !complete {
		return User{}, &documents.Error{Status: 503, Message: "Identity email audit required"}
	}
	column, value := "firebase_uid", identity.UID
	if oauth {
		column, value = "google_subject", identity.Subject
	}
	var id int64
	var uid, email, name string
	var photo, subject pgtype.Text
	var disabled bool
	e = tx.QueryRow(ctx, "SELECT id,firebase_uid,email,name,photo_url,google_subject,disabled FROM users WHERE "+column+"=$1 FOR UPDATE", value).Scan(&id, &uid, &email, &name, &photo, &subject, &disabled)
	exists := e == nil
	if e != nil && !errors.Is(e, pgx.ErrNoRows) {
		return User{}, e
	}
	if exists && disabled {
		return User{}, &documents.Error{Status: 403, Message: "Esta conta está desativada."}
	}
	var owner int64
	emailErr := tx.QueryRow(ctx, "SELECT user_id FROM identity_email_keys WHERE email_key=$1", EmailKey(identity.Email)).Scan(&owner)
	if emailErr != nil && !errors.Is(emailErr, pgx.ErrNoRows) {
		return User{}, emailErr
	}
	if emailErr == nil && (!exists || owner != id) {
		message := "Esta conta precisa de revisão antes de ser vinculada."
		if oauth {
			message = "Esta conta precisa confirmar o vínculo Google antes de entrar."
			if exists {
				message = "O e-mail já pertence a outra conta."
			}
		}
		return User{}, &documents.Error{Status: 409, Message: message}
	}
	if exists && subject.Valid && identity.Subject != "" && subject.String != identity.Subject {
		return User{}, &documents.Error{Status: 409, Message: "Identidade Google divergente."}
	}
	if identity.Name != nil {
		name = *identity.Name
	}
	runes := []rune(name)
	if len(runes) > 255 {
		name = string(runes[:255])
	}
	if identity.Picture != nil {
		photo = pgtype.Text{String: *identity.Picture, Valid: true}
	}
	if identity.Subject != "" {
		subject = pgtype.Text{String: identity.Subject, Valid: true}
	}
	operation := "update"
	if !exists {
		operation = "create"
		uid = identity.UID
		if oauth {
			uid, e = uuid()
			if e != nil {
				return User{}, e
			}
		}
		e = tx.QueryRow(ctx, "INSERT INTO users(name,email,email_verified_at,password,created_at,updated_at,firebase_uid,disabled,photo_url,google_subject) VALUES($1,$2,$3,NULL,$3,$3,$4,false,$5,$6) RETURNING id", name, identity.Email, now, uid, photo, subject).Scan(&id)
	} else if oauth {
		_, e = tx.Exec(ctx, "UPDATE users SET name=$2,email=$3,email_verified_at=$4,updated_at=$4,photo_url=$5,google_subject=$6 WHERE id=$1", id, name, identity.Email, now, photo, subject)
	} else {
		_, e = tx.Exec(ctx, "UPDATE users SET name=$2,updated_at=$3,photo_url=$4,google_subject=$5 WHERE id=$1", id, name, now, photo, subject)
	}
	if e != nil {
		return User{}, e
	}
	// Existing Firebase login deliberately retains the stored email, as Laravel does.
	keyEmail := identity.Email
	if exists && !oauth {
		keyEmail = email
	}
	if _, e = tx.Exec(ctx, "DELETE FROM identity_email_keys WHERE user_id=$1", id); e != nil {
		return User{}, e
	}
	if _, e = tx.Exec(ctx, "INSERT INTO identity_email_keys(email_key,user_id) VALUES($1,$2)", EmailKey(keyEmail), id); e != nil {
		return User{}, e
	}
	if _, e = tx.Exec(ctx, "INSERT INTO identity_journal(user_id,operation) VALUES($1,$2)", id, operation); e != nil {
		return User{}, e
	}
	if e = tx.Commit(ctx); e != nil {
		return User{}, e
	}
	return s.ByID(ctx, id)
}
