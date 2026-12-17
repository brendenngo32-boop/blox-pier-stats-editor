import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const defaults = JSON.parse(fs.readFileSync(path.join(rootDir, "defaults.json"), "utf8"));
const refSource = fs.readFileSync(path.join(rootDir, "docs", "reference.js"), "utf8");
const htmlSource = fs.readFileSync(path.join(rootDir, "docs", "index.html"), "utf8");

function loadReference() {
  const ctx = {};
  vm.runInNewContext(`${refSource}\nthis.__ref = reference; this.__roster = spawnRoster;`, ctx);
  return { reference: ctx.__ref, spawnRoster: ctx.__roster };
}

function loadIndexHelpers() {
  const scripts = [...htmlSource.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.ok(scripts.length > 0, "Expected inline <script> in docs/index.html");
  const mainScript = scripts[scripts.length - 1];
  // Extract pure metadata/formatting helpers before DOM-binding calls.
  const { reference, spawnRoster } = loadReference();
  const noop = () => ({});
  const elStub = () => new Proxy({}, {
    get: (_t, k) => (k === "classList" ? { toggle: noop, add: noop, remove: noop } : k === "style" ? {} : noop),
    set: () => true,
  });
  const docStub = {
    getElementById: elStub,
    querySelectorAll: () => [],
    addEventListener: noop,
    createElement: elStub,
  };
  const ctx = {
    window: { EDITOR_CONFIG: {} },
    document: docStub,
    localStorage: { getItem: () => null, setItem: noop },
    fetch: async () => ({ json: async () => ({}) }),
    reference,
    spawnRoster,
    setTimeout,
    clearTimeout,
    innerWidth: 1280,
    innerHeight: 800,
    console,
    URLSearchParams,
    Map,
    Set,
    Option: function Option() {},
  };
  // Verify the full inline script parses cleanly.
  new vm.Script(mainScript);
  // Run up through describe() definition (before setupAuth/DOM wiring).
  const idx = mainScript.indexOf("function renderNav()");
  assert.ok(idx > 0, "Expected function renderNav() in docs/index.html");
  const headScript = mainScript.slice(0, idx);
  vm.runInNewContext(`${headScript}\nthis.__exports = { SECTIONS, sectionName, families, classify, describe, human, splitPath, GROUP_INFO, infoFor, formatListSource, defaultIslandPool, robuxStatus: typeof robuxStatus === 'function' ? robuxStatus : undefined, playerSummary: typeof playerSummary === 'function' ? playerSummary : undefined, playerFieldLabel: typeof playerFieldLabel === 'function' ? playerFieldLabel : undefined };`, ctx);
  return ctx.__exports;
}

test("defaults.json includes IslandFogConfig, MarinaConfig, and all 6 outer islands", () => {
  assert.ok(defaults.IslandFogConfig, "IslandFogConfig missing from defaults.json");
  assert.equal(defaults.IslandFogConfig.FogBand, 70);
  assert.equal(defaults.IslandFogConfig.Clearance, 70);
  assert.equal(defaults.IslandFogConfig.ActiveDistance, 560);
  assert.ok(defaults.IslandFogConfig["Rings[BloxIsland].Radius"] > 0);
  assert.ok(defaults.IslandFogConfig["Rings[isle_reef0].Radius"] > 0);
  assert.equal(defaults.IslandFogConfig["Rings[BloxIsland].InArchipelago"], undefined);

  assert.ok(defaults.MarinaConfig, "MarinaConfig missing from defaults.json");
  assert.equal(defaults.MarinaConfig.RentalFare, 250);
  assert.equal(defaults.MarinaConfig["UpgradePrices[1]"], 600);
  for (const id of ["tide_runner", "reef_racer", "backwater_scout", "offshore_hunter", "frostbreaker", "ember_chaser", "celestial_voyager"]) {
    assert.ok(defaults.MarinaConfig[`Boats.${id}.Price`] > 0, `Missing price for ${id}`);
  }

  for (const islandId of ["isle_reef0", "isle_lantern1", "isle_wreck2", "isle_reef3", "isle_wreck4", "isle_lantern5"]) {
    assert.ok(defaults.SkiffConfig[`Routes.${islandId}.CatchLimit`] > 0, `Missing CatchLimit for ${islandId}`);
    assert.ok(defaults.FishConfig[`LevelBands.${islandId}[1]`] > 0, `Missing LevelBands for ${islandId}`);
    assert.ok(defaults.FishConfig[`SectionSpawnWeights.${islandId}[1].Weight`] > 0, `Missing spawn weight for ${islandId}`);
  }
});

test("reference.js covers IslandFogConfig, MarinaConfig, and outer island spawnRoster", () => {
  const { reference, spawnRoster } = loadReference();
  for (const zone of ["home", "ocean_coast", "ocean_open", "ocean_deep", "isle_reef0", "isle_lantern1", "isle_wreck2", "isle_reef3", "isle_wreck4", "isle_lantern5"]) {
    assert.ok(Array.isArray(spawnRoster[zone]) && spawnRoster[zone].length > 0, `spawnRoster missing ${zone}`);
  }
  assert.equal(reference("IslandFogConfig", "FogBand")?.unit, "studs");
  assert.equal(reference("IslandFogConfig", "Clearance")?.unit, "studs");
  assert.equal(reference("IslandFogConfig", "ActiveDistance")?.unit, "studs");
  assert.equal(reference("IslandFogConfig", "Rings[BloxIsland].Radius")?.unit, "studs");
  assert.equal(reference("IslandFogConfig", "Rings[BloxIsland].ExitRadius")?.unit, "studs");
  assert.ok(reference("IslandFogConfig", "EmitterRate")?.unit !== "setting");
  assert.equal(reference("MarinaConfig", "Boats.celestial_voyager.Price")?.unit, "coins");
  assert.equal(reference("MarinaConfig", "Boats.celestial_voyager.Capacity")?.unit, "count");
  assert.equal(reference("MarinaConfig", "Boats.reef_racer.SpeedMultiplier")?.unit, "×");
  assert.equal(reference("MarinaConfig", "Boats.ember_chaser.BonusMutation")?.unit, "fraction");
  assert.equal(reference("MarinaConfig", "PerLevel.EngineSpeed")?.unit, "fraction");
  assert.equal(reference("MarinaConfig", "UpgradePrices[1]")?.unit, "coins");
  assert.equal(reference("MarinaConfig", "BaseSpeed")?.unit, "studs/s");
});

test("docs/index.html organizes IslandFogConfig, MarinaConfig, and island labels cleanly", () => {
  const ui = loadIndexHelpers();
  assert.equal(ui.sectionName("IslandFogConfig"), "Island render & fog");
  assert.equal(ui.sectionName("MarinaConfig"), "Skiff fleet & upgrades");
  const travel = ui.families.find(([name]) => name === "Travel & locations");
  assert.ok(travel && travel[1].includes("IslandFogConfig") && travel[1].includes("MarinaConfig"));

  const coralRoute = ui.describe("SkiffConfig", "Routes.isle_reef0.CatchLimit");
  assert.equal(coralRoute.cat, "Islands");
  assert.equal(coralRoute.group, "Coral Cay");

  const coralFog = ui.describe("IslandFogConfig", "Rings[isle_reef0].Radius");
  assert.equal(coralFog.group, "Coral Cay");

  const boatPrice = ui.describe("MarinaConfig", "Boats.reef_racer.Price");
  assert.equal(boatPrice.cat, "Skiffs");
  assert.equal(boatPrice.group, "Reef Racer");

  const spawnSlot = ui.describe("FishConfig", "SectionSpawnWeights.isle_reef0[1].Weight");
  assert.match(spawnSlot.name, /Sergeant Major/i);
});

test("describe handles every key in defaults.json without errors", () => {
  const ui = loadIndexHelpers();
  let count = 0;
  for (const [mod, entries] of Object.entries(defaults)) {
    for (const p of Object.keys(entries)) {
      const sp = ui.describe(mod, p);
      assert.ok(sp.group && sp.name && sp.help && sp.help.unit && sp.help.text, `Incomplete describe for ${mod}.${p}`);
      count++;
    }
  }
  assert.ok(count > 2000, `Expected >2000 values, got ${count}`);
});

test("website includes detailed explanations, group tips, and backend guide", () => {
  const ui = loadIndexHelpers();
  const { reference } = loadReference();

  const catchLimit = reference("SkiffConfig", "Routes.isle_reef0.CatchLimit");
  assert.equal(catchLimit.unit, "count");
  assert.match(catchLimit.text, /MarinaConfig|Capacity/i);

  const fogRadius = reference("IslandFogConfig", "Rings[BloxIsland].Radius");
  assert.equal(fogRadius.unit, "studs");
  assert.match(fogRadius.text, /render/i);

  const fogX = reference("IslandFogConfig", "Rings[BloxIsland].X");
  assert.equal(fogX.unit, "studs");
  assert.match(fogX.text, /fog|render/i);

  assert.ok(ui.infoFor(ui.GROUP_INFO, "IslandFogConfig", "FogBand"));
  assert.ok(ui.infoFor(ui.GROUP_INFO, "IslandFogConfig", "Rings[BloxIsland].Radius"));
  assert.ok(ui.infoFor(ui.GROUP_INFO, "MarinaConfig", "Boats.reef_racer.Price"));
  assert.ok(ui.infoFor(ui.GROUP_INFO, "MarinaConfig", "PerLevel.EngineSpeed"));
  assert.ok(ui.infoFor(ui.GROUP_INFO, "SkiffConfig", "Routes.isle_reef0.CatchLimit"));

  assert.match(htmlSource, /id="guideBtn"/);
  assert.match(htmlSource, /id="guideDlg"/);
});

test("defaults.json syncs open main pier, bumped levels, LevelScaling, and Rebirths 1-6 outer islands", () => {
  // Values follow the Studio code (re-exported 2026-12-14 from draft v685, which has the later economy rebalance).
  assert.equal(defaults.ZonesConfig["Zones[mid_pier].UnlockedByDefault"], true);
  assert.equal(defaults.ZonesConfig["Zones[outer_pier].UnlockedByDefault"], true);
  assert.equal(defaults.ZonesConfig["Zones[outer_pier].RequiredFishingLevel"], 10);
  assert.equal(defaults.ZonesConfig["Zones[deep_water].UnlockedByDefault"], true);
  assert.equal(defaults.ZonesConfig["Zones[deep_water].RequiredFishingLevel"], 16);
  assert.equal(defaults.QuestConfig["Quests[past_the_gate].MinRebirths"], undefined);

  assert.equal(defaults.FishConfig["LevelBands.shallow_pier[2]"], 4);
  assert.equal(defaults.FishConfig["LevelBands.mid_pier[1]"], 5);
  assert.equal(defaults.FishConfig["LevelBands.mid_pier[2]"], 9);
  assert.equal(defaults.FishConfig["LevelBands.outer_pier[1]"], 10);
  assert.equal(defaults.FishConfig["LevelBands.outer_pier[2]"], 15);
  assert.equal(defaults.FishConfig["LevelBands.deep_water[1]"], 16);
  assert.equal(defaults.FishConfig["LevelBands.deep_water[2]"], 20);
  assert.equal(defaults.FishConfig["LevelBands.isle_reef0[1]"], 17);
  assert.equal(defaults.FishConfig["LevelBands.isle_reef0[2]"], 20);
  assert.equal(defaults.FishConfig["LevelBands.isle_lantern1[2]"], 36);
  assert.equal(defaults.FishConfig["LevelBands.isle_wreck2[2]"], 52);
  assert.equal(defaults.FishConfig["LevelBands.isle_reef3[2]"], 68);
  assert.equal(defaults.FishConfig["LevelBands.isle_wreck4[2]"], 84);
  assert.equal(defaults.FishConfig["LevelBands.isle_lantern5[1]"], 95);
  assert.equal(defaults.FishConfig["LevelBands.isle_lantern5[2]"], 100);

  assert.equal(defaults.FishingConfig.FISHING_BASE_XP, 100);
  assert.equal(defaults.FishingConfig.FISHING_XP_GROWTH, 1.03);
  assert.equal(defaults.FishingConfig.STRENGTH_BASE_XP, 120);
  assert.equal(defaults.FishingConfig.STRENGTH_XP_GROWTH, 1.055);

  assert.equal(defaults.FishingConfig.MAX_REBIRTHS, 6);
  assert.equal(defaults.FishingConfig["RebirthRequirements[1].RequiredFishingLevel"], 20);
  assert.equal(defaults.FishingConfig["RebirthRequirements[4].Coins"], 900000);
  assert.equal(defaults.FishingConfig["RebirthRequirements[5].Coins"], 1800000);
  assert.equal(defaults.FishingConfig["RebirthRequirements[6].Coins"], 4000000);
  assert.equal(defaults.FishingConfig["RebirthRequirements[6].RequiredFishingLevel"], 100);

  assert.equal(defaults.FishingConfig["LevelScaling.Enabled"], true);
  assert.equal(defaults.FishingConfig["LevelScaling.MaxFishLevel"], 105);
  assert.equal(defaults.FishingConfig["LevelScaling.UnderLevelSpeedPerLevel"], 0.045);
  assert.equal(defaults.FishingConfig["LevelScaling.RewardCoinsPerLevel"], 0.06);
  assert.equal(defaults.FishingConfig["LevelScaling.RewardXPPerLevel"], 0.08);

  const expectedRebirths = [
    ["isle_reef0", 1],
    ["isle_lantern1", 2],
    ["isle_wreck2", 3],
    ["isle_reef3", 4],
    ["isle_wreck4", 5],
    ["isle_lantern5", 6],
    ["skiff_canopy", 0],
  ];
  for (const [routeId, req] of expectedRebirths) {
    assert.equal(
      defaults.SkiffConfig[`Routes.${routeId}.Zone.RequiredRebirths`],
      req,
      `Expected Routes.${routeId}.Zone.RequiredRebirths = ${req}`
    );
  }
});

test("reference.js and docs/index.html cover LevelScaling and island Rebirths", () => {
  const ui = loadIndexHelpers();
  const { reference } = loadReference();

  const lsEnabled = reference("FishingConfig", "LevelScaling.Enabled");
  assert.equal(lsEnabled.unit, "switch");
  assert.match(lsEnabled.text, /FishLevel|level/i);
  assert.doesNotMatch(lsEnabled.text, /quest guidance/i);

  assert.equal(reference("FishingConfig", "LevelScaling.MaxFishLevel")?.unit, "level");
  for (const key of [
    "UnderLevelSpeedPerLevel",
    "UnderLevelMaxSpeedBonus",
    "UnderLevelWidthShrinkPerLevel",
    "UnderLevelMaxWidthShrink",
    "UnderLevelDurationPerLevel",
    "UnderLevelMaxDurationBonus",
    "UnderLevelPullPerLevel",
    "UnderLevelMaxPullBonus",
    "OverLevelReliefPerLevel",
    "OverLevelMaxRelief",
    "RewardCoinsPerLevel",
    "RewardXPPerLevel",
  ]) {
    const info = reference("FishingConfig", `LevelScaling.${key}`);
    assert.equal(info?.unit, "fraction", `Expected fraction unit for LevelScaling.${key}`);
    assert.ok(info.text && info.text.length > 15, `Missing description for LevelScaling.${key}`);
  }

  assert.equal(reference("SkiffConfig", "Routes.isle_reef0.Zone.RequiredRebirths")?.unit, "count");
  assert.equal(ui.classify("FishingConfig", "LevelScaling.UnderLevelSpeedPerLevel"), "Leveling & rebirth");
  assert.ok(ui.infoFor(ui.GROUP_INFO, "FishingConfig", "LevelScaling.UnderLevelSpeedPerLevel"));
});

test("website includes Pull from Roblox button, handlers, and Studio source formatting", () => {
  const ui = loadIndexHelpers();
  assert.equal(typeof ui.formatListSource, "function");
  assert.equal(ui.formatListSource({ source: "snapshot" }), "Value list from the Studio snapshot");
  assert.match(ui.formatListSource({ source: "game", placeVersion: 42, updated: "2026-12-12T12:00:00Z" }), /live game \(place v42/i);
  assert.match(ui.formatListSource({ source: "studio", placeVersion: 0, updated: "2026-12-12T12:00:00Z" }), /Studio playtest/i);

  assert.match(htmlSource, /id="pullBtn"/);
  assert.match(htmlSource, /Pull from Roblox/);
  assert.match(htmlSource, /\/api\/roblox\/pull/);
  assert.match(htmlSource, /\/api\/roblox\/import-published/);

  // The local Stats Editor server was retired on 2026-12-14; the Worker serves these routes.
  const workerSource = fs.readFileSync(path.join(rootDir, "worker", "src", "index.js"), "utf8");
  assert.match(workerSource, /\/api\/roblox\/pull/);
  assert.match(workerSource, /\/api\/roblox\/import-published/);
});

test("fish-models.json and Islands drag-and-drop view with 3D previews are wired up", () => {
  const fishModelsPath = path.join(rootDir, "docs", "fish-models.json");
  assert.ok(fs.existsSync(fishModelsPath), "Missing docs/fish-models.json");
  const fm = JSON.parse(fs.readFileSync(fishModelsPath, "utf8"));
  assert.equal(Object.keys(fm.models || {}).length, 119);
  assert.ok(Object.keys(fm.species || {}).length >= 48);
  assert.ok(fm.models.astral_oarfish && fm.species.astral_oarfish);
  for (const [id, sp] of Object.entries(fm.species)) {
    if (sp.modelId) {
      assert.ok(fm.meshes?.[sp.modelId]?.vertices?.length || Array.isArray(fm.models[sp.modelId]) && fm.models[sp.modelId].length > 0, `Missing model parts for ${id} -> ${sp.modelId}`);
    }
  }

  const ui = loadIndexHelpers();
  assert.equal(typeof ui.defaultIslandPool, "function");
  const coralPool = ui.defaultIslandPool("isle_reef0", defaults);
  assert.ok(Array.isArray(coralPool) && coralPool.length >= 4);
  assert.equal(coralPool[0].SpeciesId, "sergeant_major");
  assert.ok(coralPool[0].Weight > 0);

  assert.match(htmlSource, /data-view="zones"[^>]*>Zones<\/button>/);
  assert.match(htmlSource, /id="zonesView"/);
  assert.match(htmlSource, /shallow_pier/);
  assert.match(htmlSource, /hut_dock/);
  assert.match(htmlSource, /ocean_deep/);
  assert.match(htmlSource, /drawFishModel/);
  assert.match(htmlSource, /draggable/);
});

test("Zones preview prefers a valid overlay by model ID and otherwise keeps legacy rendering", () => {
  const points = [[-0.4, -0.3, 0], [0.4, -0.3, 0], [0, 0.35, 0]];
  const mesh = (color) => ({ vertices: points, facesByColor: { [color]: [[0, 1, 2]] } });
  const makeSpecies = (modelId) => ({ modelId, name: "Test fish", coins: 13, minLb: 0.2, xp: 9 });
  const green = mesh("00ff00");
  const blue = [{ p: [0, 0, 0], s: [0.4, 0.3, 0.25], r: [0, 0, 0], c: "0000ff", sh: "b" }];
  const assets = {
    species: {
      good: makeSpecies("good-model"),
      badMesh: makeSpecies("bad-mesh-model"),
      badParts: makeSpecies("bad-parts-model"),
      partsOnly: makeSpecies("parts-only-model"),
      missing: makeSpecies("missing-model"),
    },
    previewMeshes: {
      "good-model": mesh("ff0000"),
      good: mesh("00ff00"), // The overlay is keyed by model ID, not species ID.
      "bad-mesh-model": { vertices: points, facesByColor: { ff0000: [[0, 1, 100]] } },
      "bad-parts-model": { vertices: [], facesByColor: {} },
    },
    meshes: { "good-model": green, "bad-mesh-model": green },
    models: {
      "good-model": blue, "bad-mesh-model": blue, "bad-parts-model": blue, "parts-only-model": blue,
    },
  };
  const originalSpecies = structuredClone(assets.species);
  const script = htmlSource.slice(htmlSource.indexOf("let fishAssets = null;"), htmlSource.indexOf("function getIslandPool("));
  const preview = vm.runInNewContext(script + "\nfishAssets = assets; attachFishCanvas;", { assets });
  function colorsFor(speciesId) {
    const fills = [], labels = [];
    const context = {
      clearRect() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {},
      fill() { fills.push(this.fillStyle); },
      fillText(label) { labels.push(label); },
    };
    preview({ width: 68, height: 50, getContext: () => context }, speciesId);
    return { colors: [...new Set(fills.map((fill) => fill.match(/\d+/g).map(Number).findIndex((x) => x > 0)))], labels };
  }
  assert.deepEqual(colorsFor("good"), { colors: [0], labels: [] }, "valid overlay overrides both legacy models");
  assert.deepEqual(colorsFor("badMesh"), { colors: [1], labels: [] }, "malformed overlay keeps legacy mesh");
  assert.deepEqual(colorsFor("badParts"), { colors: [2], labels: [] }, "empty overlay keeps legacy parts");
  assert.deepEqual(colorsFor("partsOnly"), { colors: [2], labels: [] }, "no overlay keeps legacy parts");
  assert.deepEqual(colorsFor("missing"), { colors: [], labels: ["No 3D"] });
  assert.deepEqual(assets.species, originalSpecies);
});

test("Astral Oarfish fills its preview with a rotatable silhouette", () => {
  const fishAssets = JSON.parse(fs.readFileSync(path.join(rootDir, "docs", "fish-models.json"), "utf8"));
  const script = htmlSource.slice(htmlSource.indexOf("let fishAssets = null;"), htmlSource.indexOf("function getIslandPool("));
  const preview = vm.runInNewContext(script + "\nfishAssets = assets; attachFishCanvas;", { assets: fishAssets });
  let points = [];
  const context = {
    clearRect() { points = []; },
    beginPath() {},
    closePath() {},
    moveTo(x, y) { points.push([x, y]); },
    lineTo(x, y) { points.push([x, y]); },
    fill() {},
    fillText() { assert.fail("Expected a 3D preview"); },
  };
  const listeners = new Map();
  const canvas = {
    width: 68,
    height: 50,
    getContext: () => context,
    setPointerCapture() {},
    addEventListener: (name, handler) => listeners.set(name, handler),
    removeEventListener: (name) => listeners.delete(name),
  };

  preview(canvas, "astral_oarfish");
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  assert.ok(Math.max(...xs) - Math.min(...xs) >= canvas.width * 0.75, "The long silhouette should use most of the card width");
  assert.ok(Math.max(...ys) - Math.min(...ys) >= canvas.height * 0.4, "The fins should extend visibly above and below the body");
  const tail = points.filter(([x]) => x < canvas.width * 0.16);
  assert.ok(tail.some(([, y]) => y < canvas.height * 0.4) && tail.some(([, y]) => y > canvas.height * 0.6),
    "The forked tail should be visible on the left");
  const initial = points;

  canvas.onpointerdown({ clientX: 0, clientY: 0, pointerId: 1, stopPropagation() {} });
  listeners.get("pointermove")({ clientX: 28, clientY: 18 });
  listeners.get("pointerup")();
  assert.notDeepEqual(points, initial, "Dragging should redraw the fish at a new angle");
  for (const view of [initial, points]) {
    assert.ok(view.length > 0);
    assert.ok(view.every(([x, y]) => x > 0 && x < canvas.width && y > 0 && y < canvas.height), "The silhouette should fit inside the card");
  }
});

test("Astral Encounter groups the single bait price, hook rules and allowed waters", () => {
  const { describe } = loadIndexHelpers();
  const cfg = defaults.RodEffectsConfig;
  assert.equal(cfg["Packs.starfall.Price"], 50000);
  assert.equal(cfg["Astral.Chance"], 1);
  assert.equal(cfg["Astral.Locations.ocean_open"], true);
  const keys = Object.keys(cfg).filter(k => k.startsWith("Astral.") || k === "Packs.starfall.Price");
  assert.ok(keys.length >= 34);
  for (const k of keys) {
    const field = describe("RodEffectsConfig", k);
    assert.equal(field.cat, "Astral Encounter", k);
    assert.match(field.help.text, /astral|starfall|oarfish/i, k);
  }
});

test("Zones lists the nine catchable squid with game weights and rotatable meshes", () => {
  const { defaultIslandPool } = loadIndexHelpers();
  const fm = JSON.parse(fs.readFileSync(path.join(rootDir, "docs/fish-models.json")));
  for (const [zone, kind, weight] of [
    ["hut_dock","bay",13], ["shallow_pier","longfin",8], ["skiff_reef","reef",9],
    ["southeast_jetties","arrow",4], ["skiff_lantern","firefly",4], ["skiff_bluewater","humboldt",3],
    ["expedition","glass",2], ["expedition","giant",0.35], ["isle_lantern5","celestial",0.45],
  ]) {
    const id = kind + "_squid";
    const rows = defaultIslandPool(zone, defaults).filter(e => e.SpeciesId === id);
    assert.equal(rows.length, 1, id);
    assert.equal(rows[0].Weight, weight);
    const mesh = fm.meshes[fm.species[id].modelId];
    assert.ok(mesh.vertices.length > 100 && Object.keys(mesh.facesByColor).length >= 5);
    for (const face of Object.values(mesh.facesByColor).flat()) assert.ok(face.every(i => mesh.vertices[i]));
  }
  assert.ok(!fm.species.colossal_squid);
  assert.match(htmlSource, /\["expedition", "Deep Sea Expedition/);
});

test("Expedition edits stay in the correct numeric slot and reset without changing other waters", () => {
  const { defaultIslandPool } = loadIndexHelpers();
  const state = { defaults, overrides: { FishConfig: { "SectionSpawnWeights.hut_dock[1].Weight": 22 } } };
  const code = htmlSource.slice(htmlSource.indexOf("function getIslandPool("), htmlSource.indexOf("async function loadZonesView("));
  const keys = htmlSource.slice(htmlSource.indexOf("function zoneWeightKey("), htmlSource.indexOf("function defaultIslandPool("));
  const noop = () => {};
  const [get, set] = vm.runInNewContext(keys + code + "\n[getIslandPool,setIslandPool]", {
    state, defaultIslandPool, saveLocal:noop, refreshChrome:noop, renderZonesView:noop
  });
  const original = get("expedition");
  const changed = get("expedition");
  changed.find(e => e.SpeciesId === "giant_squid").Weight = 0.7;
  set("expedition", changed);
  assert.equal(state.overrides.FishConfig["ExpeditionSpawnWeights[11].Weight"], 0.7);
  set("expedition", changed.slice(1));
  assert.equal(get("expedition").length, 11);
  set("expedition", original);
  assert.deepEqual(state.overrides.FishConfig, { "SectionSpawnWeights.hut_dock[1].Weight": 22 });
});


// ---------- 2026-12-14 progression + Robux overhaul ----------
const OVERHAUL_FISHING_KEYS = [
  "RebirthPerks[1].Coins", "RebirthPerks[6].Luck", "Paragon.BaseCoins", "Paragon.CoinGrowth", "Paragon.FishCycle[1]",
  "Paragon.BaseFishingLevel", "Paragon.FishingLevelPerParagon", "Paragon.RequiredStrengthLevel",
  "ParagonPerks.CoinsPer", "ParagonPerks.XPPer", "ParagonPerks.LuckPer", "ParagonPerks.MaxLevels",
  "FishingMilestones.Every", "FishingMilestones.MaxMilestones", "FishingMilestones.LuckPerMilestone", "FishingMilestones.XPPerMilestone",
  "TrophyBait.BasePrice", "TrophyBait.RebirthGrowth", "TrophyBait.ChargesPerPack", "TrophyBait.MaxCharges", "TrophyBait.SpeciesChance",
  "TROPHY_BAIT_MAX_CHARGES", "POTION_PRICE_REBIRTH_GROWTH", "AUTO_TRAIN_TAPS_PER_SECOND",
  "STRENGTH_LEVEL_XP_KNEE_LEVEL", "STRENGTH_LEVEL_XP_LATE_BONUS_PER_LEVEL", "STRENGTH_LEVEL_XP_MAX_LEVEL",
  "STRENGTH_LINE_BUFFER_CAP", "STRENGTH_LINE_BUFFER_HALF_LEVEL", "FISHING_TRAINING_XP_LATE_BONUS_PER_LEVEL", "FISHING_TRAINING_XP_LATE_MAX_LEVELS",
];
const MONETIZATION_KEYS = [
  "MAX_PROCESSED_RECEIPTS", "GamePasses.MasterAngler.Id", "GamePasses.MasterAngler.XPMultiplier", "GamePasses.AnglersVIP.Id",
  "GamePasses.AnglersVIP.ExtraCartRodSlots", "GamePasses.AutoTrain.Id", "Products.ServerBoost.Id", "Products.ServerBoost.DurationSeconds",
  "Products.ServerBoost.Luck", "Products.ServerBoost.XP", "Products.ServerBoost.MaxStackSeconds", "Products.TrophyBaitPack.Id",
  "Products.TrophyBaitPack.Charges", "Products.PotionBundle.Id", "Products.PotionBundle.SecondsEach", "Products.SharkLure.Id", "Products.SharkLure.DelaySeconds",
];
const FALLBACK_HELP = "New setting from the game. Check the source path before changing its default.";

test("defaults.json carries the progression overhaul and every Robux setting (Studio draft v685)", () => {
  for (const k of OVERHAUL_FISHING_KEYS) assert.ok(k in defaults.FishingConfig, "FishingConfig missing " + k);
  assert.equal(defaults.FishingConfig["Paragon.BaseCoins"], 2000000);
  assert.equal(defaults.FishingConfig["TrophyBait.BasePrice"], 2500);
  assert.ok(defaults.MonetizationConfig, "MonetizationConfig missing");
  assert.deepEqual(Object.keys(defaults.MonetizationConfig).sort(), [...MONETIZATION_KEYS].sort());
  for (const k of MONETIZATION_KEYS.filter((k) => k.endsWith(".Id"))) assert.equal(defaults.MonetizationConfig[k], 0, k + " should still be 0");
});

test("Robux settings get their own section, groups and plain-language help", () => {
  const ui = loadIndexHelpers();
  assert.equal(ui.sectionName("MonetizationConfig"), "Robux (aid-only)");
  assert.ok(ui.families.some(([, mods]) => mods.includes("MonetizationConfig")), "MonetizationConfig needs a family");
  assert.equal(ui.classify("MonetizationConfig", "GamePasses.AnglersVIP.Id"), "Game passes");
  assert.equal(ui.classify("MonetizationConfig", "Products.ServerBoost.Luck"), "Developer products");
  assert.equal(ui.classify("MonetizationConfig", "MAX_PROCESSED_RECEIPTS"), "Purchase safety");
  assert.equal(ui.describe("MonetizationConfig", "Products.ServerBoost.Luck").group, "Server Luck & XP Event");
  assert.equal(ui.describe("MonetizationConfig", "GamePasses.AnglersVIP.ExtraCartRodSlots").group, "Angler's VIP");
  for (const k of MONETIZATION_KEYS) {
    const d = ui.describe("MonetizationConfig", k);
    assert.notEqual(d.help.text, FALLBACK_HELP, "no help for " + k);
  }
  const receipts = ui.describe("MonetizationConfig", "MAX_PROCESSED_RECEIPTS").help.text;
  assert.match(receipts, /repeat|twice|again/i, "receipt limit should warn about repeat payouts");
  assert.match(ui.describe("MonetizationConfig", "Products.ServerBoost.Id").help.text, /Coming soon/);
});

test("pass and product IDs of 0 read Coming soon; a real ID reads On sale", () => {
  const ui = loadIndexHelpers();
  assert.equal(typeof ui.robuxStatus, "function");
  assert.equal(ui.robuxStatus("MonetizationConfig", "Products.SharkLure.Id", 0), "Coming soon");
  assert.equal(ui.robuxStatus("MonetizationConfig", "GamePasses.AutoTrain.Id", 123456), "On sale");
  assert.equal(ui.robuxStatus("FishingConfig", "TRAINING_GAMEPASS_ID", 0), "Coming soon");
  assert.equal(ui.robuxStatus("MonetizationConfig", "Products.SharkLure.DelaySeconds", 20), null);
  assert.equal(ui.robuxStatus("FishConfig", "Species.pinfish.BaseCoins", 0), null);
});

test("new progression values sort into the right Fishing & gear filters with help", () => {
  const ui = loadIndexHelpers();
  for (const k of ["Paragon.BaseCoins", "ParagonPerks.XPPer", "RebirthPerks[2].Coins", "FishingMilestones.Every", "STRENGTH_LINE_BUFFER_CAP", "STRENGTH_LEVEL_XP_KNEE_LEVEL"]) {
    assert.equal(ui.classify("FishingConfig", k), "Leveling & rebirth", k);
  }
  for (const k of ["TrophyBait.BasePrice", "TrophyBait.SpeciesChance", "TROPHY_BAIT_MAX_CHARGES"]) assert.equal(ui.classify("FishingConfig", k), "Trophy Bait", k);
  for (const k of ["POTION_PRICE_REBIRTH_GROWTH", "AUTO_TRAIN_TAPS_PER_SECOND"]) assert.equal(ui.classify("FishingConfig", k), "Boosts & passes", k);
  assert.equal(ui.describe("FishingConfig", "RebirthPerks[3].Coins").group, "Rebirth perks");
  assert.equal(ui.describe("FishingConfig", "RebirthPerks[3].Coins").name, "Rebirth 3 · Coins");
  assert.equal(ui.describe("FishingConfig", "Paragon.FishCycle[2]").group, "Paragon");
  for (const k of OVERHAUL_FISHING_KEYS) assert.notEqual(ui.describe("FishingConfig", k).help.text, FALLBACK_HELP, "no help for " + k);
});

test("Players tab summarizes progress, Paragon and Trophy Bait, and labels the new save fields", () => {
  const ui = loadIndexHelpers();
  assert.equal(typeof ui.playerSummary, "function");
  const rows = ui.playerSummary({
    Coins: 1234567, FishingLevel: 102, StrengthLevel: 80, Rebirths: 6, ParagonLevel: 2,
    TrophyBait: { Charges: 7, Armed: true }, ProcessedReceipts: ["a", "b", "c"],
  });
  const map = Object.fromEntries(rows.map((r) => [r.label, r.value]));
  assert.equal(map.Coins, "1,234,567");
  assert.equal(map["Fishing level"], "102");
  assert.equal(map["Strength level"], "80");
  assert.equal(map.Rebirths, "6 of 6");
  assert.equal(map.Paragon, "2");
  assert.equal(map["Trophy Bait"], "7 charges, on");
  assert.equal(map["Robux purchases"], "3 recorded");
  const empty = Object.fromEntries(ui.playerSummary({}).map((r) => [r.label, r.value]));
  assert.equal(empty.Paragon, "0");
  assert.equal(empty["Trophy Bait"], "0 charges, off");
  assert.equal(ui.playerFieldLabel(["ParagonLevel"]), "Paragon level");
  assert.equal(ui.playerFieldLabel(["TrophyBait", "Charges"]), "Trophy Bait charges");
  assert.equal(ui.playerFieldLabel(["ProcessedReceipts", 0]), "Robux receipt #1");
  assert.equal(ui.playerFieldLabel(["Coins"]), null);
});

test("online only: local Stats Editor retired, one publish button, no Settings dialog", () => {
  for (const f of ["server.js", "Start Editor.bat", "auth.config.example.json"]) {
    assert.equal(fs.existsSync(path.join(rootDir, f)), false, f + " should be retired");
  }
  assert.doesNotMatch(htmlSource, /id="settingsBtn"|id="settingsDlg"|id="refreshBtn"/);
  assert.doesNotMatch(htmlSource, /\/api\/settings|Saved on this computer|local-only mode/);
  assert.match(htmlSource, /id="publishBtn"/);
  assert.match(htmlSource, /liveUpdate/);
  const readme = fs.readFileSync(path.join(rootDir, "README.md"), "utf8");
  assert.doesNotMatch(readme, /Start Editor\.bat|localhost:4977|settings\.local\.json/);
  const ignore = fs.readFileSync(path.join(rootDir, ".gitignore"), "utf8");
  assert.match(ignore, /settings\.local\.json/);
});
test("Fish Farm lists paid slots separately from pond limits and prices", () => {
 const {describe}=loadIndexHelpers();
 const f=defaults.FishFarmConfig;
 assert.ok(f,"Missing Fish Farm");
 assert.deepEqual([1,2,3,4,5,6].map(i=>f[`PondCapacities[${i}]`]),[6,9,12,16,20,25]);
 assert.equal(f["PondPrices[6]"],5000000);
 for(let i=3;i<=25;i++) assert.ok(f[`SlotUnlockCosts[${i}]`]>0);
 assert.match(describe("FishFarmConfig","PondPrices[6]").help.text,/rebirth/i);
 assert.match(describe("FishFarmConfig","SlotUnlockCosts[7]").name,/7/);
});

// ---------- 2026-12-16 island Beach & Dock / Pier zones and 69 island fish (Studio draft v766) ----------
const STUDIO_ISLAND_POOLS = {
  skiff_canopy: "piranha:22 peacock_bass:16 discus:13 mangrove_snapper:14 snook:10 juvenile_tarpon:8 ladyfish:6 arowana:7 electric_eel:2.5 tarpon:1 arapaima:0.8",
  isle_reef0: "sergeant_major:28 florida_pompano:22 mangrove_snapper:20 bonefish:16 red_snapper:14 blue_tang:18 yellow_tang:18 ocellaris_clownfish:18 stoplight_parrotfish:11 moorish_idol:11 queen_angelfish:11 mandarinfish:6 clarion_angelfish:6 giant_trevally:6 humphead_wrasse:2.5 peppermint_angelfish:0.35 whale_shark:0.8 reef_manta_ray:2.5",
  isle_lantern1: "striped_mullet:25 mangrove_snapper:24 snook:23 juvenile_tarpon:17 ladyfish:10 tarpon:1 mudskipper:18 archerfish:11 four_eyed_fish:11 bonnethead_shark:11 mangrove_killifish:6 barramundi:6 lemon_shark:6 alligator_gar:2.5 goliath_grouper:2.5 smalltooth_sawfish:0.8",
  isle_wreck2: "gray_triggerfish:28 sheepshead:24 barracuda:22 cobia:18 almaco_jack:8 french_grunt:18 black_sea_bass:18 atlantic_spadefish:18 porkfish:18 green_moray:11 conger_eel:11 wreckfish:6 sand_tiger_shark:6 warsaw_grouper:2.5 bluntnose_sixgill_shark:0.8 frilled_shark:0.35",
  isle_reef3: "tautog:32 black_drum:22 sheepshead:20 blue_runner:16 almaco_jack:10 capelin:18 pacific_herring:18 arctic_cod:18 pollock:18 shorthorn_sculpin:18 atlantic_cod:11 arctic_char:11 lumpfish:11 atlantic_wolffish:6 atlantic_halibut:6 antarctic_icefish:2.5 antarctic_toothfish:2.5 greenland_shark:0.8",
  isle_wreck4: "red_snapper:30 barracuda:23 mahi_mahi:22 blackfin_tuna:15 wahoo:10 red_lionfish:18 soldierfish:18 bigeye:18 flame_angelfish:11 flame_hawkfish:11 firefish_goby:11 scorpionfish:11 stonefish:6 scalloped_hammerhead:2.5 black_marlin:0.8",
  isle_lantern5: "mahi_mahi:28 wahoo:24 yellowfin_tuna:22 almaco_jack:18 blackfin_tuna:7 sailfish:1 astral_oarfish:0.5 celestial_squid:0.45 lanternfish:18 silver_hatchetfish:18 starry_flounder:18 northern_stargazer:11 starry_moray:11 comet:11 black_dragonfish:6 opah:6 ocean_sunfish:2.5 barreleye:0.8 giant_oarfish:0.8 coelacanth:0.35",
};
const STUDIO_ZONE_POOLS = {
  skiff_canopy_beach: "piranha:22 peacock_bass:16 discus:13 mangrove_snapper:14 arowana:7 electric_eel:2.5 arapaima:0.8",
  skiff_canopy_pier: "mangrove_snapper:14 snook:10 juvenile_tarpon:8 ladyfish:6 tarpon:1",
  isle_reef0_beach: "sergeant_major:28 florida_pompano:22 mangrove_snapper:20 blue_tang:18 yellow_tang:18 ocellaris_clownfish:18 stoplight_parrotfish:11 moorish_idol:11 queen_angelfish:11 mandarinfish:6 clarion_angelfish:6 peppermint_angelfish:0.35",
  isle_reef0_pier: "sergeant_major:28 florida_pompano:22 bonefish:16 red_snapper:14 giant_trevally:6 humphead_wrasse:2.5 reef_manta_ray:2.5 whale_shark:0.8",
  isle_lantern1_beach: "striped_mullet:25 mangrove_snapper:24 juvenile_tarpon:17 mudskipper:18 archerfish:11 four_eyed_fish:11 ladyfish:10 mangrove_killifish:6 alligator_gar:2.5 smalltooth_sawfish:0.8",
  isle_lantern1_pier: "striped_mullet:25 snook:23 juvenile_tarpon:17 ladyfish:10 bonnethead_shark:11 barramundi:6 lemon_shark:6 goliath_grouper:2.5 tarpon:1",
  isle_wreck2_beach: "gray_triggerfish:28 sheepshead:24 french_grunt:18 porkfish:18 black_sea_bass:18 atlantic_spadefish:18 green_moray:11 conger_eel:11",
  isle_wreck2_pier: "gray_triggerfish:28 black_sea_bass:18 barracuda:22 cobia:18 conger_eel:11 almaco_jack:8 wreckfish:6 sand_tiger_shark:6 warsaw_grouper:2.5 bluntnose_sixgill_shark:0.8 frilled_shark:0.35",
  isle_reef3_beach: "tautog:32 black_drum:22 sheepshead:20 capelin:18 pacific_herring:18 arctic_cod:18 shorthorn_sculpin:18 lumpfish:11 arctic_char:11 antarctic_icefish:2.5",
  isle_reef3_pier: "tautog:32 pollock:18 blue_runner:16 atlantic_cod:11 almaco_jack:10 atlantic_wolffish:6 atlantic_halibut:6 antarctic_toothfish:2.5 greenland_shark:0.8",
  isle_wreck4_beach: "red_snapper:30 red_lionfish:18 soldierfish:18 bigeye:18 flame_angelfish:11 flame_hawkfish:11 firefish_goby:11 scorpionfish:11 stonefish:6",
  isle_wreck4_pier: "red_snapper:30 bigeye:18 barracuda:23 mahi_mahi:22 blackfin_tuna:15 wahoo:10 scalloped_hammerhead:2.5 black_marlin:0.8",
  isle_lantern5_beach: "lanternfish:18 silver_hatchetfish:18 starry_flounder:18 northern_stargazer:11 starry_moray:11 comet:11 black_dragonfish:6 barreleye:0.8 coelacanth:0.35",
  isle_lantern5_pier: "mahi_mahi:28 wahoo:24 yellowfin_tuna:22 almaco_jack:18 blackfin_tuna:7 opah:6 ocean_sunfish:2.5 sailfish:1 giant_oarfish:0.8 astral_oarfish:0.5 celestial_squid:0.45",
};
// id|name|rarity|FightTier|MinWeightLb|MaxWeightLb|BaseCoins|BaseXP
const STUDIO_ISLAND_FISH = `
lanternfish|Lanternfish|Common|1|0.02|0.1|14|10
silver_hatchetfish|Silver Hatchetfish|Common|1|0.02|0.08|14|10
starry_flounder|Starry Flounder|Common|1|1|20|20|14
northern_stargazer|Northern Stargazer|Uncommon|2|2|20|44|27
starry_moray|Starry Moray|Uncommon|2|1|6|39|25
comet|Comet|Uncommon|2|0.1|0.6|32|21
black_dragonfish|Black Dragonfish|Rare|3|0.2|1.5|125|67
opah|Opah|Rare|3|30|200|200|99
ocean_sunfish|Ocean Sunfish|Epic|5|200|2200|500|217
barreleye|Barreleye|Legendary|7|0.05|0.3|580|246
giant_oarfish|Giant Oarfish|Legendary|7|50|600|1105|425
coelacanth|Coelacanth|Mythic|9|60|200|1265|477
blue_tang|Blue Tang|Common|1|0.3|1.4|16|12
yellow_tang|Yellow Tang|Common|1|0.2|0.8|15|11
ocellaris_clownfish|Ocellaris Clownfish|Common|1|0.05|0.3|15|11
stoplight_parrotfish|Stoplight Parrotfish|Uncommon|2|1|4|37|24
moorish_idol|Moorish Idol|Uncommon|2|0.2|1|33|21
queen_angelfish|Queen Angelfish|Uncommon|2|1|3.5|37|24
mandarinfish|Mandarinfish|Rare|3|0.02|0.1|110|60
clarion_angelfish|Clarion Angelfish|Rare|3|0.3|1.5|125|67
giant_trevally|Giant Trevally|Rare|3|20|150|195|97
humphead_wrasse|Humphead Wrasse|Epic|5|40|400|440|194
peppermint_angelfish|Peppermint Angelfish|Mythic|9|0.05|0.3|730|299
whale_shark|Whale Shark|Legendary|7|2000|8000|1325|496
reef_manta_ray|Reef Manta Ray|Epic|5|300|1500|485|211
red_lionfish|Red Lionfish|Common|1|0.5|3|17|12
soldierfish|Soldierfish|Common|1|0.3|1.5|16|12
bigeye|Bigeye|Common|1|0.5|3|17|12
flame_angelfish|Flame Angelfish|Uncommon|2|0.05|0.3|31|20
flame_hawkfish|Flame Hawkfish|Uncommon|2|0.05|0.3|31|20
firefish_goby|Firefish Goby|Uncommon|2|0.02|0.1|30|20
scorpionfish|Scorpionfish|Uncommon|2|0.5|4|37|24
stonefish|Stonefish|Rare|3|1|5|140|73
scalloped_hammerhead|Scalloped Hammerhead|Epic|5|60|350|435|192
black_marlin|Black Marlin|Legendary|7|200|1500|1185|451
capelin|Capelin|Common|1|0.05|0.2|14|10
pacific_herring|Pacific Herring|Common|1|0.2|1.2|16|12
arctic_cod|Arctic Cod|Common|1|0.2|1.5|16|12
pollock|Pollock|Common|1|2|25|21|15
shorthorn_sculpin|Shorthorn Sculpin|Common|1|0.3|2|16|12
atlantic_cod|Atlantic Cod|Uncommon|2|5|60|49|30
arctic_char|Arctic Char|Uncommon|2|2|20|44|27
lumpfish|Lumpfish|Uncommon|2|2|15|43|27
atlantic_wolffish|Atlantic Wolffish|Rare|3|10|50|175|89
atlantic_halibut|Atlantic Halibut|Rare|3|30|400|210|104
antarctic_icefish|Antarctic Icefish|Epic|5|1|5|295|138
antarctic_toothfish|Antarctic Toothfish|Epic|5|20|200|415|185
greenland_shark|Greenland Shark|Legendary|7|400|2000|1205|457
mudskipper|Mudskipper|Common|1|0.05|0.3|15|11
archerfish|Archerfish|Uncommon|2|0.3|1.5|34|22
four_eyed_fish|Four-Eyed Fish|Uncommon|2|0.2|1|33|21
bonnethead_shark|Bonnethead Shark|Uncommon|2|6|24|45|28
mangrove_killifish|Mangrove Killifish|Rare|3|0.01|0.05|110|60
barramundi|Barramundi|Rare|3|5|60|180|91
lemon_shark|Lemon Shark|Rare|3|90|400|210|104
alligator_gar|Alligator Gar|Epic|5|50|300|430|190
goliath_grouper|Goliath Grouper|Epic|5|100|700|460|202
smalltooth_sawfish|Smalltooth Sawfish|Legendary|7|300|1300|1170|446
french_grunt|French Grunt|Common|1|0.3|1.5|16|12
black_sea_bass|Black Sea Bass|Common|1|1|8|19|13
atlantic_spadefish|Atlantic Spadefish|Common|1|2|14|20|14
porkfish|Porkfish|Common|1|0.3|1.5|16|12
green_moray|Green Moray|Uncommon|2|10|65|49|30
conger_eel|Conger Eel|Uncommon|2|10|100|51|31
wreckfish|Wreckfish|Rare|3|30|180|195|97
sand_tiger_shark|Sand Tiger Shark|Rare|3|150|350|210|104
warsaw_grouper|Warsaw Grouper|Epic|5|100|580|455|200
bluntnose_sixgill_shark|Bluntnose Sixgill Shark|Legendary|7|500|1300|1170|446
frilled_shark|Frilled Shark|Mythic|9|8|30|1065|412
`.trim().split("\n").map((row) => {
  const [id, name, rarity, tier, minLb, maxLb, coins, xp] = row.split("|");
  return { id, name, rarity, tier: +tier, minLb: +minLb, maxLb: +maxLb, coins: +coins, xp: +xp };
});

test("fish-models.json lists all 69 island fish with their Studio stats and keeps the older catalog", () => {
  const fm = JSON.parse(fs.readFileSync(path.join(rootDir, "docs", "fish-models.json"), "utf8"));
  assert.equal(STUDIO_ISLAND_FISH.length, 69);
  for (const want of STUDIO_ISLAND_FISH) {
    const got = fm.species[want.id];
    assert.ok(got, "fish-models.json is missing " + want.id);
    for (const k of ["id", "name", "rarity", "minLb", "maxLb", "coins", "xp", "tier"]) assert.equal(got[k], want[k], want.id + " " + k);
    assert.equal(got.modelId, want.id, want.id + " uses its own restyled model");
  }
  assert.deepEqual(
    [fm.species.whale_shark, fm.species.blue_tang, fm.species.coelacanth].map(({ name, rarity, minLb, maxLb, coins, xp, tier }) => [name, rarity, minLb, maxLb, coins, xp, tier]),
    [["Whale Shark", "Legendary", 2000, 8000, 1325, 496, 7], ["Blue Tang", "Common", 0.3, 1.4, 16, 12, 1], ["Coelacanth", "Mythic", 60, 200, 1265, 477, 9]]
  );
  assert.equal(Object.keys(fm.species).length, 57 + 69);
  const older = Object.keys(fm.species).filter((id) => !STUDIO_ISLAND_FISH.some((s) => s.id === id)).sort();
  assert.equal(older.length, 57);
  const hash = (v) => crypto.createHash("sha256").update(JSON.stringify(v)).digest("hex");
  assert.equal(hash(older.map((id) => fm.species[id])), "2a9c402ea53fbb5b5939847dd231fb49c230806f57d017afdce2ca2c0c361730", "The older 57 species are unchanged");
  assert.match(htmlSource, /fetch\("fish-models\.json\?v=6"\)/);
});

test("a fish without a 3D model shows the No 3D card instead of failing", () => {
  const fishAssets = JSON.parse(fs.readFileSync(path.join(rootDir, "docs", "fish-models.json"), "utf8"));
  const script = htmlSource.slice(htmlSource.indexOf("let fishAssets = null;"), htmlSource.indexOf("function getIslandPool("));
  const preview = vm.runInNewContext(script + "\nfishAssets = assets; attachFishCanvas;", { assets: fishAssets });
  const texts = [];
  const context = { clearRect() {}, fillText: (t) => texts.push(t), beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {} };
  preview({ width: 68, height: 50, getContext: () => context, setPointerCapture() {}, addEventListener() {}, removeEventListener() {} }, "fish_with_no_model");
  assert.deepEqual(texts, ["No 3D"]);
});

function loadZoneGroups() {
  const code = htmlSource.slice(htmlSource.indexOf("const ZONE_GROUPS = ["), htmlSource.indexOf("let fishAssets = null;"));
  return JSON.parse(JSON.stringify(vm.runInNewContext(code + "\nZONE_GROUPS;", {})));
}
const ISLAND_ZONE_IDS = ["skiff_canopy", "isle_reef0", "isle_lantern1", "isle_wreck2", "isle_reef3", "isle_wreck4", "isle_lantern5"];

test("Zones offers every island Beach & Dock and Pier zone with its rebirth, level and fish levels", () => {
  const groups = loadZoneGroups();
  const labels = Object.fromEntries(groups.flatMap(([, zones]) => zones));
  for (const id of ISLAND_ZONE_IDS) for (const suffix of ["_beach", "_pier"]) assert.ok(labels[id + suffix], "Zones is missing " + id + suffix);
  assert.equal(labels.isle_reef0_beach, "Coral Cay Beach & Dock (Rebirth 1 · Lv 1+ · fish Lv 17–20)");
  assert.equal(labels.isle_reef0_pier, "Coral Cay Pier (Rebirth 1 · Lv 11+ · fish Lv 17–20)");
  assert.equal(labels.isle_lantern5_pier, "Celestial Isle Pier (Rebirth 6 · Lv 11+ · fish Lv 95–100)");
  assert.equal(labels.skiff_canopy_beach, "Rainforest Island Beach & Dock (Lv 11+ · fish Lv 10–13)");
  assert.equal(labels.skiff_canopy_pier, "Rainforest Island Pier (Lv 21+ · fish Lv 10–13)");
  const names = groups.map(([name]) => name);
  assert.deepEqual(names, [
    "Blox Island · Pier", "Blox Island · Beach & Docks", "Rainforest Island", "Coral Cay (Rebirth 1)", "Mangrove Marsh (Rebirth 2)",
    "Shipwreck Cove (Rebirth 3)", "Frostbite Island (Rebirth 4)", "Ember Atoll (Rebirth 5)", "Celestial Isle (Rebirth 6)", "Buoys", "Expeditions", "Open Ocean",
  ]);
  const group = (name) => groups.find(([n]) => n === name)[1].map(([id]) => id);
  assert.deepEqual(group("Blox Island · Pier"), ["shallow_pier", "mid_pier", "outer_pier", "deep_water"]);
  assert.deepEqual(group("Blox Island · Beach & Docks"), ["hut_dock", "market_dock", "southeast_jetties"]);
  assert.deepEqual(group("Rainforest Island"), ["skiff_canopy_beach", "skiff_canopy_pier", "skiff_canopy"]);
  assert.deepEqual(group("Coral Cay (Rebirth 1)"), ["isle_reef0_beach", "isle_reef0_pier", "isle_reef0"]);
  assert.match(labels.isle_reef0, /^Coral Cay · whole island \(fallback\)/);
  assert.match(labels.skiff_canopy, /^Rainforest Island · whole island \(fallback\)/);
  assert.ok(!group("Buoys").includes("skiff_canopy"));
  assert.deepEqual(group("Buoys"), ["skiff_reef", "skiff_wreck", "skiff_lantern", "skiff_kelp", "skiff_bluewater"]);
  const all = groups.flatMap(([, zones]) => zones.map(([id]) => id));
  assert.equal(new Set(all).size, all.length, "No zone is listed twice");
});

test("each island zone starts with Studio's fish list, and Beach & Dock plus Pier cover the whole island", () => {
  const helpers = loadIndexHelpers();
  const defaultIslandPool = (...a) => JSON.parse(JSON.stringify(helpers.defaultIslandPool(...a)));
  const parse = (s) => s.trim().split(/\s+/).map((t) => ({ SpeciesId: t.split(":")[0], Weight: Number(t.split(":")[1]) }));
  for (const [zone, list] of Object.entries(STUDIO_ZONE_POOLS)) assert.deepEqual(defaultIslandPool(zone, defaults), parse(list), zone);
  for (const [zone, list] of Object.entries(STUDIO_ISLAND_POOLS)) assert.deepEqual(defaultIslandPool(zone, defaults), parse(list), zone);
  assert.ok(defaultIslandPool("isle_reef0_pier", defaults).some((e) => e.SpeciesId === "whale_shark" && e.Weight === 0.8));
  for (const id of ISLAND_ZONE_IDS) {
    const ids = (zone) => defaultIslandPool(zone, defaults).map((e) => e.SpeciesId);
    assert.deepEqual([...new Set([...ids(id + "_beach"), ...ids(id + "_pier")])].sort(), [...ids(id)].sort(), id);
  }
  // Without reported weights the roster's own Studio weights still fill the pool.
  assert.deepEqual(defaultIslandPool("isle_wreck2_pier", {}), parse(STUDIO_ZONE_POOLS.isle_wreck2_pier));
});

test("defaults.json carries the island zone pools, fish levels, zone settings and island fish stats as a server reports them", () => {
  const fc = defaults.FishConfig;
  const parse = (s) => s.trim().split(/\s+/).map((t) => Number(t.split(":")[1]));
  for (const [zone, list] of Object.entries({ ...STUDIO_ZONE_POOLS, ...STUDIO_ISLAND_POOLS })) {
    parse(list).forEach((w, i) => assert.equal(fc[`SectionSpawnWeights.${zone}[${i + 1}].Weight`], w, zone + " slot " + (i + 1)));
    assert.equal(fc[`SectionSpawnWeights.${zone}[${parse(list).length + 1}].Weight`], undefined, zone + " has no extra slot");
  }
  assert.equal(fc["SectionSpawnWeights.isle_reef0_pier[8].Weight"], 0.8);
  assert.equal(fc["LevelBands.isle_reef0_pier[1]"], 17);
  assert.equal(fc["LevelBands.isle_lantern5_beach[2]"], 100);
  assert.equal(fc["LevelBands.skiff_canopy_pier[1]"], 10);
  assert.equal(fc["Species.whale_shark.BaseCoins"], 1325);
  assert.equal(fc["Species.whale_shark.SeasonMultipliers.Summer"], 1.2);
  assert.equal(fc["Species.conger_eel.Difficulty"], 5);
  for (const s of STUDIO_ISLAND_FISH) {
    assert.equal(fc[`Species.${s.id}.FightTier`], s.tier, s.id);
    assert.equal(fc[`Species.${s.id}.MaxWeightLb`], s.maxLb, s.id);
  }
  const iz = defaults.IslandZonesConfig;
  assert.equal(iz.PierLevelBonus, 10);
  assert.equal(iz.BeachFishCap, 16);
  assert.equal(iz.PierFishCap, 12);
  assert.equal(iz["Islands[2].Pier[1][4]"], 743);
  assert.equal(Object.keys(iz).length, 3 + 7 * 8);
  assert.equal(defaults.SkiffConfig["Routes.skiff_canopy.Zone.RequiredFishingLevel"], 11);
  assert.equal(defaults.SkiffConfig["Routes.isle_reef0.Zone.RequiredRebirths"], 1);
  // Older values stay as they were.
  assert.equal(fc["SectionSpawnWeights.hut_dock[4].Weight"], 13);
  assert.equal(fc["Species.tarpon.BaseCoins"], 450);
});

test("Game values names the island zones and their settings in plain words", () => {
  const { describe, sectionName } = loadIndexHelpers();
  assert.equal(describe("FishConfig", "LevelBands.isle_reef0_pier[1]").name, "Coral Cay Pier · Minimum");
  assert.equal(describe("FishConfig", "LevelBands.skiff_canopy_beach[2]").name, "Rainforest Island Beach & Dock · Maximum");
  const slot = describe("FishConfig", "SectionSpawnWeights.isle_reef0_pier[8].Weight");
  assert.equal(slot.group, "Spawn weights › Coral Cay Pier");
  assert.equal(slot.name, "Slot 8 · Whale shark · Weight");
  assert.equal(describe("FishConfig", "SectionSpawnWeights.isle_reef0[17].Weight").name, "Slot 17 · Whale shark · Weight");
  assert.doesNotMatch(JSON.stringify(describe("FishConfig", "LevelBands.isle_reef0_pier[1]")), /Isle Reef0/);
  assert.equal(sectionName("IslandZonesConfig"), "Island fishing zones");
  assert.equal(describe("IslandZonesConfig", "PierLevelBonus").help.unit, "levels");
  const box = describe("IslandZonesConfig", "Islands[2].Pier[1][4]");
  assert.equal(box.group, "Coral Cay · Pier area");
  assert.equal(box.name, "Max Z");
  assert.equal(box.help.unit, "studs");
  assert.equal(describe("IslandZonesConfig", "Islands[1].Beach[1][1]").group, "Rainforest Island · Beach & Dock area");
});

test("all 69 island fish get the restyled v776 3D preview, and the older models stay as they were", () => {
  const fm = JSON.parse(fs.readFileSync(path.join(rootDir, "docs", "fish-models.json"), "utf8"));
  const islandIds = new Set(STUDIO_ISLAND_FISH.map((s) => s.id));
  for (const id of islandIds) {
    const model = fm.models[fm.species[id].modelId];
    assert.ok(Array.isArray(model) && model.length > 0, id + " has a part model");
    for (const part of model) {
      assert.ok([part.p, part.s, part.r].every((v) => v.length === 3 && v.every(Number.isFinite)), id + " part numbers");
      assert.match(part.c, /^[0-9a-f]{6}$/, id + " part color");
      assert.ok(part.sh === "w" || part.sh === "b", id + " part shape");
      assert.ok(part.p.every((x) => Math.abs(x) <= 0.6), id + " fits the unit box");
    }
  }
  assert.equal(Object.keys(fm.models).length, 119);
  // Studio's visible parts (every BasePart except the invisible Body) in draft v776.
  assert.equal(fm.models.whale_shark.length, 168);
  assert.equal(fm.models.blue_tang.length, 91);
  assert.equal(fm.models.bonnethead_shark.length, 190);
  const hash = (v) => crypto.createHash("sha256").update(v).digest("hex");
  const older = Object.keys(fm.models).filter((id) => !islandIds.has(id)).sort();
  assert.equal(older.length, 50);
  assert.equal(hash(JSON.stringify(older.map((k) => [k, fm.models[k]])) + JSON.stringify(Object.keys(fm.meshes).sort().map((k) => [k, fm.meshes[k]]))),
    "d547c9e50ee1bf01d779cc563d6cd56b141acb5680da183fb558bd724253ae63", "The older 50 models and 10 meshes are unchanged");
});

test("a restyled island fish fills its preview card and turns when dragged", () => {
  const fishAssets = JSON.parse(fs.readFileSync(path.join(rootDir, "docs", "fish-models.json"), "utf8"));
  const script = htmlSource.slice(htmlSource.indexOf("let fishAssets = null;"), htmlSource.indexOf("function getIslandPool("));
  const preview = vm.runInNewContext(script + "\nfishAssets = assets; attachFishCanvas;", { assets: fishAssets });
  for (const id of ["whale_shark", "ocean_sunfish", "reef_manta_ray", "blue_tang", "mandarinfish"]) {
    let points = [];
    const listeners = new Map();
    const context = { clearRect() { points = []; }, beginPath() {}, closePath() {}, fill() {}, moveTo: (x, y) => points.push([x, y]), lineTo: (x, y) => points.push([x, y]), fillText() { assert.fail(id + " should draw a 3D preview"); } };
    const canvas = { width: 68, height: 50, getContext: () => context, setPointerCapture() {}, addEventListener: (n, h) => listeners.set(n, h), removeEventListener: (n) => listeners.delete(n) };
    preview(canvas, id);
    const xs = points.map(([x]) => x), ys = points.map(([, y]) => y);
    const width = Math.max(...xs) - Math.min(...xs), height = Math.max(...ys) - Math.min(...ys);
    // Long fish fill the width, tall ones (Ocean Sunfish) the height; all stay inside the card.
    assert.ok(Math.max(width / canvas.width, height / canvas.height) >= 0.5 && width > 10 && height > 5, id + " fills its card");
    assert.ok(points.every(([x, y]) => x >= 0 && x <= canvas.width && y >= 0 && y <= canvas.height), id + " fits inside the card");
    const before = JSON.stringify(points);
    canvas.onpointerdown({ clientX: 0, clientY: 0, pointerId: 1, stopPropagation() {} });
    listeners.get("pointermove")({ clientX: 30, clientY: 10 });
    listeners.get("pointerup")();
    assert.notEqual(JSON.stringify(points), before, id + " redraws at a new angle");
  }
});
