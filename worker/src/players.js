// Player saves and leaderboards: read and edit the game's data stores through Roblox Open Cloud.
//
// wrangler.toml vars:
//   PLAYER_DATA  JSON {"store","scope","key"} where key is a template such as "Player_{userId}".
//                Optional "lock": {"tokenPath":"SessionToken","loadedPath":"LastLoaded","staleHours":12}.
//                The game writes a session token when a server loads the profile and clears it on leave, so a
//                non-empty token means a live server owns the save and would overwrite an edit. A token older
//                than staleHours (from a server that crashed) can be overridden with confirmStale.
//   LEADERBOARDS JSON [{"id","label","store","scope"}] ordered data stores whose entry ids are user ids.
//
// API key permissions: universe-datastores.objects:read + :update (+ universe-datastores.control:list),
// universe.ordered-data-store.scope.entry:read + :write.

export class HttpError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra || {}; }
}

const OPEN_CLOUD = "https://apis.roblox.com/cloud/v2/universes/";

function parseJson(text, fallback) { try { return JSON.parse(text); } catch { return fallback; } }
export function playerConfig(env) {
  return Object.assign({ store: "", scope: "global", key: "{userId}" }, parseJson(env.PLAYER_DATA || "{}", {}));
}
export function leaderboards(env) {
  const list = parseJson(env.LEADERBOARDS || "[]", []);
  return Array.isArray(list) ? list.filter((b) => b && b.id && b.store) : [];
}

async function cloud(env, method, path, body) {
  const res = await fetch(OPEN_CLOUD + env.UNIVERSE_ID + path, {
    method,
    headers: Object.assign({ "x-api-key": env.ROBLOX_API_KEY || "" }, body === undefined ? {} : { "Content-Type": "application/json" }),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, json: text ? parseJson(text, { raw: text }) : null };
}
function cloudError(r, what) {
  const j = r.json || {};
  const detail = j.message || j.error || j.title || JSON.stringify(j).slice(0, 300);
  if (r.status === 401 || r.status === 403) {
    return new HttpError(502, `Roblox refused the API key for ${what} (${r.status}). Add the data store permissions to the key in Creator Hub (Data stores: Read Entry, Update Entry; Ordered data stores: Read, Write). ${detail}`);
  }
  return new HttpError(502, `Roblox answered ${r.status} for ${what}: ${detail}`);
}

// ---------- users ----------

export async function resolveUser(query) {
  const q = String(query || "").trim().replace(/^@/, "");
  if (!q) throw new HttpError(400, "Type a Roblox username or user ID.");
  if (/^\d+$/.test(q)) {
    const users = await usersById([Number(q)]);
    const u = users.get(Number(q));
    if (!u) throw new HttpError(404, `No Roblox user with ID ${q}.`);
    return u;
  }
  const res = await fetch("https://users.roblox.com/v1/usernames/users", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ usernames: [q], excludeBannedUsers: false }),
  });
  if (!res.ok) throw new HttpError(502, `Roblox user search failed (${res.status}).`);
  const u = ((await res.json()).data || [])[0];
  if (!u) throw new HttpError(404, `No Roblox user called "${q}".`);
  return { id: u.id, name: u.name, displayName: u.displayName };
}
export async function usersById(ids) {
  const out = new Map();
  const unique = [...new Set(ids.filter((n) => Number.isFinite(n) && n > 0))];
  for (let i = 0; i < unique.length; i += 100) {
    const res = await fetch("https://users.roblox.com/v1/users", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userIds: unique.slice(i, i + 100), excludeBannedUsers: false }),
    });
    if (!res.ok) continue;
    for (const u of (await res.json()).data || []) out.set(u.id, { id: u.id, name: u.name, displayName: u.displayName });
  }
  return out;
}
// 0 offline, 1 website, 2 in a game, 3 in Studio; null when Roblox doesn't say.
async function presence(userId) {
  try {
    const res = await fetch("https://presence.roblox.com/v1/presence/users", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userIds: [userId] }),
    });
    if (!res.ok) return null;
    const p = ((await res.json()).userPresences || [])[0];
    return p ? { type: p.userPresenceType, universeId: p.universeId || null, lastLocation: p.lastLocation || "" } : null;
  } catch { return null; }
}

// ---------- player saves ----------

