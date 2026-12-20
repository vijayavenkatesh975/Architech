-- PostgreSQL baseline. Equivalent to the SQLAlchemy bootstrap on an empty database.
BEGIN;
CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(32) PRIMARY KEY,
    created TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS projects (
    id VARCHAR(32) PRIMARY KEY,
    owner VARCHAR(32) NOT NULL REFERENCES users(id),
    data JSONB NOT NULL,
    revision INTEGER NOT NULL,
    updated TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_projects_owner ON projects(owner);
CREATE TABLE IF NOT EXISTS snapshots (
    project VARCHAR(32) NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    revision INTEGER NOT NULL,
    data JSONB NOT NULL,
    PRIMARY KEY (project, revision)
);
COMMIT;
