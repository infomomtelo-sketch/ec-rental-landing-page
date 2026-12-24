/**
 * Inspections (v2): move-in, move-out, routine and annual inspections built room by room from photos.
 * Each photo is saved privately in R2 and read by Claude (Haiku), which pre-fills a condition rating
 * and notes that the inspector can correct. Finishing writes a short summary; a move-out can be compared
 * with the property's move-in to draft which changes look like wear and tear and which look like damage.
 * Repairs can be turned into maintenance requests. Inspection photos are never served publicly.
 */
import { aiText, clean, MODEL } from "./ai-assist";
import { textRun } from "./ai-text";
import { fetchWithTimeout } from "./outbound";
import { handleInspectionAuditRoutes, assertFinalizable } from "./inspection-audit-routes";

interface PhotoEnv { DB: D1Database; ANTHROPIC_API_KEY?: string; ANTHROPIC_BASE_URL?: string; PHOTO_DAILY_CENTS?: string; }
interface InspectionEnv extends PhotoEnv { AI: Ai; PHOTOS?: R2Bucket; }
interface InspectionRow { id: number; property_id: number; inspector_name: string; inspection_date: string; overall_condition: string; summary: string; status: string; created_at: string; property_address: string; organization_id?: number | null; }
interface ItemRow { id: number; inspection_id: number; room_area: string; r2_key: string; condition: string; notes: string; repair_needed: number; repair_item: string; maintenance_id: number | null; created_at: string; }
interface DetailsRow { inspection_id: number; type: string; compare_to: number | null; comparison: string; }
interface ReportRow { inspection_id: number; report_text: string; status: string; signed_at: string; signed_by: string; }

/** Loads the inspection's written report draft, if one was generated. */
async function loadReport(env: InspectionEnv, inspectionId: number): Promise<ReportRow | null> {
  return env.DB.prepare("SELECT * FROM inspection_reports WHERE inspection_id = ?").bind(inspectionId).first<ReportRow>();
}

const PHOTO_MODEL = "claude-haiku-5-5";
/** Haiku 5.5 list price, in cents per token ($0.10 in and $0.50 out per million). */
const PHOTO_IN_CENTS = 0.10 * 100 / 1e6, PHOTO_OUT_CENTS = 0.50 * 100 / 1e6;
const WHISPER_MODEL = "@cf/openai/whisper";
const MAX_VOICE_BYTES = 2 * 1024 * 1024;
export const INSPECTION_TYPES = ["move_in", "move_out", "routine", "annual"];
export const CONDITIONS = ["good", "fair", "poor", "damaged"];
const PHOTO_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const MAX_ITEMS = 150;
const SHOT_ALLOWLIST = ["wall_a", "wall_b", "wall_c", "wall_d", "floor", "wide_a", "wide_b", "counters_closeup", "under_sink_closeup", "appliances_closeup", "fixtures_closeup"];

function json(data: unknown, status = 200): Response { return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } }); }
function str(v: unknown, max = 500): string { return v === undefined || v === null ? "" : String(v).trim().slice(0, max); }
export function typeLabel(t: string): string { return ({ move_in: "move-in", move_out: "move-out", routine: "routine", annual: "annual" } as Record<string, string>)[t] || "routine"; }

/** Pulls the first JSON object or array out of a model reply ("Sure! {...}"). */
function parseJson<T>(text: string, open: "{" | "["): T | null {
  const close = open === "{" ? "}" : "]";
  const start = text.indexOf(open), end = text.lastIndexOf(close);
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(text.slice(start, end + 1)) as T; } catch { return null; }
}

async function ownedInspection(env: InspectionEnv, userId: number, id: number): Promise<InspectionRow | null> {
  return env.DB.prepare("SELECT i.*, p.address AS property_address FROM inspections i JOIN properties p ON i.property_id = p.id WHERE i.id = ? AND p.user_id = ?").bind(id, userId).first<InspectionRow>();
}

function base64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Sends one photo to Claude. Returns "" when there is no key, today's photo budget is used up, or the call fails.
 *  Photo spend is counted apart from chat (hub_spend day "photo-<date>", PHOTO_DAILY_CENTS, default 500 = $5),
 *  so free Tello Inspect uploads can't use up the chat budget or run up an open-ended bill. */
