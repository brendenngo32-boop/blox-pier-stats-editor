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

const auth = await createAuthFixture();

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
