// Blox Pier Stats Editor API, running as a Cloudflare Worker.
// The GitHub Pages site calls this. It checks the Firebase sign-in on every request, keeps the
// working values and the change log in a D1 database, and talks to Roblox Open Cloud with the
// Roblox API key stored as a Worker secret (never sent to the browser).
// Game servers post their current value list to /api/ingest-defaults, so new fish and gear
// appear in the editor on their own after the place is published.
//
// Secrets (wrangler secret put):  ROBLOX_API_KEY, INGEST_SECRET
// Vars (wrangler.toml):           UNIVERSE_ID, ALLOWED_EMAILS, ALLOWED_ORIGINS, FIREBASE_CONFIG

import { lookupCode, manageCodes } from "./codes.js";
import bundledDefaults from "../../defaults.json";
import { HttpError, handlePlayers } from "./players.js";

const CONFIG_KEY = "BloxPierOverrides";

// ---------- helpers ----------

function corsHeaders(env, request) {
  const origin = request.headers.get("Origin") || "";
  const allowed = String(env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  const ok = allowed.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  return ok
    ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Vary": "Origin" }
    : {};
}
function json(body, status, extra) {
  return new Response(JSON.stringify(body), { status: status || 200, headers: Object.assign({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }, extra || {}) });
}
function firebaseConfig(env) {
  try { return JSON.parse(env.FIREBASE_CONFIG || "{}"); } catch { return {}; }
}
function allowedEmails(env) {
  return String(env.ALLOWED_EMAILS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
}

// ---------- Firebase ID token check (RS256, Google's published keys) ----------

let jwkCache = { keys: null, expires: 0 };
async function googleKeys() {
  if (jwkCache.keys && Date.now() < jwkCache.expires) return jwkCache.keys;
  const res = await fetch("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com");
  if (!res.ok) throw new HttpError(503, "Could not read Google sign-in keys");
  const maxAge = Number(((res.headers.get("cache-control") || "").match(/max-age=(\d+)/) || [])[1] || 3600);
  const { keys } = await res.json();
  jwkCache = { keys, expires: Date.now() + maxAge * 1000 };
  return keys;
}
function b64urlBytes(s) {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
function b64urlJson(s) { return JSON.parse(new TextDecoder().decode(b64urlBytes(s))); }

export async function verifyIdToken(token, projectId, keysOverride) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) throw new HttpError(401, "Not signed in", { signIn: true });
  let header, payload;
  try { header = b64urlJson(parts[0]); payload = b64urlJson(parts[1]); } catch { throw new HttpError(401, "Bad sign-in token", { signIn: true }); }
  if (header.alg !== "RS256") throw new HttpError(401, "Bad sign-in token", { signIn: true });
  const keys = keysOverride || (await googleKeys());
  const jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) throw new HttpError(401, "Sign-in token key not recognised; sign in again", { signIn: true });
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlBytes(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]));
  if (!ok) throw new HttpError(401, "Bad sign-in token", { signIn: true });
  const now = Math.floor(Date.now() / 1000);
  if (payload.aud !== projectId || payload.iss !== "https://securetoken.google.com/" + projectId) throw new HttpError(401, "Sign-in token is for another project", { signIn: true });
  if (!(payload.exp > now) || payload.iat > now + 300 || !payload.sub) throw new HttpError(401, "Sign-in expired; sign in again", { signIn: true });
  return payload;
}

const emailCache = new Map(); // uid -> { email, expires }
async function googleEmailFor(idToken, uid, apiKey) {
  const hit = emailCache.get(uid);
  if (hit && hit.expires > Date.now()) return hit.email;
  if (!apiKey) return "";
  const res = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + encodeURIComponent(apiKey), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken }),
  });
  if (!res.ok) return "";
  const data = await res.json();
  const user = (data.users || [])[0] || {};
  if (user.localId !== uid) return "";
  const google = (user.providerUserInfo || []).find((p) => p.providerId === "google.com");
  const email = String((google && google.email) || "").toLowerCase();
  if (email) emailCache.set(uid, { email, expires: Date.now() + 10 * 60 * 1000 });
  return email;
}

