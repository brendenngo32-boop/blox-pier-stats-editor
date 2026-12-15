import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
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
  assert.equal(Object.keys(fm.models || {}).length, 50);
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
