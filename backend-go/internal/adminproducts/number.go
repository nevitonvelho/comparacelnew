package adminproducts

import (
	"math"
	"math/big"
	"strings"
)

// Intl pt-BR uses decimal half-expand rounding, at most twelve fraction digits.
// Rounding the shortest decimal avoids binary-float and half-even discrepancies.
func portugueseNumber(n float64) string {
	value, ok := new(big.Rat).SetString(numberString(math.Abs(n)))
	if !ok {
		return ""
	}
	value.Mul(value, new(big.Rat).SetInt64(1000000000000))
	whole, remainder := new(big.Int), new(big.Int)
	whole.QuoRem(value.Num(), value.Denom(), remainder)
	if new(big.Int).Mul(remainder, big.NewInt(2)).Cmp(value.Denom()) >= 0 {
		whole.Add(whole, big.NewInt(1))
	}
	digits := whole.String()
	if len(digits) < 13 {
		digits = strings.Repeat("0", 13-len(digits)) + digits
	}
	integer, fraction := digits[:len(digits)-12], strings.TrimRight(digits[len(digits)-12:], "0")
	grouped := ""
	for len(integer) > 3 {
		grouped = "." + integer[len(integer)-3:] + grouped
		integer = integer[:len(integer)-3]
	}
	grouped = integer + grouped
	if fraction != "" {
		grouped += "," + fraction
	}
	if math.Signbit(n) {
		grouped = "-" + grouped
	}
	return grouped
}
