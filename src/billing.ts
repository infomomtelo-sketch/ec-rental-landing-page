/**
 * Paid plans through Stripe: Checkout for new subscriptions, a webhook that keeps the account's plan in step
 * with Stripe, plan changes, and the Stripe billing portal (card, invoices, cancel).
 *
 * Everything stays switched off until the STRIPE_SECRET_KEY secret is set. The Worker then sets Stripe up by
 * itself on first use: it creates the three monthly prices (found again by lookup key), the webhook endpoint
 * (its signing secret is kept in app_settings) and a billing portal configuration. STRIPE_WEBHOOK_SECRET
 * overrides the stored signing secret if you'd rather create the webhook in the Stripe dashboard.
 * New Solo Landlord customers start on the intro offer instead of the free trial: $3 today covers their first
 * three months, then the plan renews at $29/month unless they cancel. In Stripe that is a one-time $3 line item
 * plus a trial that ends three months from checkout. The larger plans keep the free trial.
 * This must be EC Rental's own Stripe account, never Title 22's.
 */
import { isAdmin } from "./admin";
import { fetchWithTimeout, isTimeoutError, logUpstreamTimeout, UPSTREAM_TIMEOUT_MS } from "./outbound";

export interface BillingEnv {
  DB: D1Database;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  STRIPE_TRIAL_DAYS?: string;
  /** Only for local tests against a fake Stripe server. */
  STRIPE_API_BASE?: string;
  /** Comma-separated site owner emails (see src/admin.ts); they never see the billing banner. */
  ADMIN_EMAILS?: string;
}
interface BillingUser { id: number; name: string; email: string; plan: string; role: string; }
interface BillingRow { user_id: number; customer_id: string | null; subscription_id: string | null; status: string; plan: string | null; trial_end: string | null; period_end: string | null; cancel_at_period_end: number; }
type StripeObject = Record<string, any>;

export const PLANS: Record<string, { name: string; price: number; limit: number }> = {
  solo: { name: "Solo Landlord", price: 29, limit: 3 },
  manager: { name: "Property Manager", price: 79, limit: 25 },
  portfolio: { name: "Portfolio", price: 199, limit: 999999 },
};
/** The launch intro offer: one payment of `price` dollars covers the first `months` months of `plan`. No end date. */
export const INTRO = { plan: "solo", price: 3, months: 3 };
/** True while new customers can still get the intro offer. The offer has no end date. */
export function introOpen(): boolean { return true; }
/** Days before a trial or the intro period ends that the "your plan starts on" reminder goes out. */
const REMINDER_DAYS = 7;
const LOOKUP_PREFIX = "ecrental_";
const lookupKey = (plan: string) => LOOKUP_PREFIX + plan + "_monthly";
const WEBHOOK_EVENTS = ["checkout.session.completed", "customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted"];
/** Stripe statuses that count as a working, paid-up (or trialing) plan. */
const GOOD_STATUSES = ["active", "trialing"];
/** Subscriptions that still exist in Stripe and can still bill the card: the good ones plus a failed-payment one that is being retried. */
const LIVE_STATUSES = [...GOOD_STATUSES, "past_due", "unpaid"];
/** Stripe statuses after which a subscription is gone for good: the account drops back to the free baseline. */
const TERMINAL_STATUSES = ["canceled", "incomplete_expired"];
/** The free baseline an account falls back to when its subscription ends: plan_tier 'free' (the column
 *  default from migration 0002, where every account starts) and the schema-default plan at its PLANS limit. */
const FREE_PLAN = "solo";

/** True when the landlord has a paid-up or trialing plan. */
export async function hasActivePlan(env: BillingEnv, userId: number): Promise<boolean> {
  const row = await env.DB.prepare("SELECT status FROM billing WHERE user_id = ?").bind(userId).first<{ status: string }>();
  return !!row && GOOD_STATUSES.includes(row.status);
}

function json(data: unknown, status = 200): Response { return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } }); }
export function billingEnabled(env: BillingEnv): boolean { return !!env.STRIPE_SECRET_KEY; }
/** Test and live keys get separate webhook and portal settings, so switching keys just works. */
export function keyMode(env: BillingEnv): string { return env.STRIPE_SECRET_KEY!.includes("_live_") ? "live" : "test"; }
/** Free-trial length in days for the Manager and Portfolio plans (Solo gets the $3 intro instead).
 *  Set by the Worker when the Checkout session is created: no Stripe price carries a trial, so
 *  this number is the whole trial rule. STRIPE_TRIAL_DAYS overrides it. */
const DEFAULT_TRIAL_DAYS = 14;
function trialDays(env: BillingEnv): number { const n = parseInt(env.STRIPE_TRIAL_DAYS ?? String(DEFAULT_TRIAL_DAYS)); return Number.isFinite(n) && n > 0 ? Math.min(n, 90) : 0; }
const isoFromUnix = (t: unknown) => (typeof t === "number" && t > 0 ? new Date(t * 1000).toISOString() : null);

