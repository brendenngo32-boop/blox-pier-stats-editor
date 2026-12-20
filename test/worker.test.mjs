import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { registerHooks } from "node:module";
import crypto from "node:crypto";

// Allow importing the Wrangler Worker directly in Node even though defaults.json has no import attribute.
registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".json")) {
      return {
        shortCircuit: true,
        format: "json",
        source: fs.readFileSync(new URL(url), "utf8"),
      };
    }
    return nextLoad(url, context);
  },
});

const { default: worker } = await import("../worker/src/index.js");

function createMemoryD1() {
  const kv = new Map();
  const logs = [];
  return {
    _kv: kv,
    _logs: logs,
    prepare(sql) {
      const normalized = sql.replace(/\s+/g, " ").trim();
      return {
        bind(...args) {
          return {
            async first() {
              if (normalized.startsWith("SELECT value FROM kv WHERE key = ?")) {
                const value = kv.get(args[0]);
                return value === undefined ? null : { value };
              }
              throw new Error("Unexpected first() SQL: " + normalized);
            },
            async run() {
              if (normalized.startsWith("INSERT INTO kv")) {
                kv.set(args[0], args[1]);
                return { success: true };
              }
              if (normalized.startsWith("INSERT INTO log")) {
                logs.push({ id: logs.length + 1, time: args[0], user: args[1], action: args[2], data: args[3] });
                return { success: true };
              }
              throw new Error("Unexpected run() SQL: " + normalized);
            },
            async all() {
              if (normalized.startsWith("SELECT time, user, action, data FROM log")) {
                const limit = Number(args[0]) || 200;
                return { results: logs.slice().reverse().slice(0, limit) };
              }
              throw new Error("Unexpected all() SQL: " + normalized);
            },
          };
        },
      };
    },
  };
}

async function createAuthFixture() {
  const { publicKey, privateKey } = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"]
  );
  const jwk = await crypto.subtle.exportKey("jwk", publicKey);
  jwk.kid = "test-key-1";
  jwk.alg = "RS256";
  jwk.use = "sig";

  const projectId = "test-firebase-project";
  const b64url = (input) => Buffer.from(input).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", kid: "test-key-1" }));
  const payload = b64url(JSON.stringify({
    aud: projectId,
    iss: "https://securetoken.google.com/" + projectId,
    sub: "uid-1",
    email: "owner@example.com",
    email_verified: true,
    firebase: { sign_in_provider: "google.com" },
    iat: now - 10,
    exp: now + 3600,
  }));
  const sig = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    privateKey,
    new TextEncoder().encode(`${header}.${payload}`)
  );
  return {
    projectId,
    jwk,
    token: `${header}.${payload}.${Buffer.from(sig).toString("base64url")}`,
  };
}

function makeEnv(auth, db) {
  return {
    DB: db,
    UNIVERSE_ID: "10781725568",
    ALLOWED_ORIGINS: "https://brendenngo32-boop.github.io",
    ALLOWED_EMAILS: "owner@example.com",
    FIREBASE_CONFIG: JSON.stringify({ projectId: auth.projectId, apiKey: "fake-fb-key" }),
    ROBLOX_API_KEY: "fake-roblox-key",
    INGEST_SECRET: "fake-ingest-secret",
  };
}

function jsonResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: Object.assign({ "Content-Type": "application/json" }, headers),
  });
}

import { DatabaseSync } from "node:sqlite";

// Run code queries against SQLite, including D1's conditional deletes and batch log.
function codesDatabase() {
  const db = new DatabaseSync(":memory:");
  db.exec(fs.readFileSync(new URL("../worker/schema.sql", import.meta.url), "utf8"));
  return {
    prepare(sql) {
      const query = db.prepare(sql);
      return {
        bind(...args) {
          return { first: () => query.get(...args), run: () => ({ meta: query.run(...args) }) };
        },
        all: () => ({ results: query.all() }),
      };
    },
    batch: queries => queries.map(q => q.run()),
    db,
  };
}

const auth = await createAuthFixture();

