package documents

import (
	"context"
	"encoding/json"
	"strings"

	"comparacel/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// ImportHistoricalPayload inserts a typed Firebase record without changing its
// timestamps. Only the guarded fresh-database archive importer should call it.
// The strict INSERT rejects duplicate paths; it never overwrites an old record.
func ImportHistoricalPayload(ctx context.Context, tx pgx.Tx, path, raw string, importID pgtype.UUID) error {
	parts, e := Path(path, false)
	if e != nil {
		return e
	}
	var payload map[string]any
	if e = DecodeJSON([]byte(raw), &payload); e != nil {
		return e
	}
	stored := string(StoredJSON(payload))
	data, e := DecodeFields(stored, nil, false)
	if e != nil {
		return e
	}
	if len(parts) == 2 && parts[0] == "products" && data["name"] != nil {
		if _, ok := data["name"].(string); !ok {
			return invalid("Historical product name must be a string")
		}
	}
	collection := strings.Join(parts[:len(parts)-1], "/")
	owner := pgtype.Text{}
	if parts[0] == "users" && len(parts) > 2 {
		owner = pgtype.Text{String: parts[1], Valid: true}
	}
	e = dbgen.New(tx).InsertImportedDocument(ctx, dbgen.InsertImportedDocumentParams{PathHash: Hash(path), DocumentPath: path, CollectionPath: collection, CollectionHash: Hash(collection), RootCollection: parts[0], DocumentID: parts[len(parts)-1], OwnerUid: owner, PayloadRaw: stored, Payload: json.RawMessage(stored), Data: JSON(data), Version: Hash(stored), ImportID: importID})
	if e != nil {
		return e
	}
	return project(ctx, tx, parts, Hash(path), owner, data)
}
