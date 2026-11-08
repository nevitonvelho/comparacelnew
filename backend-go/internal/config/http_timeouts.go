package config

import "time"

// The administrative proxy allows 220-second operations. The actual network
// server budget follows the per-route deadline set by the HTTP middleware;
// graceful shutdown must also allow those requests to finish.
func (c Config) HTTPWriteTimeout() time.Duration {
	timeout := c.OperationTimeout + 5*time.Second
	if c.AdminEnabled && timeout < 225*time.Second {
		return 225 * time.Second
	}
	return timeout
}
func (c Config) ShutdownTimeout() time.Duration {
	if c.AdminEnabled {
		timeout := c.HTTPWriteTimeout() + 20*time.Second
		if timeout < 250*time.Second {
			return 250 * time.Second
		}
		return timeout
	}
	return 20 * time.Second
}
