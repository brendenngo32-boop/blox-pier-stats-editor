# Blox Pier Stats Editor

A small website on your computer for changing Blox Pier's game values (prices, fish stats, XP, shark health, odds and so on) without editing scripts.

## Start it

Double-click **Start Editor.bat**. It opens http://localhost:4977 in your browser. Keep the black window open while you edit. (Needs Node.js, which is already installed on this PC.)

Every change saves on this computer straight away (in `overrides.json`). Changed values turn tan, and the ↺ button puts one back to its default.

## Connect it to Roblox (one time)

1. Go to create.roblox.com, then **Open Cloud → API Keys → Create API Key**.
2. Under **Access Permissions**, add **universe** for the Blox Pier experience with **Read** and **Write**.
3. Under **Security**, add your IP address (or `0.0.0.0/0`), save, and copy the key.
4. In the editor, click **Settings**, paste the key, and press Save. The badge at the top turns green or orange once it can reach Roblox.

The key is stored only in `settings.local.json` in this folder. Don't share that file.

## Send changes to the game

- **Send to Studio (draft)** stores your changes as a draft Experience Config. Press Play in Studio to test them; real players don't get them yet.
- **Publish to game** makes them live. Running servers pick them up within about 5 minutes, with no game publish or restart. The window lists every value that will change first.

You can undo a live change by putting the value back (↺) and publishing again, or by rolling back the config on the Creator Hub **Configs** page.

## Online editor (GitHub Pages + Cloudflare Worker)

The same page also runs online, so you can edit from any computer or phone:

- `docs/` is the GitHub Pages site. `docs/config.js` says where the Worker is.
- `worker/` is a free Cloudflare Worker that checks the Google sign-in, holds the Roblox API key as a secret, keeps your working values and the change log in a D1 database, and talks to Roblox.
- Live game servers send the values written in code to the Worker when they start (`LiveConfigReporter` in Studio), so new fish, gear and prices show up on the website after you publish the place. The footer says which list you're looking at.

One-time setup:

1. **GitHub Pages:** repo **Settings → Pages → Deploy from a branch → `main` / `/docs`**. (Free accounts need the repo to be public. No secrets are in it.)
2. **Firebase:** create a project, turn on **Authentication → Google**, add a Web app, and add `brendenngo32-boop.github.io` under **Authentication → Settings → Authorized domains**. Put the web config in `worker/wrangler.toml` (`FIREBASE_CONFIG`). The allowed Google emails are a Worker secret so they stay out of the public repo: `npx wrangler secret put ALLOWED_EMAILS` (comma separated).
3. **Cloudflare** (in the `worker` folder):
   ```
   npm install
   npx wrangler login
   npx wrangler d1 create blox-pier-stats-editor      # paste the database_id into wrangler.toml
   npm run db:init
   npx wrangler secret put ROBLOX_API_KEY             # your Open Cloud key (universe read + write, no IP restriction)
   npx wrangler secret put INGEST_SECRET              # any long random text
   npm run deploy
   ```
4. Put the Worker address in `docs/config.js`. In Studio, put the same address and the INGEST_SECRET in `ServerScriptService.Server.LiveConfigEndpoint`, and turn on **Game Settings → Security → Allow HTTP Requests**.

To change a setting later, edit `wrangler.toml` and run `npm run deploy` again.

## Change history

Every change is written to `changes.log.jsonl` in this folder: who made it, when, and each value's old and new number. **Edited** entries are saves on this computer. **Sent to Studio** and **Published** entries compare against what was live at the time, and a publish also records the config version and your note. Click **History** in the editor to read it.

## Sign-in with Firebase (optional)

Without `auth.config.json` the editor runs in local mode: no sign-in, and only this computer can open it (history shows "local user"). To require sign-in:

1. Go to console.firebase.google.com, create a project (Google Analytics is not needed).
2. **Build → Authentication → Get started → Sign-in method → Google → Enable**, then Save.
3. **Project settings (gear) → General → Your apps → Web (`</>`)**, register an app (no hosting needed) and copy the `firebaseConfig` values.
4. Copy `auth.config.example.json` to `auth.config.json`, paste `apiKey`, `authDomain`, `projectId` and `appId`, and list the Google emails allowed to edit under `allowedEmails`.
5. Restart the editor. It now shows a **Sign in with Google** screen, and the server checks every request's Firebase token and the allowed list. The history records each person's email.

`localhost` is allowed by Firebase by default. If you later host the editor on another address, add it under **Authentication → Settings → Authorized domains** and start the server with `HOST=0.0.0.0`.

## Files that stay off GitHub

`.gitignore` keeps `settings.local.json` (Roblox API key), `auth.config.json` (allowed emails), `overrides.json` and `changes.log.jsonl` out of the repository.

## How it works in the game

- The editor writes one Experience Config key, `BloxPierOverrides`: only the values that differ from the code.
- `ServerScriptService.Server.Systems.LiveConfigService` reads it first thing in Bootstrap and applies it over the modules in `ReplicatedStorage.Shared.Config`. It re-applies when a new publish arrives.
- `ReplicatedFirst.LiveConfigClient` applies the same values on each player's client.
- `ReplicatedStorage.Shared.Modules.LiveConfig` does the applying. It only changes numbers and on/off values that already exist, and it warns in the Output for anything it skips.
- If configs can't load, the game uses the values in code.

Values that scripts copy once when they start (rather than read each time) only change for new servers. Most gameplay numbers are read each time.

## Refreshing the value list

`defaults.json` is a snapshot of the code values from Studio (December 2026). If you add new stats or change a default in code, ask Claude to re-export `defaults.json`.
