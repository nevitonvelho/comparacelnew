package matching

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"os/exec"
	"time"

	"comparacel/backend/internal/config"
	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/productidentity"
)

type Python struct {
	Options config.CatalogMatching
	slots   chan struct{}
}

func NewPython(options config.CatalogMatching) *Python {
	return &Python{Options: options, slots: make(chan struct{}, max(1, min(8, options.PythonConcurrency)))}
}

type boundedOutput struct{ bytes.Buffer }

func (b *boundedOutput) Write(value []byte) (int, error) {
	if b.Len()+len(value) > 100000 {
		return 0, errors.New("matching output exceeds limit")
	}
	return b.Buffer.Write(value)
}
func (p *Python) Offer(ctx context.Context, expected, actual productidentity.Identity, visual map[string]any) (map[string]any, error) {
	input := documents.JSON(map[string]any{"action": "offer", "expected": expected, "actual": actual, "baseline": productidentity.Compare(expected, actual), "visual": visual, "title_threshold": p.Options.TitleThreshold, "visual_threshold": p.Options.VisualThreshold})
	if len(input) > 128000 {
		return nil, errors.New("matching input exceeds limit")
	}
	ctx, cancel := context.WithTimeout(ctx, 1500*time.Millisecond)
	defer cancel()
	select {
	case p.slots <- struct{}{}:
		defer func() { <-p.slots }()
	case <-ctx.Done():
		return nil, ctx.Err()
	}
	command := exec.CommandContext(ctx, p.Options.PythonBinary, p.Options.PythonScript)
	command.WaitDelay = 100 * time.Millisecond
	command.Stdin = bytes.NewReader(input)
	command.Stderr = io.Discard
	out := &boundedOutput{}
	command.Stdout = out
	if e := command.Run(); e != nil {
		return nil, errors.New("matching helper unavailable")
	}
	var result map[string]any
	if e := documents.DecodeJSON(out.Bytes(), &result); e != nil {
		return nil, e
	}
	score, ok := result["score"].(json.Number)
	if !ok {
		return nil, errors.New("invalid matching helper result")
	}
	number, e := score.Int64()
	_, proof := result["proof"].(bool)
	_, reasons := result["reasons"].([]any)
	_, conflicts := result["conflicts"].([]any)
	_, unknown := result["unknown"].([]any)
	if e != nil || number < 0 || number > 100 || !proof || !reasons || !conflicts || !unknown {
		return nil, errors.New("invalid matching helper result")
	}
	// The legacy bridge decodes the Python response through PHP JSON first.
	if e = documents.DecodeJSON(documents.PHPJSON(result), &result); e != nil {
		return nil, e
	}
	return result, nil
}
