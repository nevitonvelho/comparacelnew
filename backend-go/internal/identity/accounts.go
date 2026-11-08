package identity

import (
	"context"
	"encoding/json"
	"errors"
	"strconv"

	"comparacel/backend/internal/database/dbgen"
	"comparacel/backend/internal/documents"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Account struct {
	UID           *string    `json:"uid"`
	Email         *string    `json:"email"`
	DisplayName   string     `json:"displayName"`
	PhotoURL      *string    `json:"photoURL"`
	EmailVerified bool       `json:"emailVerified"`
	Disabled      bool       `json:"disabled"`
	ProviderData  []Provider `json:"providerData"`
	CustomClaims  any        `json:"customClaims"`
	Metadata      Metadata   `json:"metadata"`
}
type Provider struct {
	ProviderID string `json:"providerId"`
}
type Metadata struct {
	CreationTime   string `json:"creationTime"`
	LastSignInTime string `json:"lastSignInTime"`
}
type User struct {
	ID            int64
	Account       Account
	GoogleSubject *string
}
type Service struct{ Pool *pgxpool.Pool }

func ptr(v pgtype.Text) *string {
	if !v.Valid {
		return nil
	}
	return &v.String
}
func date(v pgtype.Timestamptz) string {
	if !v.Valid {
		return ""
	}
	return v.Time.UTC().Format("2006-01-02T15:04:05-07:00")
}
func account(id int64, name string, email pgtype.Text, verified, created, updated pgtype.Timestamptz, uid pgtype.Text, disabled bool, photo pgtype.Text, claims []byte, subject pgtype.Text, archive []byte) (User, error) {
	providers := []Provider{}
	if len(archive) > 0 {
		var imported struct {
			ProviderData []Provider `json:"providerData"`
		}
		if e := json.Unmarshal(archive, &imported); e != nil {
			return User{}, e
		}
		for _, provider := range imported.ProviderData {
			if provider.ProviderID == "google.com" {
				providers = append(providers, provider)
			}
		}
	}
	if subject.Valid && subject.String != "" && len(providers) == 0 {
		providers = append(providers, Provider{"google.com"})
	}
	var custom any = []any{}
	if len(claims) > 0 {
		if e := documents.DecodeJSON(claims, &custom); e != nil {
			return User{}, e
		}
		if object, ok := custom.(map[string]any); ok && len(object) == 0 {
			custom = []any{}
		}
	}
	return User{ID: id, GoogleSubject: ptr(subject), Account: Account{UID: ptr(uid), Email: ptr(email), DisplayName: name, PhotoURL: ptr(photo), EmailVerified: verified.Valid, Disabled: disabled, ProviderData: providers, CustomClaims: custom, Metadata: Metadata{date(created), date(updated)}}}, nil
}
func (s *Service) ByUID(ctx context.Context, uid string) (User, error) {
	r, e := dbgen.New(s.Pool).FindIdentityByUID(ctx, pgtype.Text{String: uid, Valid: true})
	if e != nil {
		return User{}, e
	}
	return account(r.ID, r.Name, r.Email, r.EmailVerifiedAt, r.CreatedAt, r.UpdatedAt, r.FirebaseUid, r.Disabled, r.PhotoUrl, r.FirebaseClaims, r.GoogleSubject, r.Archive)
}
func (s *Service) ByID(ctx context.Context, id int64) (User, error) {
	r, e := dbgen.New(s.Pool).FindIdentityByID(ctx, id)
	if e != nil {
		return User{}, e
	}
	return account(r.ID, r.Name, r.Email, r.EmailVerifiedAt, r.CreatedAt, r.UpdatedAt, r.FirebaseUid, r.Disabled, r.PhotoUrl, r.FirebaseClaims, r.GoogleSubject, r.Archive)
}

type Page struct {
	Users     []Account `json:"users"`
	PageToken *string   `json:"pageToken"`
}

func (s *Service) List(ctx context.Context, offset int32) (Page, error) {
	rows, e := dbgen.New(s.Pool).ListIdentities(ctx, offset)
	if e != nil {
		return Page{}, e
	}
	out := Page{Users: []Account{}}
	for i, r := range rows {
		if i == 1000 {
			break
		}
		u, e := account(r.ID, r.Name, r.Email, r.EmailVerifiedAt, r.CreatedAt, r.UpdatedAt, r.FirebaseUid, r.Disabled, r.PhotoUrl, r.FirebaseClaims, r.GoogleSubject, r.Archive)
		if e != nil {
			return Page{}, e
		}
		out.Users = append(out.Users, u.Account)
	}
	if len(rows) > 1000 {
		value := strconv.FormatInt(int64(offset)+1000, 10)
		out.PageToken = &value
	}
	return out, nil
}
func NotFound(e error) bool { return errors.Is(e, pgx.ErrNoRows) }