/** Flattens {a: {b: 1}, c: [x, y]} into Stripe's form encoding: a[b]=1&c[0]=x&c[1]=y */
function formEncode(params: Record<string, unknown>, prefix = "", out = new URLSearchParams()): URLSearchParams {
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((item, i) => (item !== null && typeof item === "object" ? formEncode(item as Record<string, unknown>, `${key}[${i}]`, out) : out.append(`${key}[${i}]`, String(item))));
    else if (typeof v === "object") formEncode(v as Record<string, unknown>, key, out);
    else out.append(key, String(v));
  }
  return out;
}

/** Calls the Stripe API. `account` acts on a landlord's connected Stripe account (rent payments, src/rent-payments.ts). */
export async function stripe(env: BillingEnv, method: "GET" | "POST" | "DELETE", path: string, params: Record<string, unknown> = {}, account?: string): Promise<StripeObject> {
  const base = env.STRIPE_API_BASE || "https://api.stripe.com";
  const body = formEncode(params).toString();
  const target = method === "GET" && body ? `${base}/v1/${path}?${body}` : `${base}/v1/${path}`;
  let res: Response;
  try {
    res = await fetchWithTimeout(target, {
      method,
      headers: { Authorization: "Bearer " + env.STRIPE_SECRET_KEY, "Content-Type": "application/x-www-form-urlencoded", ...(account ? { "Stripe-Account": account } : {}) },
      body: method === "GET" ? undefined : body,
    });
  } catch (err) {
    if (isTimeoutError(err)) logUpstreamTimeout("stripe", UPSTREAM_TIMEOUT_MS, { path: "/v1/" + path });
    throw err;
  }
  const data = await res.json().catch(() => ({})) as StripeObject;
  if (!res.ok) throw new Error(`Stripe ${method} ${path} ${res.status}: ${data?.error?.message || "unknown error"}`);
  return data;
}

export async function getSetting(env: BillingEnv, key: string): Promise<string | null> {
  const row = await env.DB.prepare("SELECT value FROM app_settings WHERE key = ?").bind(key).first<{ value: string }>();
  return row?.value ?? null;
}
export async function setSetting(env: BillingEnv, key: string, value: string): Promise<void> {
  await env.DB.prepare("INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at").bind(key, value, new Date().toISOString()).run();
}

const priceCache = new Map<string, string>();
/** The monthly price for a plan, created in Stripe the first time it's needed. */
async function priceId(env: BillingEnv, plan: string): Promise<string> {
  const key = keyMode(env) + ":" + plan;
  const cached = priceCache.get(key);
  if (cached) return cached;
  const found = await stripe(env, "GET", "prices", { lookup_keys: [lookupKey(plan)], active: "true", limit: 1 });
  let id: string | undefined = found.data?.[0]?.id;
  if (!id) {
    const p = PLANS[plan];
    const created = await stripe(env, "POST", "prices", {
      currency: "usd", unit_amount: p.price * 100, recurring: { interval: "month" }, lookup_key: lookupKey(plan),
      product_data: { name: "EC Rental " + p.name, metadata: { plan } }, metadata: { plan },
    });
    id = created.id as string;
  }
  priceCache.set(key, id);
  return id;
}

function planFromSubscription(sub: StripeObject): string | null {
  const price = sub.items?.data?.[0]?.price;
  const fromKey = typeof price?.lookup_key === "string" && price.lookup_key.startsWith(LOOKUP_PREFIX) ? price.lookup_key.slice(LOOKUP_PREFIX.length).replace(/_monthly$/, "") : null;
  const plan = fromKey || price?.metadata?.plan || sub.metadata?.plan || null;
  return plan && plan in PLANS ? plan : null;
}

/** Makes sure Stripe will call our webhook. The signing secret is only shown once, so it's stored when created. */
async function ensureWebhook(env: BillingEnv, origin: string): Promise<void> {
  if (env.STRIPE_WEBHOOK_SECRET || !origin.startsWith("https://")) return;
  const endpointUrl = origin + "/api/stripe/webhook";
  const settingKey = `stripe_webhook:${keyMode(env)}:${endpointUrl}`;
  if (await getSetting(env, settingKey)) return;
  // An endpoint we can't read the secret of is useless to us, so replace it.
  const existing = await stripe(env, "GET", "webhook_endpoints", { limit: 100 });
  for (const ep of existing.data || []) if (ep.url === endpointUrl) await stripe(env, "DELETE", "webhook_endpoints/" + ep.id);
  const ep = await stripe(env, "POST", "webhook_endpoints", { url: endpointUrl, enabled_events: WEBHOOK_EVENTS, description: "EC Rental plans (created by the site)" });
  await setSetting(env, settingKey, JSON.stringify({ id: ep.id, secret: ep.secret }));
}