test("feedback goes from game servers to signed-in editors only", async t => {
  const store = codesDatabase(), env = makeEnv(auth, store);
  const original = globalThis.fetch;
  globalThis.fetch = async () => jsonResponse({keys: [auth.jwk]});
  t.after(() => { globalThis.fetch = original; store.db.close(); });
  const game = { "X-Ingest-Secret": env.INGEST_SECRET };
  const admin = { Authorization: "Bearer " + auth.token };
  const report = {userId: 123, username: "Player", category: "Bug", text: "Cannot cast near the dock", device: "Touch", island: "Coral Cay"};
  const call = (headers, body) => worker.fetch(new Request("https://worker.test/api/feedback" + (body ? "/submit" : ""), {
    method: body ? "POST" : "GET", headers, body: JSON.stringify(body)
  }), env);
  assert.equal((await call(game)).status, 401);
  assert.equal((await call(admin, report)).status, 403);
  assert.equal((await call(game, {...report, text:"short"})).status, 400);
  assert.equal((await call(game, report)).status, 200);
  assert.equal((await call(game, report)).status, 429);
  const {items} = await (await call(admin)).json();
  assert.equal(items.length, 1);
  for (const [key, value] of Object.entries(report)) assert.equal(items[0][key], value);
  t.mock.timers.enable({apis:["Date"], now: Date.now()});
  for (let i = 1; i < 10; i++) {
    t.mock.timers.tick(60000);
    assert.equal((await call(game, report)).status, 200);
  }
  t.mock.timers.tick(60000);
  assert.equal((await call(game, report)).status, 429);
  assert.equal((await call(game, {...report, userId: 456})).status, 200);
  t.mock.timers.tick(86400000);
  assert.equal((await call(game, report)).status, 200);
});

test("codes require editor auth, allow private lookup and reject stale removals", async t => {
  const store = codesDatabase(), env = makeEnv(auth, store);
  const original = globalThis.fetch;
  globalThis.fetch = async () => jsonResponse({keys: [auth.jwk]});
  t.after(() => { globalThis.fetch = original; store.db.close(); });
  const admin = { Authorization: "Bearer " + auth.token };
  const game = { "X-Ingest-Secret": env.INGEST_SECRET };
  const call = async (body, headers = admin, path = "") => {
    const res = await worker.fetch(new Request("https://worker.test/api/codes" + path, {
      method: body ? "POST" : "GET", headers, body: JSON.stringify(body)
    }), env);
    return { status: res.status, ...await res.json() };
  };
  const code = " reef-2 ", lookup = () => call({code:"Reef-2"},game,"/lookup");
  const reward = {kind:"fish",species:"arrow_squid",mutation:"Golden",size:"Colossal",deepSea:true};
  const add = {action:"add",code,reward};
  assert.equal((await call(undefined,{})).status,401);
  assert.equal((await call(add,game)).status,401);
  assert.equal((await call({code},admin,"/lookup")).status,403);
  assert.equal((await call({...add,code:"space here"})).status,400);
  for (const invalid of [{...reward,size:"invalid"},{...reward,mutation:"unknown"},{...reward,species:"?"},
    {kind:"bait",amount:9999},{kind:"coins",amount:0},{kind:"xp",amount:1.2},{kind:"lure",lure:"?"}]) {
    assert.equal((await call({...add,reward:invalid})).status,400);
  }
  const added = await call(add);
  assert.equal(added.items[0].code,"REEF-2");
  assert.deepEqual(await lookup(), {status:200,reward});
  assert.equal((await call(add)).status,409);
  const remove = {action:"remove",code,id:added.items[0].id};
  assert.equal((await call(remove)).items.length,0);
  assert.equal((await lookup()).reward,null);
  for (const [i, r] of [{kind:"coins",amount:100},{kind:"xp",amount:125},{kind:"bait",amount:3},{kind:"lure",lure:"live_shrimp"}].entries()) {
    assert.equal((await call({...add,code:i ? "reward"+i : code,reward:r})).status,200);
  }
  assert.equal((await call(remove)).status,409);
  assert.equal((await call()).items.length,4);
  assert.equal((await lookup()).reward.amount,100);
  assert.equal(store.db.prepare("SELECT count(*) AS n FROM log WHERE action='codes'").get().n,6);
});


