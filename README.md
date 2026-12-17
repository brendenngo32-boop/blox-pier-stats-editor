# Blox Pier Stats Editor

A website for changing Blox Pier's game values (prices, fish stats, XP curves, rebirths, Robux pass and product settings, shark health, odds and so on) without editing scripts. It also has Zones, Players, Leaderboards and To-do pages.

**Open it:** https://brendenngo32-boop.github.io/blox-pier-stats-editor/docs/ and sign in with an allowed Google account.

This is the only editor. The old local version that ran on your PC was retired on 2026-12-14. Its files and old change log are in `blox-pier-config-editor-local-backup-2026-12-14`, next to this folder.

## Pages

- **Codes** creates and removes live redemption codes independently of the game values draft. Choose coins, base fishing XP (bonuses apply), Trophy Bait charges, a lure unlock, or one fish with a mutation, size and optional Deep Sea modifier. Gift fish start favorited and do not count as catches. Codes use 1–32 letters, digits, underscores or hyphens. Case does not matter. Each player can claim a code once, including after removal and reactivation. Use a new code for a repeat giveaway.

- **Game values:** every editable number and on/off value, grouped by system. Changed values turn tan, and ↺ puts one back to its default. Edits save to the website straight away.
  - **Robux (aid-only):** game passes and developer products. They only speed things up or smooth them out; none of them grant coins, levels, XP lumps or rebirths. An ID of 0 shows **Coming soon** in the game shop. Put in the real ID and publish to put it on sale.
- **Zones:** drag fish in and out of each area's spawn pool.
- **Players:** look up a save, see a summary (coins, levels, rebirths, Paragon, Trophy Bait, Robux purchases) and edit any field. Every save needs a reason. Editing is blocked while the player is in Blox Pier.
- **Leaderboards:** change or remove an entry, with a reason.
- **To-do:** a shared task list. Type a task and press Enter, tick it to strike it out (tick again to undo), ✕ deletes one and **Clear done** removes every struck-out task. It's saved on the website, so every device and signed-in editor sees the same list. To-do changes don't go in History.
- **History:** every edit, draft, publish, player save and leaderboard change, newest first.

## Send changes to the game

- **Send to Studio (draft)** stores your changes as a draft Experience Config. A running Studio playtest picks it up within a few seconds; players don't see it.
- **Publish to game** makes them live and tells running servers to load them right away. No place publish is needed. The window lists every value that will change first.
- **Pull from Roblox** asks a running live server or Studio playtest for the values in code, so new stats show up, and can copy the live overrides back into the website.

To undo a live change, put the value back (↺) and publish again, or roll back the config on the Creator Hub **Configs** page.

## How it is built

- `docs/` is the GitHub Pages site (`index.html`, `reference.js` for the help text, `fish-models.json` for Zones previews). `docs/config.js` says where the Worker is. The root `index.html` only redirects to `docs/`.
- `worker/` is a Cloudflare Worker with a D1 database. It checks the Google sign-in (Firebase), holds the Roblox API key as a secret, keeps your working values and the change log, and talks to Roblox Open Cloud.
- `defaults.json` is a snapshot of the code values, used until a game server reports its own list. Live servers send their list when they start (`LiveConfigReporter` in Studio), and **Pull from Roblox** asks for it. A list pulled from a Studio playtest stays until the place is published, so values that only exist in the Studio draft show up first.

Worker settings live in `worker/wrangler.toml` (variables) and Cloudflare secrets: `ROBLOX_API_KEY` (Open Cloud key with universe read + write, data stores, ordered data stores and messaging publish), `INGEST_SECRET` (shared with Studio's `ServerScriptService.Server.LiveConfigEndpoint`) and `ALLOWED_EMAILS` (comma separated, kept secret so the public repo has no emails).

To change a secret, run this in the `worker` folder:

```
npx wrangler secret put ROBLOX_API_KEY
```

To deploy a Worker change: `npm run deploy` in `worker`. Site changes go live when they're pushed to `main` (GitHub Pages).

## Tests

```
node --test test/*.mjs
```

No packages are needed besides Node. `test/editor.test.mjs` checks the value list, help text and page helpers; `test/worker.test.mjs` runs the Worker with a fake database and a fake Roblox.

## How it works in the game

In **Settings → Codes**, players enter a code and press **Redeem**. The game server checks the current reward with the Worker over the private `POST /api/codes/lookup` route using the existing ingest secret. The game saves the claim and reward together in the player profile. The editor uses the allowlisted `/api/codes` routes, with one D1 `kv` row per active code and changes in History. Once the Studio changes are published, editing codes needs no further place publish.

- The website writes one Experience Config key, `BloxPierOverrides`: only the values that differ from the code.
- `ServerScriptService.Server.Systems.LiveConfigService` reads it first thing in Bootstrap and applies it over the modules in `ReplicatedStorage.Shared.Config`. It re-applies when a publish message arrives.
- `ReplicatedFirst.LiveConfigClient` applies the same values on each player's client.
- `ReplicatedStorage.Shared.Modules.LiveConfig` does the applying. It only changes numbers and on/off values that already exist, so the website can't add new rewards to a Robux product. Any new Config module becomes editable automatically.
- If configs can't load, the game uses the values in code.

Values that scripts copy once when they start, rather than read each time, only change for new servers. Most gameplay numbers are read each time.