async function currentUser(request, env) {
  const fb = firebaseConfig(env);
  if (!fb.projectId) throw new HttpError(500, "FIREBASE_CONFIG is not set on the Worker");
  const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const payload = await verifyIdToken(token, fb.projectId);
  const provider = (payload.firebase && payload.firebase.sign_in_provider) || "unknown";
  if (provider !== "google.com") throw new HttpError(403, "Only Google sign-in is allowed. Sign out and use Sign in with Google.", { signIn: true });
  let email = String(payload.email || "").toLowerCase();
  // When the Firebase project keeps one account per provider, the token carries no email claim.
  // Ask Firebase for the Google identity behind this (already verified) token instead.
  if (!email && provider === "google.com") email = await googleEmailFor(token, payload.sub, fb.apiKey);
  // Google accounts only sign in with an address Google has confirmed, so a google.com sign-in counts as verified.
  const verified = payload.email_verified === true || provider === "google.com";
  if (!email) throw new HttpError(403, "This sign-in has no email address (signed in with " + provider + ").", { signIn: true });
  if (!verified) throw new HttpError(403, email + " is not verified (signed in with " + provider + "). Sign in with Google instead.", { signIn: true });
  if (!allowedEmails(env).includes(email)) throw new HttpError(403, `${email} is not allowed to use this editor. Ask the owner to add it to ALLOWED_EMAILS.`, { signIn: true });
  return { email };
}

// ---------- storage (D1) ----------

async function kvGet(env, key, fallback) {
  const row = await env.DB.prepare("SELECT value FROM kv WHERE key = ?").bind(key).first();
  if (!row) return fallback;
  try { return JSON.parse(row.value); } catch { return fallback; }
}
async function kvSet(env, key, value) {
  await env.DB.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(key, JSON.stringify(value)).run();
}
async function getDefaults(env) {
  const stored = await kvGet(env, "defaults", null);
  if (stored && stored.values) return stored;
  return { values: bundledDefaults, source: "snapshot", placeVersion: null, updated: null };
}
function summarizeDefaultsInfo(defaultsInfo, syncRequest) {
  return {
    source: defaultsInfo.source,
    placeVersion: defaultsInfo.placeVersion,
    updated: defaultsInfo.updated,
    syncAt: syncRequest ? syncRequest.at : null,
    syncFulfilledAt: syncRequest ? syncRequest.fulfilledAt : null,
    syncSource: syncRequest ? syncRequest.fulfilledSource : null,
    syncPlaceVersion: syncRequest ? syncRequest.fulfilledPlaceVersion : null,
  };
}
async function logChange(env, user, action, details) {
  const time = new Date().toISOString();
  await env.DB.prepare("INSERT INTO log (time, user, action, data) VALUES (?, ?, ?, ?)").bind(time, user, action, JSON.stringify(details || {})).run();
}
async function readLog(env, limit) {
  const { results } = await env.DB.prepare("SELECT time, user, action, data FROM log ORDER BY id DESC LIMIT ?").bind(limit).all();
  return results.map((r) => Object.assign({ time: r.time, user: r.user, action: r.action }, JSON.parse(r.data || "{}")));
}

// ---------- values ----------

function cleanSpawnPool(defaults, p, v) {
  if (!/^SectionSpawnWeights\.[a-z0-9_]+$/.test(p) || !Array.isArray(v)) return null;
  if (!defaults.FishConfig || defaults.FishConfig[`${p}[1].Weight`] === undefined) return null;
  const cleaned = v
    .filter((e) => e && typeof e === "object" && typeof e.SpeciesId === "string" && e.SpeciesId.trim() && typeof e.Weight === "number" && Number.isFinite(e.Weight) && e.Weight >= 0)
    .map((e) => ({ SpeciesId: e.SpeciesId.trim(), Weight: e.Weight }));
  return cleaned.length ? cleaned : null;
}