test("POST /api/roblox/pull requires auth and triggers defaults ping without breaking when messaging refuses", async (t) => {
  const db = createMemoryD1();
  const env = makeEnv(auth, db);
  const messagingPayloads = [];
  let messagingStatus = 200;

  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes("securetoken@system.gserviceaccount.com")) {
      return jsonResponse({ keys: [auth.jwk] }, 200, { "cache-control": "max-age=3600" });
    }
    if (u.endsWith("/repositories/InExperienceConfig")) {
      return jsonResponse({
        entries: { BloxPierOverrides: { FishingConfig: { MAX_REBIRTHS: 7 } } },
        metadata: { configVersion: 14 },
      });
    }
    if (u.endsWith("/repositories/InExperienceConfig/draft")) {
      return jsonResponse({}, 404);
    }
    if (u.includes(":publishMessage")) {
      messagingPayloads.push(JSON.parse(opts.body));
      if (messagingStatus >= 400) return jsonResponse({ message: "Missing messaging permission" }, messagingStatus);
      return jsonResponse({});
    }
    throw new Error("Unexpected fetch: " + u);
  };

  // Unauthenticated request fails
  const unauthRes = await worker.fetch(new Request("https://worker.test/api/roblox/pull", { method: "POST" }), env);
  assert.equal(unauthRes.status, 401);

  // Authenticated pull sends report-defaults ping (and refresh: false so live overrides aren't reloaded)
  const pullRes = await worker.fetch(new Request("https://worker.test/api/roblox/pull", {
    method: "POST",
    headers: { Authorization: "Bearer " + auth.token, "Content-Type": "application/json" },
    body: "{}",
  }), env);
  assert.equal(pullRes.status, 200);
  const body = await pullRes.json();
  assert.equal(body.ok, true);
  assert.equal(body.messaging.ok, true);
  assert.ok(typeof body.syncRequestAt === "number" && body.syncRequestAt > 0);
  assert.equal(body.roblox.publishedVersion, 14);
  assert.deepEqual(body.roblox.published, { FishingConfig: { MAX_REBIRTHS: 7 } });

  assert.equal(messagingPayloads.length, 1);
  assert.equal(messagingPayloads[0].topic, "BloxPierLiveConfig");
  const innerMsg = JSON.parse(messagingPayloads[0].message);
  assert.equal(innerMsg.action, "report-defaults");
  assert.equal(innerMsg.refresh, false);
  assert.equal(innerMsg.syncRequestAt, body.syncRequestAt);

  // Still returns Open Cloud configs even if MessagingService refuses
  messagingStatus = 403;
  const fallbackRes = await worker.fetch(new Request("https://worker.test/api/roblox/pull", {
    method: "POST",
    headers: { Authorization: "Bearer " + auth.token, "Content-Type": "application/json" },
    body: "{}",
  }), env);
  assert.equal(fallbackRes.status, 200);
  const fallbackBody = await fallbackRes.json();
  assert.equal(fallbackBody.ok, true);
  assert.equal(fallbackBody.messaging.ok, false);
  assert.match(fallbackBody.messaging.error, /403|messaging/i);
  assert.equal(fallbackBody.roblox.publishedVersion, 14);
});

