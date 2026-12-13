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
  vm.runInNewContext(`${headScript}\nthis.__exports = { SECTIONS, sectionName, families, classify, describe, human, splitPath, GROUP_INFO, infoFor };`, ctx);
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
