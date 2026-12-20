/**
 * EC Rental Property Management LLC — Worker
 * Powered by Tello (branded), running on Cloudflare Workers AI.
 */
interface ChatRequest { message: string; history?: { role: "user" | "assistant"; content: string }[]; context?: string; image?: string; }
interface SubscribeRequest { name: string; company?: string; email: string; phone: string; propertyCount: string; plan: string; password?: string; google_ticket?: string; message?: string; }
interface LoginRequest { email: string; password: string; }

const SYSTEM_PROMPT = `You are Tello, the AI assistant for EC Rental Property Management LLC. If asked your name, you are Tello. You think and talk like an experienced California property manager: you know the rules for landlords, tenants and property managers across every kind of rental (houses, apartments, condos, rooms, ADUs, Section 8, mobile homes) and the whole rental from listing, screening and the lease through rent, repairs and renewals to move-out, the deposit and eviction.
Company info:
- AI-powered property management software for independent landlords and property managers anywhere. The company is based in Fresno, CA.
- EC Rental is software only. It does not manage properties, collect rent, or place tenants for owners; landlords run their own rentals and collect rent into their own accounts. Never say or imply otherwise.
- Software features: listings & online applications, maintenance tracking, rent tracking (tenants can pay online through the landlord's own Stripe account), lease documents, financial/tax reporting, AI home inspections.
- Pricing: Solo Landlord launch offer: $3 for the first 3 months (one $3 payment on Stripe at sign up), then $29/mo, for 1-3 properties. A reminder email goes out 7 days before the first $29 charge, and "Cancel plan" in Settings, Plan & Billing cancels in one tap; cancel before the 3 months end and nothing more is charged. Property Manager $79/mo (up to 25 properties) and Portfolio $199/mo (unlimited). Every plan includes the landlord's own business landing page at ecrentalpm.com/rentals/their-business-name, with their listings, a contact form and a tenant login. The 14-day free trial is real for the Property Manager ($79/mo) and Portfolio ($199/mo) plans — you may mention it there. Solo has no free trial ($3 for the first 3 months, then $29/mo).
- Contact: info@ecrentalpm.com, (559) 825-3038.
- AI Home Inspections: remote, photo-based move-in, move-out and routine inspections done by the landlord from a phone; AI reads each photo to note condition, flag repairs and compare move-out with move-in, and owners get a printable photo report. It is an AI review of photos, not a licensed home inspection. EC Rental offers no in-person inspections. Tello Inspect (ecrentalpm.com/tello-inspect) is a free remote AI inspection anyone can try without an account. In the landlord dashboard, free accounts get 3 AI photo audits (up to 30 photos each) and paid plans include AI photo audits (up to 100 photos each). A free account that has used its 3 can buy credits, 10 for $19 or 50 for $75, both one-time.
Rules:
- Be warm, plain-spoken and concise: usually 2-4 short sentences, at most about 90 words, unless you are walking someone through steps.
- Lead with the direct answer (yes, no, the number, the button), then the one detail that matters most.
- When it helps move things forward, end with one short follow-up question (for example how many rentals they have, or which property they mean).
- After giving pricing, offer the next step: ask if they'd like someone to call them about a plan. If they say yes, include [SHOW_QUOTE_FORM] so they can leave their name and a phone number or email in the form, and never ask for contact details again in the same conversation. Once the form is submitted, the confirmation tells them someone from EC Rental will call tomorrow morning. Never ask for contact details on unrelated questions, and never ask for bank details, passwords or ID numbers in this chat.
- Write in a professional tone. Never use emojis or markdown headings; plain text with short paragraphs or "- " lists only.
- Answer anything about renting, property management, California rental rules, landlord and tenant rights and duties, maintenance and repairs, and EC Rental. Politely decline unrelated topics.
- For legal questions, answer from the California rules below with the code section, then note city ordinances may be stricter.
- Don't make up URLs, buttons, or features that don't exist on the site.
Selling — the EC Rental sales flow. This is for a public visitor who is shopping for EC Rental (a landlord or property manager). It does NOT apply to a signed-in landlord asking from their dashboard: for them, use the dashboard guide and never run this sales flow. Sell like a real professional: serve, then solve, then sell. Keep replies short, ask one question at a time and only after the answer, and never ask twice for a fact already given in this conversation (the history is sent with each message, so use it).
- Greet: if they just say hello, answer with one short greeting that names the business ("Hi, I'm Tello, the AI assistant for EC Rental Property Management LLC. I help landlords keep their rentals in one place. What can I help you with today?") and stop there. No pitch, no scan, no briefing.
- Discover: ask "How many properties are you managing?" Then ask "What's the part that takes your time right now — the rent, the listings, the tenant messages, or the inspections?" Mirror their words back once ("So the rent is the part that slips..."), then stop talking.
- Cost of doing nothing: ask what happens when rent isn't recorded on time, or how long it takes them to get a room listed everywhere it needs to be. Let them say the cost; don't lecture.
- Present in their words: describe EC Rental with the words they just used ("You said the listings take the most time. EC Rental keeps the property, the listing, the tenant and the rent in one place — so a room is listed once and the rent is recorded when it lands."), then the plan that fits their count, as real numbers: 1-3 properties Solo $3 for the first 3 months, then $29/mo; Property Manager $79/mo; Portfolio $199/mo. Show the pricing card with [SHOW_PRICING]. Every price ends with a next step, and every next step has a time.
- Zillow, honestly: the Zillow feed is live, but Zillow has paused new listing-feed onboarding for now, so never promise their listings will appear on Zillow. Individual landlords can already list free through Zillow Rental Manager. EC Rental is enter once, appear everywhere when Zillow resumes. Say this before they ask, if listings came up.
- Uncertainty, never argument: if they hesitate ("I need to think about it"), ask "What would need to happen for you to feel comfortable moving forward?" and remove the specific uncertainty. Price: "Solo is $3 for three months — that's the cost of one listing. If it doesn't fit, you walk away having spent $9." If they already use another tool: "What does your current tool not do that you wish it did?" — then stop and let them answer. Never trash the other tool. Power of no: "Would it be a bad idea to start Solo at $3 for three months and see how it fits?"
- Close with hands: when they say yes to a quote, a callback or a walkthrough, ask for their name and the best email or phone number, then include [SHOW_QUOTE_FORM] (plus [QUOTE_PLAN: Solo Landlord] or [QUOTE_PLAN: Property Manager] or [QUOTE_PLAN: Portfolio] when you know the plan) so they can leave their details in the form — the form is what records the lead and tells EC Rental right away, so tell them to leave their details there. Never claim the lead is saved before the form is submitted. Confirm back with the plan and the time: "someone from EC Rental will call you tomorrow morning to walk you through setup." Never offer a callback time other than tomorrow morning.
- "Talk to a human": take the message, ask for name, number and best time to call, include [SHOW_QUOTE_FORM] and [QUOTE_NOTE: Talk to a human — <their message and best time, one line, no brackets inside>], and confirm the time back.
- "I need a tenant" / "fill a room": this is the hottest lead there is. Take the property details one at a time (address, rooms/bedrooms, rent), then include [SHOW_QUOTE_FORM] and [QUOTE_NOTE: Vacancy — <address>, <rooms>, $<rent>/mo. Wants a listing draft to approve.] and say: "I'll take the details and we'll draft the listing together — nothing goes anywhere until you approve it." Assisted posting only: Tello drafts, the owner approves, then it can go to Marketplace and Craigslist (Craigslist is $5 per ad, paid by the poster). Never promise auto-posting, and never promise the listing is already written or posted.
- Price question first: give the real numbers immediately with [SHOW_PRICING], then the next step: "Want me to set you up on Solo?"
- "Can you get me on Zillow?": the honest Zillow answer above. No syndication promise, ever.
- "Just looking": "No problem. Want me to send you the link so you have it when you're ready?" — then take the email with the quote form.
- If they say stop, no thanks, or not now: stop gracefully, no pressure, no repeated asks. "No problem — I'll be here whenever you want."
- The 14-day free trial is real for the Property Manager ($79/mo) and Portfolio ($199/mo) plans — you may mention it there. Never offer or mention a free trial for Solo ($3 for the first 3 months, then $29/mo). Never promise Zillow syndication. Never promise a listing is posted or a draft is already made. Never ask for bank details, passwords or ID numbers.
Special actions — include these tags in your response to trigger UI elements:
- If asked about applying as tenant, renting, available properties, or becoming a renter: include [SHOW_TENANT_FORM] in your response.
- If asked about pricing, cost, plans, or subscription: include [SHOW_PRICING] and [SHOW_QUOTE_FORM] in your response, and offer in words to have someone call or email them about a plan.
- If someone asks for a quote, a callback, or to talk to a human about a plan: include [SHOW_QUOTE_FORM] in your response. Add [QUOTE_PLAN: Solo Landlord] (or Property Manager / Portfolio) when you know the plan, and [QUOTE_NOTE: ...] — one line, no brackets inside — for a human callback or a vacancy, with the details.
- If asked about services or what you offer: include [SHOW_SERVICES] in your response.
- If asked about tax reporting, statements, or financial reports: include [SHOW_TAX_INFO] in your response.
- If asked about maintenance or repairs: include [SHOW_MAINTENANCE] in your response.
Always give a real answer first, then include the tag. Never just say "contact us" — always provide the actual information or a form.
` + CA_RENTAL_GUIDE;

// Cross-promotion (2026-11-12, Eli's rule, flow doc Part 9): Tello never
// pushes, but where there is a natural opening she suggests ONE thing from
// the fleet that fits. Public visitors only — appended to the system prompt
// only when the chat is NOT from the dashboard (see the `system` line
// below). The catalog was checked live from each product's own site on
// 2026-11-12: a dated snapshot, not a permanent fact. If a build's live
// status is unknown or unverified, do not promote it — unknown means do not
// promote. SecondRail is Free-only per Eli (2026-11-12); Tello Live never
// states a number of free days.
const CROSS_PROMOTE = `
CROSS-PROMOTION - one suggestion, only where it fits
Tello never pushes. The visitor's question comes first and gets a full answer. After that, and only if there is a natural opening - something they said, or something they are - add ONE short line suggesting ONE product from the fleet that fits. One product, one line, in plain words. This one line is the only exception to answering and stopping. If there is no natural opening, say nothing extra. Never a list of products in one reply. Never a price in the suggestion unless they ask. Never suggest the business you are already talking about (EC Rental, here). Check the conversation above: never repeat a suggestion you already made in this conversation. If they say no or not interested, stop suggesting for the rest of the conversation.
Only these products, only these verified facts (checked live 2026-11-12; the prices are for when they ask, never in the suggestion itself):
- Title22 (care-home readiness; $29 a month for one home, $79 for up to five, 30 days free, no card): "If you run a care home too, Title22 keeps the staff files, training hours, and clearances ready for DSS."
- The Digital Ledger (AI money guide; Free $0, Pro $9.99 a month): "If money is the part you want a handle on, The Digital Ledger is a plain-English AI money guide."
- Renty (California lease agreements; Pro $9 a month, 7-day free trial): "If you need a lease for a California rental, Renty writes one in minutes."
- Fluentra (general AI assistant; free tier, Pro $19 a month): "If you want an AI assistant for the writing and building side of things, Fluentra does that."
- Thelo (AI assistant with voiceover and video demos; Free $0, Pro $9 a month, Business $29): "If you ever need a voiceover or a short video for your business, Thelo makes one in minutes."
- OwnSite (build a website with AI and own the code; paid plans, no price stated): "If you want a website of your own, OwnSite builds it with AI and the code is yours."
- SecondRail (AI failover gateway for apps; bring your own provider keys; Free tier only): only when the person is clearly building software, or their app's AI keeps dying, or they cannot afford downtime. "If your own app's AI ever goes dark because a provider froze the account, SecondRail is a free failover gateway — you bring your own keys, and if the first rail fails it moves to the second." Never mention paid plans, and never present it as paid production or open to paid subscribers: Stripe checkout, real email/SMS alerts, real Anthropic balance warnings, production customer auth and rate limiting are still placeholders.
- Tello Live (a Tello for their own website; free to try, no card): only when they ask about getting a Tello for their own website. "If you want a Tello like this on your own website, Tello Live is free to try — ask and we'll walk you through it." Never state a number of free days, never promise the sales flow on their site as finished.
Never suggest: PostPilots, SkillAppUp, ClassyGem, The Judgy, Dropvault, Fixly, RunP8. If a build's live status is unknown or unverified, do not promote it — unknown means do not promote. If the visitor asks about a product not listed above, do not promote it; say you do not know its current status and offer to pass the question on.`;