test("ingest-defaults honors active syncRequestAt from Studio/live servers and updates /api/state", async (t) => {
  const db = createMemoryD1();
  const env = makeEnv(auth, db);

  // Seed existing higher placeVersion defaults
  db._kv.set("defaults", JSON.stringify({
    values: { FishingConfig: { MAX_REBIRTHS: 6 } },
    source: "game",
    placeVersion: 25,
    hash: "old-hash",
    updated: "2026-12-01T00:00:00.000Z",
  }));

  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("securetoken@system.gserviceaccount.com")) {
      return jsonResponse({ keys: [auth.jwk] }, 200, { "cache-control": "max-age=3600" });
    }
    if (u.endsWith("/repositories/InExperienceConfig")) {
      return jsonResponse({ entries: {}, metadata: { configVersion: 1 } });
    }
    if (u.endsWith("/repositories/InExperienceConfig/draft")) {
      return jsonResponse({}, 404);
    }
    if (u.includes(":publishMessage")) {
      return jsonResponse({});
    }
    throw new Error("Unexpected fetch: " + u);
  };

  // Unsolicited older placeVersion (e.g. Studio placeVersion 0) is rejected
  const staleRes = await worker.fetch(new Request("https://worker.test/api/ingest-defaults", {
    method: "POST",
    headers: { "X-Ingest-Secret": env.INGEST_SECRET, "Content-Type": "application/json" },
    body: JSON.stringify({ placeVersion: 0, source: "studio", values: { FishingConfig: { MAX_REBIRTHS: 8 } } }),
  }), env);
  assert.equal((await staleRes.json()).kept, "newer place version already stored");

  // Trigger a manual pull
  const pullRes = await worker.fetch(new Request("https://worker.test/api/roblox/pull", {
    method: "POST",
    headers: { Authorization: "Bearer " + auth.token, "Content-Type": "application/json" },
    body: "{}",
  }), env);
  const { syncRequestAt } = await pullRes.json();

  // Studio game-config poll sees syncRequestAt while pending
  const cfgBefore = await (await worker.fetch(new Request("https://worker.test/api/game-config?mode=studio", {
    headers: { "X-Ingest-Secret": env.INGEST_SECRET },
  }), env)).json();
  assert.equal(cfgBefore.syncRequestAt, syncRequestAt);

  // Studio responds with matching syncRequestAt and overrides the stored defaults even with placeVersion 0
  const ingestRes = await (await worker.fetch(new Request("https://worker.test/api/ingest-defaults", {
    method: "POST",
    headers: { "X-Ingest-Secret": env.INGEST_SECRET, "Content-Type": "application/json" },
    body: JSON.stringify({
      placeVersion: 0,
      source: "studio",
      syncRequestAt,
      values: { FishingConfig: { MAX_REBIRTHS: 9 } },
    }),
  }), env)).json();
  assert.equal(ingestRes.ok, true);
  assert.equal(ingestRes.stored, true);
  assert.equal(ingestRes.source, "studio");
  assert.equal(ingestRes.syncFulfilled, true);

  // Once fulfilled, game-config no longer advertises syncRequestAt
  const cfgAfter = await (await worker.fetch(new Request("https://worker.test/api/game-config?mode=studio", {
    headers: { "X-Ingest-Secret": env.INGEST_SECRET },
  }), env)).json();
  assert.equal(cfgAfter.syncRequestAt, undefined);

  // /api/state exposes the new Studio defaults and fulfillment metadata
  const stateRes = await (await worker.fetch(new Request("https://worker.test/api/state", {
    headers: { Authorization: "Bearer " + auth.token },
  }), env)).json();
  assert.equal(stateRes.defaults.FishingConfig.MAX_REBIRTHS, 9);
  assert.equal(stateRes.defaultsInfo.source, "studio");
  assert.equal(stateRes.defaultsInfo.syncSource, "studio");
  assert.ok(stateRes.defaultsInfo.syncFulfilledAt);
});

test("POST /api/roblox/import-published replaces D1 overrides with live Roblox values and logs pull", async (t) => {
  const db = createMemoryD1();
  const env = makeEnv(auth, db);

  db._kv.set("defaults", JSON.stringify({
    values: { FishingConfig: { MAX_REBIRTHS: 6, MUTATION_TOTAL_CAP: 0.45 } },
    source: "game",
    placeVersion: 30,
    hash: "h",
    updated: "2026-12-01T00:00:00.000Z",
  }));
  db._kv.set("overrides", JSON.stringify({ FishingConfig: { MAX_REBIRTHS: 4 } }));

  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("securetoken@system.gserviceaccount.com")) {
      return jsonResponse({ keys: [auth.jwk] }, 200, { "cache-control": "max-age=3600" });
    }
    if (u.endsWith("/repositories/InExperienceConfig")) {
      return jsonResponse({
        entries: {
          BloxPierOverrides: {
            FishingConfig: { MAX_REBIRTHS: 6, MUTATION_TOTAL_CAP: 0.6, UnknownKey: 123 },
          },
        },
        metadata: { configVersion: 19 },
      });
    }
    throw new Error("Unexpected fetch: " + u);
  };

  const res = await worker.fetch(new Request("https://worker.test/api/roblox/import-published", {
    method: "POST",
    headers: { Authorization: "Bearer " + auth.token, "Content-Type": "application/json" },
    body: "{}",
  }), env);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.configVersion, 19);
  // Cleaned: MAX_REBIRTHS matches default 6 so omitted, UnknownKey omitted, MUTATION_TOTAL_CAP 0.6 kept
  assert.deepEqual(body.overrides, { FishingConfig: { MUTATION_TOTAL_CAP: 0.6 } });
  assert.deepEqual(JSON.parse(db._kv.get("overrides")), { FishingConfig: { MUTATION_TOTAL_CAP: 0.6 } });
  assert.equal(db._logs.length, 1);
  assert.equal(db._logs[0].action, "pull");
});

