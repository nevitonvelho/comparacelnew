package identity

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha1"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"strings"
)

// CookieCipher implements the installed Laravel AES-256-CBC string envelope.
// Key rotation accepts previous keys for reads; all writes use the current key.
type CookieCipher struct{ keys [][]byte }

func NewCookieCipher(keys ...string) (*CookieCipher, error) {
	c := &CookieCipher{}
	for _, key := range keys {
		if key == "" {
			continue
		}
		raw := []byte(key)
		if strings.HasPrefix(key, "base64:") {
			var e error
			raw, e = base64.StdEncoding.DecodeString(strings.TrimPrefix(key, "base64:"))
			if e != nil {
				return nil, errors.New("invalid Laravel cookie key")
			}
		}
		if len(raw) != 32 {
			return nil, errors.New("Laravel AES-256-CBC requires 32 byte key")
		}
		c.keys = append(c.keys, raw)
	}
	if len(c.keys) == 0 {
		return nil, errors.New("Laravel cookie key required")
	}
	return c, nil
}
func prefix(name string, key []byte) string {
	mac := hmac.New(sha1.New, key)
	mac.Write([]byte(name + "v2"))
	return hex.EncodeToString(mac.Sum(nil)) + "|"
}

type envelope struct {
	IV    string `json:"iv"`
	Value string `json:"value"`
	MAC   string `json:"mac"`
	Tag   string `json:"tag"`
}

func (c *CookieCipher) Encrypt(name, value string) (string, error) {
	return c.EncryptRaw(prefix(name, c.keys[0]) + value)
}
func (c *CookieCipher) EncryptRaw(value string) (string, error) {
	key := c.keys[0]
	plain := []byte(value)
	pad := aes.BlockSize - len(plain)%aes.BlockSize
	for i := 0; i < pad; i++ {
		plain = append(plain, byte(pad))
	}
	iv := make([]byte, aes.BlockSize)
	if _, e := rand.Read(iv); e != nil {
		return "", e
	}
	block, e := aes.NewCipher(key)
	if e != nil {
		return "", e
	}
	ciphertext := make([]byte, len(plain))
	cipher.NewCBCEncrypter(block, iv).CryptBlocks(ciphertext, plain)
	out := envelope{IV: base64.StdEncoding.EncodeToString(iv), Value: base64.StdEncoding.EncodeToString(ciphertext)}
	mac := hmac.New(sha256.New, key)
	mac.Write([]byte(out.IV + out.Value))
	out.MAC = hex.EncodeToString(mac.Sum(nil))
	raw, e := json.Marshal(out)
	return base64.StdEncoding.EncodeToString(raw), e
}
func (c *CookieCipher) Decrypt(name, value string) (string, error) {
	if len(value) > 16000 {
		return "", errors.New("invalid encrypted cookie")
	}
	plain, e := c.DecryptRaw(value)
	if e != nil {
		return "", e
	}
	for _, key := range c.keys {
		p := prefix(name, key)
		if strings.HasPrefix(plain, p) {
			return strings.TrimPrefix(plain, p), nil
		}
	}
	return "", errors.New("invalid encrypted cookie prefix")
}
func (c *CookieCipher) DecryptRaw(value string) (string, error) {
	invalid := errors.New("invalid encrypted cookie")
	if len(value) > 16*1024*1024 {
		return "", invalid
	}
	raw, e := base64.StdEncoding.DecodeString(value)
	if e != nil {
		return "", invalid
	}
	var env envelope
	if json.Unmarshal(raw, &env) != nil || env.Tag != "" {
		return "", invalid
	}
	iv, e := base64.StdEncoding.DecodeString(env.IV)
	if e != nil || len(iv) != aes.BlockSize {
		return "", invalid
	}
	encrypted, e := base64.StdEncoding.DecodeString(env.Value)
	if e != nil || len(encrypted) == 0 || len(encrypted)%aes.BlockSize != 0 {
		return "", invalid
	}
	provided, e := hex.DecodeString(env.MAC)
	if e != nil {
		return "", invalid
	}
	for _, key := range c.keys {
		mac := hmac.New(sha256.New, key)
		mac.Write([]byte(env.IV + env.Value))
		if !hmac.Equal(provided, mac.Sum(nil)) {
			continue
		}
		block, _ := aes.NewCipher(key)
		plain := make([]byte, len(encrypted))
		cipher.NewCBCDecrypter(block, iv).CryptBlocks(plain, encrypted)
		pad := int(plain[len(plain)-1])
		if pad < 1 || pad > aes.BlockSize || pad > len(plain) {
			return "", invalid
		}
		for _, b := range plain[len(plain)-pad:] {
			if b != byte(pad) {
				return "", invalid
			}
		}
		return string(plain[:len(plain)-pad]), nil
	}
	return "", invalid
}
