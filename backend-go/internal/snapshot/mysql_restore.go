package snapshot

import (
	"context"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"net"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"comparacel/backend/internal/documents"
	"github.com/go-sql-driver/mysql"
)

// RestoreMySQL only inserts into an existing, empty loopback *_test clone.
// No schema DDL, deletes, upserts, FK disabling or production mode is provided.
func RestoreMySQL(ctx context.Context, dsn, directory, expected, timezone, mediaRoot string, apply bool) (map[string]int64, error) {
	return loadMySQLClone(ctx, dsn, directory, expected, timezone, mediaRoot, apply, true)
}

// LoadMySQLClone loads an original MySQL snapshot for staging. It never accepts
// a PG rollback artifact, whose queue/media gates are mandatory in RestoreMySQL.
// An omitted mediaRoot means SQL-only staging; it does not certify media.
func LoadMySQLClone(ctx context.Context, dsn, directory, expected, timezone, mediaRoot string, apply bool) (map[string]int64, error) {
	return loadMySQLClone(ctx, dsn, directory, expected, timezone, mediaRoot, apply, false)
}

func loadMySQLClone(ctx context.Context, dsn, directory, expected, timezone, mediaRoot string, apply, rollback bool) (map[string]int64, error) {
	manifest, candidateID, e := Read(directory)
	if e != nil {
		return nil, e
	}
	var note struct {
		Purpose       string `json:"purpose"`
		Baseline      string `json:"baseline"`
		Candidate     string `json:"candidate"`
		QueuesDrained bool   `json:"queues_drained"`
		PendingJobs   *int64 `json:"pending_go_jobs"`
	}
	raw, e := os.ReadFile(filepath.Join(directory, "rollback-export.json"))
	if rollback {
		if e != nil || len(raw) > 65536 || json.Unmarshal(raw, &note) != nil || note.Purpose != "postgres-to-mysql-candidate" || note.Baseline == "" {
			return nil, errors.New("PostgreSQL rollback candidate required")
		}
		if note.Candidate != candidateID || !note.QueuesDrained || note.PendingJobs == nil || *note.PendingJobs != 0 {
			return nil, errors.New("candidate checksum or drained Go queue evidence missing")
		}
	} else if !os.IsNotExist(e) {
		return nil, errors.New("original MySQL snapshot required; use rollback mode for PG artifacts")
	}
	if rollback || mediaRoot != "" {
		if _, e = verifyCandidateMedia(ctx, directory, mediaRoot, manifest); e != nil {
			return nil, e
		}
	}
	zone, e := time.LoadLocation(timezone)
	zoneMatches := manifest.SessionTimezone == timezone || !rollback && timezone == "UTC" && (manifest.SessionTimezone == "+00:00" || manifest.SessionTimezone == "SYSTEM" && manifest.SystemTimezone == "UTC")
	if e != nil || timezone == "" || !zoneMatches {
		return nil, errors.New("confirmed candidate timezone required")
	}
	cfg, e := mysql.ParseDSN(dsn)
	if e != nil {
		return nil, errors.New("invalid clone configuration")
	}
	host, _, e := net.SplitHostPort(cfg.Addr)
	if e != nil || cfg.Net != "tcp" || host != "127.0.0.1" || !identifier.MatchString(expected) || !strings.HasSuffix(expected, "_test") || cfg.DBName != expected {
		return nil, errors.New("explicit loopback empty *_test MySQL clone required")
	}
	cfg.ParseTime, cfg.MultiStatements, cfg.InterpolateParams, cfg.AllowAllFiles = false, false, false, false
	if cfg.Params == nil {
		cfg.Params = map[string]string{}
	}
	cfg.Params["time_zone"] = "'+00:00'"
	cfg.Params["sql_mode"] = "'STRICT_ALL_TABLES,NO_ZERO_DATE,NO_ZERO_IN_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION,NO_AUTO_VALUE_ON_ZERO'"
	connector, e := mysql.NewConnector(cfg)
	if e != nil {
		return nil, e
	}
	db := sql.OpenDB(connector)
	defer db.Close()
	db.SetMaxOpenConns(1)
	tx, e := db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelSerializable, ReadOnly: !apply})
	if e != nil {
		return nil, e
	}
	defer tx.Rollback()
	var database string
	if e = tx.QueryRowContext(ctx, "SELECT DATABASE()").Scan(&database); e != nil || database != expected {
		return nil, errors.New("clone database confirmation failed")
	}
	tables, e := mysqlCloneSchema(ctx, tx, manifest, apply)
	if e != nil {
		return nil, e
	}
	counts := map[string]int64{}
	for _, table := range tables {
		counts[table.Name] = table.Rows
		if !apply {
			continue
		}
		columns, marks, predicates := []string{}, []string{}, []string{}
		for _, column := range table.Columns {
			columns = append(columns, "`"+column.Name+"`")
			marks = append(marks, "?")
		}
		for _, key := range table.PrimaryKey {
			// Preserve indexed point lookups. Every returned column, including
			// the PK, is still checked byte-for-byte after the lookup.
			predicates = append(predicates, "`"+key+"`=?")
		}
		insert := "INSERT INTO `" + table.Name + "`(" + strings.Join(columns, ",") + ") VALUES(" + strings.Join(marks, ",") + ")"
		read := "SELECT " + strings.Join(columns, ",") + " FROM `" + table.Name + "` WHERE " + strings.Join(predicates, " AND ")
		insertStmt, e := tx.PrepareContext(ctx, insert)
		if e != nil {
			return nil, e
		}
		defer insertStmt.Close()
		readStmt, e := tx.PrepareContext(ctx, read)
		if e != nil {
			return nil, e
		}
		defer readStmt.Close()
		rows, digest, e := walk(directory, table, func(record Record) error {
			args, expectedCells, e := mysqlRestoreCells(table, record, zone)
			if e != nil {
				return e
			}
			if _, e = insertStmt.ExecContext(ctx, args...); e != nil {
				return fmt.Errorf("clone insert failed in %s: %w", table.Name, e)
			}
			keys := []any{}
			for _, key := range table.PrimaryKey {
				keys = append(keys, expectedCells[key])
			}
			actual := make([]*string, len(table.Columns))
			pointers := make([]any, len(actual))
			for i := range actual {
				pointers[i] = &actual[i]
			}
			if e = readStmt.QueryRowContext(ctx, keys...).Scan(pointers...); e != nil {
				return e
			}
			for i, column := range table.Columns {
				want := expectedCells[column.Name]
				if mysqlCellsEqual(table.Name, column, want, actual[i]) {
					continue
				}
				return fmt.Errorf("clone readback mismatch in %s.%s; restore rolled back", table.Name, column.Name)
			}
			return nil
		})
		if e != nil {
			return nil, e
		}
		_ = insertStmt.Close()
		_ = readStmt.Close()
		if rows != table.Rows || digest != table.SHA256 {
			return nil, errors.New("candidate changed during restore")
		}
		var actual int64
		if e = tx.QueryRowContext(ctx, "SELECT count(*) FROM `"+table.Name+"`").Scan(&actual); e != nil {
			return nil, fmt.Errorf("clone count query failed in %s: %w", table.Name, e)
		}
		if actual != table.Rows {
			return nil, fmt.Errorf("clone table count mismatch in %s: expected %d got %d", table.Name, table.Rows, actual)
		}
	}
	if !apply {
		return counts, tx.Rollback()
	}
	if rollback || mediaRoot != "" {
		if _, e = verifyCandidateMedia(ctx, directory, mediaRoot, manifest); e != nil {
			return nil, e
		}
	}
	return counts, tx.Commit()
}