function entryPath(cfg, userId) {
  const key = cfg.key.replace(/\{userId\}/g, String(userId));
  return `/data-stores/${encodeURIComponent(cfg.store)}/scopes/${encodeURIComponent(cfg.scope || "global")}/entries/${encodeURIComponent(key)}`;
}
async function readEntry(env, cfg, userId) {
  const r = await cloud(env, "GET", entryPath(cfg, userId));
  if (r.status === 404) return null;
  if (r.status >= 400) throw cloudError(r, "reading the player's save");
  return r.json;
}
function getPath(obj, path) {
  return String(path || "").split(".").filter(Boolean).reduce((o, k) => (o && typeof o === "object" ? o[k] : undefined), obj);
}
function lockState(cfg, value) {
  if (!cfg.lock || !cfg.lock.tokenPath) return null;
  const token = getPath(value, cfg.lock.tokenPath);
  if (typeof token !== "string" || token === "") return { locked: false };
  const loaded = Number(getPath(value, cfg.lock.loadedPath));
  const ageHours = Number.isFinite(loaded) && loaded > 0 ? (Date.now() / 1000 - loaded) / 3600 : null;
  const stale = ageHours !== null && ageHours >= (Number(cfg.lock.staleHours) || 12);
  return { locked: true, stale, loadedAt: Number.isFinite(loaded) && loaded > 0 ? new Date(loaded * 1000).toISOString() : null };
}

// Leaf-level differences between two saves, for History. Paths look like "Coins" or "Rods[3].Level".
export function diffValues(before, after, path = "", out = []) {
  if (out.length >= 500) return out;
  const isObj = (v) => v && typeof v === "object";
  if (isObj(before) && isObj(after) && Array.isArray(before) === Array.isArray(after)) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    for (const k of keys) {
      const p = Array.isArray(after) ? `${path}[${k}]` : path ? `${path}.${k}` : k;
      diffValues(before[k], after[k], p, out);
    }
    return out;
  }
  if (JSON.stringify(before) !== JSON.stringify(after)) {
    const show = (v) => (v === undefined ? "(none)" : isObj(v) ? JSON.stringify(v).slice(0, 80) : v);
    out.push({ module: "Player save", path: path || "(whole save)", from: show(before), to: show(after) });
  }
  return out;
}

async function getPlayer(env, query) {
  const cfg = playerConfig(env);
  if (!cfg.store) throw new HttpError(500, "PLAYER_DATA is not set on the Worker.");
  const user = await resolveUser(query);
  const [entry, pres] = await Promise.all([readEntry(env, cfg, user.id), presence(user.id)]);
  return {
    user,
    presence: pres,
    found: !!entry,
    value: entry ? entry.value : null,
    etag: entry ? entry.etag : null,
    revisionId: entry ? entry.revisionId : null,
    savedAt: entry ? entry.revisionCreateTime || entry.createTime : null,
    lock: entry ? lockState(cfg, entry.value) : null,
  };
}

async function savePlayer(env, b, userEmail, logChange) {
  const cfg = playerConfig(env);
  const userId = Number(b.userId);
  if (!Number.isFinite(userId) || userId <= 0) throw new HttpError(400, "userId missing");
  if (b.value === undefined || b.value === null || typeof b.value !== "object") throw new HttpError(400, "The save must be an object.");
  const reason = String(b.reason || "").trim().slice(0, 200);
  if (!reason) throw new HttpError(400, "Say why you're changing this player's save (it goes in History).");

  const current = await readEntry(env, cfg, userId);
  if (!current) throw new HttpError(404, "This player has no save to edit.");
  if (b.etag && current.etag && b.etag !== current.etag) {
    throw new HttpError(409, "This player's save changed since you opened it (the game saved it). Reload the player and make your change again.", { stale: true });
  }
  const lock = lockState(cfg, current.value);
  if (lock && lock.locked && !(lock.stale && b.confirmStale)) {
    if (lock.stale) {
      throw new HttpError(423, "The game still marks this save as in use, but the session started over " + (Number(cfg.lock.staleHours) || 12) + " hours ago, so a server probably crashed. If you're sure the player isn't in Blox Pier, confirm and save again.", { online: true, canConfirmStale: true });
    }
    throw new HttpError(423, "This player is in Blox Pier right now, and the game would overwrite your change when it next saves. Try again after they leave.", { online: true });
  }
  // Keep the lock field exactly as the game left it, so a later game save still matches.
  if (cfg.lock && cfg.lock.tokenPath && b.value && typeof b.value === "object") {
    const parts = cfg.lock.tokenPath.split(".");
    const cur = getPath(current.value, cfg.lock.tokenPath);
    let o = b.value; for (const k of parts.slice(0, -1)) o = o && o[k];
    if (o && typeof o === "object") o[parts.at(-1)] = cur;
  }
  const pres = await presence(userId);
  if (pres && pres.type === 2 && !b.confirmInGame) {
    throw new HttpError(423, "This player is in a game right now. If it's Blox Pier, the game's next save will overwrite your change. Wait until they leave, or confirm they're not in Blox Pier.", { online: true, canConfirm: true });
  }

  const changes = diffValues(current.value, b.value);
  if (!changes.length) return { ok: true, unchanged: true };
  const body = { value: b.value, etag: current.etag };
  if (current.users) body.users = current.users;
  if (current.attributes) body.attributes = current.attributes;
  const r = await cloud(env, "PATCH", entryPath(cfg, userId), body);
  if (r.status === 409 || r.status === 412) throw new HttpError(409, "The game saved this player while you were saving. Reload and try again.", { stale: true });
  if (r.status >= 400) throw cloudError(r, "saving the player's save");
  const user = (await usersById([userId])).get(userId) || { id: userId, name: String(userId) };
  await logChange(env, userEmail, "player", { note: `${user.name} (${userId}): ${reason}`, changes });
  return { ok: true, etag: r.json && r.json.etag, revisionId: r.json && r.json.revisionId, changes: changes.length };
}