// The only text values the game accepts: a fish's rarity (LiveConfig.RARITIES in Studio).
export const FISH_RARITIES = ["Common", "Uncommon", "Rare", "Epic", "Legendary", "Mythic"];
const isRarityPath = (mod, p) => mod === "FishConfig" && /^Species\.[A-Za-z0-9_]+\.Rarity$/.test(p);

function cleanOverrides(defaults, input) {
  const out = {};
  for (const [mod, entries] of Object.entries(input || {})) {
    if (!defaults[mod] || typeof entries !== "object" || !entries) continue;
    for (const [p, v] of Object.entries(entries)) {
      if (mod === "FishConfig" && Array.isArray(v)) {
        const pool = cleanSpawnPool(defaults, p, v);
        if (pool) (out[mod] = out[mod] || {})[p] = pool;
        continue;
      }
      const d = defaults[mod][p];
      if (d === undefined || typeof d !== typeof v) continue;
      if (typeof v === "number" && !Number.isFinite(v)) continue;
      if (typeof v === "string" && !(isRarityPath(mod, p) && FISH_RARITIES.includes(v))) continue;
      if (v === d) continue;
      (out[mod] = out[mod] || {})[p] = v;
    }
  }
  return out;
}
function diff(defaults, before, after) {
  const changes = [];
  const mods = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
  for (const mod of mods) {
    const keys = new Set([...Object.keys((before || {})[mod] || {}), ...Object.keys((after || {})[mod] || {})]);
    for (const p of keys) {
      const d = defaults[mod] ? defaults[mod][p] : undefined;
      const from = before && before[mod] && p in before[mod] ? before[mod][p] : d;
      const to = after && after[mod] && p in after[mod] ? after[mod][p] : d;
      if (JSON.stringify(from) !== JSON.stringify(to)) changes.push({ module: mod, path: p, from, to });
    }
  }
  return changes;
}
async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ---------- to-do list ----------
// One shared list for the signed-in editors, kept in D1 so every device sees it. Each change is a
// small action on the stored list (not a whole-list overwrite), so two open tabs don't undo each other.
// To-do changes are not game edits, so they stay out of History.

const TODO_MAX_TEXT = 500;
const TODO_MAX_ITEMS = 500;

async function readTodos(env) {
  const items = await kvGet(env, "todos", []);
  return Array.isArray(items) ? items : [];
}
async function changeTodos(env, b, email) {
  const items = await readTodos(env);
  const action = b && b.action;
  const find = () => {
    const item = items.find((i) => i.id === b.id);
    if (!item) throw new HttpError(404, "That task is gone. Refresh the list.");
    return item;
  };
  if (action === "add") {
    const text = typeof b.text === "string" ? b.text.trim() : "";
    if (!text) throw new HttpError(400, "Type a task first.");
    if (text.length > TODO_MAX_TEXT) throw new HttpError(400, `Keep a task under ${TODO_MAX_TEXT} characters.`);
    if (items.length >= TODO_MAX_ITEMS) throw new HttpError(400, `The list is full (${TODO_MAX_ITEMS} tasks). Clear some done tasks first.`);
    items.push({ id: crypto.randomUUID(), text, done: false, created: new Date().toISOString(), doneAt: null, by: email });
  } else if (action === "toggle") {
    const item = find();
    item.done = b.done === true;
    item.doneAt = item.done ? new Date().toISOString() : null;
  } else if (action === "delete") {
    items.splice(items.indexOf(find()), 1);
  } else if (action === "clear-done") {
    for (let i = items.length - 1; i >= 0; i--) if (items[i].done) items.splice(i, 1);
  } else {
    throw new HttpError(400, "Unknown to-do action");
  }
  await kvSet(env, "todos", items);
  return { ok: true, items };
}

// ---------- Roblox Open Cloud ----------