async function askClaude(env: PhotoEnv, prompt: string, bytes: ArrayBuffer): Promise<string> {
  if (!env.ANTHROPIC_API_KEY) return "";
  const day = "photo-" + new Date().toISOString().slice(0, 10);
  const cap = Number(env.PHOTO_DAILY_CENTS || 500);
  const spent = await env.DB.prepare("SELECT usd_cents FROM hub_spend WHERE day = ?").bind(day).first<{ usd_cents: number }>().catch(() => null);
  if ((spent?.usd_cents ?? 0) >= cap) { console.error("[inspection-photo] daily photo budget reached"); return ""; }
  const u8 = new Uint8Array(bytes);
  const media = u8[0] === 0x89 ? "image/png" : u8[0] === 0x52 ? "image/webp" : "image/jpeg";
  const res = await fetchWithTimeout((env.ANTHROPIC_BASE_URL || "https://api.anthropic.com") + "/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: PHOTO_MODEL, max_tokens: 400, thinking: { type: "disabled" }, messages: [{ role: "user", content: [
      { type: "image", source: { type: "base64", media_type: media, data: base64(u8) } },
      { type: "text", text: prompt },
    ] }] }),
  });
  if (!res.ok) { console.error("[inspection-photo]", res.status, (await res.text()).slice(0, 300)); return ""; }
  const data = await res.json() as { stop_reason?: string; content?: { type: string; text?: string }[]; usage?: { input_tokens?: number; output_tokens?: number } };
  const input = data.usage?.input_tokens ?? 0, output = data.usage?.output_tokens ?? 0;
  await env.DB.prepare("INSERT INTO hub_spend (day, input_tokens, output_tokens, searches, usd_cents) VALUES (?, ?, ?, 0, ?) ON CONFLICT(day) DO UPDATE SET input_tokens = input_tokens + excluded.input_tokens, output_tokens = output_tokens + excluded.output_tokens, usd_cents = usd_cents + excluded.usd_cents")
    .bind(day, input, output, input * PHOTO_IN_CENTS + output * PHOTO_OUT_CENTS).run().catch((err) => console.error("[inspection-photo spend]", err));
  if (data.stop_reason === "refusal") return "";
  return (data.content || []).filter((b) => b.type === "text").map((b) => b.text || "").join("").trim();
}

/** Reads one photo with Claude. Never throws: a failed read leaves the fields for the inspector. */
export async function readPhoto(env: PhotoEnv, room: string, type: string, bytes: ArrayBuffer): Promise<{ condition: string; notes: string; repair_needed: number; repair_item: string }> {
  const prompt = [
    `This photo is from the ${room} during a ${typeLabel(type)} inspection of a rental home.`,
    "Describe only what is visible, objectively, like a home inspector writing a condition report: walls, floors, ceiling, fixtures, appliances, windows, doors. Note specific marks, stains, holes, cracks, leaks, missing or broken parts and their location. Don't guess at causes or things you can't see, and don't describe people.",
    'Return only JSON: {"condition":"good|fair|poor|damaged","notes":"1 to 3 short sentences","repair_needed":true|false,"repair_item":"a few words naming the repair, or empty"}',
    "good = clean and working; fair = normal wear; poor = worn out or dirty enough to need attention; damaged = broken, holes, leaks or other damage.",
  ].join("\n");
  try {
    const text = await askClaude(env, prompt, bytes);
    const p = parseJson<{ condition?: unknown; notes?: unknown; repair_needed?: unknown; repair_item?: unknown }>(text, "{");
    if (!p) return { condition: "", notes: clean(text).slice(0, 600), repair_needed: 0, repair_item: "" };
    const condition = CONDITIONS.includes(str(p.condition).toLowerCase()) ? str(p.condition).toLowerCase() : "";
    const repair = p.repair_needed === true || p.repair_needed === "true" || condition === "damaged";
    return { condition, notes: str(p.notes, 600), repair_needed: repair ? 1 : 0, repair_item: repair ? str(p.repair_item, 120) : "" };
  } catch (err) {
    console.error("[inspection-photo]", err);
    return { condition: "", notes: "", repair_needed: 0, repair_item: "" };
  }
}