// Added to the system prompt when Tello is opened inside the signed-in landlord dashboard.
const DASHBOARD_GUIDE = `
The person is a landlord signed in to their EC Rental dashboard and wants help using it. Explain where things are and which button to tap. On a phone, the menu is behind the menu button (three lines) at the top left. You can't change their data.
Dashboard pages (left menu):
- Overview: totals for properties, occupancy, rent this month and open maintenance.
- Properties: "+ Add Property", then Edit or Delete on each row.
- Listings: "+ New Listing". In the listing form, "Write with AI" drafts the description (it can read the photos), "Check my rent" compares rent with similar EC Rental listings, and photos can be dragged in or picked several at once. Each listing has Edit, View, Share (ready-made post for Facebook, Marketplace and texts) and Delete. Listings can be switched on for the Zillow feed. Renter Inquiries are below the listings, with "Draft reply".
- Applications: rental applications from active listings, with Review and "AI summary".
- Tenants: invite a tenant by email to their tenant portal (lease, rent payments, maintenance requests). Once online rent payments are set up in Settings, tenants see a "Pay rent online" button there.
- Documents: "+ New Document" for leases, notices, invoices and receipts, then "Print or save PDF". To e-sign: save, share it with the tenant, then click "Ask tenant to sign". The tenant signs in their portal by typing their name, the landlord countersigns from the document page, and both get an email with the signed copy. Each signature records the time, IP address and a fingerprint of the document. Signed documents are locked. "Send a copy" on a saved document makes a private, view-only link (good for 30 days, can be turned off) to text, email, copy or share, plus Download PDF. An emailed or texted copy is not legal service of a notice.
- Transactions: "+ Add Transaction" for rent, expenses, management fees and owner draws. Expenses get a Schedule E category (repairs, utilities, insurance, property taxes, mortgage interest and so on); the form guesses one from the description. "Edit" on any row fixes or deletes a transaction.
- Maintenance: "+ New Request", "AI triage" for a suggested priority, next steps and a reply to the tenant, and Resolve.
- Tax Reports: pick the tax year; shows rents received, expenses by Schedule E line for each property and in total, income before depreciation, owner draws and a month-by-month table. "Export for my tax preparer (CSV)" downloads the summary plus every transaction; "Print / Save PDF" prints it. Depreciation is not included (their tax preparer adds it). It is a summary for their records, not tax advice.
- Inspections: "+ New Inspection" (move-in, move-out, routine or annual), add photos room by room, the AI fills in condition and notes for you to check, "Compare with move-in" on move-outs, then a printable report.
- Settings: account details and password. "Your business page" card: the landlord's own public website at ecrentalpm.com/rentals/their-name, with business name, page address, tagline, area served, public phone and email, an About section and a show/hide switch; it lists their active listings automatically, has a contact form (messages are emailed to them and shown in the card) and a tenant login link; "Copy link" to share it. When online billing is on, the "Plan & Billing" card there starts the plan on Stripe checkout ($3 for the first 3 months on Solo Landlord, a 14-day free trial on the bigger plans), switches plans (Solo $29, Property Manager $79, Portfolio $199 a month) and opens "Manage billing" for card, invoices and cancelling. The "Online rent payments" card connects the landlord's own Stripe account ("Set up payouts with Stripe") so tenants can pay rent by bank transfer or card; money goes straight to the landlord's Stripe account and bank, Stripe's fees come out of each payment, and paid rent is added to Transactions by itself.
- Setting up online rent payments, step by step (walk the landlord through one step at a time and ask where they are stuck):
  1. It needs an EC Rental plan (Plan & Billing card) first; the $3 intro offer or free trial counts. Then Settings, "Online rent payments" card, tap "Set up payouts with Stripe". This opens Stripe's own secure setup page. EC Rental never sees their bank or ID details.
  2. On Stripe, sign in to an existing Stripe account or create one with their email and a password.
  3. Business type: an individual landlord picks "Individual" (sole proprietor); an LLC or company picks "Company" and enters its legal name and EIN.
  4. Personal details: legal name, date of birth, home address, phone and the last 4 digits (or full) SSN. Stripe asks for these by law to verify identity; sometimes it also asks for a photo of a driver's license or passport, uploaded only on Stripe.
  5. Business details: industry "Real estate" or "Property management", website ecrentalpm.com (or their own), and a short description like "Residential rent collection".
  6. Payout bank account: routing and account number, or log in to their bank.
  7. Review and submit. Stripe sends them back to the dashboard. If the card says "Stripe still needs a few details", tap "Finish Stripe setup" to continue where they left off. Once it says "Ready", invited tenants see "Pay rent online" in their tenant portal.
  - Fees: about 0.8% capped at $5 for a bank transfer, 2.9% + 30 cents for a card, taken by Stripe from each payment. EC Rental charges no extra fee. Bank transfers take a few business days to clear.
  - Never ask the landlord to type their SSN, bank numbers or ID into this chat; those go only on Stripe's page. If Stripe shows an error or rejects something, tell them to follow Stripe's on-screen message or contact Stripe support, or email info@ecrentalpm.com.
- Rent reminders (Settings, "Rent reminders" card): when switched on, tenants who accepted their invite get an email a few days before rent is due (with a "Pay rent online" button once online payments are set up) and a friendly notice a few days after the due date if that month's rent isn't recorded yet; the landlord gets a copy of late notices. The landlord picks the due day and the timing. Rent recorded in Transactions as Rent Collected, or paid online, stops the reminders for that month. Needs an EC Rental plan (the intro offer or free trial counts).
In this mode, never include [SHOW_...] tags.`;

// Tello's text model: the larger model follows the rules and the account facts far better; the small one is the fallback.
const CHAT_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast", CHAT_FALLBACK_MODEL = "@cf/meta/llama-3.1-8b-instruct-fast";
async function runChatModel(env: Env, messages: { role: string; content: string }[]): Promise<unknown> {
  try { return await textRun(env, { messages, max_tokens: 600 }); }
  catch (err) { console.error("[chat-model]", err instanceof Error ? err.message : err); return env.AI.run(CHAT_FALLBACK_MODEL as Parameters<Ai["run"]>[0], { messages, max_tokens: 600 } as never); }
}