async function roblox(env, method, endpoint, body) {
  const base = `https://apis.roblox.com/creator-configs-public-api/v1/configs/universes/${env.UNIVERSE_ID}/repositories/InExperienceConfig`;
  const res = await fetch(base + endpoint, {
    method,
    headers: Object.assign({ "x-api-key": env.ROBLOX_API_KEY || "" }, body === undefined ? {} : { "Content-Type": "application/json" }),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let j = null;
  try { j = text ? JSON.parse(text) : null; } catch { j = { raw: text }; }
  return { status: res.status, json: j };
}
function robloxError(r) {
  const j = r.json || {};
  const detail = j.detail || j.message || j.title || JSON.stringify(j).slice(0, 300);
  if (r.status === 401 || r.status === 403) return `Roblox refused the API key (${r.status}). The key needs the "universe" system with read + write, and "Restrict IP addresses" off (Cloudflare's addresses change). ${detail}`;
  return `Roblox answered ${r.status}: ${detail}`;
}
function unwrap(entry) {
  if (entry && typeof entry === "object" && "value" in entry && Object.keys(entry).every((k) => ["value", "description"].includes(k))) return entry.value;
  return entry;
}
function asOverrides(v) {
  if (typeof v === "string") { try { v = JSON.parse(v); } catch { v = {}; } }
  return v && typeof v === "object" ? v : {};
}
async function robloxStatus(env) {
  if (!env.ROBLOX_API_KEY) return { connected: false, reason: "ROBLOX_API_KEY is not set on the Worker" };
  const [pub, draft] = await Promise.all([roblox(env, "GET", ""), roblox(env, "GET", "/draft")]);
  if (pub.status >= 400 && pub.status !== 404) return { connected: false, reason: robloxError(pub) };
  if (draft.status >= 400 && draft.status !== 404) return { connected: false, reason: robloxError(draft) };
  const pubEntries = pub.status === 404 ? {} : (pub.json.entries || {});
  const draftEntries = draft.status === 404 ? null : (draft.json.entries || {});
  return {
    connected: true,
    published: asOverrides(pubEntries[CONFIG_KEY]),
    publishedVersion: pub.status === 404 ? null : (pub.json.metadata && pub.json.metadata.configVersion) || null,
    draft: draftEntries && CONFIG_KEY in draftEntries ? asOverrides(unwrap(draftEntries[CONFIG_KEY])) : null,
    hasDraft: !!draftEntries,
    otherStaged: draftEntries ? Object.keys(draftEntries).filter((k) => k !== CONFIG_KEY) : [],
  };
}
async function publishedOverrides(env) {
  const pub = await roblox(env, "GET", "");
  if (pub.status === 404) return { overrides: {}, version: null };
  if (pub.status >= 400) throw new HttpError(502, robloxError(pub));
  return { overrides: asOverrides((pub.json.entries || {})[CONFIG_KEY]), version: (pub.json.metadata && pub.json.metadata.configVersion) || null };
}
// What a game server should apply right now. Studio playtests use the staged draft when there is one.
const gameConfigCache = {};
async function gameConfig(env, mode) {
  const hit = gameConfigCache[mode];
  if (hit && Date.now() - hit.at < 2500) return hit.value;
  const pub = await roblox(env, "GET", "");
  if (pub.status >= 400 && pub.status !== 404) throw new HttpError(502, robloxError(pub));
  let overrides = pub.status === 404 ? {} : asOverrides((pub.json.entries || {})[CONFIG_KEY]);
  let source = "published";
  if (mode === "studio") {
    const draft = await roblox(env, "GET", "/draft");
    if (draft.status >= 400 && draft.status !== 404) throw new HttpError(502, robloxError(draft));
    const entries = draft.status === 404 ? {} : (draft.json.entries || {});
    if (CONFIG_KEY in entries) { overrides = asOverrides(unwrap(entries[CONFIG_KEY])); source = "draft"; }
  }
  const text = JSON.stringify(sortDeep(overrides));
  const value = { source, version: pub.status === 404 ? null : (pub.json.metadata && pub.json.metadata.configVersion) || null, hash: (await sha256(text)).slice(0, 16), overrides };
  gameConfigCache[mode] = { at: Date.now(), value };
  return value;
}
function sortDeep(o) { return o && typeof o === "object" && !Array.isArray(o) ? Object.keys(o).sort().reduce((r, k) => ((r[k] = sortDeep(o[k])), r), {}) : o; }

// Tells every running Blox Pier server to handle a live config message (MessagingService topic).
const REFRESH_TOPIC = "BloxPierLiveConfig";
async function publishConfigMessage(env, payload) {
  const res = await fetch(`https://apis.roblox.com/cloud/v2/universes/${env.UNIVERSE_ID}:publishMessage`, {
    method: "POST",
    headers: { "x-api-key": env.ROBLOX_API_KEY || "", "Content-Type": "application/json" },
    body: JSON.stringify({ topic: REFRESH_TOPIC, message: JSON.stringify(payload) }),
  });
  if (res.ok) return;
  const text = await res.text();
  if (res.status === 401 || res.status === 403) throw new HttpError(502, "Roblox refused the API key for messaging (" + res.status + "). The key needs universe-messaging-service: publish for Blox Pier. " + text.slice(0, 200));
  throw new HttpError(502, "Roblox answered " + res.status + " to the update message: " + text.slice(0, 200));
}
async function notifyLiveServers(env) {
  await publishConfigMessage(env, { refresh: true, at: Date.now() });
}

async function saveDraft(env, overrides) {
  const draft = await roblox(env, "GET", "/draft");
  if (draft.status >= 400 && draft.status !== 404) throw new HttpError(502, robloxError(draft));
  const body = { entries: { [CONFIG_KEY]: overrides } };
  if (draft.status !== 404 && draft.json && draft.json.draftHash) body.draftHash = draft.json.draftHash;
  const r = await roblox(env, "PATCH", "/draft", body);
  if (r.status >= 400) throw new HttpError(502, robloxError(r));
  return r.json;
}
async function publish(env, overrides, message) {
  const staged = await saveDraft(env, overrides);
  if (!staged || !staged.draftHash) throw new HttpError(502, "Roblox did not return a draft hash, so nothing was published.");
  const r = await roblox(env, "POST", "/publish", { draftHash: staged.draftHash, message, deploymentStrategy: "Immediate" });
  if (r.status >= 400) throw new HttpError(502, robloxError(r));
  return r.json;
}

// ---------- routes ----------

async function handle(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const body = async () => { try { return await request.json(); } catch { throw new HttpError(400, "Body must be JSON"); } };

  if (request.method === "GET" && path === "/api/auth-config") {
    return { enabled: true, hosted: true, firebase: firebaseConfig(env) };
  }

  // Game servers report the values in code (before website overrides). Only the newest place version is kept unless answering an active Pull request.
  if (request.method === "POST" && path === "/api/ingest-defaults") {
    if (!env.INGEST_SECRET || request.headers.get("X-Ingest-Secret") !== env.INGEST_SECRET) throw new HttpError(403, "Bad ingest secret");
    const b = await body();
    if (!b || typeof b.values !== "object" || !b.values) throw new HttpError(400, "values missing");
    const text = JSON.stringify(b.values);
    if (text.length > 900000) throw new HttpError(413, "Value list too large");
    const placeVersion = Number(b.placeVersion) || 0;
    const current = await kvGet(env, "defaults", null);
    const syncRequest = await kvGet(env, "syncRequest", null);
    const now = Date.now();
    const matchesSync = Boolean(syncRequest && !syncRequest.fulfilledAt && now <= Number(syncRequest.expiresAt || 0) && b.syncRequestAt && Number(b.syncRequestAt) === Number(syncRequest.at));
    if (!matchesSync && current && current.placeVersion && placeVersion < current.placeVersion) return { ok: true, kept: "newer place version already stored" };
    // A list pulled from a Studio playtest is ahead of the live game. Live servers still on the place version
    // that was live at the pull must not swap it back; the next place publish (a higher version) does.
    if (!matchesSync && current && current.source === "studio" && b.source !== "studio" && placeVersion <= Number(current.livePlaceVersion || 0)) {
      return { ok: true, kept: "Studio list kept until the place is published (live place v" + current.livePlaceVersion + ")" };
    }
    const hash = await sha256(text);
    const unchanged = Boolean(current && current.hash === hash);
    const source = b.source === "studio" ? "studio" : "game";
    // Same list, but now confirmed by the live game after a publish: record it as the live list.
    const liveTakesOver = Boolean(current && current.source === "studio" && source === "game");
    if (unchanged && !matchesSync && !liveTakesOver) return { ok: true, kept: "unchanged" };
    const record = { values: b.values, source, placeVersion, hash, updated: new Date().toISOString() };
    if (source === "studio") record.livePlaceVersion = current ? (current.source === "studio" ? Number(current.livePlaceVersion || 0) : Number(current.placeVersion || 0)) : 0;
    await kvSet(env, "defaults", record);
    if (matchesSync) {
      syncRequest.fulfilledAt = new Date().toISOString();
      syncRequest.fulfilledSource = source;
      syncRequest.fulfilledPlaceVersion = placeVersion;
      syncRequest.unchanged = unchanged;
      await kvSet(env, "syncRequest", syncRequest);
    }
    const before = current ? current.values : bundledDefaults;
    let added = 0, removed = 0;
    for (const m of new Set([...Object.keys(before), ...Object.keys(b.values)])) {
      const a = before[m] || {}, c = b.values[m] || {};
      for (const k in c) if (!(k in a)) added++;
      for (const k in a) if (!(k in c)) removed++;
    }
    const note = source === "studio"
      ? `Value list updated from Studio playtest (place v${placeVersion}): ${added} new, ${removed} removed${unchanged ? " (already up to date)" : ""}`
      : matchesSync
        ? `Value list synced from live server (place v${placeVersion}): ${added} new, ${removed} removed${unchanged ? " (already up to date)" : ""}`
        : `Value list updated from place version ${placeVersion}: ${added} new, ${removed} removed`;
    await logChange(env, source === "studio" ? "Studio playtest" : "game server", "values", { note });
    return { ok: true, stored: true, source, placeVersion, added, removed, unchanged, syncFulfilled: matchesSync };
  }

  // Game servers fetch the values to apply (Studio playtests poll this; live servers on an "Update now" message).
  if (request.method === "POST" && path === "/api/feedback/submit") {
    if (!env.INGEST_SECRET || request.headers.get("X-Ingest-Secret") !== env.INGEST_SECRET) throw new HttpError(403, "Bad ingest secret");
    const { userId, username, category, text, island, zone, device, level, studio, placeVersion } = await body() ?? {};
    const message = typeof text === "string" ? text.trim() : "";
    if (!Number.isSafeInteger(userId) || !["Bug", "Idea", "Other"].includes(category) ||
        [...message].length < 10 || [...message].length > 500) {
      throw new HttpError(400, "Choose a category and enter 10–500 characters.");
    }
    const time = Date.now();
    const item = { userId, username, category, text: message, island, zone, device, level, studio, placeVersion, time };
    // Check the rolling per-player limits in the insert so simultaneous sends cannot slip through.
    const result = await env.DB.prepare(`
      INSERT INTO kv (key, value)
      SELECT ?, ? FROM (
        SELECT count(*) AS total, max(key) AS latest FROM kv
        WHERE key GLOB ? AND key >= ?
      ) WHERE total < 10 AND (latest IS NULL OR latest < ?)
    `).bind(`feedback:${time}:${userId}`, JSON.stringify(item), "feedback:*:" + userId,
      "feedback:" + (time - 86400000 + 1), "feedback:" + (time - 60000 + 1)).run();
    if (!result.meta.changes) throw new HttpError(429, "Please wait between messages. You can send one per minute and ten per day.");
    return { sent: true };
  }
  if (request.method === "POST" && path === "/api/codes/lookup") {
    if (!env.INGEST_SECRET || request.headers.get("X-Ingest-Secret") !== env.INGEST_SECRET) throw new HttpError(403, "Bad ingest secret");
    return lookupCode(env, await body());
  }
  if (request.method === "GET" && path === "/api/game-config") {
    if (!env.INGEST_SECRET || request.headers.get("X-Ingest-Secret") !== env.INGEST_SECRET) throw new HttpError(403, "Bad ingest secret");
    const cfg = await gameConfig(env, url.searchParams.get("mode") === "studio" ? "studio" : "live");
    const syncRequest = await kvGet(env, "syncRequest", null);
    if (syncRequest && !syncRequest.fulfilledAt && Date.now() <= Number(syncRequest.expiresAt || 0)) {
      return Object.assign({}, cfg, { syncRequestAt: syncRequest.at });
    }
    return cfg;
  }

  if (!path.startsWith("/api/")) throw new HttpError(404, "Not found");
  const user = await currentUser(request, env);
  if (request.method === "GET" && path === "/api/feedback") {
    const { results } = await env.DB.prepare("SELECT value FROM kv WHERE key GLOB 'feedback:*' ORDER BY key DESC LIMIT 100").all();
    return { items: results.map(row => JSON.parse(row.value)) };
  }
  if (request.method === "GET" && path === "/api/todos") return { items: await readTodos(env) };
  if (request.method === "POST" && path === "/api/todos") return await changeTodos(env, await body(), user.email);
  const defaultsInfo = await getDefaults(env);
  const defaults = defaultsInfo.values;
  if (path === "/api/codes" && ["GET", "POST"].includes(request.method)) {
    return manageCodes(env, defaults, user.email, request.method === "POST" ? await body() : undefined);
  }

  if (request.method === "GET" && path === "/api/state") {
    const syncRequest = await kvGet(env, "syncRequest", null);
    return {
      defaults,
      defaultsInfo: summarizeDefaultsInfo(defaultsInfo, syncRequest),
      overrides: cleanOverrides(defaults, await kvGet(env, "overrides", {})),
      hasKey: !!env.ROBLOX_API_KEY,
      hosted: true,
      universeId: env.UNIVERSE_ID,
      configKey: CONFIG_KEY,
      user: user.email,
    };
  }
  if (request.method === "POST" && path === "/api/overrides") {
    const before = cleanOverrides(defaults, await kvGet(env, "overrides", {}));
    const cleaned = cleanOverrides(defaults, (await body()).overrides);
    const changes = diff(defaults, before, cleaned);
    await kvSet(env, "overrides", cleaned);
    if (changes.length) await logChange(env, user.email, "edit", { changes });
    return { ok: true, overrides: cleaned };
  }
  if (request.method === "GET" && path === "/api/log") {
    const limit = Math.min(Number(url.searchParams.get("limit")) || 200, 1000);
    return { entries: await readLog(env, limit) };
  }
  if (request.method === "GET" && path === "/api/roblox") {
    return await robloxStatus(env);
  }
  if (request.method === "POST" && (path === "/api/roblox/draft" || path === "/api/roblox/publish")) {
    if (!env.ROBLOX_API_KEY) throw new HttpError(400, "ROBLOX_API_KEY is not set on the Worker.");
    const b = await body();
    const overrides = cleanOverrides(defaults, b.overrides);
    if (JSON.stringify(overrides).length > 95000) throw new HttpError(400, "Too many changes for one config value (100,000 character limit).");
    const before = cleanOverrides(defaults, await kvGet(env, "overrides", {}));
    const localChanges = diff(defaults, before, overrides);
    await kvSet(env, "overrides", overrides);
    if (localChanges.length) await logChange(env, user.email, "edit", { changes: localChanges });
    const live = await publishedOverrides(env);
    const changes = diff(defaults, live.overrides, overrides);
    const isDraft = path.endsWith("draft");
    const message = isDraft ? undefined : String(b.message || "Blox Pier Stats Editor update").slice(0, 200);
    const result = isDraft ? await saveDraft(env, overrides) : await publish(env, overrides, message);
    // Publishing also tells running servers to load the new values now (one button instead of two).
    let liveUpdate;
    if (!isDraft) {
      try { await notifyLiveServers(env); liveUpdate = { ok: true }; }
      catch (e) { liveUpdate = { ok: false, error: e.message || String(e) }; }
    }
    await logChange(env, user.email, isDraft ? "draft" : "publish", { changes, message, configVersion: isDraft ? undefined : result && result.configVersion, previousVersion: live.version, liveUpdate });
    return { ok: true, result, liveUpdate };
  }
  const playerResult = await handlePlayers(request, env, url, path, body, user.email, logChange);
  if (playerResult !== undefined) return playerResult;
  if (request.method === "POST" && path === "/api/roblox/refresh-live") {
    if (!env.ROBLOX_API_KEY) throw new HttpError(400, "ROBLOX_API_KEY is not set on the Worker.");
    const live = await publishedOverrides(env);
    await notifyLiveServers(env);
    await logChange(env, user.email, "refresh", { note: "Told live servers to load config v" + (live.version || "?") + " now", configVersion: live.version });
    return { ok: true, configVersion: live.version };
  }
  if (request.method === "POST" && path === "/api/roblox/pull") {
    if (!env.ROBLOX_API_KEY) throw new HttpError(400, "ROBLOX_API_KEY is not set on the Worker.");
    const at = Date.now();
    const syncRequest = {
      at,
      expiresAt: at + 5 * 60 * 1000,
      by: user.email,
      fulfilledAt: null,
      fulfilledSource: null,
      fulfilledPlaceVersion: null,
      unchanged: null,
    };
    await kvSet(env, "syncRequest", syncRequest);
    let messaging = { ok: true };
    try {
      await publishConfigMessage(env, { action: "report-defaults", refreshDefaults: true, refresh: false, syncRequestAt: at, at });
    } catch (e) {
      messaging = { ok: false, error: e.message || String(e) };
    }
    const robloxInfo = await robloxStatus(env);
    if (!robloxInfo.connected) throw new HttpError(502, robloxInfo.reason || "Could not read Roblox configs");
    return {
      ok: true,
      syncRequestAt: at,
      messaging,
      roblox: robloxInfo,
      defaultsInfo: summarizeDefaultsInfo(defaultsInfo, syncRequest),
      overrides: cleanOverrides(defaults, await kvGet(env, "overrides", {})),
    };
  }
  if (request.method === "POST" && path === "/api/roblox/import-published") {
    if (!env.ROBLOX_API_KEY) throw new HttpError(400, "ROBLOX_API_KEY is not set on the Worker.");
    const live = await publishedOverrides(env);
    const before = cleanOverrides(defaults, await kvGet(env, "overrides", {}));
    const imported = cleanOverrides(defaults, live.overrides);
    const changes = diff(defaults, before, imported);
    await kvSet(env, "overrides", imported);
    await logChange(env, user.email, "pull", {
      changes,
      configVersion: live.version,
      note: "Pulled live overrides from Roblox config v" + (live.version || "?"),
    });
    return { ok: true, overrides: imported, configVersion: live.version, changes };
  }
  throw new HttpError(404, "Not found");
}

export default {
  async fetch(request, env) {
    const cors = corsHeaders(env, request);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    try {
      return json(await handle(request, env), 200, cors);
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      return json(Object.assign({ error: e.message || String(e) }, e.extra || {}), status, cors);
    }
  },
};
