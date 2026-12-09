# IPL 2027 Mock Auction

A multiplayer IPL auction simulator built with React, Vite, Express, and Socket.IO. Create a room, pick a franchise, and compete against friends while bots manage unclaimed teams.

## Features

- Live rooms with a shareable code and reconnect support.
- Nine franchises with their configured purse, slots, and overseas-player limits.
- Automated bidding for unclaimed teams.
- Bid increments, squad/purse checks, and an automatic hammer when the timer expires.
- One accelerated return round for unsold players.
- Optional Supabase persistence for rooms and sale history.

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

Build and preview the client:

```powershell
cd .\client
npm run build
npm run preview
```

Vite writes the production files to `client/dist`. Run the server in production with:

```powershell
cd .\server
npm start
```

Set `VITE_SERVER_URL` when deploying the client and `CLIENT_ORIGIN` when deploying the server so they point to each other.

## Optional: Supabase persistence

1. Create a Supabase project and run [`supabase/schema.sql`](./supabase/schema.sql) in its SQL Editor.
2. Copy `server/.env.example` to `server/.env` and set `SUPABASE_URL` and `SUPABASE_SERVICE_KEY`. Keep the service key on the server; never expose it to the client.
3. From `server`, run `npm run seed` once to upload the team and player data.

## Project structure

- `client/src/App.jsx` — lobby, auction, squads, and results.
- `client/src/styles.css` — responsive visual styling.
- `server/index.js` — room events, bidding rules, bot logic, timer, and persistence.
- `server/data/teams.js` — franchise purse, slots, overseas allowance, and retained players.
- `server/data/players.js` — auction pool organized by set.
- `supabase/schema.sql` — optional persistence schema.

## Auction notes

The game uses the configured franchise data and 282-player shortlist in `server/data`. Unsold players return once in an accelerated round. Retained players are shown by name; their purse and roster slots are accounted for in the franchise data.