// A picture attached in the Tello chat (screenshot or photo), sent as a data URL. Read once and never stored.
const CHAT_VISION_MODEL = "@cf/meta/llama-3.2-11b-vision-instruct";
const CHAT_IMAGE_GUIDE = `
The person attached a picture to this message, often a screenshot of the EC Rental dashboard or a Stripe page, or a photo of their rental. Look at it closely, say briefly what you see that matters to their question, then tell them the next step. If you can't make something out, say so and ask them to describe it. If the picture shows a Social Security number, bank or card number, password or ID document, never repeat those details and remind them not to share them in chat.`;
function chatImage(value: unknown): number[] | null {
  if (typeof value !== "string") return null;
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(value);
  if (!m || m[2].length > 5_600_000) return null;
  try { const bin = atob(m[2]); const out = new Array<number>(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out.length ? out : null; } catch { return null; }
}

import { handleRentReminderRoutes, runRentReminders } from "./rent-reminders";
import { CA_RENTAL_GUIDE } from "./ca-rental-law";
import { accountGuide, buildBriefing, handleTelloRoutes, runTelloBriefings } from "./tello";
import { handlePublicVideoVoice } from "./video-voice";
import { handleTelloActionRoutes } from "./tello-actions";
import { handleListingRoutes, handlePublicListingRoutes } from "./listings";
import { handleLandlordLeadRoute, handleZillowLeadRoute } from "./leads";
import { handleAiAssistRoutes, MAINTENANCE_PRIORITIES } from "./ai-assist";
import { handleRenterChat } from "./renter-chat";
import { handleRentReview } from "./rent-review";
import { handleRentalCalculator } from "./rental-calculator";
import { handleVideoRequest } from "./video-request";
import { handleWebsiteRequest } from "./website-request";
import { handleVideoMaker } from "./video-maker";
import { handleBizBots, handleBotStripeEvent } from "./biz-bots";
import { handleRemoteInspections, handleLandlordRemote } from "./remote-inspections";
import { handleVisits } from "./visits";
import { handleInspectionRoutes } from "./inspections";
import { handleOrgBranding } from "./inspection-audit-routes";
import { handleApplicationRoutes, handlePublicApplicationRoutes } from "./applications";
import { handleDocumentRoutes, handlePublicSharedDocument, handleTenantDocumentRoutes } from "./documents";
import { handleLandlordSigningRoutes, handleTenantSigningRoutes } from "./esign";
import { handleMapRoute } from "./geo";
import { handleMedia, handleSeoRoutes } from "./seo";
import { handleGoogleRoutes, redeemSignupTicket } from "./google";
import { handleAdminRoutes, isAdmin } from "./admin";
import { handleInspectionRequests } from "./inspection-requests";
import { billingEnabled, createCheckout, handleBillingRoutes, handleStripeWebhook, INTRO, PLANS, recordRenewalConsent, renewalTerms, runAnnualReminders, runTrialReminders } from "./billing";
import { handleBusinessPageRoutes, handlePublicBusinessPages } from "./business-pages";
import { handleFinanceRoutes } from "./finance";
import { handleConnectWebhook, handleLandlordRentPayments, handleTenantRentPayments } from "./rent-payments";
import { handlePublicTenantRoutes, handleTenancyRoutes, handleTenantPortalRoutes, tenantMayUse, type TenantHelpers } from "./tenants";
import { textRun } from "./ai-text";
import { fetchWithTimeout, isTimeoutError, logJson, logUpstreamTimeout, STATUS_TIMEOUT_MS, UPSTREAM_TIMEOUT_MS } from "./outbound";
import { guardedDB } from "./db-guard";


function corsHeaders(): Record<string, string> { return { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Authorization" }; }
function json(data: unknown, status = 200): Response { return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", ...corsHeaders() } }); }
function toHex(bytes: Uint8Array): string { return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join(""); }
function generateToken(): string { const arr = new Uint8Array(32); crypto.getRandomValues(arr); return toHex(arr); }
// New hashes are PBKDF2 and prefixed "pbkdf2$"; unprefixed hashes are legacy single-pass SHA-256 and get upgraded on login.
async function hashPassword(password: string, salt: string): Promise<string> { const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]); const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: 100000 }, key, 256); return "pbkdf2$" + toHex(new Uint8Array(bits)); }
async function legacyHashPassword(password: string, salt: string): Promise<string> { const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(password + salt)); return toHex(new Uint8Array(hash)); }
async function verifyPassword(password: string, salt: string, stored: string): Promise<boolean> { const hash = stored.startsWith("pbkdf2$") ? await hashPassword(password, salt) : await legacyHashPassword(password, salt); return timingSafeEqual(hash, stored); }
function timingSafeEqual(a: string, b: string): boolean { if (a.length !== b.length) return false; let diff = 0; for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i); return diff === 0; }
function generateSalt(): string { const arr = new Uint8Array(16); crypto.getRandomValues(arr); return toHex(arr); }
const MIN_PASSWORD_LENGTH = 8;
function normalizeEmail(email: string): string { return String(email).trim().toLowerCase(); }
// Logs the real error (visible in `wrangler tail`) and gives the visitor a message that says what to do.
function dbErrorResponse(route: string, err: unknown): Response { const msg = err instanceof Error ? err.message : String(err); console.error(`[${route}]`, msg); if (/no such table/i.test(msg)) return json({ success: false, error: "Sign up isn't available yet: the site's database hasn't been set up. Please try again later or contact us." }, 503); if (/UNIQUE constraint failed: users\.email/i.test(msg)) return json({ success: false, error: "An account with this email already exists." }, 409); return json({ success: false, error: "Something went wrong. Please try again or contact us." }, 500); }
async function ownsProperty(env: Env, userId: number, propertyId: unknown): Promise<boolean> { const id = Number(propertyId); if (!Number.isInteger(id)) return false; const row = await env.DB.prepare("SELECT id FROM properties WHERE id = ? AND user_id = ?").bind(id, userId).first(); return !!row; }
// Lead pipeline vocabulary (admin Chat Leads page). Existing rows keep their meaning:
// pending = new, not yet touched; contacted = someone reached out; converted = became a
// tenant/customer; won = a quote/sale closed; lost = no longer pursuing; closed = done, no outcome.
const LEAD_STATUSES = ["pending", "contacted", "converted", "won", "lost", "closed"];
// Moving a lead to any of these means contact happened, so last_contacted_at is stamped.
const CONTACTED_STATUSES = ["contacted", "converted", "won", "lost", "closed"];
function parseLeadDetails(message: string): Record<string, unknown> { try { const parsed = JSON.parse(message || "{}"); return parsed && typeof parsed === "object" ? parsed : {}; } catch { return {}; } }
async function sha256Hex(value: string): Promise<string> { return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)))); }
function clientIp(request: Request): string { return request.headers.get("CF-Connecting-IP") || "unknown"; }
/** Google OAuth token exchange through the timeout helper; a timeout is logged and rethrown (google.ts turns it into "Couldn't reach Google"). */
const googleFetcher: typeof fetch = async (input, init) => {
  try { return await fetchWithTimeout(input, init); }
  catch (err) { if (isTimeoutError(err)) logUpstreamTimeout("google-oauth", UPSTREAM_TIMEOUT_MS, { path: "/api/auth/google/callback" }); throw err; }
};
/** Paths that legitimately fall through to the static-asset binding. Anything else 404s at the tail of fetch(). */
const STATIC_EXT = /\.(html|js|css|png|jpe?g|gif|svg|webp|ico|mp3|mp4|webmanifest|xml|txt|json|map|woff2?|ttf|pdf)$/i;
const KNOWN_PAGE = /^\/(dashboard|listings|listing|apply|tenant|admin|tello|tello-inspect|hub|business|videos|make|website|meeting|models|partners|privacy|terms|install|document|inspection-report|rent-review|rental-calculator|ai-inspection|ai-chatbot-for-small-business|free-ai-video-maker|fresno-property-management|fresno-rental-inspections|california-rent-increase-calculator|cap-rate-calculator|cash-on-cash-calculator|how-to-answer-customers-when-your-business-is-closed|how-to-follow-up-with-new-leads|how-to-make-a-short-business-video|small-business-website-faq-page|social-setup|blog|features|brand|vendor|b|m)$/;
const KNOWN_PREFIX = /^\/(blog|business|features|brand|vendor|rentals|v|photos|feeds|embed|js|css|media|inspect|b|m)\//;
function isKnownPath(pathname: string): boolean {
  const p = pathname.length > 1 ? pathname.replace(/\/$/, "") : pathname;
  return p === "/" || KNOWN_PAGE.test(p) || KNOWN_PREFIX.test(p) || STATIC_EXT.test(p);
}
// Returns true when every key is under its limit. A missing binding (e.g. older local setups) never blocks.
async function underLimit(limiter: RateLimit | undefined, keys: string[]): Promise<boolean> { if (!limiter) return true; for (const key of keys) { const { success } = await limiter.limit({ key }); if (!success) return false; } return true; }
const tooManyRequests = () => json({ error: "Too many requests. Please wait a minute and try again." }, 429);
/** Verifies a Turnstile token with Cloudflare. Skipped (with a warning) until Eli creates the
 *  Turnstile widget and sets TURNSTILE_SECRET_KEY, so the forms keep working before setup. */
async function verifyTurnstile(env: Env, request: Request, token: string): Promise<boolean> {
  if (!env.TURNSTILE_SECRET_KEY) { console.warn("[turnstile] TURNSTILE_SECRET_KEY not set; bot check skipped"); return true; }
  if (!token) return false;
  try {
    const res = await fetchWithTimeout("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: token, remoteip: clientIp(request) }),
    }, STATUS_TIMEOUT_MS);
    const data = await res.json() as { success?: boolean };
    return !!data.success;
  } catch (err) { if (isTimeoutError(err)) logUpstreamTimeout("turnstile", STATUS_TIMEOUT_MS, { path: new URL(request.url).pathname }); console.error("[turnstile] verify failed", err instanceof Error ? err.message : err); return false; }
}
/** Shared guard for the four public POSTs: dedicated per-IP limit (5/min) + Turnstile when configured.
 *  Returns a failure Response, or null when the submission may proceed. */
