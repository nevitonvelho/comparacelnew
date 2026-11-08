package jscompat

import (
	"strings"
	"unicode"
)

// Trim follows ECMAScript whitespace, including BOM but excluding NEL.
func Trim(text string) string {
	return strings.TrimFunc(text, func(r rune) bool {
		return r >= '\t' && r <= '\r' || r == '\ufeff' || r == '\u2028' || r == '\u2029' || unicode.Is(unicode.Zs, r)
	})
}
