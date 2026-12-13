// Blox Pier Stats Editor: a small website for editing game values.
// Run:  node server.js   (or double-click "Start Editor.bat"), then open http://localhost:4977
// No packages needed. Edits are kept in overrides.json; every change is logged to changes.log.jsonl.
// With a Roblox Open Cloud API key, the site writes them to the game's Experience Configs
// (key "BloxPierOverrides"), which the LiveConfig scripts in the place apply over the Config modules.
// With auth.config.json filled in, everyone must sign in with Firebase and be on the allowed list.

const http = require("http");
const https = require("https");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT) || 4977;
const HOST = process.env.HOST || "127.0.0.1";
const DIR = __dirname;
const FILES = {
  defaults: path.join(DIR, "defaults.json"),
  overrides: path.join(DIR, "overrides.json"),
  settings: path.join(DIR, "settings.local.json"),
  auth: path.join(DIR, "auth.config.json"),
  log: path.join(DIR, "changes.log.jsonl"),
  page: path.join(DIR, "docs", "index.html"),
};
const CONFIG_KEY = "BloxPierOverrides";
const DEFAULT_UNIVERSE = "10781725568";

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return fallback; }
}
function writeJson(file, value) {
  fs.writeFileSync(file, JSON.stringify(value, null, 2));
}
function settings() {
  const s = readJson(FILES.settings, {});
  return {
    apiKey: process.env.ROBLOX_API_KEY || s.apiKey || "",
    universeId: String(process.env.ROBLOX_UNIVERSE_ID || s.universeId || DEFAULT_UNIVERSE),
  };
}

// ---------- Firebase sign-in ----------

function authConfig() {
  const a = readJson(FILES.auth, null);
  if (!a || !a.firebase || !a.firebase.projectId) return null;
  return { firebase: a.firebase, allowedEmails: (a.allowedEmails || []).map((e) => String(e).trim().toLowerCase()).filter(Boolean) };
}

let certCache = { certs: null, expires: 0 };
function googleCerts() {
  if (certCache.certs && Date.now() < certCache.expires) return Promise.resolve(certCache.certs);
  return new Promise((resolve, reject) => {
    https.get("https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com", (res) => {
      let text = "";
      res.on("data", (c) => (text += c));
      res.on("end", () => {
        try {
          const certs = JSON.parse(text);
          const maxAge = Number(((res.headers["cache-control"] || "").match(/max-age=(\d+)/) || [])[1] || 3600);
          certCache = { certs, expires: Date.now() + maxAge * 1000 };
          resolve(certs);
        } catch (e) { reject(new Error("Could not read Google sign-in keys")); }
      });
    }).on("error", reject);
  });
}

function b64url(s) { return Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64"); }

// Checks a Firebase ID token the way Firebase documents it: RS256 signature from Google's keys,
// audience = project, issuer = securetoken.google.com/<project>, not expired.
async function verifyIdToken(token, projectId) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) throw new Error("Not signed in");
  const header = JSON.parse(b64url(parts[0]).toString("utf8"));
  const payload = JSON.parse(b64url(parts[1]).toString("utf8"));
  if (header.alg !== "RS256") throw new Error("Bad sign-in token");
  const certs = await googleCerts();
  const cert = certs[header.kid];
  if (!cert) throw new Error("Sign-in token key not recognised; sign in again");
  const ok = crypto.createVerify("RSA-SHA256").update(parts[0] + "." + parts[1]).verify(cert, b64url(parts[2]));
  if (!ok) throw new Error("Bad sign-in token");
  const now = Math.floor(Date.now() / 1000);
  if (payload.aud !== projectId || payload.iss !== "https://securetoken.google.com/" + projectId) throw new Error("Sign-in token is for another project");
  if (!(payload.exp > now) || payload.iat > now + 300 || !payload.sub) throw new Error("Sign-in expired; sign in again");
  return payload;
}

// Returns the signed-in user ({ email }) or throws with a message for the page.
async function currentUser(req) {
  const auth = authConfig();
  if (!auth) return { email: "local user", local: true };
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const payload = await verifyIdToken(token, auth.firebase.projectId);
  const email = String(payload.email || "").toLowerCase();
  const provider = (payload.firebase && payload.firebase.sign_in_provider) || "unknown";
  // Google accounts only sign in with an address Google has confirmed, so a google.com sign-in counts as verified.
  const verified = payload.email_verified === true || provider === "google.com";
  if (!email) throw Object.assign(new Error("This sign-in has no email address (signed in with " + provider + ")."), { status: 403 });
  if (!verified) throw Object.assign(new Error(email + " is not verified (signed in with " + provider + "). Sign in with Google instead."), { status: 403 });
  if (!auth.allowedEmails.includes(email)) throw Object.assign(new Error(`${email} is not on the allowed list in auth.config.json.`), { status: 403 });
  return { email, name: payload.name || "" };
}

