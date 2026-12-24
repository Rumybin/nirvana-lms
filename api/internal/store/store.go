// Package store opens the database, creates the schema and copies workspaces.
package store

import (
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

//go:embed schema.sql
var schema string

//go:embed added.sql
var added string

// Open connects with one round trip per query and no prepared statements, which is what
// Supabase's transaction pooler (port 6543) needs.
func Open(ctx context.Context, url string) (*pgxpool.Pool, error) {
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		return nil, errors.New("the database address is not valid")
	}
	// Addresses copied from a hosting panel carry notes for other tools, and Postgres refuses those.
	for _, note := range []string{"supa", "pgbouncer", "connection_limit"} {
		delete(cfg.ConnConfig.RuntimeParams, note)
	}
	cfg.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeExec
	cfg.ConnConfig.StatementCacheCapacity = 0
	cfg.ConnConfig.DescriptionCacheCapacity = 0
	cfg.MaxConns = 6
	cfg.MaxConnIdleTime = 2 * time.Minute
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, err
	}
	if err := migrate(ctx, pool); err != nil {
		pool.Close()
		return nil, err
	}
	return pool, nil
}

// Lock lets one process at a time prepare the database. Two cold starts may arrive together.
func Lock(ctx context.Context, tx pgx.Tx) error {
	_, err := tx.Exec(ctx, `select pg_advisory_xact_lock(727001)`)
	return err
}

func migrate(ctx context.Context, pool *pgxpool.Pool) error {
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := Lock(ctx, tx); err != nil {
			return err
		}
		for _, step := range []struct{ table, query string }{{"lms.meta", schema}, {"lms.sheets", added}} {
			var ready bool
			if err := tx.QueryRow(ctx, `select to_regclass($1) is not null`, step.table).Scan(&ready); err != nil {
				return err
			}
			if ready {
				continue
			}
			if _, err := tx.Exec(ctx, step.query, pgx.QueryExecModeSimpleProtocol); err != nil {
				return fmt.Errorf("create %s: %w", step.table, err)
			}
		}
		return nil
	})
}

// Insert adds rows that all share the same keys. The keys are column names.
func Insert(ctx context.Context, tx pgx.Tx, table string, rows []map[string]any) error {
	if len(rows) == 0 {
		return nil
	}
	columns := make([]string, 0, len(rows[0]))
	for column := range rows[0] {
		columns = append(columns, column)
	}
	slices.Sort(columns)
	list := strings.Join(columns, ", ")
	body, err := json.Marshal(rows)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, fmt.Sprintf(
		`insert into lms.%s (%s) select %s from jsonb_populate_recordset(null::lms.%s, $1::jsonb)`,
		table, list, list, table), string(body))
	if err != nil {
		return fmt.Errorf("insert %s: %w", table, err)
	}
	return nil
}

// Content tables come in the order their foreign keys allow.
var contentTables = []string{
	"functions", "stages", "skills", "courses", "topics", "lessons", "questions", "cards", "tasks", "peaks",
}

var activityTables = []string{
	"people", "progress", "answers", "reviews", "recall", "checks", "voices", "decisions", "results",
}

var plan struct {
	sync.Mutex
	lists map[string][2]string
}

// copyLists builds the insert and select lists for every table. Ids are remapped in place,
// dates move with the workspace and the rest is copied as it is.
func copyLists(ctx context.Context, tx pgx.Tx) (map[string][2]string, error) {
	plan.Lock()
	defer plan.Unlock()
	if plan.lists != nil {
		return plan.lists, nil
	}
	rows, err := tx.Query(ctx, `
		select c.relname, a.attname, format_type(a.atttypid, null)
		from pg_attribute a
		join pg_class c on c.oid = a.attrelid and c.relkind = 'r'
		join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'lms'
		where a.attnum > 0 and not a.attisdropped
		order by c.relname, a.attnum`)
	if err != nil {
		return nil, err
	}
	lists := map[string][2]string{}
	var table, column, kind string
	_, err = pgx.ForEachRow(rows, []any{&table, &column, &kind}, func() error {
		value := column
		switch {
		case column == "workspace_id":
			value = "$2::uuid"
		case kind == "uuid":
			value = fmt.Sprintf("md5($2::text || %s::text)::uuid", column)
		case kind == "uuid[]":
			value = fmt.Sprintf("array(select md5($2::text || x::text)::uuid from unnest(%s) x)", column)
		case strings.HasPrefix(kind, "timestamp"):
			value = fmt.Sprintf("%s + $3::interval", column)
		case kind == "date":
			value = fmt.Sprintf("(%s + $3::interval)::date", column)
		}
		list := lists[table]
		if list[0] != "" {
			list[0], list[1] = list[0]+", ", list[1]+", "
		}
		lists[table] = [2]string{list[0] + column, list[1] + value}
		return nil
	})
	if err != nil {
		return nil, err
	}
	plan.lists = lists
	return lists, nil
}

// Copy fills workspace `to` with everything in `from`. Without activity it copies only the
// content, which is how a new term starts from the last one.
func Copy(ctx context.Context, tx pgx.Tx, from, to string, activity bool, shift time.Duration) error {
	lists, err := copyLists(ctx, tx)
	if err != nil {
		return err
	}
	tables := contentTables
	if activity {
		tables = slices.Concat(contentTables, activityTables)
	}
	for _, table := range tables {
		list := lists[table]
		query := fmt.Sprintf(`insert into lms.%s (%s) select %s from lms.%s where workspace_id = $1::uuid and $3::interval is not null`,
			table, list[0], list[1], table)
		if _, err := tx.Exec(ctx, query, from, to, fmt.Sprintf("%d seconds", int64(shift.Seconds()))); err != nil {
			return fmt.Errorf("copy %s: %w", table, err)
		}
	}
	return nil
}

// CopiedID is the id a row gets when its workspace is copied.
func CopiedID(ctx context.Context, tx pgx.Tx, workspace, id string) (string, error) {
	var out string
	err := tx.QueryRow(ctx, `select md5($1::text || $2::text)::uuid`, workspace, id).Scan(&out)
	return out, err
}