// ---------- leaderboards ----------

function boardPath(board, entryId) {
  const base = `/ordered-data-stores/${encodeURIComponent(board.store)}/scopes/${encodeURIComponent(board.scope || "global")}/entries`;
  return entryId === undefined ? base : `${base}/${encodeURIComponent(entryId)}`;
}
function findBoard(env, id) {
  const board = leaderboards(env).find((b) => b.id === id);
  if (!board) throw new HttpError(404, "Unknown leaderboard.");
  return board;
}
async function listBoard(env, id, pageToken) {
  const board = findBoard(env, id);
  const qs = new URLSearchParams({ maxPageSize: "50", orderBy: "value desc" });
  if (pageToken) qs.set("pageToken", pageToken);
  const r = await cloud(env, "GET", boardPath(board) + "?" + qs.toString());
  if (r.status >= 400) throw cloudError(r, "reading the leaderboard");
  const raw = (r.json && (r.json.orderedDataStoreEntries || r.json.entries)) || [];
  const rows = raw.map((e) => ({ id: e.id || String(e.path || "").split("/").pop(), value: Number(e.value) }));
  const names = await usersById(rows.map((x) => Number(x.id)));
  for (const row of rows) {
    const u = names.get(Number(row.id));
    row.name = u ? u.name : null;
    row.displayName = u ? u.displayName : null;
  }
  return { board: { id: board.id, label: board.label || board.store }, rows, nextPageToken: (r.json && r.json.nextPageToken) || null };
}
async function editBoard(env, b, userEmail, logChange) {
  const board = findBoard(env, b.board);
  const entryId = String(b.entryId || "");
  if (!entryId) throw new HttpError(400, "entryId missing");
  const reason = String(b.reason || "").trim().slice(0, 200);
  if (!reason) throw new HttpError(400, "Say why you're changing the leaderboard (it goes in History).");
  const before = await cloud(env, "GET", boardPath(board, entryId));
  if (before.status >= 400 && before.status !== 404) throw cloudError(before, "reading the leaderboard entry");
  const from = before.status === 404 ? undefined : Number(before.json && before.json.value);
  let r, to;
  if (b.remove) {
    r = await cloud(env, "DELETE", boardPath(board, entryId));
    to = undefined;
  } else {
    to = Math.round(Number(b.value));
    if (!Number.isFinite(to)) throw new HttpError(400, "The new value must be a whole number.");
    r = await cloud(env, "PATCH", boardPath(board, entryId) + "?allowMissing=false", { value: to });
  }
  if (r.status >= 400 && !(b.remove && r.status === 404)) throw cloudError(r, "changing the leaderboard");
  const u = (await usersById([Number(entryId)])).get(Number(entryId));
  const who = u ? `${u.name} (${entryId})` : entryId;
  await logChange(env, userEmail, "leaderboard", {
    note: `${board.label || board.store}: ${b.remove ? "removed" : "changed"} ${who}: ${reason}`,
    changes: [{ module: board.label || board.store, path: who, from: from === undefined ? "(none)" : from, to: to === undefined ? "(removed)" : to }],
  });
  return { ok: true };
}

// ---------- routes (all need a signed-in editor) ----------

export async function handlePlayers(request, env, url, path, readBody, userEmail, logChange) {
  if (!path.startsWith("/api/players") && !path.startsWith("/api/leaderboards") && path !== "/api/datastores") return undefined;
  if (!env.ROBLOX_API_KEY) throw new HttpError(400, "ROBLOX_API_KEY is not set on the Worker.");
  if (request.method === "GET" && path === "/api/players/lookup") return await getPlayer(env, url.searchParams.get("q"));
  if (request.method === "POST" && path === "/api/players/save") return await savePlayer(env, await readBody(), userEmail, logChange);
  if (request.method === "GET" && path === "/api/leaderboards") {
    return { boards: leaderboards(env).map((b) => ({ id: b.id, label: b.label || b.store })) };
  }
  if (request.method === "GET" && path === "/api/leaderboards/list") return await listBoard(env, url.searchParams.get("board"), url.searchParams.get("pageToken"));
  if (request.method === "POST" && path === "/api/leaderboards/edit") return await editBoard(env, await readBody(), userEmail, logChange);
  if (request.method === "GET" && path === "/api/datastores") {
    const r = await cloud(env, "GET", "/data-stores?maxPageSize=100");
    if (r.status >= 400) throw cloudError(r, "listing data stores");
    return { dataStores: ((r.json && r.json.dataStores) || []).map((d) => d.id || String(d.path || "").split("/").pop()) };
  }
  throw new HttpError(404, "Not found");
}
