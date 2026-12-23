// Package localdb runs a real Postgres on this computer for development and tests, without Docker.
package localdb

import (
	"fmt"
	"io"
	"net"
	"os"
	"path/filepath"

	embedded "github.com/fergusstrange/embedded-postgres"
)

// Start runs Postgres with its data in dir, or in a temporary folder when dir is empty.
func Start(dir string, port uint32) (url string, stop func() error, err error) {
	temporary := dir == ""
	if temporary {
		if dir, err = os.MkdirTemp("", "nirvana-db-"); err != nil {
			return "", nil, err
		}
	}
	if port == 0 {
		if port, err = freePort(); err != nil {
			return "", nil, err
		}
	}
	db := embedded.NewDatabase(embedded.DefaultConfig().
		Version(embedded.V17).
		Port(port).
		DataPath(filepath.Join(dir, "data")).
		RuntimePath(filepath.Join(dir, "run")).
		Logger(io.Discard))
	if err := db.Start(); err != nil {
		return "", nil, fmt.Errorf("start postgres: %w", err)
	}
	stop = func() error {
		err := db.Stop()
		if temporary {
			os.RemoveAll(dir)
		}
		return err
	}
	return fmt.Sprintf("postgres://postgres:postgres@localhost:%d/postgres?sslmode=disable", port), stop, nil
}

func freePort() (uint32, error) {
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return 0, err
	}
	defer l.Close()
	return uint32(l.Addr().(*net.TCPAddr).Port), nil
}
