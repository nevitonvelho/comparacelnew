package documents

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf16"
	"unicode/utf8"
)

const Timestamp = "__comparacel_timestamp"

type Error struct {
	Status  int
	Message string
}

func (e *Error) Error() string     { return e.Message }
func invalid(message string) error { return &Error{422, message} }
func Hash(value string) string {
	sum := sha256.Sum256([]byte(value))
	return hex.EncodeToString(sum[:])
}
func DecodeJSON(data []byte, destination any) error {
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.UseNumber()
	if err := decoder.Decode(destination); err != nil {
		return invalid("Invalid JSON")
	}
	var extra any
	if !errors.Is(decoder.Decode(&extra), io.EOF) {
		return invalid("Invalid trailing JSON")
	}
	return nil
}
func JSON(value any) []byte {
	var b bytes.Buffer
	enc := json.NewEncoder(&b)
	enc.SetEscapeHTML(false)
	if e := enc.Encode(value); e != nil {
		panic(e)
	}
	return bytes.TrimSuffix(b.Bytes(), []byte{'\n'})
}
func Path(value string, collection bool) ([]string, error) {
	parts := strings.Split(value, "/")
	parity := 0
	if collection {
		parity = 1
	}
	if len(value) > 1500 || len(parts) > 10 || len(parts)%2 != parity || !utf8.ValidString(value) {
		return nil, invalid("Invalid document path")
	}
	for _, part := range parts {
		if part == "" || part == "." || part == ".." || len(part) > 400 {
			return nil, invalid("Invalid document path")
		}
		for _, r := range part {
			if r < 32 || r == 127 {
				return nil, invalid("Invalid document path")
			}
		}
	}
	return parts, nil
}
func DecodeFields(payload string, fields []string, wire bool) (map[string]any, error) {
	var root map[string]json.RawMessage
	if e := DecodeJSON([]byte(payload), &root); e != nil {
		return nil, e
	}
	raw := map[string]json.RawMessage{}
	if v, ok := root["fields"]; ok {
		// PHP encodes an empty associative fields array as []; legacy exports
		// use this representation even for mapValue. Nonempty arrays are invalid.
		if bytes.Equal(bytes.TrimSpace(v), []byte("[]")) {
			raw = map[string]json.RawMessage{}
		} else if e := DecodeJSON(v, &raw); e != nil {
			return nil, e
		}
	}
	result := map[string]any{}
	allowed := map[string]bool{}
	for _, field := range fields {
		allowed[field] = true
	}
	for name, value := range raw {
		if fields != nil && !allowed[name] {
			continue
		}
		v, e := decodeValue(value, wire)
		if e != nil {
			return nil, e
		}
		result[name] = v
	}
	return result, nil
}
func decodeValue(raw json.RawMessage, wire bool) (any, error) {
	var value map[string]json.RawMessage
	if e := DecodeJSON(raw, &value); e != nil {
		return nil, e
	}
	if _, ok := value["nullValue"]; ok {
		return nil, nil
	}
	for _, key := range []string{"timestampValue", "integerValue", "mapValue", "arrayValue", "booleanValue", "doubleValue", "stringValue", "bytesValue", "referenceValue", "geoPointValue"} {
		data, ok := value[key]
		if !ok {
			continue
		}
		switch key {
		case "integerValue":
			var text string
			if e := json.Unmarshal(data, &text); e != nil {
				return nil, invalid("Invalid integerValue")
			}
			if _, e := strconv.ParseInt(text, 10, 64); e != nil {
				return nil, invalid("Integer out of range")
			}
			return json.Number(text), nil
		case "timestampValue":
			var text string
			if e := json.Unmarshal(data, &text); e != nil {
				return nil, e
			}
			if wire {
				return map[string]any{Timestamp: text}, nil
			}
			return text, nil
		case "doubleValue":
			var result any
			if e := DecodeJSON(data, &result); e != nil {
				return nil, e
			}
			if number, ok := result.(json.Number); ok {
				return json.Number(phpNumber(number)), nil
			}
			return result, nil
		case "mapValue":
			return DecodeFields(string(data), nil, wire)
		case "arrayValue":
			var array struct {
				Values []json.RawMessage `json:"values"`
			}
			if e := json.Unmarshal(data, &array); e != nil {
				return nil, e
			}
			result := make([]any, 0, len(array.Values))
			for _, entry := range array.Values {
				v, e := decodeValue(entry, wire)
				if e != nil {
					return nil, e
				}
				result = append(result, v)
			}
			return result, nil
		default:
			var result any
			if e := DecodeJSON(data, &result); e != nil {
				return nil, e
			}
			return result, nil
		}
	}
	return nil, errors.New("unknown typed value; refusing data loss")
}
func encodeValue(value any) (map[string]any, error) {
	switch v := value.(type) {
	case nil:
		return map[string]any{"nullValue": nil}, nil
	case bool:
		return map[string]any{"booleanValue": v}, nil
	case string:
		return map[string]any{"stringValue": v}, nil
	case json.Number:
		if !strings.ContainsAny(string(v), ".eE") {
			if _, e := strconv.ParseInt(string(v), 10, 64); e != nil {
				return nil, invalid("Integer out of range")
			}
			return map[string]any{"integerValue": string(v)}, nil
		}
		parsed, e := strconv.ParseFloat(string(v), 64)
		if e != nil {
			return nil, invalid("Invalid numeric value")
		}
		return map[string]any{"doubleValue": parsed}, nil
	case []any:
		values := make([]any, 0, len(v))
		for _, entry := range v {
			encoded, e := encodeValue(entry)
			if e != nil {
				return nil, e
			}
			values = append(values, encoded)
		}
		return map[string]any{"arrayValue": map[string]any{"values": values}}, nil
	case map[string]any:
		// Commit preserves nested stdClass values. Empty typed map fields are
		// encoded as [] by PHP, but wire decoding restores an empty object.
		if len(v) == 0 {
			return map[string]any{"mapValue": map[string]any{"fields": []any{}}}, nil
		}
		if marker, ok := v[Timestamp]; ok && len(v) == 1 {
			text, ok := marker.(string)
			if !ok {
				return nil, invalid("Invalid timestamp")
			}
			if _, e := time.Parse(time.RFC3339Nano, text); e != nil {
				return nil, invalid("Invalid timestamp")
			}
			return map[string]any{"timestampValue": text}, nil
		}
		fields := map[string]any{}
		for key, entry := range v {
			encoded, e := encodeValue(entry)
			if e != nil {
				return nil, e
			}
			fields[key] = encoded
		}
		return map[string]any{"mapValue": map[string]any{"fields": fields}}, nil
	default:
		return nil, invalid(fmt.Sprintf("Unsupported value type %T", value))
	}
}

