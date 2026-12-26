CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL, display_name TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','camera')), password_hash TEXT, auth_id TEXT, blocked BIGINT NOT NULL DEFAULT 0, created_at BIGINT NOT NULL);
CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires_at BIGINT NOT NULL);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE TABLE attempts (key TEXT PRIMARY KEY, attempts BIGINT NOT NULL, expires_at BIGINT NOT NULL);
CREATE TABLE uploads (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), request_id TEXT NOT NULL, event TEXT NOT NULL, event_date TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', filename TEXT NOT NULL, mime TEXT NOT NULL, size BIGINT NOT NULL CHECK(size>0), modified BIGINT NOT NULL, fingerprint TEXT NOT NULL, sha256 TEXT NOT NULL, object_key TEXT UNIQUE NOT NULL, upload_id TEXT, status TEXT NOT NULL CHECK(status IN ('creating','pending','completing','completed','deleting','deleted','cancelled')), created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL, completed_at BIGINT, expires_at BIGINT, received_at BIGINT, UNIQUE(user_id,request_id));
CREATE INDEX uploads_status ON uploads(status,expires_at,updated_at);
CREATE INDEX uploads_user ON uploads(user_id,created_at);
CREATE TABLE parts (upload_id TEXT NOT NULL REFERENCES uploads(id), part_number BIGINT NOT NULL, etag TEXT NOT NULL, size BIGINT NOT NULL, PRIMARY KEY(upload_id,part_number));
CREATE TABLE activity (id BIGSERIAL PRIMARY KEY, user_id TEXT, action TEXT NOT NULL, upload_id TEXT, detail TEXT NOT NULL, created_at BIGINT NOT NULL);
CREATE TABLE usage (month TEXT PRIMARY KEY, writes BIGINT NOT NULL DEFAULT 0, reads BIGINT NOT NULL DEFAULT 0);

-- Do not expose these tables to browser clients; server-only Hyperdrive access.
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE users FROM anon, authenticated;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE sessions FROM anon, authenticated;
ALTER TABLE attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE attempts FROM anon, authenticated;
ALTER TABLE uploads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE uploads FROM anon, authenticated;
ALTER TABLE parts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE parts FROM anon, authenticated;
ALTER TABLE activity ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE activity FROM anon, authenticated;
ALTER TABLE usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE usage FROM anon, authenticated;
