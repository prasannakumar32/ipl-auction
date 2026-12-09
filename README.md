# 🏏 IPL 2027 Mock Auction

React (Vite) + Node (Express + Socket.IO) + Supabase (Postgres).
Real IPL 2027 retentions, purses and auction slots (Nov 2026), and the 282-player shortlist for the Goa auction (16 Dec 2026).

## How it plays
1. One person creates a room and shares the 5-letter code.
2. Friends join and each claims a franchise. **Unclaimed teams are played by bots.**
3. Host starts the auction. Lots run set by set (marquee batters first). Space bar = bid.
4. Bots bid using a hidden valuation per player, their purse, squad slots and overseas limits.
5. Unsold players come back once in an accelerated round. Results screen at the end.

Rules enforced: purse (including a minimum-price reserve for every remaining squad slot), remaining auction slots, overseas slots, IPL bid increments (+5L / +10L / +20L / +25L). Each lot starts with a 20s timer; every valid bid resets it to 10s, and the server automatically hammers the lot when the timer expires. The host can still force the hammer early.

## Setup
### 1. Supabase
- Create a project, open **SQL Editor**, run `supabase/schema.sql`.
- Copy the project URL and the **service_role** key (Settings → API). Never put this key in the client.

### 2. Server
```bash
cd server
cp .env.example .env      # fill SUPABASE_URL and SUPABASE_SERVICE_KEY
npm install
npm run seed              # uploads teams + players to Supabase (once)
npm run dev               # http://localhost:4000
```
### 3. Client
```bash
cd client
cp .env.example .env      # VITE_SERVER_URL=http://localhost:4000
npm install
npm run dev               # http://localhost:5173
```
Friends on the same Wi-Fi: use your LAN IP in `VITE_SERVER_URL` and set `CLIENT_ORIGIN=*` on the server.
To play over the internet: deploy `server` (Render/Railway/Fly), deploy `client` (Vercel/Netlify) with `VITE_SERVER_URL` pointing at the server, and set `CLIENT_ORIGIN` to the client URL.

## Where things are
- `server/data/teams.js` – retentions, purses, slots. `server/data/players.js` – auction pool by set.
- `server/index.js` – rooms, auction engine, bot logic, Supabase persistence (rooms restore after a restart, paused).
- `client/src/App.jsx` – Home, Lobby, live Auction, Results.

## Data notes
- RCB and GT retained lists from the source have 19 and 23 names vs. 20 and 22 in another source; the game uses the published purse/slots, which are what drive the rules.
- Retained players are shown by name only (no roles/prices), as the auction only needs purse and slots.
- Shortlist and retentions can change before 16 Dec; edit the two data files to update.
