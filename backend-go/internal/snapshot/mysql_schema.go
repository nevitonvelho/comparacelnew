package snapshot

import (
	"context"
	"database/sql"
	"errors"
	"net"
	"strings"

	"github.com/go-sql-driver/mysql"
)

// PrepareMySQLClone only creates source tables in an ALREADY EXISTING, entirely
// empty loopback *_test schema. DDL is nontransactional; failures leave an empty
// partial clone for inspection, never delete/recreate an existing schema.
func PrepareMySQLClone(ctx context.Context, dsn, directory, expected string, apply bool) error {
	manifest, _, e := Read(directory)
	if e != nil {
		return e
	}
	cfg, e := mysql.ParseDSN(dsn)
	if e != nil {
		return errors.New("invalid clone configuration")
	}
	host, _, e := net.SplitHostPort(cfg.Addr)
	if e != nil || cfg.Net != "tcp" || host != "127.0.0.1" || !identifier.MatchString(expected) || !strings.HasSuffix(expected, "_test") || cfg.DBName != expected {
		return errors.New("explicit loopback empty *_test MySQL clone required")
	}
	cfg.MultiStatements, cfg.InterpolateParams, cfg.AllowAllFiles = false, false, false
	connector, e := mysql.NewConnector(cfg)
	if e != nil {
		return e
	}
	db := sql.OpenDB(connector)
	defer db.Close()
	db.SetMaxOpenConns(1)
	var name string
	if e = db.QueryRowContext(ctx, "SELECT DATABASE()").Scan(&name); e != nil || name != expected {
		return errors.New("clone database confirmation failed")
	}
	var count int
	if e = db.QueryRowContext(ctx, "SELECT count(*) FROM information_schema.tables WHERE table_schema=DATABASE()").Scan(&count); e != nil || count != 0 {
		return errors.New("clone schema is not empty")
	}
	for _, table := range manifest.Tables {
		if !identifier.MatchString(table.Name) || !strings.HasPrefix(table.DDL, "CREATE TABLE `"+table.Name+"` (") || !strings.Contains(table.DDL, "\n) ENGINE=InnoDB") || strings.Contains(strings.ToUpper(table.DDL), "DATA DIRECTORY") || strings.Contains(strings.ToUpper(table.DDL), "INDEX DIRECTORY") {
			return errors.New("unsupported source CREATE TABLE definition")
		}
	}
	if !apply {
		return nil
	}
	for _, table := range manifest.Tables {
		if _, e = db.ExecContext(ctx, table.DDL); e != nil {
			return e
		}
	}
	return nil
}
