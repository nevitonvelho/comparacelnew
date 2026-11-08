package config

import (
	"testing"
	"time"
)

func TestAdministrativeTimeoutBudget(t *testing.T) {
	ordinary := Config{OperationTimeout: 15 * time.Second}
	if ordinary.HTTPWriteTimeout() != 20*time.Second || ordinary.ShutdownTimeout() != 20*time.Second {
		t.Fatal("ordinary API budget changed")
	}
	ordinary.AdminEnabled = true
	if ordinary.HTTPWriteTimeout() <= 220*time.Second || ordinary.ShutdownTimeout() <= ordinary.HTTPWriteTimeout() {
		t.Fatal("admin response or graceful drain can be cut short")
	}
	ordinary.OperationTimeout = 5 * time.Minute
	if ordinary.HTTPWriteTimeout() != 5*time.Minute+5*time.Second {
		t.Fatal("larger explicit timeout reduced")
	}
}
