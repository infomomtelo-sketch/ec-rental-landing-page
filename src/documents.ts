/**
 * Landlord documents: leases, notices, invoices, receipts and printable applications.
 * The dashboard fills a template (public/js/doc-templates.js) and the filled-in fields are saved
 * here as JSON; the same script renders them for preview, printing and the tenant portal.
 * A landlord can share a document with one tenancy, and that tenant then sees it in their portal.
 * A landlord can also send a copy to anyone: a private, view-only, expiring link (/d/<secret>) that they text, email or copy.
 * Only a SHA-256 hash of each link's secret is stored, so a database leak does not expose working links.
 */

import { lockReason, publicSigningSummary } from "./esign";

export interface DocumentsEnv { DB: D1Database; }
interface DocUser { id: number; name: string; company: string; email: string; role: string; }
type SendEmail = (to: string, subject: string, html: string, text: string, replyTo?: string) => Promise<boolean>;

export const DOC_TYPES = ["lease", "notice_pay_or_quit", "invoice", "receipt", "application", "notice_of_entry"];
const DOC_LABELS: Record<string, string> = { lease: "Rental agreement", notice_pay_or_quit: "3-day notice to pay rent or quit", invoice: "Rent invoice", receipt: "Rent receipt", application: "Rental application", notice_of_entry: "Notice of entry" };
const MAX_DATA_BYTES = 60_000;
const SHARE_DAYS = 30;
const EMAILS_PER_DAY = 30;
const EMAILS_PER_10_MIN = 5;
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const EMAIL_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/;
/** Notices where California requires a specific way of serving the tenant; a copy by email or text is not that. */
const SERVICE_RULE_TYPES = ["notice_pay_or_quit", "notice_of_entry"];

function json(data: unknown, status = 200): Response { return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } }); }
function str(v: unknown, max = 200): string { return v === undefined || v === null ? "" : String(v).trim().slice(0, max); }
function jsonPrivate(data: unknown, status = 200): Response { return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" } }); }
function newToken(): string { const b = crypto.getRandomValues(new Uint8Array(32)); let t = ""; for (const x of b) t += String.fromCharCode(x); return btoa(t).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
async function sha256Hex(v: string): Promise<string> { return [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)))].map((b) => b.toString(16).padStart(2, "0")).join(""); }
function longDay(iso: string): string { return new Date(iso).toLocaleDateString("en-US", { timeZone: "America/Los_Angeles", month: "long", day: "numeric", year: "numeric" }); }
function esc(s: string): string { return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!); }

/** Keeps only string fields and item rows, so stored data is plain and bounded. */
function cleanData(v: unknown): Record<string, unknown> | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const out: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(v as Record<string, unknown>).slice(0, 120)) {
    if (!/^[a-z0-9_]{1,40}$/.test(k)) continue;
    if (Array.isArray(val)) out[k] = val.slice(0, 20).map((row) => row && typeof row === "object" ? { desc: str((row as Record<string, unknown>).desc, 200), amount: str((row as Record<string, unknown>).amount, 20) } : { desc: "", amount: "" });
    else if (typeof val === "boolean") out[k] = val;
    else out[k] = str(val, 4000);
  }
  return JSON.stringify(out).length > MAX_DATA_BYTES ? null : out;
}

async function ownsProperty(env: DocumentsEnv, userId: number, propertyId: unknown): Promise<number | null> {
  if (propertyId === null || propertyId === undefined || propertyId === "") return null;
  const id = Number(propertyId);
  if (!Number.isInteger(id)) return -1;
  const row = await env.DB.prepare("SELECT id FROM properties WHERE id = ? AND user_id = ?").bind(id, userId).first();
  return row ? id : -1;
}

const LIST_SQL = "SELECT d.id, d.doc_type, d.title, d.property_id, d.tenancy_id, d.shared_at, d.created_at, d.updated_at, p.address AS property_address, t.email AS shared_with, s.status AS sign_status FROM documents d LEFT JOIN properties p ON d.property_id = p.id LEFT JOIN tenancies t ON d.tenancy_id = t.id LEFT JOIN document_signing s ON s.document_id = d.id";