// ---------- Values and change log ----------

function cleanSpawnPool(defaults, p, v) {
  if (!/^SectionSpawnWeights\.[a-z0-9_]+$/.test(p) || !Array.isArray(v)) return null;
  if (!defaults.FishConfig || defaults.FishConfig[`${p}[1].Weight`] === undefined) return null;
  const cleaned = v
    .filter((e) => e && typeof e === "object" && typeof e.SpeciesId === "string" && e.SpeciesId.trim() && typeof e.Weight === "number" && Number.isFinite(e.Weight) && e.Weight >= 0)
    .map((e) => ({ SpeciesId: e.SpeciesId.trim(), Weight: e.Weight }));
  return cleaned.length ? cleaned : null;
}

// Keep only real changes: known paths whose value differs from the code default and has the same type.
function cleanOverrides(input) {
  const defaults = readJson(FILES.defaults, {});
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
      if (v === d) continue;
      (out[mod] = out[mod] || {})[p] = v;
    }
  }
  return out;
}

// Every value whose effective value differs between two override sets.
function diff(before, after) {
  const defaults = readJson(FILES.defaults, {});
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

function logChange(user, action, details) {
  const entry = Object.assign({ time: new Date().toISOString(), user: user.email, action }, details);
  fs.appendFileSync(FILES.log, JSON.stringify(entry) + "\n");
  return entry;
}

function readLog(limit) {
  let text = "";
  try { text = fs.readFileSync(FILES.log, "utf8"); } catch { return []; }
  const lines = text.split("\n").filter(Boolean);
  const out = [];
  for (let i = lines.length - 1; i >= 0 && out.length < limit; i--) {
    try { out.push(JSON.parse(lines[i])); } catch { /* skip a damaged line */ }
  }
  return out;
}

// ---------- Roblox Open Cloud (Experience Configs) ----------

function roblox(method, endpoint, body) {
  const { apiKey, universeId } = settings();
  const base = `/creator-configs-public-api/v1/configs/universes/${universeId}/repositories/InExperienceConfig`;
  const data = body === undefined ? null : JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const req = https.request({
      host: "apis.roblox.com",
      path: base + endpoint,
      method,
      headers: Object.assign({ "x-api-key": apiKey }, data ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) } : {}),
    }, (res) => {
      let text = "";
      res.on("data", (c) => (text += c));
      res.on("end", () => {
        let json = null;
        try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text }; }
        resolve({ status: res.statusCode, json });
      });
    });
    req.on("error", reject);
    req.setTimeout(20000, () => req.destroy(new Error("Roblox did not answer in 20 seconds")));
    if (data) req.write(data);
    req.end();
  });
}

function robloxError(r) {
  const j = r.json || {};
  const detail = j.detail || j.message || j.title || (j.errors && j.errors[0] && j.errors[0].message) || JSON.stringify(j).slice(0, 300);
  if (r.status === 401 || r.status === 403) return `Roblox refused the API key (${r.status}). Check the key has universe read + write for this experience and your IP is allowed. ${detail}`;
  return `Roblox answered ${r.status}: ${detail}`;
}

// The draft and published API shapes differ: /draft wraps each entry as { value, description }.
function unwrap(entry) {
  if (entry && typeof entry === "object" && "value" in entry && Object.keys(entry).every((k) => ["value", "description"].includes(k))) return entry.value;
  return entry;
}
function asOverrides(v) {
  if (typeof v === "string") { try { v = JSON.parse(v); } catch { v = {}; } }
  return v && typeof v === "object" ? v : {};
}

async function publishedOverrides() {
  const pub = await roblox("GET", "");
  if (pub.status === 404) return { overrides: {}, version: null };
  if (pub.status >= 400) throw new Error(robloxError(pub));
  return { overrides: asOverrides((pub.json.entries || {})[CONFIG_KEY]), version: (pub.json.metadata && pub.json.metadata.configVersion) || null };
}

