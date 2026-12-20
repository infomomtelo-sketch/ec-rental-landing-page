-- Private view-only links for landlord documents (Documents page, "Send a copy").
-- Only a SHA-256 hash of each link's secret is stored. One active link per document; a new link turns the old one off.
CREATE TABLE IF NOT EXISTS document_shares (id INTEGER PRIMARY KEY AUTOINCREMENT, document_id INTEGER NOT NULL, user_id INTEGER NOT NULL, token_hash TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL, revoked_at TEXT, last_viewed_at TEXT, view_count INTEGER NOT NULL DEFAULT 0, FOREIGN KEY (document_id) REFERENCES documents(id));
CREATE UNIQUE INDEX IF NOT EXISTS idx_document_shares_token ON document_shares(token_hash);
CREATE INDEX IF NOT EXISTS idx_document_shares_doc ON document_shares(document_id);
-- Log of "email this copy" sends: shows the landlord who got a copy and caps sending per day.
CREATE TABLE IF NOT EXISTS document_share_emails (id INTEGER PRIMARY KEY AUTOINCREMENT, document_id INTEGER NOT NULL, user_id INTEGER NOT NULL, to_email TEXT NOT NULL, sent_at TEXT NOT NULL, FOREIGN KEY (document_id) REFERENCES documents(id));
CREATE INDEX IF NOT EXISTS idx_document_share_emails_user ON document_share_emails(user_id, sent_at);
