package documents

import (
	"encoding/json"
	"fmt"
	"regexp"
	"strings"
)

type Filter struct {
	Field    string `json:"field"`
	Operator string `json:"operator"`
	Value    any    `json:"value"`
}
type Order struct {
	Field     string `json:"field"`
	Direction string `json:"direction"`
}
type Query struct {
	Collection string   `json:"collection"`
	Group      bool     `json:"group"`
	Filters    []Filter `json:"filters"`
	Order      []Order  `json:"order"`
	Limit      *int     `json:"limit,omitempty"`
	After      *string  `json:"after,omitempty"`
	Fields     []string `json:"fields,omitempty"`
}

var fieldPattern = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_]{0,80}$`)
var reNumericPrefix = regexp.MustCompile(`^[[:space:]]*[+-]?([0-9]+([.][0-9]*)?|[.][0-9]+)([eE][+-]?[0-9]+)?`)
var Groups = map[string]bool{"likedProducts": true, "likedComparisons": true, "savedComparisons": true, "reactions": true}

func expression(field string, projected bool) (string, error) {
	if field == "__name__" {
		return "to_jsonb(document_id)", nil
	}
	if !fieldPattern.MatchString(field) {
		return "", invalid("Invalid field")
	}
	if projected {
		return "(firebase_documents.data->'" + field + "')", nil
	}
	values := []string{}
	for _, kind := range []string{"stringValue", "integerValue", "doubleValue", "booleanValue", "timestampValue"} {
		values = append(values, "payload->'fields'->'"+field+"'->'"+kind+"'")
	}
	return "COALESCE(" + strings.Join(values, ",") + ")", nil
}
func jsonText(expr string) string {
	return "(CASE WHEN " + expr + "='null'::jsonb THEN 'null' ELSE " + expr + " #>> '{}' END)"
}
func mysqlNumeric(expr string) string {
	return "(CASE WHEN " + expr + " IS NULL THEN NULL ELSE COALESCE(substring(" + expr + " FROM '^[[:space:]]*[+-]?(?:[0-9]+(?:[.][0-9]*)?|[.][0-9]+)(?:[eE][+-]?[0-9]+)?'),'0')::numeric END)"
}
func CompileQuery(q Query, count bool) (string, []any, error) {
	parts, e := Path(q.Collection, true)
	if e != nil {
		return "", nil, e
	}
	if len(q.Filters) > 12 || len(q.Order) > 3 || q.Limit != nil && (*q.Limit < 1 || *q.Limit > 10000) {
		return "", nil, invalid("Query limits exceeded")
	}
	args := []any{}
	bind := func(v any) string { args = append(args, v); return fmt.Sprintf("$%d", len(args)) }
	clauses := []string{}
	projected := !q.Group && len(parts) == 1 && Projections[parts[0]] != "" || q.Group && Groups[q.Collection]
	productColumns := !q.Group && q.Collection == "products"
	from := " FROM firebase_documents"
	if productColumns {
		from += " JOIN products product_columns ON product_columns.source_hash=firebase_documents.path_hash"
	}
	if !q.Group && len(parts) == 1 {
		if table := Projections[parts[0]]; table != "" && !productColumns {
			clauses = append(clauses, "EXISTS(SELECT 1 FROM "+table+" normalized WHERE normalized.source_hash=firebase_documents.path_hash)")
		}
	}
	if q.Group {
		if len(parts) != 1 || !Groups[q.Collection] {
			return "", nil, invalid("Unsupported collection group")
		}
		clauses = append(clauses, "owner_uid IS NOT NULL AND split_part(collection_path,'/',3)="+bind(q.Collection))
		table := "user_library_entries"
		if q.Collection == "reactions" {
			table = "user_reactions"
		}
		clauses = append(clauses, "EXISTS(SELECT 1 FROM "+table+" normalized WHERE normalized.source_hash=firebase_documents.path_hash AND normalized.kind="+bind(q.Collection)+")")
	} else {
		clauses = append(clauses, "collection_hash="+bind(Hash(q.Collection)))
	}
	for _, filter := range q.Filters {
		if !q.Group && q.Collection == "products" && (filter.Field == "isActive" || filter.Field == "categorySlug") && (filter.Operator == "in" || filter.Operator == "array-contains") {
			return "", nil, invalid("")
		}
		expr, e := expression(filter.Field, projected)
		if e != nil {
			return "", nil, e
		}
		op := map[string]string{"==": "=", "!=": "<>", ">=": ">=", "<=": "<=", ">": ">", "<": "<"}[filter.Operator]
		value := filter.Value
		if productColumns && (filter.Field == "isActive" || filter.Field == "categorySlug") {
			if op == "" {
				return "", nil, invalid("")
			}
			column := "product_columns.category_slug"
			if filter.Field == "isActive" {
				column = "product_columns.is_active"
			}
			if value == nil {
				switch op {
				case "=":
					clauses = append(clauses, column+" IS NULL")
				case "<>":
					clauses = append(clauses, column+" IS NOT NULL")
				default:
					return "", nil, &Error{500, "Server Error"}
				}
				continue
			}
			if filter.Field == "categorySlug" {
				if text, ok := value.(string); ok {
					clauses = append(clauses, "rtrim("+column+") COLLATE comparacel_mysql_ci "+op+" rtrim("+bind(text)+"::text) COLLATE comparacel_mysql_ci")
					continue
				}
				column = mysqlNumeric(column)
			} else {
				column = "(CASE WHEN " + column + " THEN 1 ELSE 0 END)"
			}
			number := textValue(value)
			if flag, ok := value.(bool); ok {
				number = "0"
				if flag {
					number = "1"
				}
			} else if text, ok := value.(string); ok {
				number = reNumericPrefix.FindString(text)
				if number == "" {
					number = "0"
				}
			}
			clauses = append(clauses, column+" "+op+" "+bind(number)+"::text::numeric")
			continue
		}
		if marker, ok := value.(map[string]any); ok {
			if timestamp, ok := marker[Timestamp]; ok {
				value = timestamp
			}
		}
		if filter.Operator == "array-contains" {
			clauses = append(clauses, expr+" @> "+bind(string(JSON([]any{value})))+"::jsonb")
			continue
		}
		if filter.Operator == "in" {
			values, ok := value.([]any)
			if !ok || len(values) == 0 || len(values) > 30 {
				return "", nil, invalid("Invalid in filter")
			}
			valuesSQL := []string{}
			for _, v := range values {
				valuesSQL = append(valuesSQL, bind(textValue(v)))
			}
			clauses = append(clauses, jsonText(expr)+" COLLATE \"C\" IN ("+strings.Join(valuesSQL, ",")+")")
			continue
		}
		if op == "" {
			return "", nil, invalid("Unsupported operator")
		}
		switch v := value.(type) {
		case nil:
			clauses = append(clauses, "("+expr+" IS NULL OR "+expr+"='null'::jsonb)") // Preserve Laravel's legacy null comparison semantics.
		case json.Number:
			clauses = append(clauses, "CAST("+mysqlNumeric(jsonText(expr))+" AS numeric(30,8)) "+op+" "+bind(string(v))+"::text::numeric")
		case bool:
			clauses = append(clauses, jsonText(expr)+" "+op+" "+bind(fmt.Sprint(v)))
		case string:
			clauses = append(clauses, jsonText(expr)+" COLLATE \"C\" "+op+" "+bind(v)+" COLLATE \"C\"")
		default:
			clauses = append(clauses, expr+" "+op+" "+bind(string(JSON(v)))+"::jsonb")
		}
	}
	if q.After != nil {
		if len(q.Order) != 1 || q.Order[0].Field != "__name__" {
			return "", nil, invalid("Cursor requires document ID order")
		}
		op := ">"
		if q.Order[0].Direction == "desc" {
			op = "<"
		}
		clauses = append(clauses, "document_id COLLATE \"C\" "+op+" "+bind(*q.After)+" COLLATE \"C\"")
	}
	if count {
		return "SELECT count(*)" + from + " WHERE " + strings.Join(clauses, " AND "), args, nil
	}
	orderSQL := []string{}
	for _, order := range q.Order {
		expr, e := expression(order.Field, projected)
		if e != nil {
			return "", nil, e
		}
		direction := order.Direction
		if direction == "" {
			direction = "asc"
		}
		if direction != "asc" && direction != "desc" {
			return "", nil, invalid("Invalid ordering")
		}
		clauses = append(clauses, expr+" IS NOT NULL")
		orderSQL = append(orderSQL, jsonText(expr)+" COLLATE \"C\" "+direction)
	}
	if len(orderSQL) == 0 {
		orderSQL = append(orderSQL, "document_id COLLATE \"C\"")
	}
	sql := "SELECT document_path,payload_raw,version" + from + " WHERE " + strings.Join(clauses, " AND ") + " ORDER BY " + strings.Join(orderSQL, ",")
	if q.Limit != nil {
		sql += " LIMIT " + bind(*q.Limit)
	}
	return sql, args, nil
}
func textValue(v any) string {
	if s, ok := v.(string); ok {
		return s
	}
	return string(JSON(v))
}