func mysqlCloneSchema(ctx context.Context, tx *sql.Tx, manifest Manifest, apply bool) ([]Table, error) {
	names := map[string]Table{}
	for _, table := range manifest.Tables {
		if !identifier.MatchString(table.Name) || len(table.Columns) == 0 || len(table.PrimaryKey) == 0 {
			return nil, errors.New("invalid candidate table")
		}
		seen := map[string]bool{}
		for _, column := range table.Columns {
			if !identifier.MatchString(column.Name) || seen[column.Name] {
				return nil, errors.New("invalid candidate column")
			}
			seen[column.Name] = true
		}
		for _, key := range table.PrimaryKey {
			if !seen[key] {
				return nil, errors.New("invalid candidate primary key")
			}
		}
		names[table.Name] = table
	}
	var triggers int
	if e := tx.QueryRowContext(ctx, "SELECT count(*) FROM information_schema.triggers WHERE trigger_schema=DATABASE()").Scan(&triggers); e != nil || triggers != 0 {
		return nil, errors.New("clone triggers are not supported")
	}
	rows, e := tx.QueryContext(ctx, "SELECT table_name,engine FROM information_schema.tables WHERE table_schema=DATABASE() AND table_type='BASE TABLE' ORDER BY table_name")
	if e != nil {
		return nil, e
	}
	found := []string{}
	for rows.Next() {
		var name, engine string
		if e = rows.Scan(&name, &engine); e != nil {
			rows.Close()
			return nil, e
		}
		if _, ok := names[name]; !ok || engine != "InnoDB" {
			rows.Close()
			return nil, errors.New("clone table set or engine differs from candidate")
		}
		found = append(found, name)
	}
	e = rows.Err()
	rows.Close()
	if e != nil || len(found) != len(names) {
		return nil, errors.New("clone table set differs from candidate")
	}
	for _, name := range found {
		table := names[name]
		// These reads acquire metadata/range locks before inserts; unrelated
		// writers cannot insert into the verified empty tables during apply.
		lock := ""
		if apply {
			lock = " FOR UPDATE"
		}
		var occupied int
		e = tx.QueryRowContext(ctx, "SELECT 1 FROM `"+name+"` LIMIT 1"+lock).Scan(&occupied)
		if e != sql.ErrNoRows {
			return nil, errors.New("clone is occupied or cannot be locked; no overwrite allowed")
		}
		columns, e := tx.QueryContext(ctx, "SELECT column_name,column_type,is_nullable FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=? ORDER BY ordinal_position", name)
		if e != nil {
			return nil, e
		}
		actual := []Column{}
		for columns.Next() {
			var c Column
			var nullable string
			if e = columns.Scan(&c.Name, &c.Type, &nullable); e != nil {
				columns.Close()
				return nil, e
			}
			c.Nullable = nullable == "YES"
			actual = append(actual, c)
		}
		e = columns.Err()
		columns.Close()
		if e != nil || !reflect.DeepEqual(actual, table.Columns) {
			return nil, fmt.Errorf("clone columns differ in %s", name)
		}
		keys, e := tx.QueryContext(ctx, "SELECT column_name FROM information_schema.key_column_usage WHERE table_schema=DATABASE() AND table_name=? AND constraint_name='PRIMARY' ORDER BY ordinal_position", name)
		if e != nil {
			return nil, e
		}
		primary := []string{}
		for keys.Next() {
			var key string
			if e = keys.Scan(&key); e != nil {
				keys.Close()
				return nil, e
			}
			primary = append(primary, key)
		}
		e = keys.Err()
		keys.Close()
		if e != nil || !reflect.DeepEqual(primary, table.PrimaryKey) {
			return nil, errors.New("clone primary key differs")
		}
		var ignored, ddl string
		if e = tx.QueryRowContext(ctx, "SHOW CREATE TABLE `"+name+"`").Scan(&ignored, &ddl); e != nil {
			return nil, e
		}
		if table.DDL == "" || normalizeMySQLDDL(ddl) != normalizeMySQLDDL(table.DDL) {
			return nil, fmt.Errorf("clone indexes, collation or constraints differ in %s", name)
		}
	}
	dependencies := map[string]map[string]bool{}
	var database string
	if e = tx.QueryRowContext(ctx, "SELECT DATABASE()").Scan(&database); e != nil {
		return nil, e
	}
	refs, e := tx.QueryContext(ctx, "SELECT table_name,referenced_table_schema,referenced_table_name FROM information_schema.key_column_usage WHERE table_schema=DATABASE() AND referenced_table_name IS NOT NULL")
	if e != nil {
		return nil, e
	}
	for refs.Next() {
		var name, schema, parent string
		if e = refs.Scan(&name, &schema, &parent); e != nil {
			refs.Close()
			return nil, e
		}
		if _, ok := names[parent]; !ok || schema != database || name == parent {
			refs.Close()
			return nil, errors.New("unsupported clone foreign key")
		}
		if dependencies[name] == nil {
			dependencies[name] = map[string]bool{}
		}
		dependencies[name][parent] = true
	}
	e = refs.Err()
	refs.Close()
	if e != nil {
		return nil, e
	}
	sort.Strings(found)
	ordered, done := []Table{}, map[string]bool{}
	for len(ordered) < len(found) {
		before := len(ordered)
		for _, name := range found {
			if done[name] {
				continue
			}
			ready := true
			for parent := range dependencies[name] {
				ready = ready && done[parent]
			}
			if ready {
				ordered = append(ordered, names[name])
				done[name] = true
			}
		}
		if len(ordered) == before {
			return nil, errors.New("clone has cyclic foreign keys")
		}
	}
	return ordered, nil
}