async function webhookSecrets(env: BillingEnv): Promise<string[]> {
  if (env.STRIPE_WEBHOOK_SECRET) return [env.STRIPE_WEBHOOK_SECRET];
  const rows = await env.DB.prepare("SELECT value FROM app_settings WHERE key LIKE ?").bind(`stripe_webhook:${keyMode(env)}:%`).all<{ value: string }>();
  return rows.results.map((r) => { try { return JSON.parse(r.value).secret as string; } catch { return ""; } }).filter(Boolean);
}

async function portalConfiguration(env: BillingEnv): Promise<string> {
  const settingKey = `stripe_portal:${keyMode(env)}`;
  const saved = await getSetting(env, settingKey);
  if (saved) return saved;
  const conf = await stripe(env, "POST", "billing_portal/configurations", {
    business_profile: { headline: "EC Rental Property Management billing" },
    features: {
      payment_method_update: { enabled: "true" },
      invoice_history: { enabled: "true" },
      customer_update: { enabled: "true", allowed_updates: ["email", "name", "address"] },
      subscription_cancel: { enabled: "true", mode: "at_period_end" },
    },
  });
  await setSetting(env, settingKey, conf.id);
  return conf.id;
}

/** Stripe's customer portal for a Tello (tello.live) subscriber: card, invoices, billing email and cancel. It has its own
 *  configuration so the page is headed "Tello billing", not EC Rental's. Cancelling there reaches the bot through the webhook. */
export async function telloPortalUrl(env: BillingEnv, customerId: string, returnUrl: string): Promise<string> {
  const settingKey = `stripe_portal_tello:${keyMode(env)}`;
  let conf = await getSetting(env, settingKey);
  if (!conf) {
    const made = await stripe(env, "POST", "billing_portal/configurations", {
      business_profile: { headline: "Tello billing" },
      features: {
        payment_method_update: { enabled: "true" },
        invoice_history: { enabled: "true" },
        customer_update: { enabled: "true", allowed_updates: ["email", "name"] },
        subscription_cancel: { enabled: "true", mode: "at_period_end" },
      },
    });
    conf = made.id as string;
    await setSetting(env, settingKey, conf);
  }
  const session = await stripe(env, "POST", "billing_portal/sessions", { customer: customerId, configuration: conf, return_url: returnUrl });
  return session.url as string;
}

async function billingRow(env: BillingEnv, userId: number): Promise<BillingRow | null> {
  return env.DB.prepare("SELECT * FROM billing WHERE user_id = ?").bind(userId).first<BillingRow>();
}

async function ensureCustomer(env: BillingEnv, user: BillingUser): Promise<string> {
  const row = await billingRow(env, user.id);
  if (row?.customer_id) return row.customer_id;
  const customer = await stripe(env, "POST", "customers", { email: user.email, name: user.name, metadata: { user_id: String(user.id) } });
  await env.DB.prepare("INSERT INTO billing (user_id, customer_id, status, updated_at) VALUES (?, ?, 'none', ?) ON CONFLICT(user_id) DO UPDATE SET customer_id = excluded.customer_id, updated_at = excluded.updated_at").bind(user.id, customer.id, new Date().toISOString()).run();
  return customer.id as string;
}

/** When the intro period would end if checkout happened now: the same day, `INTRO.months` months later. */
export function introEnd(now = new Date()): Date {
  const end = new Date(now.getTime());
  end.setUTCMonth(end.getUTCMonth() + INTRO.months);
  // Jan 31 + 1 month rolls into March; step back to the last day of the intended month instead.
  if (end.getUTCDate() !== now.getUTCDate()) end.setUTCDate(0);
  return end;
}

/** For checkouts outside the landlord flow (Tello for your business): makes sure some webhook endpoint exists for this
 *  key, so paid plans are reported back. Reuses one the site already created rather than adding a second endpoint
 *  (which would deliver every event twice). */
export async function ensureAnyWebhook(env: BillingEnv, origin: string): Promise<void> {
  if (env.STRIPE_WEBHOOK_SECRET) return;
  if ((await webhookSecrets(env)).length) return;
  await ensureWebhook(env, origin);
}

/** The auto-renewal terms a customer agrees to before checkout (California Bus. & Prof. Code 17602). */
export function renewalTerms(env: BillingEnv, plan: string, isNew = true): string {
  const p = PLANS[plan];
  const days = trialDays(env);
  const price = isNew && plan === INTRO.plan && introOpen() ? `charges $${INTRO.price} today for the first ${INTRO.months} months, then $${p.price} every month`
    : isNew && days ? `is free for ${days} days, then charges $${p.price} every month` : `charges $${p.price} every month`;
  return `I agree that EC Rental ${p.name} ${price} until I cancel. I can cancel anytime in Settings, Plan & Billing.`;
}