async function robloxStatus() {
  const { apiKey } = settings();
  if (!apiKey) return { connected: false, reason: "No API key yet" };
  const [pub, draft] = await Promise.all([roblox("GET", ""), roblox("GET", "/draft")]);
  if (pub.status >= 400 && pub.status !== 404) return { connected: false, reason: robloxError(pub) };
  if (draft.status >= 400 && draft.status !== 404) return { connected: false, reason: robloxError(draft) };
  const pubEntries = pub.status === 404 ? {} : (pub.json.entries || {});
  const draftEntries = draft.status === 404 ? null : (draft.json.entries || {});
  const otherStaged = draftEntries ? Object.keys(draftEntries).filter((k) => k !== CONFIG_KEY) : [];
  return {
    connected: true,
    published: asOverrides(pubEntries[CONFIG_KEY]),
    publishedVersion: pub.status === 404 ? null : (pub.json.metadata && pub.json.metadata.configVersion) || null,
    draft: draftEntries && CONFIG_KEY in draftEntries ? asOverrides(unwrap(draftEntries[CONFIG_KEY])) : null,
    hasDraft: !!draftEntries,
    otherStaged,
  };
}

async function saveDraft(overrides) {
  const draft = await roblox("GET", "/draft");
  if (draft.status >= 400 && draft.status !== 404) throw new Error(robloxError(draft));
  const body = { entries: { [CONFIG_KEY]: overrides } };
  if (draft.status !== 404 && draft.json && draft.json.draftHash) body.draftHash = draft.json.draftHash;
  const r = await roblox("PATCH", "/draft", body);
  if (r.status >= 400) throw new Error(robloxError(r));
  return r.json;
}

async function publish(overrides, message) {
  const staged = await saveDraft(overrides);
  const hash = staged && staged.draftHash;
  if (!hash) throw new Error("Roblox did not return a draft hash, so nothing was published.");
  const r = await roblox("POST", "/publish", { draftHash: hash, message: message || "Blox Pier Stats Editor update", deploymentStrategy: "Immediate" });
  if (r.status >= 400) throw new Error(robloxError(r));
  return r.json;
}

// ---------- HTTP ----------