/** Landlord routes under /api/documents. */
export async function handleDocumentRoutes(request: Request, env: DocumentsEnv, url: URL, user: DocUser, sendEmail: SendEmail): Promise<Response | null> {
  const path = url.pathname;
  if (!path.startsWith("/api/documents")) return null;

  if (path === "/api/documents" && request.method === "GET") {
    const rows = await env.DB.prepare(LIST_SQL + " WHERE d.user_id = ? ORDER BY d.updated_at DESC LIMIT 300").bind(user.id).all();
    return json(rows.results);
  }

  if (path === "/api/documents" && request.method === "POST") {
    const body = await request.json() as Record<string, unknown>;
    const type = str(body.doc_type, 40);
    if (!DOC_TYPES.includes(type)) return json({ error: "Choose a document type." }, 400);
    const data = cleanData(body.data);
    if (!data) return json({ error: "This document is too large to save." }, 400);
    const prop = await ownsProperty(env, user.id, body.property_id);
    if (prop === -1) return json({ error: "Property not found" }, 404);
    const now = new Date().toISOString();
    const res = await env.DB.prepare("INSERT INTO documents (user_id, property_id, doc_type, title, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(user.id, prop, type, str(body.title, 150) || DOC_LABELS[type], JSON.stringify(data), now, now).run();
    return json({ success: true, id: res.meta.last_row_id });
  }

  const one = path.match(/^\/api\/documents\/(\d+)$/);
  if (one) {
    const id = parseInt(one[1]);
    if (request.method === "GET") {
      const doc = await env.DB.prepare(LIST_SQL.replace("SELECT d.id,", "SELECT d.data, d.id,") + " WHERE d.id = ? AND d.user_id = ?").bind(id, user.id).first<Record<string, unknown>>();
      if (!doc) return json({ error: "Not found" }, 404);
      return json({ ...doc, data: JSON.parse(String(doc.data || "{}")) });
    }
    if (request.method === "PUT" || request.method === "DELETE") {
      const locked = await lockReason(env, id);
      if (locked) return json({ error: locked }, 409);
    }
    if (request.method === "PUT") {
      const body = await request.json() as Record<string, unknown>;
      const data = cleanData(body.data);
      if (!data) return json({ error: "This document is too large to save." }, 400);
      const prop = await ownsProperty(env, user.id, body.property_id);
      if (prop === -1) return json({ error: "Property not found" }, 404);
      // Moving a document to another property un-shares it, so it can't land with the wrong tenant.
      const res = await env.DB.prepare("UPDATE documents SET title = ?, data = ?, tenancy_id = CASE WHEN property_id IS ? THEN tenancy_id ELSE NULL END, shared_at = CASE WHEN property_id IS ? THEN shared_at ELSE NULL END, property_id = ?, updated_at = ? WHERE id = ? AND user_id = ?")
        .bind(str(body.title, 150) || "Untitled document", JSON.stringify(data), prop, prop, prop, new Date().toISOString(), id, user.id).run();
      if (!res.meta.changes) return json({ error: "Not found" }, 404);
      return json({ success: true, id });
    }
    if (request.method === "DELETE") {
      const owned = await env.DB.prepare("SELECT id FROM documents WHERE id = ? AND user_id = ?").bind(id, user.id).first();
      if (!owned) return json({ error: "Not found" }, 404);
      // Private links and the email log point at the document, so they go with it.
      await env.DB.batch([env.DB.prepare("DELETE FROM document_shares WHERE document_id = ?").bind(id), env.DB.prepare("DELETE FROM document_share_emails WHERE document_id = ?").bind(id), env.DB.prepare("DELETE FROM documents WHERE id = ? AND user_id = ?").bind(id, user.id)]);
      return json({ success: true });
    }
  }

  const share = path.match(/^\/api\/documents\/(\d+)\/share$/);
  if (share && request.method === "POST") {
    const id = parseInt(share[1]);
    const body = await request.json() as { tenancy_id?: unknown };
    const doc = await env.DB.prepare("SELECT id, title, property_id FROM documents WHERE id = ? AND user_id = ?").bind(id, user.id).first<{ id: number; title: string; property_id: number | null }>();
    if (!doc) return json({ error: "Not found" }, 404);
    const locked = await lockReason(env, id);
    if (locked) return json({ error: locked }, 409);
    if (body.tenancy_id === null || body.tenancy_id === "" || body.tenancy_id === undefined) {
      await env.DB.prepare("UPDATE documents SET tenancy_id = NULL, shared_at = NULL WHERE id = ?").bind(id).run();
      return json({ success: true, shared: false });
    }
    const t = await env.DB.prepare("SELECT t.id, t.email, t.status, t.property_id, p.address FROM tenancies t JOIN properties p ON t.property_id = p.id WHERE t.id = ? AND t.landlord_user_id = ? AND t.status != 'ended'").bind(Number(body.tenancy_id), user.id).first<{ id: number; email: string; status: string; property_id: number; address: string }>();
    if (!t) return json({ error: "That tenant isn't connected to your account." }, 404);
    if (doc.property_id !== null && doc.property_id !== t.property_id) return json({ error: "That tenant lives at a different property than this document." }, 400);
    await env.DB.prepare("UPDATE documents SET tenancy_id = ?, shared_at = ? WHERE id = ?").bind(t.id, new Date().toISOString(), id).run();
    const from = user.company || user.name;
    const link = url.origin + "/tenant";
    const emailed = await sendEmail(t.email, from + " shared a document with you",
      "<p>" + esc(from) + " shared <strong>" + esc(doc.title) + "</strong> for " + esc(t.address) + ".</p><p><a href=\"" + link + "\">Open your tenant portal</a> to view or print it." + (t.status === "invited" ? " Use the invite link from your landlord to set up your account first." : "") + "</p>",
      from + " shared \"" + doc.title + "\" for " + t.address + ".\n\nView or print it in your tenant portal: " + link + (t.status === "invited" ? "\nUse the invite link from your landlord to set up your account first." : "")).catch(() => false);
    return json({ success: true, shared: true, emailed, tenant_ready: t.status === "active" });
  }

  // Private view-only link: GET says whether one is active, POST makes a fresh one (turning off the old one), DELETE turns it off.
  const linkRoute = path.match(/^\/api\/documents\/(\d+)\/link$/);
  if (linkRoute) {
    const id = parseInt(linkRoute[1]);
    const doc = await env.DB.prepare("SELECT id FROM documents WHERE id = ? AND user_id = ?").bind(id, user.id).first();
    if (!doc) return json({ error: "Not found" }, 404);
    const now = new Date().toISOString();
    if (request.method === "GET") {
      const s = await env.DB.prepare("SELECT created_at, expires_at, last_viewed_at, view_count FROM document_shares WHERE document_id = ? AND revoked_at IS NULL AND expires_at > ? ORDER BY id DESC LIMIT 1").bind(id, now).first<Record<string, unknown>>();
      const sent = await env.DB.prepare("SELECT to_email, sent_at FROM document_share_emails WHERE document_id = ? AND user_id = ? ORDER BY id DESC LIMIT 5").bind(id, user.id).all();
      return json({ active: !!s, ...(s || {}), emails: sent.results });
    }
    if (request.method === "POST") {
      const token = newToken();
      const expires = new Date(Date.now() + SHARE_DAYS * 86_400_000).toISOString();
      await env.DB.batch([
        env.DB.prepare("UPDATE document_shares SET revoked_at = ? WHERE document_id = ? AND revoked_at IS NULL").bind(now, id),
        env.DB.prepare("INSERT INTO document_shares (document_id, user_id, token_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?)").bind(id, user.id, await sha256Hex(token), now, expires),
      ]);
      return json({ success: true, token, url: url.origin + "/d/" + token, expires_at: expires });
    }
    if (request.method === "DELETE") {
      await env.DB.prepare("UPDATE document_shares SET revoked_at = ? WHERE document_id = ? AND revoked_at IS NULL").bind(now, id).run();
      return json({ success: true });
    }
  }

  // Email a copy (the private link) to any address. The caller passes the link's secret, so the same link goes by text, email and copy.
  const mailRoute = path.match(/^\/api\/documents\/(\d+)\/email$/);
  if (mailRoute && request.method === "POST") {
    const id = parseInt(mailRoute[1]);
    const body = await request.json().catch(() => ({})) as { to?: unknown; token?: unknown; note?: unknown };
    const to = str(body.to, 200).toLowerCase();
    if (!EMAIL_RE.test(to)) return json({ error: "Enter a valid email address." }, 400);
    const token = str(body.token, 60);
    if (!TOKEN_RE.test(token)) return json({ error: "Get a new link and try again." }, 400);
    const doc = await env.DB.prepare("SELECT d.id, d.doc_type, d.title, p.address FROM documents d LEFT JOIN properties p ON d.property_id = p.id WHERE d.id = ? AND d.user_id = ?").bind(id, user.id).first<{ id: number; doc_type: string; title: string; address: string | null }>();
    if (!doc) return json({ error: "Not found" }, 404);
    const now = new Date().toISOString();
    const share = await env.DB.prepare("SELECT expires_at FROM document_shares WHERE document_id = ? AND user_id = ? AND token_hash = ? AND revoked_at IS NULL AND expires_at > ?").bind(id, user.id, await sha256Hex(token), now).first<{ expires_at: string }>();
    if (!share) return json({ error: "That link was turned off or has expired. Get a new link and try again." }, 400);
    const day = await env.DB.prepare("SELECT COUNT(*) AS n FROM document_share_emails WHERE user_id = ? AND sent_at > ?").bind(user.id, new Date(Date.now() - 86_400_000).toISOString()).first<{ n: number }>();
    const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM document_share_emails WHERE user_id = ? AND sent_at > ?").bind(user.id, new Date(Date.now() - 600_000).toISOString()).first<{ n: number }>();
    if ((day?.n || 0) >= EMAILS_PER_DAY || (recent?.n || 0) >= EMAILS_PER_10_MIN) return json({ error: "You've sent a lot of copies in a short time. Please wait a few minutes, or use Copy link." }, 429);
    const from = (user.company || user.name).replace(/[\r\n]+/g, " ");
    const place = doc.address ? " for " + doc.address : "";
    const note = str(body.note, 300);
    const link = url.origin + "/d/" + token;
    const until = longDay(share.expires_at);
    const caution = SERVICE_RULE_TYPES.includes(doc.doc_type) ? "This email is a courtesy copy. It is not the official delivery of this notice." : "";
    const html = "<p>" + esc(from) + " sent you a copy of <strong>" + esc(doc.title) + "</strong>" + esc(place) + ".</p>" +
      (note ? "<p style=\"border-left:3px solid #1a5632;padding-left:10px;color:#333\">" + esc(note).replace(/\n/g, "<br>") + "</p>" : "") +
      "<p><a href=\"" + link + "\" style=\"display:inline-block;background:#1a5632;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600\">Open the document</a></p>" +
      "<p style=\"color:#555;font-size:12px\">This private link opens a view-only copy that you can print or save as a PDF. It stops working on " + esc(until) + ". Anyone with the link can open it, so only forward it to people you trust." + (caution ? " " + esc(caution) : "") + "</p>" +
      "<p style=\"color:#555;font-size:12px\">Sent through EC Rental PM for " + esc(from) + ". Reply to this email to reach them.</p>";
    const text = from + " sent you a copy of \"" + doc.title + "\"" + place + ".\n\n" + (note ? note + "\n\n" : "") + "Open it here: " + link + "\n\nThis private link opens a view-only copy you can print or save as a PDF. It stops working on " + until + ". Anyone with the link can open it, so only forward it to people you trust." + (caution ? "\n" + caution : "") + "\n\nSent through EC Rental PM for " + from + ". Reply to this email to reach them.";
    const ok = await sendEmail(to, (from + " sent you \"" + doc.title + "\"").replace(/[\r\n]+/g, " ").slice(0, 200), html, text, user.email).catch(() => false);
    if (!ok) return json({ error: "We couldn't send that email. Try again, or use Copy link." }, 502);
    await env.DB.prepare("INSERT INTO document_share_emails (document_id, user_id, to_email, sent_at) VALUES (?, ?, ?, ?)").bind(id, user.id, to, now).run();
    return json({ success: true, to });
  }

  return json({ error: "Not found" }, 404);
}

/**
 * Public route (no sign-in): GET /api/shared/<secret> returns one document for a private link.
 * A wrong, expired or turned-off link all get the same answer, so a guesser learns nothing.
 */
export async function handlePublicSharedDocument(request: Request, env: DocumentsEnv, url: URL, allow?: () => Promise<boolean>): Promise<Response | null> {
  const m = url.pathname.match(/^\/api\/shared\/([^/]+)$/);
  if (!m || request.method !== "GET") return null;
  if (allow && !(await allow())) return jsonPrivate({ error: "Too many requests. Please wait a minute and try again." }, 429);
  const gone = () => jsonPrivate({ error: "This link isn't available. It may have expired or been turned off. Ask the sender for a new one." }, 404);
  if (!TOKEN_RE.test(m[1])) return gone();
  const now = new Date().toISOString();
  const row = await env.DB.prepare("SELECT s.id, s.document_id, s.expires_at, d.doc_type, d.title, d.data, u.name, u.company FROM document_shares s JOIN documents d ON d.id = s.document_id JOIN users u ON u.id = d.user_id WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ?").bind(await sha256Hex(m[1]), now).first<{ id: number; document_id: number; expires_at: string; doc_type: string; title: string; data: string; name: string; company: string }>();
  if (!row) return gone();
  await env.DB.prepare("UPDATE document_shares SET view_count = view_count + 1, last_viewed_at = ? WHERE id = ?").bind(now, row.id).run();
  return jsonPrivate({ title: row.title, doc_type: row.doc_type, data: JSON.parse(row.data || "{}"), from: row.company || row.name, expires_at: row.expires_at, signing: await publicSigningSummary(env, row.document_id) });
}

/** Tenant portal routes: documents a landlord shared with this tenant's active tenancies, plus ones they signed. */
export async function handleTenantDocumentRoutes(request: Request, env: DocumentsEnv, url: URL, user: DocUser): Promise<Response | null> {
  const path = url.pathname;
  if (!path.startsWith("/api/tenant/documents") || request.method !== "GET") return null;
  if (user.role !== "tenant") return json({ error: "This is for tenant accounts." }, 403);
  const base = "FROM documents d JOIN tenancies t ON d.tenancy_id = t.id LEFT JOIN document_signing s ON s.document_id = d.id WHERE t.tenant_user_id = ? AND (t.status = 'active' OR s.status = 'completed')";
  if (path === "/api/tenant/documents") {
    const rows = await env.DB.prepare("SELECT d.id, d.doc_type, d.title, d.shared_at, t.id AS tenancy_id, s.status AS sign_status " + base + " ORDER BY d.shared_at DESC LIMIT 100").bind(user.id).all();
    return json(rows.results);
  }
  const one = path.match(/^\/api\/tenant\/documents\/(\d+)$/);
  if (one) {
    const doc = await env.DB.prepare("SELECT d.id, d.doc_type, d.title, d.data, d.shared_at, s.status AS sign_status " + base + " AND d.id = ?").bind(user.id, parseInt(one[1])).first<Record<string, unknown>>();
    if (!doc) return json({ error: "Not found" }, 404);
    return json({ ...doc, data: JSON.parse(String(doc.data || "{}")) });
  }
  return json({ error: "Not found" }, 404);
}