/** Keeps proof of what was agreed to, and when. */
export async function recordRenewalConsent(env: BillingEnv, request: Request, userId: number, email: string, plan: string, terms: string): Promise<void> {
  await env.DB.prepare("INSERT INTO renewal_consents (user_id, email, plan, terms, ip, consented_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(userId, email, plan, terms, request.headers.get("CF-Connecting-IP") || "", new Date().toISOString()).run();
}

type SendMail = (to: string, subject: string, html: string, text: string) => Promise<boolean>;
const escHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const longDay = (d: Date) => d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/Los_Angeles" });
async function sendPlanNotice(send: SendMail, to: string, name: string, subject: string, lines: string[], origin: string): Promise<boolean> {
  const link = origin + "/dashboard?billing=manage";
  const how = "To cancel, sign in, open Settings, Plan & Billing and tap Cancel plan. You can also email info@ecrentalpm.com.";
  return send(to, subject,
    `<p>Hi ${escHtml(name)},</p>${lines.map((l) => `<p>${escHtml(l)}</p>`).join("")}<p>${escHtml(how)}</p><p><a href="${link}">Open Plan &amp; Billing</a></p>`,
    `Hi ${name},\n\n${lines.join("\n\n")}\n\n${how}\n${link}`).catch(() => false);
}

/** After checkout: emails the terms and how to cancel, once per subscription. */
async function sendRenewalAcknowledgment(env: BillingEnv, send: SendMail, sub: StripeObject, userId: number, origin: string): Promise<void> {
  const plan = planFromSubscription(sub);
  const key = `renewal_ack:${sub.id}`;
  if (!plan || !userId || !GOOD_STATUSES.includes(sub.status) || (await getSetting(env, key))) return;
  const user = await env.DB.prepare("SELECT name, email FROM users WHERE id = ?").bind(userId).first<{ name: string; email: string }>();
  if (!user) return;
  const p = PLANS[plan];
  const trialEnd = sub.trial_end ? longDay(new Date(sub.trial_end * 1000)) : "";
  const lines = [`This confirms your EC Rental ${p.name} plan.`,
    !trialEnd ? `You are charged $${p.price} every month until you cancel.`
      : `${sub.metadata?.intro === "1" ? `You paid $${INTRO.price} for the first ${INTRO.months} months.` : "Your plan starts with a free trial."} On ${trialEnd} your card is charged $${p.price}, then every month until you cancel.`];
  if (await sendPlanNotice(send, user.email, user.name, "Your EC Rental plan: terms and how to cancel", lines, origin)) await setSetting(env, key, new Date().toISOString());
}

/** Daily (cron): a yearly reminder to everyone whose plan keeps renewing. */
export async function runAnnualReminders(env: BillingEnv, send: SendMail, origin: string, now = new Date()): Promise<number> {
  if (!billingEnabled(env)) return 0;
  const rows = await env.DB.prepare("SELECT b.subscription_id, b.plan, u.name, u.email FROM billing b JOIN users u ON u.id = b.user_id WHERE b.status = 'active' AND b.cancel_at_period_end = 0 AND b.subscription_id IS NOT NULL")
    .all<{ subscription_id: string; plan: string; name: string; email: string }>();
  const monthsAfter = (from: Date, n: number) => { const d = new Date(from.getTime()); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString(); };
  let sent = 0;
  for (const r of rows.results) {
    if (!(r.plan in PLANS)) continue;
    const key = `annual_reminder_due:${r.subscription_id}`;
    let due = await getSetting(env, key);
    if (!due) {
      const sub = await stripe(env, "GET", "subscriptions/" + r.subscription_id).catch(() => null);
      if (!sub?.start_date) continue;
      due = monthsAfter(new Date(sub.start_date * 1000), 11);
      await setSetting(env, key, due);
    }
    if (due > now.toISOString()) continue;
    const p = PLANS[r.plan];
    if (await sendPlanNotice(send, r.email, r.name, "Yearly reminder: your EC Rental plan renews monthly", [`You have the EC Rental ${p.name} plan. It renews every month at $${p.price} until you cancel.`], origin)) { await setSetting(env, key, monthsAfter(now, 12)); sent++; }
  }
  return sent;
}

/** A Stripe Checkout page for the plan. New customers get the intro offer (Solo) or the free trial; returning ones don't. */
export async function createCheckout(env: BillingEnv, user: BillingUser, plan: string, origin: string): Promise<string> {
  await ensureWebhook(env, origin);
  const customer = await ensureCustomer(env, user);
  const row = await billingRow(env, user.id);
  const isNew = !row?.subscription_id;
  const intro = isNew && plan === INTRO.plan && introOpen();
  const days = isNew && !intro ? trialDays(env) : 0;
  const lineItems: Record<string, unknown>[] = [{ price: await priceId(env, plan), quantity: 1 }];
  // Charged today on the first invoice; the monthly price starts when the trial ends.
  if (intro) lineItems.push({ price_data: { currency: "usd", unit_amount: INTRO.price * 100, product_data: { name: `EC Rental ${PLANS[plan].name}: first ${INTRO.months} months` } }, quantity: 1 });
  const session = await stripe(env, "POST", "checkout/sessions", {
    mode: "subscription",
    customer,
    client_reference_id: String(user.id),
    line_items: lineItems,
    subscription_data: {
      metadata: { user_id: String(user.id), plan, ...(intro ? { intro: "1" } : {}) },
      ...(intro ? { trial_end: Math.floor(introEnd().getTime() / 1000) } : days ? { trial_period_days: days } : {}),
    },
    metadata: { user_id: String(user.id), plan },
    allow_promotion_codes: "true",
    custom_text: { submit: { message: renewalTerms(env, plan, isNew) } },
    success_url: origin + "/dashboard?billing=success",
    cancel_url: origin + "/dashboard?billing=canceled",
  });
  return session.url as string;
}

/** Saves a subscription's state and moves the account onto its plan. */
async function applySubscription(env: BillingEnv, sub: StripeObject, fallbackUserId?: number): Promise<void> {
  let userId = parseInt(sub.metadata?.user_id) || fallbackUserId || 0;
  if (!userId && sub.customer) {
    const row = await env.DB.prepare("SELECT user_id FROM billing WHERE customer_id = ?").bind(String(sub.customer)).first<{ user_id: number }>();
    userId = row?.user_id || 0;
  }
  if (!userId) { console.warn("[stripe] subscription " + sub.id + " has no matching account"); return; }
  // Don't let an older, ended subscription overwrite a newer one on the same account.
  const current = await billingRow(env, userId);
  if (current?.subscription_id && current.subscription_id !== sub.id && GOOD_STATUSES.includes(current.status) && !GOOD_STATUSES.includes(sub.status)) return;
  const plan = planFromSubscription(sub);
  const periodEnd = sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end;
  // The recurring amount Stripe will charge, from the subscription's first price item. The $3 Solo
  // intro is a one-time invoice line, not a subscription item, so it is not recorded here.
  const price = sub.items?.data?.[0]?.price;
  const amountCents = typeof price?.unit_amount === "number" ? price.unit_amount : null;
  const currency = typeof price?.currency === "string" ? price.currency : "";
  await env.DB.prepare(
    "INSERT INTO billing (user_id, customer_id, subscription_id, status, plan, trial_end, period_end, cancel_at_period_end, amount_cents, currency, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)" +
    " ON CONFLICT(user_id) DO UPDATE SET customer_id = excluded.customer_id, subscription_id = excluded.subscription_id, status = excluded.status, plan = excluded.plan, trial_end = excluded.trial_end, period_end = excluded.period_end, cancel_at_period_end = excluded.cancel_at_period_end, amount_cents = excluded.amount_cents, currency = excluded.currency, updated_at = excluded.updated_at"
  ).bind(userId, String(sub.customer || current?.customer_id || ""), sub.id, sub.status, plan, isoFromUnix(sub.trial_end), isoFromUnix(periodEnd), sub.cancel_at_period_end ? 1 : 0, amountCents, currency, new Date().toISOString()).run();
  if (plan && GOOD_STATUSES.includes(sub.status)) {
    // Never below the homes already in the account, so a smaller plan limit doesn't strand anyone's properties.
    // plan_tier is the inspection gate's source of truth (src/inspection-audit-routes.ts) and takes the
    // same plan value; without this the gate keeps treating a paying landlord as free.
    await env.DB.prepare("UPDATE users SET plan = ?, plan_tier = ?, property_limit = MAX(?, (SELECT COUNT(*) FROM properties WHERE user_id = ?)) WHERE id = ? AND role != 'tenant'").bind(plan, plan, PLANS[plan].limit, userId, userId).run();
  } else if (TERMINAL_STATUSES.includes(sub.status) && (!current?.subscription_id || current.subscription_id === sub.id)) {
    // The account's own subscription is over (deleted, or lapsed for good): drop the account back to the
    // free baseline, with the same MAX guard as the raise so existing properties are never stranded.
    // past_due/unpaid never land here — those subscriptions are still live and being retried, and
    // hasActivePlan already closes the paid gates for them while they run.
    await env.DB.prepare("UPDATE users SET plan = ?, plan_tier = 'free', property_limit = MAX(?, (SELECT COUNT(*) FROM properties WHERE user_id = ?)) WHERE id = ? AND role != 'tenant'").bind(FREE_PLAN, PLANS[FREE_PLAN].limit, userId, userId).run();
  }
}

/** Credit packs by Stripe amount (cents), for when the product name doesn't say the count. */
const CREDIT_PACK_AMOUNTS: Record<number, number> = { 1900: 10, 7500: 50 };

/** How many inspection credits one checkout line item carries: the product's own `credits` metadata or
 *  its name ("Tello Inspect — 10 Inspection Credits"), falling back to the pack price. 0 = not a pack. */
function creditsForLineItem(item: StripeObject): number {
  const product = item?.price?.product;
  const meta = typeof product === "object" && product ? parseInt(product.metadata?.credits) : NaN;
  if (Number.isFinite(meta) && meta > 0) return meta;
  const named = parseInt(((typeof product === "object" && product ? String(product.name || "") : "") + " " + String(item?.description || "")).match(/(\d+)\s+inspection credits/i)?.[1] || "");
  if (Number.isFinite(named) && named > 0) return named;
  return CREDIT_PACK_AMOUNTS[Number(item?.price?.unit_amount)] || 0;
}

/**
 * A credit-pack purchase (checkout.session.completed with mode "payment"): add the pack's credits to the
 * buyer's users.inspection_credits — until now no code granted them, so every pack sale owed a manual fix.
 * The packs are sold through plain Stripe payment links, so the buyer is resolved from the session itself:
 * user metadata when present, else the Stripe customer on the billing row, else the email paid with.
 * Idempotent per checkout session: the app_settings marker (the same pattern as the trial reminders)
 * makes a redelivered event a no-op. The marker is written only after the credit lands, so a failed
 * grant is retried by Stripe's next redelivery instead of being swallowed.
 */
async function grantCreditPack(env: BillingEnv, session: StripeObject): Promise<void> {
  if (session.payment_status !== "paid") return;
  const grantKey = "credit_grant:" + session.id;
  if (await getSetting(env, grantKey)) return;
  const items = await stripe(env, "GET", "checkout/sessions/" + session.id + "/line_items", { expand: ["data.price.product"] });
  let credits = 0;
  for (const item of items.data || []) credits += creditsForLineItem(item) * (Number(item.quantity) || 1);
  if (!credits) { console.warn("[stripe] payment checkout " + session.id + " is not a credit pack; nothing granted"); return; }
  let userId = parseInt(session.metadata?.user_id) || parseInt(session.client_reference_id) || 0;
  if (!userId && session.customer) {
    const row = await env.DB.prepare("SELECT user_id FROM billing WHERE customer_id = ?").bind(String(session.customer)).first<{ user_id: number }>();
    userId = row?.user_id || 0;
  }
  const email = session.customer_details?.email || session.customer_email;
  if (!userId && email) {
    const row = await env.DB.prepare("SELECT id FROM users WHERE lower(email) = lower(?) AND role != 'tenant'").bind(String(email)).first<{ id: number }>();
    userId = row?.id || 0;
  }
  if (!userId) { console.warn("[stripe] credit pack " + session.id + " has no matching account; nothing granted"); return; }
  await env.DB.prepare("UPDATE users SET inspection_credits = COALESCE(inspection_credits, 0) + ? WHERE id = ?").bind(credits, userId).run();
  await setSetting(env, grantKey, JSON.stringify({ user_id: userId, credits, at: new Date().toISOString() }));
}

export async function verifySignature(payload: string, header: string, secret: string): Promise<boolean> {
  const parts = header.split(",").map((p) => p.split("="));
  const t = parts.find(([k]) => k === "t")?.[1];
  const sigs = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!t || !sigs.length || Math.abs(Date.now() / 1000 - parseInt(t)) > 300) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${payload}`)));
  const expected = Array.from(mac).map((b) => b.toString(16).padStart(2, "0")).join("");
  return sigs.some((s) => s.length === expected.length && [...s].reduce((d, c, i) => d | (c.charCodeAt(0) ^ expected.charCodeAt(i)), 0) === 0);
}

/** POST /api/stripe/webhook. Public; trusted only through the Stripe-Signature header. */
export async function handleStripeWebhook(request: Request, env: BillingEnv, onEvent?: (event: StripeObject) => Promise<boolean>, send?: SendMail): Promise<Response> {
  if (!billingEnabled(env)) return json({ error: "Billing is not set up" }, 404);
  const payload = await request.text();
  const header = request.headers.get("Stripe-Signature") || "";
  let ok = false;
  for (const secret of await webhookSecrets(env)) if (await verifySignature(payload, header, secret)) { ok = true; break; }
  if (!ok) return json({ error: "Bad signature" }, 400);
  const event = JSON.parse(payload) as StripeObject;
  const obj = event.data?.object || {};
  if (onEvent && (await onEvent(event))) return json({ received: true }); // a business assistant plan (src/biz-bots.ts), not a landlord plan
  if (event.type === "checkout.session.completed" && obj.mode === "subscription" && obj.subscription) {
    // Read the subscription back from Stripe so a replayed or out-of-order event can't set a stale state.
    const sub = await stripe(env, "GET", "subscriptions/" + obj.subscription);
    await applySubscription(env, sub, parseInt(obj.client_reference_id) || undefined);
    // A failed email must not fail the webhook: the plan is already applied.
    if (send) await sendRenewalAcknowledgment(env, send, sub, parseInt(obj.client_reference_id) || 0, new URL(request.url).origin).catch((err) => console.error("[billing] acknowledgment", err));
  } else if (event.type === "checkout.session.completed" && obj.mode === "payment") {
    // A one-time purchase, not a plan: the Tello Inspect credit packs.
    await grantCreditPack(env, obj);
  } else if (event.type?.startsWith("customer.subscription.")) {
    const sub = event.type === "customer.subscription.deleted" ? obj : await stripe(env, "GET", "subscriptions/" + obj.id);
    await applySubscription(env, sub);
  }
  return json({ received: true });
}

/** Handles /api/billing/* for a signed-in landlord. Returns null for other paths. */
export async function handleBillingRoutes(request: Request, env: BillingEnv, url: URL, user: BillingUser): Promise<Response | null> {
  if (url.pathname !== "/api/billing" && !url.pathname.startsWith("/api/billing/")) return null;
  const plans = Object.entries(PLANS).map(([id, p]) => ({ id, name: p.name, price: p.price, limit: p.limit }));

  if (url.pathname === "/api/billing" && request.method === "GET") {
    if (!billingEnabled(env)) return json({ enabled: false, plans });
    const row = await billingRow(env, user.id);
    return json({
      enabled: true, plans, trialDays: row?.subscription_id ? 0 : trialDays(env), exempt: isAdmin(env, user),
      intro: row?.subscription_id || !introOpen() ? null : INTRO,
      status: row?.status || "none", plan: row?.plan || user.plan, trialEnd: row?.trial_end || null, periodEnd: row?.period_end || null,
      cancelAtPeriodEnd: !!row?.cancel_at_period_end, hasCustomer: !!row?.customer_id,
    });
  }
  if (request.method !== "POST") return json({ error: "Not found" }, 404);
  if (!billingEnabled(env)) return json({ error: "Online billing isn't switched on yet." }, 503);

  if (url.pathname === "/api/billing/checkout") {
    const body = await request.json().catch(() => ({})) as { plan?: string; agreed?: boolean };
    const plan = body.plan && body.plan in PLANS ? body.plan : (user.plan in PLANS ? user.plan : "solo");
    const row = await billingRow(env, user.id);
    if (row && GOOD_STATUSES.includes(row.status)) return json({ error: "You already have an active subscription. Use Change plan or Manage billing." }, 409);
    // A subscription whose payment failed is still live in Stripe and still retrying. A second checkout would bill them twice once the card is fixed.
    if (row && LIVE_STATUSES.includes(row.status)) return json({ error: "Your last payment didn't go through. Use Manage billing to update your card." }, 409);
    const terms = renewalTerms(env, plan, !row?.subscription_id);
    if (body.agreed !== true) return json({ needsConsent: true, terms });
    await recordRenewalConsent(env, request, user.id, user.email, plan, terms);
    return json({ url: await createCheckout(env, user, plan, url.origin) });
  }

  if (url.pathname === "/api/billing/change") {
    const body = await request.json().catch(() => ({})) as { plan?: string; agreed?: boolean };
    if (!body.plan || !(body.plan in PLANS)) return json({ error: "Choose a plan." }, 400);
    const row = await billingRow(env, user.id);
    if (row && LIVE_STATUSES.includes(row.status) && !GOOD_STATUSES.includes(row.status)) return json({ error: "Your last payment didn't go through. Use Manage billing to update your card first." }, 409);
    const switching = !!row?.subscription_id && GOOD_STATUSES.includes(row.status);
    const endsIntro = switching && row!.status === "trialing" && row!.plan === INTRO.plan && body.plan !== INTRO.plan;
    const terms = switching
      ? `I agree to switch to EC Rental ${PLANS[body.plan].name} at $${PLANS[body.plan].price} every month until I cancel. ${endsIntro ? "This ends my intro offer and starts monthly billing today." : "Stripe adjusts my next bill for the difference."}`
      : renewalTerms(env, body.plan, !row?.subscription_id);
    if (body.agreed !== true) return json({ needsConsent: true, terms });
    await recordRenewalConsent(env, request, user.id, user.email, body.plan, terms);
    if (!switching || !row?.subscription_id) return json({ url: await createCheckout(env, user, body.plan, url.origin) });
    const sub = await stripe(env, "GET", "subscriptions/" + row.subscription_id);
    const item = sub.items?.data?.[0];
    if (!item) return json({ error: "Couldn't read your subscription. Use Manage billing instead." }, 500);
    const updated = await stripe(env, "POST", "subscriptions/" + row.subscription_id, {
      items: [{ id: item.id, price: await priceId(env, body.plan) }],
      proration_behavior: "create_prorations",
      cancel_at_period_end: "false",
      // The $3 intro only covers Solo: moving up to a bigger plan ends the intro period and starts its monthly billing now.
      ...(sub.status === "trialing" && sub.metadata?.intro === "1" && body.plan !== INTRO.plan ? { trial_end: "now" } : {}),
      metadata: { user_id: String(user.id), plan: body.plan },
    });
    await applySubscription(env, updated, user.id);
    return json({ success: true, plan: body.plan });
  }

  // One-click cancel: the plan stays on until the end of the paid period (or the intro/trial) and is never charged again.
  if (url.pathname === "/api/billing/cancel" || url.pathname === "/api/billing/resume") {
    const row = await billingRow(env, user.id);
    if (!row?.subscription_id || !LIVE_STATUSES.includes(row.status)) return json({ error: "You don't have an active plan to change." }, 400);
    const updated = await stripe(env, "POST", "subscriptions/" + row.subscription_id, { cancel_at_period_end: url.pathname === "/api/billing/cancel" ? "true" : "false" });
    await applySubscription(env, updated, user.id);
    return json({ success: true, cancelAtPeriodEnd: !!updated.cancel_at_period_end });
  }

  if (url.pathname === "/api/billing/portal") {
    const row = await billingRow(env, user.id);
    if (!row?.customer_id) return json({ error: "Start a subscription first." }, 400);
    const session = await stripe(env, "POST", "billing_portal/sessions", { customer: row.customer_id, configuration: await portalConfiguration(env), return_url: url.origin + "/dashboard?billing=portal" });
    return json({ url: session.url });
  }

  return json({ error: "Not found" }, 404);
}

/**
 * Daily (cron): emails each customer whose intro offer or free trial ends within REMINDER_DAYS, once per subscription,
 * saying when the first full charge happens and how to cancel. California's auto-renewal law expects this notice.
 */
export async function runTrialReminders(env: BillingEnv, send: (to: string, subject: string, html: string, text: string) => Promise<boolean>, origin: string): Promise<number> {
  if (!billingEnabled(env)) return 0;
  const now = new Date();
  const rows = await env.DB.prepare("SELECT b.user_id, b.subscription_id, b.plan, b.trial_end, u.name, u.email FROM billing b JOIN users u ON u.id = b.user_id WHERE b.status = 'trialing' AND b.cancel_at_period_end = 0 AND b.trial_end IS NOT NULL AND b.trial_end > ? AND b.trial_end <= ?")
    .bind(now.toISOString(), new Date(now.getTime() + REMINDER_DAYS * 86400000).toISOString()).all<{ user_id: number; subscription_id: string; plan: string; trial_end: string; name: string; email: string }>();
  let sent = 0;
  for (const r of rows.results) {
    const key = `trial_reminder:${r.subscription_id}:${r.trial_end.slice(0, 10)}`;
    if (!r.plan || !(r.plan in PLANS) || (await getSetting(env, key))) continue;
    const plan = PLANS[r.plan];
    const when = new Date(r.trial_end).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "America/Los_Angeles" });
    const what = r.plan === INTRO.plan ? `your $${INTRO.price} intro offer` : "your free trial";
    const link = origin + "/dashboard?billing=manage";
    const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
    const ok = await send(r.email, `Your EC Rental plan renews at $${plan.price}/month on ${when}`,
      `<p>Hi ${esc(r.name)},</p><p>Thanks for using EC Rental. ${what[0].toUpperCase() + what.slice(1)} on the ${esc(plan.name)} plan ends on <strong>${when}</strong>. From that day your card will be charged <strong>$${plan.price} a month</strong> until you cancel.</p><p>Nothing to do if you want to keep your plan. To cancel, open <a href="${link}">Settings, Plan &amp; Billing</a> and tap <strong>Cancel plan</strong>. You won't be charged again.</p><p>Questions? Reply to info@ecrentalpm.com.</p>`,
      `Hi ${r.name},\n\nThanks for using EC Rental. ${what[0].toUpperCase() + what.slice(1)} on the ${plan.name} plan ends on ${when}. From that day your card will be charged $${plan.price} a month until you cancel.\n\nNothing to do if you want to keep your plan. To cancel, open Settings, Plan & Billing and tap Cancel plan: ${link}\nYou won't be charged again.\n\nQuestions? Email info@ecrentalpm.com.`).catch(() => false);
    if (ok) { await setSetting(env, key, now.toISOString()); sent++; }
  }
  return sent;
}
