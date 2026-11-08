package httpapi

import (
	"comparacel/backend/internal/documents"
	"io"
	"net/http"
)

func readBody(r *http.Request) ([]byte, error) {
	data, e := io.ReadAll(r.Body)
	if e != nil {
		if _, ok := e.(*http.MaxBytesError); ok {
			return nil, &documents.Error{Status: 413, Message: "Content Too Large"}
		}
		return nil, &documents.Error{Status: 400, Message: "Invalid body"}
	}
	return data, nil
}