function send(res, status, body, type) {
  const data = typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, { "Content-Type": type || "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(data);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let text = "";
    req.on("data", (c) => { text += c; if (text.length > 2e6) req.destroy(); });
    req.on("end", () => { try { resolve(text ? JSON.parse(text) : {}); } catch (e) { reject(e); } });
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const auth = authConfig();
  // Without sign-in configured, only this computer's own browser may use the editor.
  const host = (req.headers.host || "").split(":")[0];
  if (!auth && !["localhost", "127.0.0.1"].includes(host)) return send(res, 403, { error: "Local use only. Set up auth.config.json to use the editor from other computers." });
  try {
    if (req.method === "GET" && url.pathname === "/") {
      return send(res, 200, fs.readFileSync(FILES.page), "text/html; charset=utf-8");
    }
    if (req.method === "GET" && url.pathname === "/reference.js") {
      return send(res, 200, fs.readFileSync(path.join(DIR, "docs", "reference.js")), "text/javascript; charset=utf-8");
    }
    if (req.method === "GET" && url.pathname === "/fish-models.json") {
      return send(res, 200, fs.readFileSync(path.join(DIR, "docs", "fish-models.json")), "application/json; charset=utf-8");
    }
    // The local editor talks to this server, not the hosted Worker.
    if (req.method === "GET" && url.pathname === "/config.js") {
      return send(res, 200, "window.EDITOR_CONFIG = { apiBase: \"\" };\n", "text/javascript; charset=utf-8");
    }
    // Public: tells the page whether to show the sign-in screen (the Firebase web config is not secret).
    if (req.method === "GET" && url.pathname === "/api/auth-config") {
      return send(res, 200, { enabled: !!auth, firebase: auth ? auth.firebase : null });
    }
    if (!url.pathname.startsWith("/api/")) return send(res, 404, { error: "Not found" });

    let user;
    try { user = await currentUser(req); } catch (e) { return send(res, e.status || 401, { error: e.message, signIn: true }); }

    if (req.method === "GET" && url.pathname === "/api/state") {
      const s = settings();
      return send(res, 200, {
        defaults: readJson(FILES.defaults, {}),
        overrides: cleanOverrides(readJson(FILES.overrides, {})),
        hasKey: !!s.apiKey,
        universeId: s.universeId,
        configKey: CONFIG_KEY,
        user: user.email,
      });
    }
    if (req.method === "POST" && url.pathname === "/api/overrides") {
      const before = cleanOverrides(readJson(FILES.overrides, {}));
      const cleaned = cleanOverrides((await readBody(req)).overrides);
      const changes = diff(before, cleaned);
      writeJson(FILES.overrides, cleaned);
      if (changes.length) logChange(user, "edit", { changes });
      return send(res, 200, { ok: true, overrides: cleaned });
    }
    if (req.method === "GET" && url.pathname === "/api/log") {
      const limit = Math.min(Number(url.searchParams.get("limit")) || 200, 2000);
      return send(res, 200, { entries: readLog(limit) });
    }
    if (req.method === "POST" && url.pathname === "/api/settings") {
      const body = await readBody(req);
      const current = readJson(FILES.settings, {});
      const what = [];
      if (typeof body.apiKey === "string" && body.apiKey.trim()) { current.apiKey = body.apiKey.trim(); what.push("Roblox API key replaced"); }
      if (typeof body.universeId === "string" && /^\d+$/.test(body.universeId.trim()) && body.universeId.trim() !== String(current.universeId || DEFAULT_UNIVERSE)) {
        current.universeId = body.universeId.trim(); what.push("universe ID set to " + current.universeId);
      }
      writeJson(FILES.settings, current);
      if (what.length) logChange(user, "settings", { note: what.join("; ") });
      return send(res, 200, { ok: true, hasKey: !!settings().apiKey });
    }
    if (req.method === "GET" && url.pathname === "/api/roblox") {
      return send(res, 200, await robloxStatus());
    }
    if (req.method === "POST" && url.pathname === "/api/roblox/pull") {
      if (!settings().apiKey) return send(res, 400, { error: "Add your Roblox API key first (Settings)." });
      const r = await robloxStatus();
      if (!r.connected) return send(res, 502, { error: r.reason || "Could not read Roblox configs" });
      return send(res, 200, {
        ok: true,
        syncRequestAt: null,
        messaging: { ok: false, error: "Local editor reads defaults.json from disk; use the hosted editor for live server pings." },
        roblox: r,
        defaultsInfo: { source: "snapshot", placeVersion: null, updated: null },
        overrides: cleanOverrides(readJson(FILES.overrides, {})),
      });
    }
    if (req.method === "POST" && url.pathname === "/api/roblox/import-published") {
      if (!settings().apiKey) return send(res, 400, { error: "Add your Roblox API key first (Settings)." });
      const live = await publishedOverrides();
      const before = cleanOverrides(readJson(FILES.overrides, {}));
      const imported = cleanOverrides(live.overrides);
      const changes = diff(before, imported);
      writeJson(FILES.overrides, imported);
      logChange(user, "pull", {
        changes,
        configVersion: live.version,
        note: "Pulled live overrides from Roblox config v" + (live.version || "?"),
      });
      return send(res, 200, { ok: true, overrides: imported, configVersion: live.version, changes });
    }
    if (req.method === "POST" && (url.pathname === "/api/roblox/draft" || url.pathname === "/api/roblox/publish")) {
      if (!settings().apiKey) return send(res, 400, { error: "Add your Roblox API key first (Settings)." });
      const body = await readBody(req);
      const overrides = cleanOverrides(body.overrides);
      if (JSON.stringify(overrides).length > 95000) return send(res, 400, { error: "Too many changes for one config value (100,000 character limit)." });
      const before = cleanOverrides(readJson(FILES.overrides, {}));
      const localChanges = diff(before, overrides);
      writeJson(FILES.overrides, overrides);
      if (localChanges.length) logChange(user, "edit", { changes: localChanges });
      const live = await publishedOverrides();
      const changes = diff(live.overrides, overrides);
      const isDraft = url.pathname.endsWith("draft");
      const message = isDraft ? undefined : (body.message || "Blox Pier Stats Editor update");
      const result = isDraft ? await saveDraft(overrides) : await publish(overrides, message);
      logChange(user, isDraft ? "draft" : "publish", {
        changes, // compared with what was live before
        message,
        configVersion: isDraft ? undefined : result && result.configVersion,
        previousVersion: live.version,
      });
      return send(res, 200, { ok: true, result });
    }
    send(res, 404, { error: "Not found" });
  } catch (e) {
    send(res, 500, { error: e.message || String(e) });
  }
});

module.exports = { verifyIdToken, diff, cleanOverrides, _setCerts: (certs) => (certCache = { certs, expires: Date.now() + 3600e3 }) };
if (require.main === module) server.listen(PORT, HOST, () => {
  const auth = authConfig();
  console.log(`Blox Pier Stats Editor running at http://localhost:${PORT}`);
  console.log(auth ? `Sign-in is ON (Firebase project ${auth.firebase.projectId}, ${auth.allowedEmails.length} allowed email(s)).` : "Sign-in is OFF (no auth.config.json). Only this computer can open the editor.");
  console.log("Keep this window open while you edit. Press Ctrl+C to stop.");
});