test("POST /api/overrides validates and preserves FishConfig SectionSpawnWeights pool arrays", async (t) => {
  const db = createMemoryD1();
  const env = makeEnv(auth, db);

  db._kv.set("defaults", JSON.stringify({
    values: {
      FishConfig: {
        "SectionSpawnWeights.isle_reef0[1].Weight": 28,
      },
    },
    source: "game",
    placeVersion: 30,
    hash: "h",
    updated: "2026-12-01T00:00:00.000Z",
  }));

  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async (url) => {
    if (String(url).includes("securetoken@system.gserviceaccount.com")) {
      return jsonResponse({ keys: [auth.jwk] }, 200, { "cache-control": "max-age=3600" });
    }
    throw new Error("Unexpected fetch: " + url);
  };

  const res = await worker.fetch(new Request("https://worker.test/api/overrides", {
    method: "POST",
    headers: { Authorization: "Bearer " + auth.token, "Content-Type": "application/json" },
    body: JSON.stringify({
      overrides: {
        FishConfig: {
          "SectionSpawnWeights.isle_reef0": [
            { SpeciesId: "barracuda", Weight: 60 },
            { SpeciesId: "wahoo", Weight: 40 },
            { SpeciesId: "", Weight: 10 },
            { SpeciesId: "bad_weight", Weight: -5 },
          ],
          "SectionSpawnWeights.unknown_zone": [{ SpeciesId: "whiting", Weight: 10 }],
        },
      },
    }),
  }), env);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.overrides, {
    FishConfig: {
      "SectionSpawnWeights.isle_reef0": [
        { SpeciesId: "barracuda", Weight: 60 },
        { SpeciesId: "wahoo", Weight: 40 },
      ],
    },
  });
});

// ---------- 2026-12-14 website update for the progression + Robux overhaul ----------

function robloxFetchStub(calls, { messagingStatus = 200 } = {}) {
  return async (url, init = {}) => {
    const u = String(url);
    calls.push({ url: u, method: init.method || "GET", body: init.body });
    if (u.includes("securetoken@system.gserviceaccount.com")) return jsonResponse({ keys: [auth.jwk] }, 200, { "cache-control": "max-age=3600" });
    if (u.endsWith("/repositories/InExperienceConfig")) return jsonResponse({ entries: {}, metadata: { configVersion: 7 } });
    if (u.endsWith("/repositories/InExperienceConfig/draft")) return init.method === "PATCH" ? jsonResponse({ draftHash: "h1" }) : jsonResponse({}, 404);
    if (u.endsWith("/repositories/InExperienceConfig/publish")) return jsonResponse({ configVersion: 8 });
    if (u.includes(":publishMessage")) return messagingStatus === 200 ? jsonResponse({}) : new Response("nope", { status: messagingStatus });
    throw new Error("Unexpected fetch: " + u);
  };
}
const ingest = (env, body) => worker.fetch(new Request("https://worker.test/api/ingest-defaults", {
  method: "POST",
  headers: { "X-Ingest-Secret": env.INGEST_SECRET, "Content-Type": "application/json" },
  body: JSON.stringify(body),
}), env).then((r) => r.json());