var autoIncrementOption = regexp.MustCompile(`(\n\) ENGINE=[A-Za-z0-9_]+) AUTO_INCREMENT=[0-9]+\b`)
var tableDefaultCharset = regexp.MustCompile(`\n\) ENGINE=[A-Za-z0-9_]+ DEFAULT CHARSET=([A-Za-z0-9_]+)\b`)

func normalizeMySQLDDL(ddl string) string {
	// The next sequence value is data-dependent; every structural option,
	// including collations, unique indexes and foreign keys, must still match.
	ddl = autoIncrementOption.ReplaceAllString(ddl, "${1}")
	if charset := tableDefaultCharset.FindStringSubmatch(ddl); len(charset) == 2 {
		// MySQL patch versions differ in whether SHOW CREATE repeats the table
		// charset on character columns. Normalize only that redundant clause,
		// retaining the explicit column collation and every default value.
		pattern := "(?m)^(\\s*`[A-Za-z0-9_]+` (?:char\\([0-9]+\\)|varchar\\([0-9]+\\)|(?:tiny|medium|long)?text)) CHARACTER SET " + regexp.QuoteMeta(charset[1]) + "( COLLATE [A-Za-z0-9_]+)"
		ddl = regexp.MustCompile(pattern).ReplaceAllString(ddl, "${1}${2}")
	}
	return strings.TrimSpace(ddl)
}

