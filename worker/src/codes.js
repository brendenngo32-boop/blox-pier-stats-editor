import { HttpError } from "./players.js";

// One row per active code. A lookup never sends the whole list to the game.
function normalize(value) {
  const code = typeof value === "string" ? value.trim() : "";
  if (!/^[a-zA-Z0-9_-]{1,32}$/.test(code)) throw new HttpError(400, "Use 1–32 letters, numbers, hyphens or underscores.");
  return code.toUpperCase();
}

export async function lookupCode(env, body) {
  const code = normalize(body?.code);
  const row = await env.DB.prepare("SELECT value FROM kv WHERE key = ?").bind("code:" + code).first();
  return { reward: row ? JSON.parse(row.value).reward : null };
}

function catalog(defaults) {
  const keys = Object.keys(defaults.FishingConfig);
  const ids = (list, pattern) => list.flatMap(k => k.match(pattern)?.slice(1) || []).sort();
  return {
    species: ids(Object.keys(defaults.FishConfig), /^Species\.([^.]+)\.MinWeightLb$/),
    mutations: ids(keys, /^Mutations\[([^\]]+)\]\.Multiplier$/),
    sizes: ids(keys, /^SizeModifiers\[([^\]]+)\]\.WeightMultiplier$/)
      .sort((a,b) => defaults.FishingConfig['SizeModifiers['+a+'].WeightMultiplier'] - defaults.FishingConfig['SizeModifiers['+b+'].WeightMultiplier']),
    lures: ids(keys, /^Baits\.([^.]+)\.Tier$/).filter(id => id !== "basic_hook"),
    limits: { coins: 1_000_000_000, xp: 1_000_000, bait: Math.min(999, defaults.FishingConfig["TrophyBait.MaxCharges"] || 30) },
  };
}

function validateReward(r, options) {
  const kind = r?.kind;
  if (typeof kind === "string" && Object.hasOwn(options.limits, kind)) {
    const max = options.limits[kind];
    if (!Number.isSafeInteger(r.amount) || r.amount < 1 || r.amount > max)
      throw new HttpError(400, "Choose a whole amount from 1 to " + max + ".");
    return { kind, amount: r.amount };
  }
  if (kind === "lure" && options.lures.includes(r.lure)) return { kind, lure: r.lure };
  if (kind === "fish" && options.species.includes(r.species) && options.mutations.includes(r.mutation)
      && options.sizes.includes(r.size) && typeof r.deepSea === "boolean") {
    return { kind, species: r.species, mutation: r.mutation, size: r.size, deepSea: r.deepSea };
  }
  throw new HttpError(400, "Choose a valid reward from the current game catalog.");
}

export async function manageCodes(env, defaults, email, body) {
  const options = catalog(defaults);
  if (body !== undefined) {
    const code = normalize(body?.code);
    const key = "code:" + code;
    const time = new Date().toISOString();
    let statement, note;
    if (body.action === "add") {
      const reward = validateReward(body.reward, options);
      const item = { code, reward, created: time, id: crypto.randomUUID() };
      statement = env.DB.prepare("INSERT OR IGNORE INTO kv (key, value) VALUES (?, ?)").bind(key, JSON.stringify(item));
      note = "Added " + code + " · " + Object.values(reward).join(" ");
    } else if (body.action === "remove" && typeof body.id === "string") {
      // A stale editor cannot delete another developer's replacement.
      statement = env.DB.prepare("DELETE FROM kv WHERE key = ? AND json_extract(value, '$.id') = ?").bind(key, body.id);
      note = "Removed " + code;
    } else {
      throw new HttpError(400, "Unknown code action.");
    }
    const [write] = await env.DB.batch([statement, env.DB.prepare(
      "INSERT INTO log (time, user, action, data) SELECT ?, ?, ?, ? WHERE changes() = 1"
    ).bind(time, email, "codes", JSON.stringify({ note }))]);
    if (!write.meta.changes) throw new HttpError(409, body.action === "add"
      ? "This code is already active." : "This code has changed. Refresh the list.");
  }
  const { results } = await env.DB.prepare("SELECT value FROM kv WHERE key GLOB 'code:*'").all();
  const items = results.map(row => JSON.parse(row.value)).sort((a,b) => b.created.localeCompare(a.created));
  return { items, options };
}