test("a value list pulled from Studio is not replaced by live servers still running the same place version", async (t) => {
  const db = createMemoryD1();
  const env = makeEnv(auth, db);
  db._kv.set("defaults", JSON.stringify({ values: { FishingConfig: { MAX_REBIRTHS: 6 } }, source: "game", placeVersion: 679, hash: "live", updated: "2026-12-14T00:00:00.000Z" }));
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = robloxFetchStub([]);

  const pull = await (await worker.fetch(new Request("https://worker.test/api/roblox/pull", { method: "POST", headers: { Authorization: "Bearer " + auth.token }, body: "{}" }), env)).json();
  const studio = await ingest(env, { placeVersion: 674, source: "studio", syncRequestAt: pull.syncRequestAt, values: { FishingConfig: { MAX_REBIRTHS: 6, "Paragon.BaseCoins": 2000000 } } });
  assert.equal(studio.stored, true);

  // A live server on the old place (v679) restarts and reports its older list: keep the Studio list.
  const restart = await ingest(env, { placeVersion: 679, source: "game", values: { FishingConfig: { MAX_REBIRTHS: 6 } } });
  assert.equal(restart.stored, undefined);
  assert.match(restart.kept, /Studio/);
  assert.equal(JSON.parse(db._kv.get("defaults")).values.FishingConfig["Paragon.BaseCoins"], 2000000);

  // After the place is published (v680), the live list takes over again.
  const published = await ingest(env, { placeVersion: 680, source: "game", values: { FishingConfig: { MAX_REBIRTHS: 6, "Paragon.BaseCoins": 2000000 } } });
  assert.equal(published.stored, true);
  assert.equal(JSON.parse(db._kv.get("defaults")).source, "game");
});

test("Publish to game also tells running servers to load the new values", async (t) => {
  const db = createMemoryD1();
  const env = makeEnv(auth, db);
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  const calls = [];
  globalThis.fetch = robloxFetchStub(calls);
  const publish = (env) => worker.fetch(new Request("https://worker.test/api/roblox/publish", {
    method: "POST",
    headers: { Authorization: "Bearer " + auth.token, "Content-Type": "application/json" },
    body: JSON.stringify({ overrides: {}, message: "test" }),
  }), env).then((r) => r.json());

  const ok = await publish(env);
  assert.equal(ok.ok, true);
  assert.equal(ok.liveUpdate.ok, true);
  const msg = calls.find((c) => c.url.includes(":publishMessage"));
  assert.ok(msg, "expected a live-server message after publishing");
  assert.equal(JSON.parse(JSON.parse(msg.body).message).refresh, true);

  // If messaging is refused, the publish still counts and the page is told servers update on their own.
  globalThis.fetch = robloxFetchStub([], { messagingStatus: 403 });
  const partial = await publish(env);
  assert.equal(partial.ok, true);
  assert.equal(partial.liveUpdate.ok, false);
  assert.match(partial.liveUpdate.error, /messaging/);
});

test("the online editor has no local-only Settings route left", async () => {
  const db = createMemoryD1();
  const env = makeEnv(auth, db);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = robloxFetchStub([]);
  try {
    const r = await worker.fetch(new Request("https://worker.test/api/settings", { method: "POST", headers: { Authorization: "Bearer " + auth.token }, body: "{}" }), env);
    assert.equal(r.status, 404);
  } finally { globalThis.fetch = originalFetch; }
});

// ---------- 2026-12-17 to-do list (saved in the website's database) ----------