func mysqlRestoreCells(table Table, record Record, zone *time.Location) ([]any, map[string]*string, error) {
	args, cells := []any{}, map[string]*string{}
	for _, column := range table.Columns {
		encoded := record.Cells[column.Name]
		if encoded == nil {
			if !column.Nullable {
				return nil, nil, errors.New("null in non-nullable candidate column")
			}
			args = append(args, nil)
			cells[column.Name] = nil
			continue
		}
		raw, e := base64.StdEncoding.DecodeString(*encoded)
		if e != nil || !utf8.Valid(raw) {
			return nil, nil, errors.New("invalid candidate cell encoding")
		}
		value := string(raw)
		kind := strings.ToLower(column.Type)
		if strings.HasPrefix(kind, "timestamp") || strings.HasPrefix(kind, "datetime") {
			location := zone
			if strings.HasPrefix(kind, "datetime") {
				location = time.UTC
			}
			parsed, e := time.ParseInLocation("2006-01-02 15:04:05.999999", value, location)
			if e != nil {
				return nil, nil, errors.New("invalid candidate SQL timestamp")
			}
			if parsed.Format("2006-01-02 15:04:05") != strings.SplitN(value, ".", 2)[0] {
				return nil, nil, errors.New("nonexistent local SQL timestamp")
			}
			precision := 0
			if start := strings.Index(kind, "("); start >= 0 {
				precision, e = strconv.Atoi(strings.TrimSuffix(kind[start+1:], ")"))
				if e != nil || precision < 0 || precision > 6 {
					return nil, nil, errors.New("unsupported timestamp precision")
				}
			}
			unit := time.Second
			for range precision {
				unit /= 10
			}
			if parsed.Nanosecond()%int(unit) != 0 {
				return nil, nil, fmt.Errorf("timestamp precision would be lost in %s.%s", table.Name, column.Name)
			}
			if strings.HasPrefix(kind, "timestamp") {
				_, originalOffset := parsed.Zone()
				for hour := -48; hour <= 48; hour++ {
					_, offset := parsed.Add(time.Duration(hour) * time.Hour).Zone()
					if offset == originalOffset {
						continue
					}
					alternative := parsed.Add(time.Duration(originalOffset-offset) * time.Second)
					if alternative.Format("2006-01-02 15:04:05.000000") == parsed.Format("2006-01-02 15:04:05.000000") {
						return nil, nil, errors.New("ambiguous local SQL timestamp")
					}
				}
				parsed = parsed.UTC()
			}
			format := "2006-01-02 15:04:05"
			if precision > 0 {
				format += "." + strings.Repeat("0", precision)
			}
			value = parsed.Format(format)
		}
		args = append(args, value)
		cells[column.Name] = &value
	}
	return args, cells, nil
}

