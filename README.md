# IPL 2027 Mock Auction

A multiplayer IPL auction simulator built with React, Vite, Express, and Socket.IO. Create a room, pick a franchise, and compete against friends while bots manage unclaimed teams.

## Features

- Live rooms with a shareable code and reconnect support.
- Public rooms appear in the lobby browser while waiting; private rooms are hidden and require a room code.
- Ten franchises with their configured purse, slots, and overseas-player limits.
- Retained squads grouped into batsmen, bowlers, and all-rounders.
- Automated bidding for unclaimed teams.
- Bid increments, squad/purse checks, and an automatic hammer when the timer expires.
- The host can pass a live player or set only when alone in the room; in solo play, bot bids can be overridden.
- One accelerated return round for unsold players.
- Optional Supabase persistence for rooms, sale history, and pre-fetched player profiles.
- Optional Google sign-in, in-room voice chat, and a Discord invite link.

When creating a room, choose **Public** to let friends discover and join it from the home screen, or **Private** to share its code directly. Public rooms stop appearing in the browser once the host starts the auction.

## Run locally

You need Node.js and npm. Open two PowerShell terminals at the repository root.

### 1. Start the server

```powershell
cd .\server
npm install
npm run dev
```

The server listens on `http://localhost:4000`. Supabase is optional; without it, rooms are held in memory and are not saved after a server restart.

### 2. Start the client

In the second terminal:

```powershell
cd .\client
npm install
npm run dev
```

Open the Vite URL printed in the terminal (usually `http://localhost:5173`). The client connects to `http://localhost:4000` by default.

## Production build

Build and preview the client locally:

```powershell
cd .\client
npm run build
npm run preview
```

Vite writes the production files to `client/dist`. The server serves those files from `/` when that build exists. Run the server in production with:

```powershell
cd .\server
npm start
```

When the client and server are deployed separately, set `VITE_SERVER_URL` for the client and `CLIENT_ORIGIN` for the server so they point to each other. When using the Render Blueprint below, both are served from the same origin.

## Deploy the server to Render

This repository includes a [`render.yaml`](./render.yaml) Blueprint for the app. In Render, create a **Blueprint** from this repository and deploy the `ipl-auction-server` web service. The Blueprint installs the server and client dependencies, builds the client, starts the server, and uses `/api/health` for health checks. The server serves the app at `/` as well as its API and Socket.IO endpoint.

The default `CLIENT_ORIGIN` is `*`. For production, you can set it to your app’s exact origin in the Render environment settings. If you configure the service manually instead, use:

- **Root Directory:** leave blank (repository root)
- **Build Command:** `cd server && npm ci && cd ../client && npm ci && npm run build`
- **Start Command:** `cd server && npm start`

The client uses the same service origin for API and Socket.IO in production. To host the client separately, set `VITE_SERVER_URL` at build time to the server URL and set the server’s `CLIENT_ORIGIN` to the client’s origin. Set `SUPABASE_URL` and `SUPABASE_SERVICE_KEY` in Render only if you want Supabase persistence. Never add the service key to client-side environment variables.

When an auction completes, its saved room and `sales` rows are deleted from Supabase; connected players can still view results until the host closes the room. The results page lets each player download their selected team's squad as a PNG or use the browser print dialog to save it as a PDF. The host can close the room at any time from the header; this ends the auction, removes the room from the server, and returns everyone to the home page. Export results before closing or refreshing.

## Optional sign-in, voice, and Discord

Google sign-in is optional; guests can still create and join rooms.

1. In Supabase **Authentication → Providers → Google**, enable Google and add your Google OAuth client ID and secret. Use the callback URL shown by Supabase as the authorized redirect URI in Google Cloud.
2. In Supabase **Authentication → URL Configuration**, set the app's site URL to `https://ipl-auction-zlbi.onrender.com` and allow that URL plus the local origin (`http://localhost:5173`) as redirect URLs.
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `client/.env` locally and in the Render service environment, then redeploy so Vite includes them in the client build. The anon key is intended for client use; never expose `SUPABASE_SERVICE_KEY` or the Google client secret.

The microphone is opt-in and only requests permission after a player presses **Enable mic**. Voice connects peers directly using WebRTC; users can mute or leave voice at any time. The **Join Discord** button uses the provided invite by default. To use a different invite, set `VITE_DISCORD_INVITE` in `client/.env` or the Render service environment before building the client.

## Optional: Supabase persistence

1. Create a Supabase project and run [`supabase/schema.sql`](./supabase/schema.sql) in its SQL Editor. For an existing project, run it again to add the profile table or missing `cricinfo` and `image_attribution` columns.
2. Copy `server/.env.example` to `server/.env` and set `SUPABASE_URL` and `SUPABASE_SERVICE_KEY`. Keep the service key on the server; never expose it to the client.
3. From `server`, run `npm run seed` to upload the team and player data.
4. Run `npm run prefetch:profiles` to download Cricsheet IPL and men's T20 international match data, calculate batting/bowling statistics, fetch Wikipedia biographies, resolve licensed Wikimedia Commons photos through Wikidata and Wikipedia lead images, and cache the data in `player_profiles`. Profiles use IPL stats when available and T20I stats otherwise. Existing cached stats and `cricinfo` values are preserved.

Cricsheet records its own player IDs rather than Cricinfo IDs, so stats are matched by exact normalized name first, then by a unique first-initial-and-surname fallback. Ambiguous aliases are left unmatched to avoid assigning a player's stats to someone else.

The [BCCI website terms](https://www.iplt20.com/terms-and-conditions) prohibit copying site content without prior written authorization, so the importer does not scrape IPLT20.com. It uses Cricsheet's freely available match data instead. ESPNcricinfo stats are not fetched automatically; use a licensed API or authorized data source for any additional T20 career fallback.

The server reads profiles from Supabase through `/api/players/:id/profile`; requests do not scrape or recalculate external data. Commons photo credits and license links appear below each portrait. Wikipedia lead images are used only when their matching Commons file has license metadata; players without an eligible image use initials. Re-run the prefetch command only when you want to refresh the cached profile data, then restart the server to clear its in-memory profile cache.

## Project structure

- `client/src/App.jsx` — lobby, auction, squads, and results.
- `client/src/styles.css` — responsive visual styling.
- `server/index.js` — room events, bidding rules, bot logic, timer, and persistence.
- `server/scripts/prefetch-player-profiles.js` — Cricsheet IPL/T20I stats and Wikipedia profile import.
- `server/data/teams.js` — franchise purse, slots, overseas allowance, and retained players.
- `server/data/players.js` — auction pool organized by set.
- `supabase/schema.sql` — optional persistence schema.

## Auction notes

The game uses the configured franchise data and 282-player shortlist in `server/data`. Unsold players return once in an accelerated round. Retained players are shown by name; their purse and roster slots are accounted for in the franchise data.