// StoredJSON reproduces MySQL binary JSON's object order and separators so
// newly written documents keep the legacy SHA256 version contract. Imported
// documents always retain their original raw bytes instead.
func StoredJSON(value any) []byte { return compatibilityJSON(value, true) }
func PHPJSON(value any) []byte    { return compatibilityJSON(value, false) }
func compatibilityJSON(value any, stored bool) []byte {
	var out bytes.Buffer
	var write func(any)
	write = func(v any) {
		switch item := v.(type) {
		case map[string]any:
			keys := make([]string, 0, len(item))
			for key := range item {
				keys = append(keys, key)
			}
			sort.Slice(keys, func(i, j int) bool {
				if len(keys[i]) != len(keys[j]) {
					return len(keys[i]) < len(keys[j])
				}
				return keys[i] < keys[j]
			})
			out.WriteByte('{')
			for i, key := range keys {
				if i > 0 {
					if stored {
						out.WriteString(", ")
					} else {
						out.WriteByte(',')
					}
				}
				out.Write(JSON(key))
				if stored {
					out.WriteString(": ")
				} else {
					out.WriteByte(':')
				}
				write(item[key])
			}
			out.WriteByte('}')
		case []any:
			out.WriteByte('[')
			for i, entry := range item {
				if i > 0 {
					if stored {
						out.WriteString(", ")
					} else {
						out.WriteByte(',')
					}
				}
				write(entry)
			}
			out.WriteByte(']')
		case float64:
			if stored {
				out.WriteString(mysqlFloat(item))
			} else {
				out.WriteString(phpFloat(item))
			}
		case json.Number:
			php := phpNumber(item)
			if stored && strings.ContainsAny(php, ".eE") {
				value, _ := strconv.ParseFloat(php, 64)
				out.WriteString(mysqlFloat(value))
			} else {
				if php == "-0" && stored {
					php = "0"
				}
				out.WriteString(php)
			}
		default:
			out.Write(JSON(v))
		}
	}
	write(value)
	return out.Bytes()
}

func phpNumber(number json.Number) string {
	if !strings.ContainsAny(string(number), ".eE") {
		if n, e := strconv.ParseInt(string(number), 10, 64); e == nil {
			return strconv.FormatInt(n, 10)
		}
	}
	value, e := strconv.ParseFloat(string(number), 64)
	if e != nil {
		return string(number)
	}
	return phpFloat(value)
}
func phpFloat(value float64) string {
	if value == 0 {
		if math.Signbit(value) {
			return "-0"
		}
		return "0"
	}
	scientific := strconv.FormatFloat(value, 'e', -1, 64)
	parts := strings.SplitN(scientific, "e", 2)
	exponent, _ := strconv.Atoi(parts[1])
	if exponent >= -4 && exponent < 17 {
		return strconv.FormatFloat(value, 'f', -1, 64)
	}
	mantissa := parts[0]
	if !strings.Contains(mantissa, ".") {
		mantissa += ".0"
	}
	sign := ""
	if exponent >= 0 {
		sign = "+"
	}
	return mantissa + "e" + sign + strconv.Itoa(exponent)
}
func mysqlFloat(value float64) string {
	php := phpFloat(value)
	if !strings.ContainsAny(php, ".eE") {
		if value == 0 {
			return "0"
		}
		return php
	}
	scientific := strconv.FormatFloat(value, 'e', -1, 64)
	parts := strings.SplitN(scientific, "e", 2)
	exponent, _ := strconv.Atoi(parts[1])
	digits := len(strings.ReplaceAll(strings.TrimPrefix(parts[0], "-"), ".", ""))
	decimalPoint := exponent + 1
	if decimalPoint >= -14 && (decimalPoint <= 15 || digits > decimalPoint) {
		fixed := strconv.FormatFloat(value, 'f', -1, 64)
		if !strings.Contains(fixed, ".") {
			fixed += ".0"
		}
		return fixed
	}
	return parts[0] + "e" + strconv.Itoa(exponent)
}

// PHP json_encode defaults escape slashes and non-ASCII. Query-version payloads
// contain only arrays and strings, so this reproduces the existing digest bytes.
func QueryVersion(documents []Document) string {
	pairs := make([][2]string, 0, len(documents))
	for _, d := range documents {
		pairs = append(pairs, [2]string{d.Path, *d.Version})
	}
	source := string(JSON(pairs))
	var out strings.Builder
	for _, r := range source {
		switch {
		case r == '/':
			out.WriteString(`\/`)
		case r > 127:
			for _, unit := range utf16.Encode([]rune{r}) {
				fmt.Fprintf(&out, `\u%04x`, unit)
			}
		default:
			out.WriteRune(r)
		}
	}
	return Hash(out.String())
}