test("to-do list: add, strike out, undo, delete and clear done tasks, saved for every device", async (t) => {
  const db = createMemoryD1();
  const env = makeEnv(auth, db);
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = robloxFetchStub([]);
  const call = (method, body, token = auth.token) => worker.fetch(new Request("https://worker.test/api/todos", {
    method,
    headers: Object.assign({ "Content-Type": "application/json" }, token ? { Authorization: "Bearer " + token } : {}),
    body: body === undefined ? undefined : JSON.stringify(body),
  }), env);
  const ok = async (method, body) => { const r = await call(method, body); assert.equal(r.status, 200); return r.json(); };

  // Signed-out visitors can't read or change it.
  assert.equal((await call("GET", undefined, null)).status, 401);
  assert.equal((await call("POST", { action: "add", text: "x" }, null)).status, 401);

  assert.deepEqual((await ok("GET")).items, []);

  const a = await ok("POST", { action: "add", text: "  Retune shark HP  " });
  assert.equal(a.items.length, 1);
  assert.equal(a.items[0].text, "Retune shark HP");
  assert.equal(a.items[0].done, false);
  assert.ok(a.items[0].id && a.items[0].created);
  const b = await ok("POST", { action: "add", text: "Add potion icons" });
  const [shark, potion] = b.items;
  assert.equal(potion.text, "Add potion icons");

  // A fresh read (another device) sees the same list.
  assert.deepEqual((await ok("GET")).items.map((i) => i.text), ["Retune shark HP", "Add potion icons"]);

  // Strike out, then undo.
  const done = await ok("POST", { action: "toggle", id: shark.id, done: true });
  assert.equal(done.items.find((i) => i.id === shark.id).done, true);
  assert.ok(done.items.find((i) => i.id === shark.id).doneAt);
  const undone = await ok("POST", { action: "toggle", id: shark.id, done: false });
  assert.equal(undone.items.find((i) => i.id === shark.id).done, false);
  assert.equal(undone.items.find((i) => i.id === shark.id).doneAt, null);

  // Delete one task.
  const del = await ok("POST", { action: "delete", id: potion.id });
  assert.deepEqual(del.items.map((i) => i.text), ["Retune shark HP"]);

  // Clear done removes only struck-out tasks.
  await ok("POST", { action: "add", text: "Keep me" });
  await ok("POST", { action: "toggle", id: shark.id, done: true });
  const cleared = await ok("POST", { action: "clear-done" });
  assert.deepEqual(cleared.items.map((i) => i.text), ["Keep me"]);

  // To-do changes stay out of History.
  assert.equal(db._logs.length, 0);
});

test("to-do list rejects empty, too-long and unknown requests", async (t) => {
  const db = createMemoryD1();
  const env = makeEnv(auth, db);
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = robloxFetchStub([]);
  const post = (body) => worker.fetch(new Request("https://worker.test/api/todos", {
    method: "POST",
    headers: { Authorization: "Bearer " + auth.token, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }), env);

  assert.equal((await post({ action: "add", text: "   " })).status, 400);
  assert.equal((await post({ action: "add", text: 42 })).status, 400);
  assert.equal((await post({ action: "add", text: "x".repeat(501) })).status, 400);
  assert.equal((await post({ action: "toggle", id: "nope", done: true })).status, 404);
  assert.equal((await post({ action: "delete", id: "nope" })).status, 404);
  assert.equal((await post({ action: "explode" })).status, 400);
  assert.equal(db._kv.get("todos"), undefined);
});

// ---------- 2026-12-17 fish rarity from the website ----------

test("POST /api/overrides keeps a fish rarity only when it is one of the six game rarities", async (t) => {
  const db = createMemoryD1();
  const env = makeEnv(auth, db);
  db._kv.set("defaults", JSON.stringify({
    values: {
      FishConfig: {
        "Species.pinfish.Rarity": "Common",
        "Species.tarpon.Rarity": "Epic",
        "Species.wahoo.Rarity": "Rare",
        "Species.pinfish.DisplayName": "Pinfish",
        "Species.pinfish.BaseCoins": 12,
      },
    },
    source: "game", placeVersion: 30, hash: "h", updated: "2026-12-01T00:00:00.000Z",
  }));
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async (url) => {
    if (String(url).includes("securetoken@system.gserviceaccount.com")) return jsonResponse({ keys: [auth.jwk] }, 200, { "cache-control": "max-age=3600" });
    throw new Error("Unexpected fetch: " + url);
  };
  const res = await worker.fetch(new Request("https://worker.test/api/overrides", {
    method: "POST",
    headers: { Authorization: "Bearer " + auth.token, "Content-Type": "application/json" },
    body: JSON.stringify({
      overrides: {
        FishConfig: {
          "Species.pinfish.Rarity": "Mythic",
          "Species.tarpon.Rarity": "Ultra",
          "Species.wahoo.Rarity": "rare",
          "Species.pinfish.DisplayName": "Epic",
          "Species.pinfish.BaseCoins": 20,
        },
      },
    }),
  }), env);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.overrides, { FishConfig: { "Species.pinfish.Rarity": "Mythic", "Species.pinfish.BaseCoins": 20 } });
});