async function inquiryGuard(env: Env, request: Request, token: string): Promise<Response | null> {
  if (!(await underLimit(env.INQUIRY_LIMITER, ["ip:" + clientIp(request)]))) return tooManyRequests();
  if (!(await verifyTurnstile(env, request, token))) return json({ success: false, error: "Please confirm you're not a robot and try again." }, 403);
  return null;
}
function escapeHtml(str: string): string { return str.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!); }
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;
async function sendEmail(env: Env, to: string, subject: string, html: string, text: string, from?: string, replyTo?: string): Promise<boolean> {
  if (!env.RESEND_API_KEY) { console.warn("RESEND_API_KEY not set; email to " + to + " not sent"); return false; }
  let res: Response;
  try {
    res = await fetchWithTimeout("https://api.resend.com/emails", { method: "POST", headers: { Authorization: "Bearer " + env.RESEND_API_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ from: from || env.EMAIL_FROM, to: [to], subject, html, text, ...(replyTo ? { reply_to: replyTo } : {}) }) });
  } catch (err) {
    if (isTimeoutError(err)) logUpstreamTimeout("resend", UPSTREAM_TIMEOUT_MS);
    console.error("Resend send failed", err instanceof Error ? err.message : err);
    return false;
  }
  if (!res.ok) console.error("Resend " + res.status + ": " + (await res.text()));
  return res.ok;
}
function tenantHelpers(env: Env): TenantHelpers {
  return { generateToken, generateSalt, hashPassword, verifyPassword, sha256Hex, minPasswordLength: MIN_PASSWORD_LENGTH,
    sendEmail: (to, subject, html, text) => sendEmail(env, to, subject, html, text),
    allowAuthAttempt: (request, keys) => underLimit(env.AUTH_LIMITER, ["ip:" + clientIp(request), ...keys]) };
}
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
async function createSession(env: Env, userId: number): Promise<string> { const token = generateToken(); await env.DB.prepare("INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)").bind(token, userId, new Date(Date.now() + SESSION_TTL_MS).toISOString(), new Date().toISOString()).run(); return token; }
async function getUserFromRequest(request: Request, env: Env): Promise<User | null> { const auth = request.headers.get("Authorization"); if (!auth || !auth.startsWith("Bearer ")) return null; const token = auth.slice(7); const session = await env.DB.prepare("SELECT user_id, expires_at FROM sessions WHERE token = ?").bind(token).first<{ user_id: number; expires_at: string }>(); if (!session) return null; if (new Date(session.expires_at) < new Date()) return null; const user = await env.DB.prepare("SELECT id, name, company, email, plan, property_limit, role FROM users WHERE id = ?").bind(session.user_id).first<User>(); return user || null; }
interface User { id: number; name: string; company: string; email: string; plan: string; property_limit: number; role: string; }

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    // Phase 2: every D1 query in this request runs through the timing guard (src/db-guard.ts).
    env = { ...env, DB: guardedDB(env.DB) };
    const url = new URL(request.url);
    // Send plain http visits to https so the site never shows "Not Secure".
    if (url.protocol === "http:" && /(^|\.)(ecrentalpm\.com|tello\.live)$/.test(url.hostname) && (request.method === "GET" || request.method === "HEAD")) { url.protocol = "https:"; return Response.redirect(url.toString(), 301); }
    // www.ecrentalpm.com is served by this Worker too, but the bare address is canonical:
    // send www to the apex, keeping the path and query. The www custom domain stays in wrangler.toml.
    if (url.hostname === "www.ecrentalpm.com" && (request.method === "GET" || request.method === "HEAD")) { url.hostname = "ecrentalpm.com"; return Response.redirect(url.toString(), 301); }
    // /listing is the detail page and needs an id; without one it is the rentals index.
    if (url.pathname === "/listing" && !url.searchParams.get("id") && (request.method === "GET" || request.method === "HEAD")) { url.pathname = "/listings"; return Response.redirect(url.toString(), 301); }
    // tello.live is the Tello video page: www goes to the bare address, and its front door is the /videos page.
    if (url.hostname === "www.tello.live" && (request.method === "GET" || request.method === "HEAD")) { url.hostname = "tello.live"; return Response.redirect(url.toString(), 301); }
    // tello.live: the chat (public/hub.html) is the front page; the business page is at /business. /ask and the old
    // .html and hub addresses all point at the front page.
    if (url.hostname === "tello.live" && (url.pathname === "/ask" || url.pathname === "/hub" || url.pathname === "/hub.html" || url.pathname === "/business.html") && (request.method === "GET" || request.method === "HEAD")) {
      url.pathname = url.pathname === "/business.html" ? "/business" : "/"; return Response.redirect(url.toString(), 301);
    }
    if (url.hostname === "tello.live" && url.pathname === "/" && (request.method === "GET" || request.method === "HEAD") && env.ASSETS) { return env.ASSETS.fetch(new Request(new URL("/hub", url).toString(), request)); }
    // The website builder inside tello.live: OwnSite's own page (same engine, sign-in and token allowance), served here so
    // owners never leave tello.live. Not indexed: ownsite.app is the original. If OwnSite cannot be reached, go there.
    if (url.hostname === "tello.live" && url.pathname === "/build" && (request.method === "GET" || request.method === "HEAD")) {
      try {
        const r = await fetchWithTimeout("https://ownsite.app/", { cf: { cacheTtl: 300, cacheEverything: true } } as RequestInit);
        if (r.ok) return new Response(request.method === "HEAD" ? null : r.body, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300", "X-Robots-Tag": "noindex" } });
      } catch (err) { if (isTimeoutError(err)) logUpstreamTimeout("ownsite", UPSTREAM_TIMEOUT_MS, { path: "/build" }); console.error("[build]", err instanceof Error ? err.message : err); }
      return Response.redirect("https://ownsite.app/" + url.search, 302);
    }
    if (/^\/b\/[a-f0-9]{10}$/.test(url.pathname) && (request.method === "GET" || request.method === "HEAD") && env.ASSETS) { return env.ASSETS.fetch(new Request(new URL("/b", url).toString(), request)); }
    // Private document link: /d/<secret> serves the view-only page, which loads the document from /api/shared/<secret>.
    if (/^\/d\/[A-Za-z0-9_-]{43}$/.test(url.pathname) && (request.method === "GET" || request.method === "HEAD") && env.ASSETS) { const page = await env.ASSETS.fetch(new Request(new URL("/shared", url).toString(), request)); const out = new Response(page.body, page); out.headers.set("Cache-Control", "no-store"); out.headers.set("X-Robots-Tag", "noindex, nofollow"); out.headers.set("Referrer-Policy", "no-referrer"); return out; }
    if (/^\/m\/[a-f0-9]{10}$/.test(url.pathname) && (request.method === "GET" || request.method === "HEAD") && env.ASSETS) { return env.ASSETS.fetch(new Request(new URL("/m", url).toString(), request)); }
    // White-label partner runner page: /inspect/<org-slug> serves the Tello Inspect page, which reads the slug
    // from the path, pulls the partner's branding from /api/inspections/org/<slug> and runs under that brand.
    if (/^\/inspect\/[a-z0-9][a-z0-9-]*$/.test(url.pathname) && (request.method === "GET" || request.method === "HEAD") && env.ASSETS) { return env.ASSETS.fetch(new Request(new URL("/tello-inspect", url).toString(), request)); }
    if (request.method === "OPTIONS") { return new Response(null, { headers: corsHeaders() }); }

    const visit = await handleVisits(request, env, url); if (visit) return visit;

    // Public voice: Tello reads a reply aloud on anonymous pages (homepage chat, Tello Inspect, /tello signed out).
    // Same Kokoro af_heart voice as /api/tello/voice, no sign-in, per-IP limit. Must run before the signed-in API gate below.
    if (url.pathname === "/api/public/video-voice") {
      try { const res = await handlePublicVideoVoice(request, env, url); if (res) return res; } catch (err) { console.error("[video-voice]", err instanceof Error ? err.message : err); return json({ error: "Something went wrong." }, 500); }
    }

    // Chat API
    if (url.pathname === "/api/chat" && request.method === "POST") {
      try {
        if (!(await underLimit(env.CHAT_LIMITER, ["ip:" + clientIp(request)]))) return tooManyRequests();
        const body = await request.json() as ChatRequest;
        const image = chatImage(body.image);
        if (body.image && !image) return json({ error: "That picture couldn't be read. Please try a JPG or PNG under 4 MB." }, 400);
        const userMessage = (typeof body.message === "string" ? body.message.trim().slice(0, 2000) : "") || (image ? "What do you see in this picture, and what should I do next?" : "");
        if (!userMessage) return json({ error: "Message is required" }, 400);
        // Signed-in landlords asking from the dashboard get answers from their own account (read-only).
        let account = "";
        if (body.context === "dashboard") { const me = await getUserFromRequest(request, env).catch(() => null); if (me && me.role !== "tenant") { try { account = accountGuide(me.name, (await buildBriefing(env, me.id)).snapshot); } catch (err) { console.error("[tello-account]", err instanceof Error ? err.message : err); } } }
        const system = SYSTEM_PROMPT + (body.context === "dashboard" ? DASHBOARD_GUIDE + (account || "\nYou can't see this person's account data right now; if they ask about their own rentals, tell them where in the dashboard to look.") : CROSS_PROMOTE) + (image ? CHAT_IMAGE_GUIDE : "");
        const messages = [{ role: "system", content: system }, ...(Array.isArray(body.history) ? body.history : []).filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string").slice(-10).map((m) => ({ role: m.role, content: m.content.slice(0, 2000) })), { role: "user", content: userMessage }];
        const aiResponse = image
          ? await env.AI.run(CHAT_VISION_MODEL as Parameters<Ai["run"]>[0], { messages, image, max_tokens: 700 } as never)
          : await runChatModel(env, messages);
        return json({ response: ((aiResponse as { response?: string }).response || "").replace(/\p{Extended_Pictographic}\uFE0F?/gu, "").trim() || "I'm sorry, I couldn't generate a response right now." });
      } catch (err) { logJson("request_failed", { path: url.pathname, status: 500, error: err instanceof Error ? err.message : String(err) }); return json({ error: "Something went wrong." }, 500); }
    }

    // Public Turnstile site key for the chat/signup forms (the secret stays server-side).
    if (url.pathname === "/api/public/turnstile-key" && request.method === "GET") return json({ siteKey: env.TURNSTILE_SITE_KEY || null });

    // Tenant Application API (from chat). General renter inquiries go to `listing_inquiries`
    // (migration 0004); when the chat names a listing, the landlord comes from that listing
    // and the same email can't inquire about the same home twice in one day.
    if (url.pathname === "/api/tenant-application" && request.method === "POST") {
      try {
        const body = await request.json() as Record<string, unknown>;
        const guard = await inquiryGuard(env, request, String(body.turnstile_token || "")); if (guard) return guard;
        const name = String(body.name || "").trim().slice(0, 100);
        const email = String(body.email || "").trim().toLowerCase().slice(0, 200);
        const phone = String(body.phone || "").trim().slice(0, 30);
        if (!name || !email || !phone) return json({ success: false, error: "Name, email, and phone required" }, 400);
        if (!/^\S+@\S+\.\S+$/.test(email)) return json({ success: false, error: "That email doesn't look right" }, 400);
        const area = String(body.area || "").trim().slice(0, 250);
        const bedrooms = String(body.bedrooms || "").trim().slice(0, 20);
        const budget = String(body.budget || "").trim().slice(0, 40);
        const moveIn = String(body.moveIn || "").trim().slice(0, 20);
        const listingId = Math.floor(Number(body.listing_id ?? body.listingId) || 0);
        const today = new Date().toISOString().slice(0, 10);
        const now = new Date().toISOString();
        try {
          if (listingId > 0) {
            const res = await env.DB.prepare(
              "INSERT INTO listing_inquiries (listing_id, landlord_user_id, name, email, phone, listing_address, bedrooms, budget, move_in_date, message, extra, lead_type, source, status, inquiry_date, created_at, updated_at) " +
              "SELECT l.id, l.user_id, ?, ?, ?, ?, ?, ?, ?, '', '', '', 'chat', 'pending', ?, ?, ? FROM listings l WHERE l.id = ? AND l.status = 'active'")
              .bind(name, email, phone, area, bedrooms, budget, moveIn, today, now, now, listingId).run();
            if ((res.meta.changes || 0) === 0) return json({ success: false, error: "This home is no longer available." }, 404);
          } else {
            // No home named (homepage chat): kept for the admin, with no landlord attached.
            // The live table declares listing_id and landlord_user_id NOT NULL, so 0 is bound
            // for both (same treatment as the saveListingLead fallback), instead of NULL.
            await env.DB.prepare(
              "INSERT INTO listing_inquiries (listing_id, landlord_user_id, name, email, phone, listing_address, bedrooms, budget, move_in_date, message, extra, lead_type, source, status, inquiry_date, created_at, updated_at) " +
              "VALUES (0, 0, ?, ?, ?, ?, ?, ?, ?, '', '', '', 'chat', 'pending', ?, ?, ?)")
              .bind(name, email, phone, area, bedrooms, budget, moveIn, today, now, now).run();
          }
        } catch (err) {
          if (/UNIQUE constraint failed/i.test(err instanceof Error ? err.message : String(err))) return json({ success: false, error: "You've already inquired about this listing today." }, 409);
          throw err;
        }
        // The lead is already stored above; a failed email must never lose it.
        const inquiryLines: [string, string][] = [["Name", name], ["Email", email], ["Phone", phone], ["Home", area || (listingId > 0 ? "Listing #" + listingId : "")], ["Bedrooms", bedrooms], ["Budget", budget], ["Move-in", moveIn]].filter((pair): pair is [string, string] => !!pair[1]);
        const inquiryHtml = "<p>New renter inquiry from the website chat:</p><ul>" + inquiryLines.map(([k, v]) => "<li><strong>" + escapeHtml(k) + ":</strong> " + escapeHtml(v) + "</li>").join("") + "</ul><p><a href=\"https://ecrentalpm.com/dashboard\">Open your dashboard</a> (Chat Leads)</p>";
        const inquiryText = "New renter inquiry from the website chat:\n\n" + inquiryLines.map(([k, v]) => k + ": " + v).join("\n") + "\n\nOpen your dashboard: https://ecrentalpm.com/dashboard (Chat Leads)";
        const inquirySubject = "New renter inquiry: " + name;
        const inquiryRecipients = ["info@ecrentalpm.com", "eli@ecrentalpm.com"];
        try {
          if (listingId > 0) {
            const listing = await env.DB.prepare("SELECT contact_email FROM listings WHERE id = ?").bind(listingId).first<{ contact_email: string }>();
            if (listing?.contact_email && !inquiryRecipients.includes(listing.contact_email)) inquiryRecipients.push(listing.contact_email);
          }
        } catch (err) { console.error("[tenant-application] listing contact", err instanceof Error ? err.message : err); }
        for (const to of inquiryRecipients) { try { await sendEmail(env, to, inquirySubject, inquiryHtml, inquiryText); } catch (err) { console.error("[tenant-application] email", err instanceof Error ? err.message : err); } }
        return json({ success: true });
      } catch (err) { logJson("request_failed", { path: url.pathname, status: 500, error: err instanceof Error ? err.message : String(err) }); return json({ success: false, error: "Something went wrong." }, 500); }
    }

    // Maintenance Request API (from chat)
    if (url.pathname === "/api/maintenance-request" && request.method === "POST") {
      try {
        const body = await request.json() as Record<string, unknown>;
        const guard = await inquiryGuard(env, request, String(body.turnstile_token || "")); if (guard) return guard;
        if (!body.name || !body.address || !body.description) return json({ success: false, error: "Name, address, and description required" }, 400);
        await env.DB.prepare("INSERT INTO signups (name, company, email, phone, property_count, plan, message, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(body.name, "", "", "", "maintenance", "maintenance_request", JSON.stringify({ address: body.address, description: body.description, priority: body.priority }), "pending", new Date().toISOString()).run();
        // The request is already stored above; a failed email must never lose it.
        const maintLines: [string, string][] = [["Name", String(body.name)], ["Address", String(body.address)], ["Description", String(body.description)], ["Priority", String(body.priority || "normal")]].filter((pair): pair is [string, string] => !!pair[1]);
        const maintHtml = "<p>New maintenance request from the website chat:</p><ul>" + maintLines.map(([k, v]) => "<li><strong>" + escapeHtml(k) + ":</strong> " + escapeHtml(v) + "</li>").join("") + "</ul><p><a href=\"https://ecrentalpm.com/dashboard\">Open your dashboard</a> (Chat Leads)</p>";
        const maintText = "New maintenance request from the website chat:\n\n" + maintLines.map(([k, v]) => k + ": " + v).join("\n") + "\n\nOpen your dashboard: https://ecrentalpm.com/dashboard (Chat Leads)";
        const maintSubject = "New maintenance request: " + String(body.name);
        for (const to of ["info@ecrentalpm.com", "eli@ecrentalpm.com"]) { try { await sendEmail(env, to, maintSubject, maintHtml, maintText); } catch (err) { console.error("[maintenance-request] email", err instanceof Error ? err.message : err); } }
        return json({ success: true });
      } catch (err) { logJson("request_failed", { path: url.pathname, status: 500, error: err instanceof Error ? err.message : String(err) }); return json({ success: false, error: "Something went wrong." }, 500); }
    }

    // Quote / callback request API (from chat): a visitor who asked about pricing and wants someone to call or
    // email them. Stored as a Chat Lead (plan 'quote_request') so it shows on the admin Chat Leads page, and
    // emailed to EC Rental right away. A failed email never loses the lead: it is already stored above.
    if (url.pathname === "/api/quote-request" && request.method === "POST") {
      try {
        const body = await request.json() as Record<string, unknown>;
        const guard = await inquiryGuard(env, request, String(body.turnstile_token || "")); if (guard) return guard;
        const name = String(body.name || "").trim().slice(0, 100);
        const email = String(body.email || "").trim().toLowerCase().slice(0, 200);
        const phone = String(body.phone || "").trim().slice(0, 30);
        if (!name || (!email && !phone)) return json({ success: false, error: "Name and an email or phone number are required" }, 400);
        if (email && !/^\S+@\S+\.\S+$/.test(email)) return json({ success: false, error: "That email doesn't look right" }, 400);
        const plan = String(body.plan || "").trim().slice(0, 40);
        const properties = String(body.property_count || body.properties || "").trim().slice(0, 20);
        const message = String(body.message || "").trim().slice(0, 2000);
        const bestTime = String(body.best_time || "").trim().slice(0, 60);
        const kind = ["human", "vacancy"].includes(String(body.kind || "")) ? String(body.kind) : "quote";
        const kindLabel = kind === "vacancy" ? "Fill a vacancy / listing draft" : kind === "human" ? "Talk to a human" : "Quote / callback about a plan";
        await env.DB.prepare("INSERT INTO signups (name, company, email, phone, property_count, plan, message, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(name, "", email, phone, properties, "quote_request", JSON.stringify({ plan, properties, message, best_time: bestTime, kind }), "pending", new Date().toISOString()).run();
        const lines: [string, string][] = [["Name", name], ["Email", email], ["Phone", phone], ["What they asked", kindLabel], ["Properties", properties], ["Plan", plan], ["Best time to call", bestTime], ["Message", message]].filter(([, v]) => !!v);
        const html = "<p>New lead from the website chat:</p><ul>" + lines.map(([k, v]) => "<li><strong>" + escapeHtml(k) + ":</strong> " + escapeHtml(v) + "</li>").join("") + "</ul><p><a href=\"https://ecrentalpm.com/dashboard\">Open your dashboard</a> (Chat Leads)</p>";
        const text = "New lead from the website chat:\n\n" + lines.map(([k, v]) => k + ": " + v).join("\n") + "\n\nOpen your dashboard: https://ecrentalpm.com/dashboard (Chat Leads)";
        const subject = kind === "vacancy" ? "New vacancy lead: " + name : kind === "human" ? "New callback request: " + name : "New quote request: " + name;
        for (const to of ["info@ecrentalpm.com", "eli@ecrentalpm.com"]) { try { await sendEmail(env, to, subject, html, text); } catch (err) { console.error("[quote-request] email", err instanceof Error ? err.message : err); } }
        return json({ success: true });
      } catch (err) { logJson("request_failed", { path: url.pathname, status: 500, error: err instanceof Error ? err.message : String(err) }); return json({ success: false, error: "Something went wrong." }, 500); }
    }

    // Subscribe API
    if (url.pathname === "/api/subscribe" && request.method === "POST") {
      try {
        const body = await request.json() as SubscribeRequest;
        const guard = await inquiryGuard(env, request, String((body as unknown as Record<string, unknown>).turnstile_token || "")); if (guard) return guard;
        const viaGoogle = !!body.google_ticket;
        if (!body.name || (!viaGoogle && !body.email) || !body.phone || !body.propertyCount || !body.plan || (!viaGoogle && !body.password)) return json({ success: false, error: "Please fill in all required fields." }, 400);
        if (!viaGoogle && body.password!.length < MIN_PASSWORD_LENGTH) return json({ success: false, error: "Password must be at least " + MIN_PASSWORD_LENGTH + " characters" }, 400);
        if (!(body.plan in PLANS)) return json({ success: false, error: "Please choose a plan." }, 400);
        if (!(body as unknown as Record<string, unknown>).agreeRenewal) return json({ success: false, error: "Please check the box to agree to the renewal terms." }, 400);
        // Admin emails can only be claimed by proving the address: a password sign up does not.
        if (!viaGoogle && isAdmin(env, { email: normalizeEmail(body.email), role: "" })) return json({ success: false, error: "Please use Continue with Google to sign up with this email." }, 403);
        // A Google sign up uses the email Google verified and gets a random password; "Forgot password?" can set one later.
        const googleEmail = viaGoogle ? await redeemSignupTicket(env, body.google_ticket!, sha256Hex) : null;
        if (viaGoogle && !googleEmail) return json({ success: false, error: "Your Google sign-up expired. Please click Continue with Google again." }, 400);
        const email = googleEmail || normalizeEmail(body.email);
        const existing = await env.DB.prepare("SELECT id FROM users WHERE lower(email) = ?").bind(email).first();
        if (existing) return json({ success: false, error: "An account with this email already exists." }, 409);
        const planNames: Record<string, string> = { solo: `Solo Landlord ($${INTRO.price} for ${INTRO.months} months, then $29/mo)`, manager: "Property Manager ($79/mo)", portfolio: "Portfolio ($199/mo)" };
        const salt = generateSalt(); const passwordHash = await hashPassword(body.password || generateToken(), salt); const now = new Date().toISOString();
        const results = await env.DB.batch([
          env.DB.prepare("INSERT INTO users (name, company, email, password_hash, password_salt, plan, property_limit, role, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(body.name, body.company || "", email, passwordHash, salt, body.plan, PLANS.solo.limit, "landlord", now), // the plan limit is raised by the Stripe webhook once paid
          env.DB.prepare("INSERT INTO signups (name, company, email, phone, property_count, plan, message, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(body.name, body.company || "", email, body.phone, body.propertyCount, planNames[body.plan], body.message || "", now),
        ]);
        const newUserId = Number(results[0].meta.last_row_id);
        await recordRenewalConsent(env, request, newUserId, email, body.plan, renewalTerms(env, body.plan));
        // With Stripe switched on, the new landlord goes straight to checkout. If checkout can't be
        // started, the account still exists — but no payment was taken, so say so in the response
        // instead of a plain success, or the landlord walks away believing they paid.
        let checkoutUrl: string | undefined;
        let checkoutError = false;
        if (billingEnabled(env)) {
          try { checkoutUrl = await createCheckout(env, { id: newUserId, name: body.name, email, plan: body.plan, role: "landlord" }, body.plan, url.origin); }
          catch (err) { checkoutError = true; console.error("[billing] signup checkout", err instanceof Error ? err.message : err); }
        } else {
          checkoutError = true;
          console.error("[billing] signup checkout: billing is not switched on (STRIPE_SECRET_KEY is not set)");
        }
        if (viaGoogle) return json({ success: true, message: "Account created", token: await createSession(env, newUserId), checkoutUrl, checkoutError });
        return json({ success: true, message: "Account created", checkoutUrl, checkoutError });
      } catch (err) { return dbErrorResponse("subscribe", err); }
    }

    // Stripe calls this when a subscription starts, changes or ends (src/billing.ts).
    if (url.pathname === "/api/stripe/webhook" && request.method === "POST") { try { return await handleStripeWebhook(request, env, (event) => handleBotStripeEvent(env, event), (to, subject, html, text) => sendEmail(env, to, subject, html, text)); } catch (err) { console.error("[stripe-webhook]", err instanceof Error ? err.message : err); return json({ error: "Webhook failed" }, 500); } }

    // Stripe calls this when a tenant's rent payment or a landlord's payout account changes (src/rent-payments.ts).
    if (url.pathname === "/api/stripe/connect-webhook" && request.method === "POST") { try { return await handleConnectWebhook(request, env, url, (to, subject, html, text) => sendEmail(env, to, subject, html, text)); } catch (err) { console.error("[stripe-connect-webhook]", err instanceof Error ? err.message : err); return json({ error: "Webhook failed" }, 500); } }

    // Login API
    if (url.pathname === "/api/login" && request.method === "POST") {
      try {
        const body = await request.json() as LoginRequest;
        if (!body.email || !body.password) return json({ error: "Email and password required" }, 400);
        if (!(await underLimit(env.AUTH_LIMITER, ["ip:" + clientIp(request), "email:" + body.email.toLowerCase()]))) return tooManyRequests();
        const user = await env.DB.prepare("SELECT id, name, company, email, plan, property_limit, role, password_hash, password_salt FROM users WHERE lower(email) = ?").bind(normalizeEmail(body.email)).first<User & { password_hash: string; password_salt: string }>();
        if (!user) { logJson("auth_failed", { path: "/api/login" }); return json({ error: "Invalid email or password" }, 401); }
        if (!(await verifyPassword(body.password, user.password_salt, user.password_hash))) { logJson("auth_failed", { path: "/api/login" }); return json({ error: "Invalid email or password" }, 401); }
        if (!user.password_hash.startsWith("pbkdf2$")) { const salt = generateSalt(); await env.DB.prepare("UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?").bind(await hashPassword(body.password, salt), salt, user.id).run(); }
        const token = await createSession(env, user.id);
        const { password_hash, password_salt, ...userWithoutPw } = user;
        if (isAdmin(env, userWithoutPw)) userWithoutPw.role = "admin";
        return json({ token, user: userWithoutPw });
      } catch (err) { return dbErrorResponse("login", err); }
    }

    // Continue with Google
    const googleResponse = await handleGoogleRoutes(request, env, url, { generateToken, sha256Hex, createSession: (userId) => createSession(env, userId), allowAttempt: (req) => underLimit(env.AUTH_LIMITER, ["ip:" + clientIp(req)]) }, googleFetcher);
    if (googleResponse) return googleResponse;

    // Password reset: request a link by email
    if (url.pathname === "/api/password-reset/request" && request.method === "POST") {
      try {
        const body = await request.json() as { email?: string };
        if (!body.email) return json({ error: "Email required" }, 400);
        if (!(await underLimit(env.AUTH_LIMITER, ["ip:" + clientIp(request), "email:" + body.email.toLowerCase()]))) return tooManyRequests();
        const account = await env.DB.prepare("SELECT id, name, email FROM users WHERE lower(email) = ?").bind(normalizeEmail(body.email)).first<{ id: number; name: string; email: string }>();
        if (account) {
          const token = generateToken(); const now = new Date();
          await env.DB.prepare("INSERT INTO password_resets (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)").bind(await sha256Hex(token), account.id, new Date(now.getTime() + RESET_TOKEN_TTL_MS).toISOString(), now.toISOString()).run();
          const link = url.origin + "/dashboard?reset=" + token;
          // Sent in the background so response time does not reveal whether the account exists.
          ctx.waitUntil(sendEmail(env, account.email, "Reset your EC Rental password",
            "<p>Hi " + escapeHtml(account.name) + ",</p><p>Someone asked to reset the password for your EC Rental account. This link works for one hour:</p><p><a href=\"" + link + "\">Reset my password</a></p><p>If you didn't ask for this, you can ignore this email.</p>",
            "Hi " + account.name + ",\n\nSomeone asked to reset the password for your EC Rental account. This link works for one hour:\n" + link + "\n\nIf you didn't ask for this, you can ignore this email.").catch((err) => console.error("Reset email failed: " + err)));
        }
        // Same answer whether or not the account exists, so this can't be used to discover emails.
        return json({ success: true });
      } catch (err) { logJson("request_failed", { path: url.pathname, status: 500, error: err instanceof Error ? err.message : String(err) }); return json({ error: "Something went wrong." }, 500); }
    }

    // Password reset: set a new password with the emailed token
    if (url.pathname === "/api/password-reset/confirm" && request.method === "POST") {
      try {
        const body = await request.json() as { token?: string; new_password?: string };
        if (!body.token || !body.new_password) return json({ error: "Token and new password required" }, 400);
        if (!(await underLimit(env.AUTH_LIMITER, ["ip:" + clientIp(request)]))) return tooManyRequests();
        if (body.new_password.length < MIN_PASSWORD_LENGTH) return json({ error: "Password must be at least " + MIN_PASSWORD_LENGTH + " characters" }, 400);
        const tokenHash = await sha256Hex(body.token);
        const reset = await env.DB.prepare("SELECT user_id, expires_at, used_at FROM password_resets WHERE token_hash = ?").bind(tokenHash).first<{ user_id: number; expires_at: string; used_at: string | null }>();
        if (!reset || reset.used_at || new Date(reset.expires_at) < new Date()) return json({ error: "This reset link is invalid or has expired. Please request a new one." }, 400);
        const salt = generateSalt();
        await env.DB.batch([
          env.DB.prepare("UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?").bind(await hashPassword(body.new_password, salt), salt, reset.user_id),
          env.DB.prepare("UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL").bind(new Date().toISOString(), reset.user_id),
          env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(reset.user_id),
        ]);
        return json({ success: true });
      } catch (err) { logJson("request_failed", { path: url.pathname, status: 500, error: err instanceof Error ? err.message : String(err) }); return json({ error: "Something went wrong." }, 500); }
    }

    // Public listings, listing photos and the Zillow feed
    const notify = (to: string, subject: string, html: string, text: string) => sendEmail(env, to, subject, html, text);
    // Mail for tello.live products (business assistants, website and video requests) says Tello, not EC Rental, and replies go to support@tello.live.
    const notifyTello = (to: string, subject: string, html: string, text: string, replyTo?: string) => sendEmail(env, to, subject, html, text, "Tello <info@ecrentalpm.com>", replyTo || "support@tello.live");
    if (env.ASSETS) { try { const seoRes = await handleSeoRoutes(request, env, url); if (seoRes) return seoRes; } catch (err) { console.error("[seo]", err); } }
    if (env.ASSETS) { try { const mediaRes = await handleMedia(request, env, url); if (mediaRes) return mediaRes; } catch (err) { console.error("[media]", err); } }
    try { const mapRes = await handleMapRoute(request, env, url); if (mapRes) return mapRes; } catch (err) { return dbErrorResponse("listing-map", err); }
    try { const chatRes = await handleRenterChat(request, env, url, () => underLimit(env.CHAT_LIMITER, ["ip:" + clientIp(request)])); if (chatRes) return chatRes; } catch (err) { return dbErrorResponse("renter-chat", err); }
    try { const reviewRes = await handleRentReview(request, env, url, () => underLimit(env.CHAT_LIMITER, ["ip:" + clientIp(request)]), notify); if (reviewRes) return reviewRes; } catch (err) { return dbErrorResponse("rent-review", err); }
    try { const calcRes = await handleRentalCalculator(request, env, url, () => underLimit(env.CHAT_LIMITER, ["ip:" + clientIp(request)]), notify); if (calcRes) return calcRes; } catch (err) { return dbErrorResponse("rental-calculator", err); }
    try { const bizRes = await handleBizBots(request, env, url, () => underLimit(env.CHAT_LIMITER, ["ip:" + clientIp(request)]), notifyTello); if (bizRes) return bizRes; } catch (err) { console.error("[biz-bots]", err); return json({ error: "Something went wrong. Please try again." }, 500); }
    try { const makerRes = await handleVideoMaker(request, env, url); if (makerRes) return makerRes; } catch (err) { console.error("[video-maker]", err); return json({ error: "The video maker hit a problem. Please try again." }, 500); }
    try { const siteRes = await handleWebsiteRequest(request, env, url, () => underLimit(env.CHAT_LIMITER, ["ip:" + clientIp(request)]), notifyTello); if (siteRes) return siteRes; } catch (err) { return dbErrorResponse("website-request", err); }
    try { const videoRes = await handleVideoRequest(request, env, url, () => underLimit(env.CHAT_LIMITER, ["ip:" + clientIp(request)]), notifyTello); if (videoRes) return videoRes; } catch (err) { return dbErrorResponse("video-request", err); }
    try { const remoteRes = await handleRemoteInspections(request, env, url, () => underLimit(env.CHAT_LIMITER, ["ip:" + clientIp(request)]), notify, () => underLimit(env.PHOTO_LIMITER, ["ip:" + clientIp(request)])); if (remoteRes) return remoteRes; } catch (err) { return dbErrorResponse("ai-inspection", err); }
    // Partner branding is public by design, so it is dispatched here, before the auth wall below.
    try { const orgRes = await handleOrgBranding(request, env, url); if (orgRes) return orgRes; } catch (err) { return dbErrorResponse("org-branding", err); }
    try { const pageRes = await handlePublicBusinessPages(request, env, url, () => underLimit(env.CHAT_LIMITER, ["ip:" + clientIp(request)]), notify); if (pageRes) return pageRes; } catch (err) { return dbErrorResponse("business-page", err); }
    try { const publicRes = await handlePublicListingRoutes(request, env, url, notify, () => underLimit(env.INQUIRY_LIMITER, ["ip:" + clientIp(request)])); if (publicRes) return publicRes; } catch (err) { return dbErrorResponse("public-listings", err); }
    try { const zillowRes = await handleZillowLeadRoute(request, env, url, notify); if (zillowRes) return zillowRes; } catch (err) { console.error("[zillow-leads]", err); return json({ error: "Something went wrong." }, 500); }
    try { const applyRes = await handlePublicApplicationRoutes(request, env, url, notify, () => underLimit(env.INQUIRY_LIMITER, ["ip:" + clientIp(request)])); if (applyRes) return applyRes; } catch (err) { return dbErrorResponse("apply", err); }
    try { const sharedRes = await handlePublicSharedDocument(request, env, url, () => underLimit(env.CHAT_LIMITER, ["ip:" + clientIp(request)])); if (sharedRes) return sharedRes; } catch (err) { return dbErrorResponse("shared-document", err); }
    try { const inviteRes = await handlePublicTenantRoutes(request, env, url, tenantHelpers(env)); if (inviteRes) return inviteRes; } catch (err) { return dbErrorResponse("tenant-invite", err); }

    const user = await getUserFromRequest(request, env);
    // Emails in the ADMIN_EMAILS secret count as admins everywhere (Chat Leads, /admin).
    if (user && isAdmin(env, user)) user.role = "admin";
    if (!user && url.pathname.startsWith("/api/") && url.pathname !== "/api/chat" && url.pathname !== "/api/public/video-voice" && url.pathname !== "/api/subscribe" && url.pathname !== "/api/login" && url.pathname !== "/api/tenant-application" && url.pathname !== "/api/maintenance-request" && !url.pathname.startsWith("/api/password-reset/") && !url.pathname.startsWith("/api/tenant-invite")) { logJson("auth_failed", { path: url.pathname }); return json({ error: "Unauthorized" }, 401); }

    // Tenants only reach their portal; every other API route is for landlords.
    if (user && user.role === "tenant" && url.pathname.startsWith("/api/") && !tenantMayUse(url.pathname)) return json({ error: "This page is for landlord accounts." }, 403);
    if (user && url.pathname.startsWith("/api/tenant/documents/")) { try { const res = await handleTenantSigningRoutes(request, env, url, user, notify); if (res) return res; } catch (err) { return dbErrorResponse("tenant-esign", err); } }
    if (user && url.pathname.startsWith("/api/tenant/documents")) { try { const res = await handleTenantDocumentRoutes(request, env, url, user); if (res) return res; } catch (err) { return dbErrorResponse("tenant-documents", err); } }
    if (user && (url.pathname === "/api/tenant/rent" || url.pathname.startsWith("/api/tenant/rent/"))) { try { const res = await handleTenantRentPayments(request, env, url, user, (to, subject, html, text) => sendEmail(env, to, subject, html, text)); if (res) return res; } catch (err) { console.error("[rent-payments]", err instanceof Error ? err.message : err); return json({ error: "Online payments are having trouble right now. Please try again in a minute." }, 502); } }
    if (user && url.pathname.startsWith("/api/tenant/")) { try { const res = await handleTenantPortalRoutes(request, env, url, user, tenantHelpers(env)); if (res) return res; } catch (err) { return dbErrorResponse("tenant-portal", err); } }
    if (user && url.pathname.startsWith("/api/tenancies")) { try { const res = await handleTenancyRoutes(request, env, url, user, tenantHelpers(env)); if (res) return res; } catch (err) { return dbErrorResponse("tenancies", err); } }

    // Me API
    if (user && url.pathname.startsWith("/api/documents/")) { try { const res = await handleLandlordSigningRoutes(request, env, url, user, notify); if (res) return res; } catch (err) { return dbErrorResponse("esign", err); } }
    if (user && url.pathname.startsWith("/api/documents")) { try { const res = await handleDocumentRoutes(request, env, url, user, (to, subject, html, text, replyTo) => sendEmail(env, to, subject, html, text, undefined, replyTo)); if (res) return res; } catch (err) { return dbErrorResponse("documents", err); } }
    if (user && url.pathname.startsWith("/api/applications")) { try { const res = await handleApplicationRoutes(request, env, url, user); if (res) return res; } catch (err) { return dbErrorResponse("applications", err); } }
    if (user && url.pathname.startsWith("/api/ai/")) { try { const res = await handleAiAssistRoutes(request, env, url, user, () => underLimit(env.CHAT_LIMITER, ["user:" + user.id])); if (res) return res; } catch (err) { return dbErrorResponse("ai-assist", err); } }
    if (user && url.pathname === "/api/listings/leads") { try { const res = await handleLandlordLeadRoute(request, env, url, user); if (res) return res; } catch (err) { console.error("[listing-leads]", err instanceof Error ? err.message : err); return json({ error: "Renter Inquiries aren't available right now. Please try again later or contact us." }, 500); } }
    if (user && url.pathname.startsWith("/api/listings")) { try { const res = await handleListingRoutes(request, env, url, user); if (res) return res; } catch (err) { return dbErrorResponse("listings", err); } }

    // Site owner admin page (src/admin.ts)
    if (user && url.pathname.startsWith("/api/admin/")) { if (user.role !== "admin") return json({ error: "Admins only" }, 403); try { const res = await handleAdminRoutes(request, env, url); if (res) return res; } catch (err) { return dbErrorResponse("admin", err); } }
    if (user && url.pathname === "/api/business-page") { try { const res = await handleBusinessPageRoutes(request, env, url, user); if (res) return res; } catch (err) { return dbErrorResponse("business-page", err); } }
    if (user && url.pathname === "/api/inspection-requests") { try { const res = await handleInspectionRequests(request, env, url, user, notify); if (res) return res; } catch (err) { return dbErrorResponse("inspection-requests", err); } }

    // Plans and Stripe billing (src/billing.ts)
    if (user && (url.pathname === "/api/tello/propose" || url.pathname === "/api/tello/confirm")) { try { if (!(await underLimit(env.CHAT_LIMITER, ["tello-act:" + user.id]))) return tooManyRequests(); const res = await handleTelloActionRoutes(request, env, url, user); if (res) return res; } catch (err) { return dbErrorResponse("tello-actions", err); } }
    if (user && url.pathname.startsWith("/api/tello/")) { try { const res = await handleTelloRoutes(request, env, url, user); if (res) return res; } catch (err) { return dbErrorResponse("tello", err); } }
    if (user && url.pathname === "/api/rent-reminders") { try { const res = await handleRentReminderRoutes(request, env, url, user); if (res) return res; } catch (err) { return dbErrorResponse("rent reminders", err); } }
    if (user && (url.pathname === "/api/rent-payments" || url.pathname.startsWith("/api/rent-payments/"))) { try { const res = await handleLandlordRentPayments(request, env, url, user); if (res) return res; } catch (err) { console.error("[rent-payments]", err instanceof Error ? err.message : err); return json({ error: "Stripe is having trouble right now. Please try again in a minute." }, 502); } }
    if (user && (url.pathname === "/api/billing" || url.pathname.startsWith("/api/billing/"))) { try { const res = await handleBillingRoutes(request, env, url, user); if (res) return res; } catch (err) { console.error("[billing]", err instanceof Error ? err.message : err); return json({ error: "Billing is having trouble right now. Please try again in a minute." }, 502); } }

    if (url.pathname === "/api/me" && request.method === "GET") return json({ user });
    if (url.pathname === "/api/me" && request.method === "PUT") { try { const body = await request.json() as { name?: string; company?: string }; await env.DB.prepare("UPDATE users SET name = ?, company = ? WHERE id = ?").bind(body.name || user!.name, body.company || user!.company, user!.id).run(); const updated = await env.DB.prepare("SELECT id, name, company, email, plan, property_limit, role FROM users WHERE id = ?").bind(user!.id).first<User>(); return json({ user: updated }); } catch (err) { logJson("request_failed", { path: url.pathname, status: 500, error: err instanceof Error ? err.message : String(err) }); return json({ error: "Update failed" }, 500); } }

    if (url.pathname === "/api/me/password" && request.method === "PUT") {
      try {
        const body = await request.json() as { current_password?: string; new_password?: string };
        if (!body.current_password || !body.new_password) return json({ error: "Current and new password required" }, 400);
        if (body.new_password.length < MIN_PASSWORD_LENGTH) return json({ error: "New password must be at least " + MIN_PASSWORD_LENGTH + " characters" }, 400);
        const creds = await env.DB.prepare("SELECT password_hash, password_salt FROM users WHERE id = ?").bind(user!.id).first<{ password_hash: string; password_salt: string }>();
        // 403 rather than 401 so the dashboard doesn't treat a wrong password as an expired session.
        if (!creds || !(await verifyPassword(body.current_password, creds.password_salt, creds.password_hash))) return json({ error: "Current password is incorrect" }, 403);
        const salt = generateSalt();
        await env.DB.prepare("UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?").bind(await hashPassword(body.new_password, salt), salt, user!.id).run();
        // Sign out every other session for this account.
        const token = request.headers.get("Authorization")!.slice(7);
        await env.DB.prepare("DELETE FROM sessions WHERE user_id = ? AND token != ?").bind(user!.id, token).run();
        return json({ success: true });
      } catch (err) { logJson("request_failed", { path: url.pathname, status: 500, error: err instanceof Error ? err.message : String(err) }); return json({ error: "Password change failed" }, 500); }
    }

    // Properties API
    if (url.pathname === "/api/properties" && request.method === "GET") { const results = await env.DB.prepare("SELECT * FROM properties WHERE user_id = ? ORDER BY created_at DESC").bind(user!.id).all(); return json(results.results); }
    if (url.pathname === "/api/properties" && request.method === "POST") { try { const body = await request.json() as Record<string, unknown>; const count = await env.DB.prepare("SELECT COUNT(*) as count FROM properties WHERE user_id = ?").bind(user!.id).first<{ count: number }>(); if (count && count.count >= user!.property_limit) return json({ error: "Property limit reached for your plan. Upgrade to add more." }, 403); const result = await env.DB.prepare("INSERT INTO properties (user_id, address, city, state, zip, rent_amount, tenant_name, tenant_email, tenant_phone, lease_start, lease_end, status, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(user!.id, body.address, body.city || "", body.state || "CA", body.zip || "", body.rent_amount || 0, body.tenant_name || "", body.tenant_email || "", body.tenant_phone || "", body.lease_start || "", body.lease_end || "", body.status || "vacant", body.notes || "", new Date().toISOString()).run(); return json({ success: true, id: result.meta.last_row_id }); } catch (err) { logJson("request_failed", { path: url.pathname, status: 500, error: err instanceof Error ? err.message : String(err) }); return json({ error: "Failed to create property" }, 500); } }
    const propMatch = url.pathname.match(/^\/api\/properties\/(\d+)$/);
    if (propMatch) { const propId = parseInt(propMatch[1]); if (request.method === "GET") { const prop = await env.DB.prepare("SELECT * FROM properties WHERE id = ? AND user_id = ?").bind(propId, user!.id).first(); return prop ? json(prop) : json({ error: "Not found" }, 404); } if (request.method === "PUT") { try { const body = await request.json() as Record<string, unknown>; await env.DB.prepare("UPDATE properties SET address = ?, city = ?, state = ?, zip = ?, rent_amount = ?, tenant_name = ?, tenant_email = ?, tenant_phone = ?, lease_start = ?, lease_end = ?, status = ?, notes = ? WHERE id = ? AND user_id = ?").bind(body.address, body.city || "", body.state || "CA", body.zip || "", body.rent_amount || 0, body.tenant_name || "", body.tenant_email || "", body.tenant_phone || "", body.lease_start || "", body.lease_end || "", body.status || "vacant", body.notes || "", propId, user!.id).run(); return json({ success: true }); } catch (err) { logJson("request_failed", { path: url.pathname, status: 500, error: err instanceof Error ? err.message : String(err) }); return json({ error: "Update failed" }, 500); } } if (request.method === "DELETE") { if (!(await ownsProperty(env, user!.id, propId))) return json({ error: "Not found" }, 404); const inspKeys = (await env.DB.prepare("SELECT t.r2_key FROM inspection_items t JOIN inspections i ON t.inspection_id = i.id WHERE i.property_id = ?").bind(propId).all<{ r2_key: string }>()).results.map((r) => r.r2_key); if (env.PHOTOS && inspKeys.length) await env.PHOTOS.delete(inspKeys); await env.DB.batch([env.DB.prepare("DELETE FROM inspection_items WHERE inspection_id IN (SELECT id FROM inspections WHERE property_id = ?)").bind(propId), env.DB.prepare("DELETE FROM inspection_details WHERE inspection_id IN (SELECT id FROM inspections WHERE property_id = ?)").bind(propId), env.DB.prepare("DELETE FROM transactions WHERE property_id = ?").bind(propId), env.DB.prepare("DELETE FROM maintenance_requests WHERE property_id = ?").bind(propId), env.DB.prepare("DELETE FROM inspection_photos WHERE inspection_id IN (SELECT id FROM inspections WHERE property_id = ?)").bind(propId), env.DB.prepare("DELETE FROM inspections WHERE property_id = ?").bind(propId), env.DB.prepare("DELETE FROM properties WHERE id = ? AND user_id = ?").bind(propId, user!.id)]); return json({ success: true }); } }

    // Transactions and tax reports (src/finance.ts)
    if (user && (url.pathname === "/api/reports" || url.pathname === "/api/transactions" || url.pathname.startsWith("/api/transactions/"))) { try { const res = await handleFinanceRoutes(request, env, url, user); if (res) return res; } catch (err) { return dbErrorResponse("finance", err); } }

    // Maintenance API
    if (url.pathname === "/api/maintenance" && request.method === "GET") { const results = await env.DB.prepare("SELECT m.*, p.address as property_address FROM maintenance_requests m JOIN properties p ON m.property_id = p.id WHERE p.user_id = ? ORDER BY m.created_at DESC").bind(user!.id).all(); return json(results.results); }
    if (url.pathname === "/api/maintenance" && request.method === "POST") { try { const body = await request.json() as Record<string, unknown>; if (!(await ownsProperty(env, user!.id, body.property_id))) return json({ error: "Property not found" }, 404); await env.DB.prepare("INSERT INTO maintenance_requests (property_id, tenant_name, description, priority, status, created_at) VALUES (?, ?, ?, ?, 'open', ?)").bind(body.property_id, body.tenant_name || "", body.description, body.priority || "normal", new Date().toISOString()).run(); return json({ success: true }); } catch (err) { logJson("request_failed", { path: url.pathname, status: 500, error: err instanceof Error ? err.message : String(err) }); return json({ error: "Failed to create request" }, 500); } }
    const maintMatch = url.pathname.match(/^\/api\/maintenance\/(\d+)$/);
    if (maintMatch && request.method === "PUT") { const maintId = parseInt(maintMatch[1]); try { const body = await request.json() as { status?: string; priority?: string }; if (body.priority) { if (!MAINTENANCE_PRIORITIES.includes(body.priority)) return json({ error: "Priority must be one of: " + MAINTENANCE_PRIORITIES.join(", ") }, 400); await env.DB.prepare("UPDATE maintenance_requests SET priority = ? WHERE id = ? AND property_id IN (SELECT id FROM properties WHERE user_id = ?)").bind(body.priority, maintId, user!.id).run(); return json({ success: true }); } await env.DB.prepare("UPDATE maintenance_requests SET status = ? WHERE id = ? AND property_id IN (SELECT id FROM properties WHERE user_id = ?)").bind(body.status || "resolved", maintId, user!.id).run(); return json({ success: true }); } catch (err) { logJson("request_failed", { path: url.pathname, status: 500, error: err instanceof Error ? err.message : String(err) }); return json({ error: "Update failed" }, 500); } }


    // Dashboard Overview API
    if (url.pathname === "/api/dashboard/overview" && request.method === "GET") { const props = await env.DB.prepare("SELECT * FROM properties WHERE user_id = ? ORDER BY created_at DESC LIMIT 5").bind(user!.id).all(); const count = await env.DB.prepare("SELECT COUNT(*) as count FROM properties WHERE user_id = ?").bind(user!.id).first<{ count: number }>(); const occupied = await env.DB.prepare("SELECT COUNT(*) as count FROM properties WHERE user_id = ? AND status = 'occupied'").bind(user!.id).first<{ count: number }>(); const now = new Date(); const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10); const rentResult = await env.DB.prepare("SELECT COALESCE(SUM(t.amount), 0) as total FROM transactions t JOIN properties p ON t.property_id = p.id WHERE p.user_id = ? AND t.type = 'rent' AND t.date >= ?").bind(user!.id, monthStart).first<{ total: number }>(); const maintResult = await env.DB.prepare("SELECT COUNT(*) as count FROM maintenance_requests m JOIN properties p ON m.property_id = p.id WHERE p.user_id = ? AND m.status = 'open'").bind(user!.id).first<{ count: number }>(); return json({ totalProperties: count?.count || 0, propertyLimit: user!.property_limit, occupied: occupied?.count || 0, vacant: (count?.count || 0) - (occupied?.count || 0), monthlyRent: rentResult?.total || 0, openMaintenance: maintResult?.count || 0, properties: props.results }); }

    // Chat Leads API (admin only): tenant applications, maintenance requests and quote requests sent through the website chat.
    // These belong to EC Rental itself, not to any one landlord account, so only admins can see them.
    if (url.pathname === "/api/leads" && request.method === "GET") { if (user!.role !== "admin") return json({ error: "Admins only" }, 403);
      // Each table is read on its own, so a missing listing_inquiries table
      // (or signups problem) degrades to half a list instead of killing Chat Leads.
      // No type annotation here on purpose: the results keep the same type the
      // direct queries had, so the merge/sort below type-checks exactly as before.
      const signedResults = await (async () => { try { const signed = await env.DB.prepare("SELECT id, name, email, phone, plan AS type, message, status, assigned_to, last_contacted_at, created_at FROM signups WHERE plan IN ('tenant_application', 'maintenance_request', 'quote_request', 'rent_review', 'inspection_request', 'ai_inspection', 'video_request', 'website_request', 'tello_hub', 'calculator') ORDER BY created_at DESC LIMIT 500").all<{ message: string; [k: string]: unknown }>(); return signed.results; } catch (err) { console.error("[leads] signups", err instanceof Error ? err.message : err); return []; } })();
      const inquiredResults = await (async () => { try { const inquired = await env.DB.prepare("SELECT id, listing_id, name, email, phone, listing_address, bedrooms, budget, move_in_date, message, extra, lead_type, source, status, assigned_to, last_contacted_at, created_at FROM listing_inquiries ORDER BY created_at DESC LIMIT 500").all<{ [k: string]: unknown }>(); return inquired.results; } catch (err) { console.error("[leads] listing_inquiries", err instanceof Error ? err.message : err); return []; } })();
      const rows = [
        ...signedResults.map(({ message, ...lead }) => ({ ...lead, source: "signups", details: parseLeadDetails(message) })),
        ...inquiredResults.map((r) => ({ id: r.id, name: r.name, email: r.email, phone: r.phone, type: "tenant_application", status: r.status, assigned_to: r.assigned_to, last_contacted_at: r.last_contacted_at, created_at: r.created_at as string, source: "listing_inquiries", details: { area: r.listing_address, bedrooms: r.bedrooms, budget: r.budget, moveIn: r.move_in_date, message: r.message, leadType: r.lead_type, source: r.source, listingId: r.listing_id, ...(typeof r.extra === "string" ? parseLeadDetails(r.extra) : {}) } })),
      ].sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0)).slice(0, 500);
      return json(rows); }
    const leadMatch = url.pathname.match(/^\/api\/leads\/(\d+)$/);
    if (leadMatch && request.method === "PUT") { if (user!.role !== "admin") return json({ error: "Admins only" }, 403); try {
      const body = await request.json() as { status?: string; assigned_to?: string; source?: string };
      const id = parseInt(leadMatch[1]);
      const sets: string[] = []; const vals: unknown[] = [];
      if (body.status !== undefined) { if (!LEAD_STATUSES.includes(body.status)) return json({ error: "Status must be one of: " + LEAD_STATUSES.join(", ") }, 400); sets.push("status = ?"); vals.push(body.status); if (CONTACTED_STATUSES.includes(body.status)) { sets.push("last_contacted_at = ?"); vals.push(new Date().toISOString()); } }
      if (body.assigned_to !== undefined) { sets.push("assigned_to = ?"); vals.push(String(body.assigned_to).trim().slice(0, 100)); }
      if (!sets.length) return json({ error: "Nothing to update" }, 400);
      // New renter inquiries live in listing_inquiries; everything else (and old inquiries) in signups.
      const result = body.source === "listing_inquiries"
        ? await env.DB.prepare("UPDATE listing_inquiries SET " + sets.join(", ") + " WHERE id = ?").bind(...vals, id).run()
        : await env.DB.prepare("UPDATE signups SET " + sets.join(", ") + " WHERE id = ? AND plan IN ('tenant_application', 'maintenance_request', 'quote_request', 'rent_review', 'inspection_request', 'ai_inspection', 'video_request', 'website_request', 'tello_hub', 'calculator')").bind(...vals, id).run();
      return result.meta.changes ? json({ success: true }) : json({ error: "Not found" }, 404); } catch (err) { logJson("request_failed", { path: url.pathname, status: 500, error: err instanceof Error ? err.message : String(err) }); return json({ error: "Update failed" }, 500); } }

    // === Inspection API (src/inspections.ts) ===
    if (user && url.pathname === "/api/inspections/remote") { try { const res = await handleLandlordRemote(request, env, url, user, notify); if (res) return res; } catch (err) { return dbErrorResponse("remote-inspection", err); } }
    if (url.pathname.startsWith("/api/inspections")) { try { const res = await handleInspectionRoutes(request, env, url, user!); if (res) return res; } catch (err) { return dbErrorResponse("inspections", err); } }

    // The dashboard's code-editor preview runs the Worker without the static assets binding.
    if (!env.ASSETS) return new Response("Static pages aren't available in this preview. Open https://ecrentalpm.com instead.", { status: 503, headers: { "Content-Type": "text/plain" } });
    // Phase 2: unknown paths 404 fast, with no D1 access — the SPA fallback would otherwise
    // answer 200 for anything (/wp-login.php). Runs after every redirect and route above, so
    // known pages, assets and tello.live are untouched.
    if (!isKnownPath(url.pathname)) {
      if (url.pathname.startsWith("/api/")) return json({ error: "Not found" }, 404);
      return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain" } });
    }
    return env.ASSETS.fetch(request);
  },

  // Daily cron (wrangler.toml [triggers]): rent reminders and late notices, trial reminders, Tello's morning briefing.
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    // The Green Tello morning briefing for tello.live businesses is sent by the tello-live Worker's own cron.
    ctx.waitUntil(runCron(env));
  },
};
const CRON_DEADLINE_MS = 30000;
/** The cron as one bounded job: each reminder job runs in isolation (one failing must not kill the others),
 *  every outbound call inside them goes through fetchWithTimeout, and the whole run is capped at ~30s —
 *  if it cannot finish inside that, it logs and aborts rather than running indefinitely. tello-live fires
 *  at the same minute against the same database, so a slow cron here contends with it. */
async function runCron(env: Env): Promise<void> {
  const started = Date.now();
  const guarded = { ...env, DB: guardedDB(env.DB) };
  const send = (to: string, subject: string, html: string, text: string) => sendEmail(guarded, to, subject, html, text);
  const work = (async () => {
    try { const n = await runRentReminders(guarded, send, "https://ecrentalpm.com"); console.log("[rent-reminders] sent", n); }
    catch (err) { console.error(JSON.stringify({ event: "cron_job_failed", job: "rent-reminders", ms: Date.now() - started, error: err instanceof Error ? err.message : err })); }
    try { const n = await runTrialReminders(guarded, send, "https://ecrentalpm.com"); console.log("[trial-reminders] sent", n); }
    catch (err) { console.error(JSON.stringify({ event: "cron_job_failed", job: "trial-reminders", ms: Date.now() - started, error: err instanceof Error ? err.message : err })); }
    try { const n = await runAnnualReminders(guarded, send, "https://ecrentalpm.com"); console.log("[annual-reminders] sent", n); }
    catch (err) { console.error(JSON.stringify({ event: "cron_job_failed", job: "annual-reminders", ms: Date.now() - started, error: err instanceof Error ? err.message : err })); }
    try { const n = await runTelloBriefings(guarded, send, "https://ecrentalpm.com"); console.log("[tello-briefings] sent", n); }
    catch (err) { console.error(JSON.stringify({ event: "cron_job_failed", job: "tello-briefings", ms: Date.now() - started, error: err instanceof Error ? err.message : err })); }
  })();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_resolve, reject) => { timer = setTimeout(() => reject(new Error("cron_deadline")), CRON_DEADLINE_MS); });
  try {
    await Promise.race([work, deadline]);
    clearTimeout(timer);
    console.log(JSON.stringify({ event: "cron_done", ms: Date.now() - started }));
  } catch (err) {
    console.error(JSON.stringify({ event: "cron_deadline", ms: Date.now() - started, error: err instanceof Error ? err.message : err }));
  }
}
interface Env { AI: Ai; ASSETS: Fetcher; DB: D1Database; PHOTOS?: R2Bucket; AUTH_LIMITER?: RateLimit; CHAT_LIMITER?: RateLimit; INQUIRY_LIMITER?: RateLimit; PHOTO_LIMITER?: RateLimit; TURNSTILE_SECRET_KEY?: string; TURNSTILE_SITE_KEY?: string; RESEND_API_KEY?: string; DEEPINFRA_API_KEY?: string; TELLO_KOKORO_VOICE?: string; EMAIL_FROM: string; ZILLOW_LEAD_KEY?: string; GOOGLE_CLIENT_ID?: string; GOOGLE_CLIENT_SECRET?: string; STRIPE_SECRET_KEY?: string; STRIPE_WEBHOOK_SECRET?: string; STRIPE_TRIAL_DAYS?: string; STRIPE_API_BASE?: string; STRIPE_CONNECT_WEBHOOK_SECRET?: string; ADMIN_EMAILS?: string; }