func mysqlCellsEqual(table string, column Column, want, got *string) bool {
	if want == nil || got == nil {
		return want == nil && got == nil
	}
	if *want == *got {
		return true
	}
	if strings.ToLower(column.Type) != "json" || table == "firebase_documents" && column.Name == "payload" {
		return false // Document versions require byte-exact MySQL JSON readback.
	}
	var a, b any
	return documents.DecodeJSON([]byte(*want), &a) == nil && documents.DecodeJSON([]byte(*got), &b) == nil && equalJSON(a, b)
}

func equalJSON(a, b any) bool {
	switch v := a.(type) {
	case json.Number:
		w, ok := b.(json.Number)
		if !ok {
			return false
		}
		for _, number := range []string{string(v), string(w)} {
			if len(number) > 256 {
				return false
			}
			if parts := strings.FieldsFunc(number, func(c rune) bool { return c == 'e' || c == 'E' }); len(parts) > 1 {
				exponent, e := strconv.Atoi(parts[1])
				if e != nil || exponent < -4096 || exponent > 4096 {
					return false
				}
			}
		}
		x, ok1 := new(big.Rat).SetString(string(v))
		y, ok2 := new(big.Rat).SetString(string(w))
		return ok1 && ok2 && x.Cmp(y) == 0
	case map[string]any:
		w, ok := b.(map[string]any)
		if !ok || len(v) != len(w) {
			return false
		}
		for key, value := range v {
			other, exists := w[key]
			if !exists || !equalJSON(value, other) {
				return false
			}
		}
		return true
	case []any:
		w, ok := b.([]any)
		if !ok || len(v) != len(w) {
			return false
		}
		for i := range v {
			if !equalJSON(v[i], w[i]) {
				return false
			}
		}
		return true
	default:
		return reflect.DeepEqual(a, b)
	}
}