/** A photo the vision model could not read has no rating and no flag. Never report such a set as fine. */
export function unreadCount(items: { condition: string; notes: string; repair_needed: number }[]): number {
  return items.filter((i) => !i.condition && !i.notes && !i.repair_needed).length;
}

export function overallFrom(items: { condition: string; repair_needed: number }[]): string {
  if (!items.some((i) => i.condition || i.repair_needed)) return "Not rated";
  const repairs = items.filter((i) => i.repair_needed).length;
  if (items.some((i) => i.condition === "damaged") || repairs > 2) return "Needs Attention";
  if (repairs > 0 || items.some((i) => i.condition === "poor")) return "Fair";
  return "Good";
}

function roomLines(items: ItemRow[]): string {
  const rooms = new Map<string, string[]>();
  for (const i of items) {
    const line = `${i.condition || "not rated"}${i.notes ? ": " + i.notes : ""}${i.repair_needed ? " (repair: " + (i.repair_item || "yes") + ")" : ""}`;
    rooms.set(i.room_area, [...(rooms.get(i.room_area) || []), line]);
  }
  return Array.from(rooms, ([room, lines]) => `${room}:\n${lines.map((l) => "  - " + l).join("\n")}`).join("\n");
}

export async function handleInspectionRoutes(request: Request, env: InspectionEnv, url: URL, user: { id: number }): Promise<Response | null> {
  const path = url.pathname;
  if (!path.startsWith("/api/inspections")) return null;
  const auditRes = await handleInspectionAuditRoutes(request, env, url, user);
  if (auditRes) return auditRes;
  const now = new Date().toISOString();

  if (path === "/api/inspections" && request.method === "GET") {
    const rows = await env.DB.prepare("SELECT i.*, p.address AS property_address, d.type, (SELECT COUNT(*) FROM inspection_items t WHERE t.inspection_id = i.id) AS item_count FROM inspections i JOIN properties p ON i.property_id = p.id LEFT JOIN inspection_details d ON d.inspection_id = i.id WHERE p.user_id = ? ORDER BY i.inspection_date DESC, i.id DESC").bind(user.id).all();
    return json(rows.results);
  }

  if (path === "/api/inspections" && request.method === "POST") {
    const b = await request.json() as Record<string, unknown>;
    const propertyId = Number(b.property_id);
    if (!(await env.DB.prepare("SELECT id FROM properties WHERE id = ? AND user_id = ?").bind(propertyId, user.id).first())) return json({ error: "Choose one of your properties." }, 400);
    const metaCols: string[] = [];
    const metaBinds: unknown[] = [];
    if (b.square_footage !== undefined && Number.isFinite(Number(b.square_footage))) { metaCols.push("square_footage = ?"); metaBinds.push(Math.max(0, Math.floor(Number(b.square_footage)))); }
    if (b.bedrooms !== undefined && Number.isFinite(Number(b.bedrooms))) { metaCols.push("bedrooms = ?"); metaBinds.push(Math.max(0, Math.floor(Number(b.bedrooms)))); }
    if (b.bathrooms !== undefined && Number.isFinite(Number(b.bathrooms))) { metaCols.push("bathrooms = ?"); metaBinds.push(Math.max(0, Math.floor(Number(b.bathrooms)))); }
    if (b.property_type !== undefined && str(b.property_type, 40)) { metaCols.push("property_type = ?"); metaBinds.push(str(b.property_type, 40)); }
    if (metaCols.length) await env.DB.prepare(`UPDATE properties SET ${metaCols.join(", ")} WHERE id = ? AND user_id = ?`).bind(...metaBinds, propertyId, user.id).run();
    const selectedRooms = Array.isArray(b.selected_rooms) ? b.selected_rooms.map((r) => str(r, 60)).filter(Boolean).slice(0, 30) : [];
    const type = INSPECTION_TYPES.includes(str(b.type)) ? str(b.type) : "routine";
    const date = /^\d{4}-\d{2}-\d{2}$/.test(str(b.inspection_date)) ? str(b.inspection_date) : now.slice(0, 10);
    let compareTo: number | null = null;
    if (type === "move_out" && b.compare_to) {
      const c = await env.DB.prepare("SELECT i.id FROM inspections i JOIN properties p ON i.property_id = p.id JOIN inspection_details d ON d.inspection_id = i.id WHERE i.id = ? AND i.property_id = ? AND p.user_id = ? AND d.type = 'move_in' AND i.status = 'completed'").bind(Number(b.compare_to), propertyId, user.id).first<{ id: number }>();
      if (!c) return json({ error: "The move-in inspection to compare with must be a completed move-in for the same property." }, 400);
      compareTo = c.id;
    }
    // Snapshot (migration 0002): the property metadata in effect at create time (the
    // save-back above has already applied any start-form edits to properties, so reading
    // the property row back gives the exact values this inspection was started with),
    // the baseline id, and the partner organization when the caller named one of their
    // own organizations. An organization id that isn't the user's is ignored, never stored.
    let organizationId: number | null = null;
    if (b.organization_id !== undefined && Number.isFinite(Number(b.organization_id))) {
      const org = await env.DB.prepare("SELECT id FROM organizations WHERE id = ? AND owner_user_id = ?").bind(Math.floor(Number(b.organization_id)), user.id).first<{ id: number }>();
      if (org) organizationId = org.id;
    }
    const snap = await env.DB.prepare("SELECT square_footage, bedrooms, bathrooms, property_type FROM properties WHERE id = ?").bind(propertyId).first<{ square_footage: number | null; bedrooms: number | null; bathrooms: number | null; property_type: string | null }>();
    const r = await env.DB.prepare("INSERT INTO inspections (property_id, inspector_name, inspection_date, overall_condition, summary, status, created_at, selected_rooms, organization_id, property_sqft, bedrooms, bathrooms, property_type, baseline_inspection_id) VALUES (?, ?, ?, '', '', 'in_progress', ?, ?, ?, ?, ?, ?, ?, ?)").bind(propertyId, str(b.inspector_name, 100), date, now, JSON.stringify(selectedRooms), organizationId, snap?.square_footage ?? null, snap?.bedrooms ?? null, snap?.bathrooms ?? null, snap?.property_type ?? null, compareTo).run();
    const id = r.meta.last_row_id;
    await env.DB.prepare("INSERT INTO inspection_details (inspection_id, type, compare_to, comparison) VALUES (?, ?, ?, '')").bind(id, type, compareTo).run();
    return json({ success: true, id });
  }

  const one = path.match(/^\/api\/inspections\/(\d+)(\/.*)?$/);
  if (!one) return json({ error: "Not found" }, 404);
  const insp = await ownedInspection(env, user.id, parseInt(one[1]));
  if (!insp) return json({ error: "Not found" }, 404);
  const rest = one[2] || "";
  const details = await env.DB.prepare("SELECT * FROM inspection_details WHERE inspection_id = ?").bind(insp.id).first<DetailsRow>();
  const type = details?.type || "routine";
  const items = async () => (await env.DB.prepare("SELECT i.*, COALESCE(s.shot, '') AS shot FROM inspection_items i LEFT JOIN inspection_item_shots s ON s.item_id = i.id WHERE i.inspection_id = ? ORDER BY i.room_area, i.id").bind(insp.id).all<ItemRow & { shot: string }>()).results;

  if (rest === "" && request.method === "GET") {
    const legacy = await env.DB.prepare("SELECT id, room_area, ai_condition, ai_recommendation, ai_repair_needed FROM inspection_photos WHERE inspection_id = ? ORDER BY id").bind(insp.id).all();
    let comparison: unknown = [];
    try { comparison = details?.comparison ? JSON.parse(details.comparison) : []; } catch { comparison = []; }
    const compareInfo = details?.compare_to ? await env.DB.prepare("SELECT id, inspection_date FROM inspections WHERE id = ?").bind(details.compare_to).first() : null;
    const report = await loadReport(env, insp.id);
    // Partner branding for the printable report view (public/inspection-report.html):
    // public brand fields only, present when the inspection belongs to an organization.
    const organization = insp.organization_id ? await env.DB.prepare("SELECT slug, brand_name, brand_logo_url, primary_color, support_email FROM organizations WHERE id = ?").bind(insp.organization_id).first() : null;
    return json({ inspection: { ...insp, type, compare_to: details?.compare_to ?? null }, compare_inspection: compareInfo, items: await items(), comparison, photos: legacy.results, report: report ? { text: report.report_text, status: report.status, signed_at: report.signed_at, signed_by: report.signed_by } : null, organization });
  }

  if (rest === "" && request.method === "DELETE") {
    const all = await items();
    if (env.PHOTOS && all.length) await env.PHOTOS.delete(all.map((i) => i.r2_key));
    await env.DB.batch([
      env.DB.prepare("DELETE FROM inspection_item_shots WHERE item_id IN (SELECT id FROM inspection_items WHERE inspection_id = ?)").bind(insp.id),
      env.DB.prepare("DELETE FROM inspection_items WHERE inspection_id = ?").bind(insp.id),
      env.DB.prepare("DELETE FROM inspection_details WHERE inspection_id = ?").bind(insp.id),
      env.DB.prepare("DELETE FROM inspection_photos WHERE inspection_id = ?").bind(insp.id),
      env.DB.prepare("UPDATE inspection_details SET compare_to = NULL WHERE compare_to = ?").bind(insp.id),
      env.DB.prepare("DELETE FROM inspections WHERE id = ?").bind(insp.id),
    ]);
    return json({ success: true });
  }

  // Add one photo to a room: saved to R2, then read by the AI.
  if (rest === "/items" && request.method === "POST") {
    if (!env.PHOTOS) return json({ error: "Photo storage isn't set up yet." }, 503);
    const room = str(url.searchParams.get("room"), 60);
    if (!room) return json({ error: "Pick the room first." }, 400);
    const shotParam = str(url.searchParams.get("shot"), 40);
    const shot = SHOT_ALLOWLIST.includes(shotParam) ? shotParam : "";
    const contentType = (request.headers.get("Content-Type") || "").split(";")[0].trim();
    const ext = PHOTO_TYPES[contentType];
    if (!ext) return json({ error: "Photos must be JPEG, PNG or WebP." }, 400);
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_PHOTO_BYTES) return json({ error: "Each photo must be under 5 MB." }, 400);
    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM inspection_items WHERE inspection_id = ?").bind(insp.id).first<{ n: number }>();
    if (count && count.n >= MAX_ITEMS) return json({ error: `An inspection can have up to ${MAX_ITEMS} photos.` }, 400);
    const key = `inspections/${insp.id}/${crypto.randomUUID()}.${ext}`;
    await env.PHOTOS.put(key, bytes, { httpMetadata: { contentType } });
    const ai = await readPhoto(env, room, type, bytes);
    const r = await env.DB.prepare("INSERT INTO inspection_items (inspection_id, room_area, r2_key, condition, notes, repair_needed, repair_item, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(insp.id, room, key, ai.condition, ai.notes, ai.repair_needed, ai.repair_item, now).run();
    await env.DB.prepare("INSERT INTO inspection_item_shots (item_id, shot) VALUES (?, ?)").bind(r.meta.last_row_id, shot).run();
    if (insp.status === "completed") await env.DB.prepare("UPDATE inspections SET status = 'in_progress' WHERE id = ?").bind(insp.id).run();
    return json({ success: true, item: { id: r.meta.last_row_id, inspection_id: insp.id, room_area: room, shot, condition: ai.condition, notes: ai.notes, repair_needed: ai.repair_needed, repair_item: ai.repair_item, maintenance_id: null }, ai_read: !!(ai.condition || ai.notes) });
  }

  // Voice note on one photo: transcribe it and append it to the item's notes, so the inspector can
  // talk through what they see instead of typing it. A failed transcription returns an error and
  // the inspector types instead; nothing is saved half-done.
  const voice = rest.match(/^\/items\/(\d+)\/voice$/);
  if (voice && request.method === "POST") {
    const row = await env.DB.prepare("SELECT * FROM inspection_items WHERE id = ? AND inspection_id = ?").bind(parseInt(voice[1]), insp.id).first<ItemRow>();
    if (!row) return json({ error: "Not found" }, 404);
    const contentType = (request.headers.get("Content-Type") || "").split(";")[0].trim();
    if (!contentType.startsWith("audio/")) return json({ error: "Send an audio recording." }, 400);
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_VOICE_BYTES) return json({ error: "A voice note must be under 2 MB (about two minutes)." }, 400);
    let transcript = "";
    try {
      const out: any = await env.AI.run(WHISPER_MODEL as Parameters<Ai["run"]>[0], { audio: Array.from(new Uint8Array(bytes)) } as never);
      transcript = String(out?.text || "").trim();
    } catch (err) { console.error("[inspection-voice]", err); return json({ error: "The voice note couldn't be transcribed. Please type the note instead." }, 502); }
    if (!transcript) return json({ error: "Nothing was heard in that recording. Please try again." }, 502);
    const notes = ((row.notes ? row.notes.replace(/\s+$/, "") + "\n" : "") + "Voice note: " + transcript).slice(0, 2000);
    await env.DB.prepare("UPDATE inspection_items SET notes = ? WHERE id = ?").bind(notes, row.id).run();
    return json({ success: true, transcript: transcript.slice(0, 1000), notes });
  }

  const item = rest.match(/^\/items\/(\d+)(\/image|\/maintenance)?$/);
  if (item) {
    const row = await env.DB.prepare("SELECT * FROM inspection_items WHERE id = ? AND inspection_id = ?").bind(parseInt(item[1]), insp.id).first<ItemRow>();
    if (!row) return json({ error: "Not found" }, 404);

    if (item[2] === "/image" && request.method === "GET") {
      const obj = env.PHOTOS ? await env.PHOTOS.get(row.r2_key) : null;
      if (!obj) return new Response("Not found", { status: 404 });
      return new Response(obj.body, { headers: { "Content-Type": obj.httpMetadata?.contentType || "image/jpeg", "Cache-Control": "private, max-age=3600" } });
    }

    if (item[2] === "/maintenance" && request.method === "POST") {
      if (row.maintenance_id) return json({ error: "A maintenance request was already created for this item." }, 400);
      const description = `${row.room_area}: ${row.repair_item || "repair needed"}${row.notes ? ". " + row.notes : ""} (found in the ${typeLabel(type)} inspection on ${insp.inspection_date})`.slice(0, 1000);
      const priority = row.condition === "damaged" ? "high" : "normal";
      const r = await env.DB.prepare("INSERT INTO maintenance_requests (property_id, tenant_name, description, priority, status, created_at) VALUES (?, '', ?, ?, 'open', ?)").bind(insp.property_id, description, priority, now).run();
      await env.DB.prepare("UPDATE inspection_items SET maintenance_id = ? WHERE id = ?").bind(r.meta.last_row_id, row.id).run();
      return json({ success: true, maintenance_id: r.meta.last_row_id });
    }

    if (!item[2] && request.method === "PUT") {
      const b = await request.json() as Record<string, unknown>;
      const condition = b.condition === undefined ? row.condition : CONDITIONS.includes(str(b.condition)) || str(b.condition) === "" ? str(b.condition) : null;
      if (condition === null) return json({ error: "Condition must be good, fair, poor or damaged." }, 400);
      const repair = b.repair_needed === undefined ? row.repair_needed : (b.repair_needed === true || b.repair_needed === 1 || b.repair_needed === "true" ? 1 : 0);
      await env.DB.prepare("UPDATE inspection_items SET room_area = ?, condition = ?, notes = ?, repair_needed = ?, repair_item = ? WHERE id = ?").bind(
        b.room_area === undefined ? row.room_area : str(b.room_area, 60) || row.room_area, condition,
        b.notes === undefined ? row.notes : str(b.notes, 1000), repair,
        b.repair_item === undefined ? row.repair_item : str(b.repair_item, 120), row.id).run();
      if (b.shot !== undefined) {
        const s = SHOT_ALLOWLIST.includes(str(b.shot, 40)) ? str(b.shot, 40) : "";
        await env.DB.prepare("INSERT INTO inspection_item_shots (item_id, shot) VALUES (?, ?) ON CONFLICT(item_id) DO UPDATE SET shot = excluded.shot").bind(row.id, s).run();
      }
      return json({ success: true });
    }

    if (!item[2] && request.method === "DELETE") {
      if (env.PHOTOS) await env.PHOTOS.delete(row.r2_key);
      await env.DB.prepare("DELETE FROM inspection_item_shots WHERE item_id = ?").bind(row.id).run();
      await env.DB.prepare("DELETE FROM inspection_items WHERE id = ?").bind(row.id).run();
      return json({ success: true });
    }
  }

  // Finish: overall condition, AI summary and (for a move-out) the comparison with the move-in.
  if (rest === "/finish" && request.method === "POST") {
    const all = await items();
    if (!all.length) return json({ error: "Add at least one photo first." }, 400);
    const overall = overallFrom(all);
    const repairs = all.filter((i) => i.repair_needed).length;
    let summary = `Inspected ${new Set(all.map((i) => i.room_area)).size} areas with ${all.length} photos. ${repairs} item${repairs === 1 ? "" : "s"} need repair. Overall: ${overall}.`;
    const unread = unreadCount(all);
    if (unread === all.length) summary = `The AI could not read ${all.length === 1 ? "the photo" : `any of the ${all.length} photos`}, so this inspection is not rated. Review the photos yourself.`;
    if (unread < all.length) try {
      const out = await textRun(env, { messages: [
        { role: "system", content: "You write short, factual rental inspection summaries for a property manager in California. Don't describe people." },
        { role: "user", content: `Summarize this ${typeLabel(type)} inspection of ${insp.property_address} in 2 to 4 plain sentences: overall condition, the main problems by room, and what to fix first. Use only these notes:\n${roomLines(all)}` },
      ], max_tokens: 300 } as never);
      const text = clean(aiText(out));
      if (text) summary = text.slice(0, 1500);
    } catch (err) { console.error("[inspection-summary]", err); }
    if (unread && unread < all.length) summary += `\n\nNote: the AI could not read ${unread} of ${all.length} photos. Review those yourself.`;

    let comparison: unknown[] = [];
    if (type === "move_out" && details?.compare_to && !unread) {
      const before = (await env.DB.prepare("SELECT * FROM inspection_items WHERE inspection_id = ? ORDER BY room_area, id").bind(details.compare_to).all<ItemRow>()).results;
      const legacyBefore = before.length ? [] : (await env.DB.prepare("SELECT room_area, ai_condition, ai_recommendation FROM inspection_photos WHERE inspection_id = ?").bind(details.compare_to).all<{ room_area: string; ai_condition: string; ai_recommendation: string }>()).results;
      const beforeText = before.length ? roomLines(before) : legacyBefore.map((p) => `${p.room_area}:\n  - ${p.ai_condition} ${p.ai_recommendation}`).join("\n");
      try {
        const out = await textRun(env, { messages: [
          { role: "system", content: "You help a California landlord compare move-in and move-out inspection notes. Be careful and neutral; this is a draft the landlord will review, not a legal decision." },
          { role: "user", content: [
            "MOVE-IN notes:", beforeText || "(none)", "", "MOVE-OUT notes:", roomLines(all), "",
            "List each change between move-in and move-out, room by room. Skip rooms with no meaningful change. For each, judge whether it looks like normal wear and tear (for example light scuffs, faded paint, minor carpet wear from normal use) or possible tenant damage beyond normal wear (for example holes, burns, broken fixtures, large stains), or unclear when the notes don't say enough.",
            'Return only a JSON array: [{"room":"","change":"what changed, one sentence","assessment":"wear and tear|possible damage|unclear","note":"short reason"}]. Return [] if nothing changed.',
          ].join("\n") },
        ], max_tokens: 900 } as never);
        const parsed = parseJson<Record<string, unknown>[]>(aiText(out), "[");
        if (parsed) comparison = parsed.filter((c) => c && str(c.room) && str(c.change)).slice(0, 40).map((c) => ({
          room: str(c.room, 60), change: str(c.change, 400),
          assessment: ["wear and tear", "possible damage", "unclear"].includes(str(c.assessment).toLowerCase()) ? str(c.assessment).toLowerCase() : "unclear",
          note: str(c.note, 300),
        }));
      } catch (err) { console.error("[inspection-compare]", err); }
    }
    await env.DB.batch([
      env.DB.prepare("UPDATE inspections SET overall_condition = ?, summary = ?, status = 'completed' WHERE id = ?").bind(overall, summary, insp.id),
      env.DB.prepare("UPDATE inspection_details SET comparison = ? WHERE inspection_id = ?").bind(JSON.stringify(comparison), insp.id),
    ]);
    return json({ success: true, overall_condition: overall, summary, comparison });
  }

  // The written report: the AI drafts the full room-by-room report from the items (photos already
  // read, voice notes already in the notes), the inspector edits it as one document and signs it.
  // Generating again replaces the draft and clears any signature, so the signed copy is always
  // the one the inspector actually reviewed.
  if (rest === "/report" && request.method === "POST") {
    if (insp.status !== "completed") return json({ error: "Finish the inspection first, then write the report." }, 400);
    const all = await items();
    if (!all.length) return json({ error: "Add at least one photo first." }, 400);
    let comparison: unknown[] = [];
    try { comparison = details?.comparison ? JSON.parse(details.comparison) : []; } catch { comparison = []; }
    let text = "";
    try {
      const out = await textRun(env, { messages: [
        { role: "system", content: "You write rental inspection reports for a California property manager. Be factual and plain, room by room, like a home inspector writing a condition report. Use only what the notes say; never guess at causes or things the notes don't mention, and don't describe people." },
        { role: "user", content: [
          `Write the full written report for this ${typeLabel(type)} inspection of ${insp.property_address} on ${insp.inspection_date}, inspected by ${insp.inspector_name || "the inspector"}. Overall condition: ${insp.overall_condition}.`,
          "",
          "Start with one short Overview paragraph (overall condition, how many areas were inspected, the main problems). Then one section per room, in this order, with the room name as a heading and 1 to 3 sentences of findings for that room. Then a section headed \"Repairs needed\" listing each repair with its room, or the single line \"No repairs were flagged.\"",
          ...(type === "move_out" && comparison.length ? ["", "Then a section headed \"Changes since move-in\" with one line per change, saying whether it looks like wear and tear or possible damage, using only these comparisons:", JSON.stringify(comparison)] : []),
          "",
          "Use only these inspection notes:",
          roomLines(all),
        ].join("\n") },
      ], max_tokens: 1500 } as never);
      text = clean(aiText(out));
    } catch (err) { console.error("[inspection-report]", err); }
    if (!text) return json({ error: "The AI couldn't write the report. Please try again." }, 502);
    const reportText = text.slice(0, 12000);
    await env.DB.prepare("INSERT INTO inspection_reports (inspection_id, report_text, status, signed_at, signed_by) VALUES (?, ?, 'draft', '', '') ON CONFLICT(inspection_id) DO UPDATE SET report_text = excluded.report_text, status = 'draft', signed_at = '', signed_by = ''").bind(insp.id, reportText).run();
    return json({ success: true, report: { text: reportText, status: "draft", signed_at: "", signed_by: "" } });
  }

  if (rest === "/report" && request.method === "PUT") {
    const b = await request.json() as Record<string, unknown>;
    const text = str(b.text, 12000);
    if (!text) return json({ error: "The report can't be empty." }, 400);
    const existing = await loadReport(env, insp.id);
    if (!existing) return json({ error: "Write the report first." }, 400);
    // Editing after signing clears the signature: the signed copy must be the reviewed one.
    await env.DB.prepare("UPDATE inspection_reports SET report_text = ?, status = 'draft', signed_at = '', signed_by = '' WHERE inspection_id = ?").bind(text, insp.id).run();
    return json({ success: true, report: { text, status: "draft", signed_at: "", signed_by: "" } });
  }

  if (rest === "/report/sign" && request.method === "POST") {
    const existing = await loadReport(env, insp.id);
    if (!existing || !existing.report_text) return json({ error: "Write the report first." }, 400);
    try { await assertFinalizable(env, user.id, insp.id); }
    catch (err) { return json({ error: err instanceof Error ? err.message : "Report cannot be finalized." }, 409); }
    const signedBy = insp.inspector_name || "Inspector";
    await env.DB.prepare("UPDATE inspection_reports SET status = 'signed', signed_at = ?, signed_by = ? WHERE inspection_id = ?").bind(now, signedBy, insp.id).run();
    return json({ success: true, report: { text: existing.report_text, status: "signed", signed_at: now, signed_by: signedBy } });
  }

  return json({ error: "Not found" }, 404);
}
