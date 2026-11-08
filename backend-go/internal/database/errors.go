package database

import (
	"errors"
	"github.com/jackc/pgx/v5"
)

func isNoRows(e error) bool { return errors.Is(e, pgx.ErrNoRows) }
