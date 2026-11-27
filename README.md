# Seshmas

A tiny Friendsmas party app: join with a party code, browse guests and their socials,
play with a live leaderboard, DM other guests, and share your own QR code. Vite + React + Supabase.
This is a first draft for testing.

## Setup

1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor**, paste the contents of `supabase/schema.sql`, and run it. (If you ran an older
   version before, run only the blocks you are missing: "PART 2: DIRECT MESSAGES", "PART 3: TEAMS AS REAL ROWS"
   and "PART 4: SESH QUIZ" at the bottom. Each block is safe to re-run. PART 3 creates the 4 team rows and the
   photo columns, so run it before anyone joins.)
3. Go to **Project Settings -> API** and copy the **Project URL** and the **anon public key**.
4. Copy `.env.example` to `.env` and fill it in:
   ```
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=your-anon-key
   VITE_PARTY_CODE=SESHMAS
   VITE_HOST_CODE=pick-a-secret-code
   ```
5. `npm install`
6. `npm run dev`

Restart the dev server after editing `.env`.

## Demo mode

If `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` are not set (no `.env`), the app runs in
offline demo mode: no Supabase project needed. Data is stored in this browser's localStorage
(keys starting `seshmas_demo_`), with a few fake guests and scores seeded on first load. Two tabs
in the same browser update each other live. The party code is `SESHMAS` (or `VITE_PARTY_CODE`).
A banner at the top has a **Reset demo** button that wipes the demo data and your player.
Demo data is per-browser, so it is not shared between devices; scanning a QR on another phone
will show "Player not found". Add the Supabase env vars and restart to use the real backend.

## Host mode

Host controls (shuffling teams, running the Sesh Quiz) are unlocked by a secret code, set with
`VITE_HOST_CODE`. Enter it in the app and the device becomes a host (the flag is kept on that device).
In demo mode the code is `HOSTMAS` when `VITE_HOST_CODE` is empty, and the flag is per browser tab
(so several demo tabs can act as different phones). On a real deployment there is no default code:
without `VITE_HOST_CODE` host mode stays locked.

Security caveat: this is client-side only. The code ships in the JS bundle and the database policies
are wide open, so anyone determined can act as host. Before going public, back it with real auth + RLS.

Guests can no longer pick a team. The host shuffles all joined players randomly and evenly into the
4 teams, and can later add late joiners ("unassigned players") into the smallest teams.

## Sesh Quiz

A live quiz run by the host: everyone answers each question on their own phone. The host writes the
questions (15 starter questions are included), then starts the quiz, reveals each answer and moves on.
A correct answer scores 5 points plus a speed bonus of 0-5 (linear on the time left); a wrong or missing
answer scores 0. Points are added to the main leaderboard when a question is revealed, and revealing twice
(or from two host phones) never awards points twice.

## Testing on a phone

Run `npm run dev -- --host`, then open the "Network" URL it prints (for example
`http://192.168.1.20:5173`) on your phone. Both devices must be on the same wifi.
The My QR code encodes the address you opened the app from, so open the app via the
Network URL (not localhost) on the device that shows the QR.

## Notes

- The database policies in `schema.sql` are wide open (draft only) and will be tightened later.
- Guests list shows names only; tapping a guest opens their profile (socials + Message button). Chats are 1-to-1 DMs.
- Profile cards live at `/?p=<playerId>` (that is what the QR codes point to).
