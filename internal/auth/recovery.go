package auth

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
)

func GenerateRecoveryCode() (string, error) {
	b := make([]byte, 10)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}

func RecoveryCodeHMAC(key []byte, code string) []byte {
	return hmacSHA256(key, []byte(code))
}

func VerifyRecoveryCodeHMAC(key []byte, code string, expected []byte) bool {
	h := hmac.New(sha256.New, key)
	h.Write([]byte(code))
	return hmac.Equal(h.Sum(nil), expected)
}

