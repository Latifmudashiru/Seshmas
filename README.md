# Seshmas

A tiny Friendsmas party app: join with a party code, browse guests and their socials,
play admin-run games, DM other guests, and share your own QR code. Vite + React + Supabase.
This is a first draft for testing.

## Setup

1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor**, paste the contents of `supabase/schema.sql`, and run it. (If you ran an older
   version before, run only the blocks you are missing: "PART 2: DIRECT MESSAGES", "PART 3: TEAMS AS REAL ROWS"
   and "PART 4: SESH QUIZ" (the quiz tables) at the bottom. Each block is safe to re-run. PART 3 creates the team columns and the
   photo columns, so run it before anyone joins. PART 5 adds admins and games, PART 6 team-only points.)
3. Go to **Project Settings -> API** and copy the **Project URL** and the **anon public key**.
4. Copy `.env.example` to `.env` and fill it in:
   ```
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=your-anon-key
   VITE_PARTY_CODE=SESHMAS
   ```
5. `npm install`
6. `npm run dev`

Restart the dev server after editing `.env`.

## Demo mode

If `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` are not set (no `.env`), the app runs in
offline demo mode: no Supabase project needed. Data is stored in this browser's localStorage
(keys starting `seshmas_demo_`), with no guests seeded (the teams and games are created on first load). Two tabs
in the same browser update each other live. The party code is `SESHMAS` (or `VITE_PARTY_CODE`).
A banner at the top has a **Reset demo** button that wipes the demo data and your player.
Demo data is per-browser, so it is not shared between devices; scanning a QR on another phone
will show "Player not found". Add the Supabase env vars and restart to use the real backend.

## Admin accounts

There is no host code any more. Admins are ordinary players with `players.is_admin = true`; logging in with
an admin's username makes you that admin (no PIN or password, by design). Set it in the database, for example:

```sql
update players set is_admin = true where lower(name) = 'latif';
```

Admins can promote or demote other guests from **Admin -> Guests**. Admins get an ADMIN chip in the top bar and an
"Admin Controls" card on the Party tab. The admin side has five sections:

- **Games**: pick a game and a countdown (3-60 s) to start a round. Every guest phone locks to a synced countdown,
  then a "Game on" screen (or Kahoot Sesh for the quiz game, which starts by itself). To end the round choose the
  losing team (plus an optional winner and points). The app draws 2 random members of the losing team who drink
  (fewer if it has fewer drinkers; the admin can change the number, up to the number of drinkers) with
  `crypto.getRandomValues` and shows them on every phone and the TV. Guests who ticked "I don't drink" at sign-up are
  never drawn; if nobody on the losing team drinks, nobody is drawn and the admin screen, phones and TV say "No
  drinkers on <team>". Re-draw and "Back to lobby" are there too.
  You can also add, edit, switch off/on, reorder and delete games. A switched-off game is hidden from guests, the TV,
  the Next game card and the auto-start (Edit -> uncheck Active). Tonight's line-up (PART 13 /
  `supabase/part13_games.sql`): Head, Shoulders, Knees, Toes, Cup; Beer Pong; Kahoot Sesh; Balloon Cup Blow-Off; Cup
  Tic-Tac-Toe; Uno; Don't Touch the Colour; Musical Cups. The older games are deleted.
- **Kahoot Sesh runs itself**: the answer is revealed when the timer ends or everyone has answered, then
  after about 7 seconds it moves on to the next question (and finishes after the last one, which awards the team point).
  Phones and the TV show "Next question in N". Any open admin phone or TV tab drives it (compare-and-set, so they never
  double-advance); the admin buttons still work, and "Pause auto-advance" stops it (needs PART 13).
- **Scores**: two separate things. Team points (`team_scores` only: the points an admin gives a team after a game round,
  plus the one Kahoot Sesh team point) and individual points (`scores` only: Kahoot Sesh, every guest listed, 0 if they
  have not scored). A team total never adds up its members' individual points. The Scores section also has round
  history, manual +/- points for a team, and a reset (clears both).
- **Teams**: create, edit and delete teams (name, a preset color, optional tagline), shuffle everyone across the teams that exist, add late arrivals, move a guest to any team (or none) by hand. There are no built-in teams.
- **Guests**: promote/demote admins, remove a guest.
- **Quiz**: open the quiz controls or edit the questions.
- **TV**: open the big-screen display and choose what it shows while no game is running (see below).

Guests never see standings or other people's points. During the quiz a guest sees only their own points and rank. While a round is running (countdown, live, results) a guest's phone is
locked to the game screen; the only other thing they can open is a list of guest Instagrams.

In demo mode nobody is seeded. Sign up with the username **Latif** (any capitalisation) to get an admin account;
use another browser tab (or private window) for a guest phone.

Security caveat: this is client-side only. The database policies are wide open, so anyone determined can write as an
admin. Before going public, back it with real auth + RLS and move privileged writes into RPCs.

The admin shuffles all joined players randomly and evenly across the teams they created, and can later add late joiners
("unassigned players") into the smallest teams. Team size is never capped.

## Kahoot Sesh

The one quiz game: everyone answers each question on their own phone, every player for themselves. The admin
writes the questions (35 starter questions are included: 20 general knowledge, then 15 Christmas), then starts the
quiz; it reveals each answer and moves on by itself.
A correct answer scores 5 points plus a speed bonus of 0-5 (linear on the time left); a wrong or missing
answer scores 0. When a question is revealed the points go to the player only (`scores`, the individual
Kahoot Sesh points). When the quiz finishes, 1 team point (`team_scores`) goes to the team with the most high
scorers (the top third of players, at least 3). Revealing twice (or from two admin phones)
never awards points twice (unique `award_key`).

## TV display

Open `/?tv` (Admin -> TV -> Open TV display) on the laptop that is plugged into the TV. It needs no login or party code,
has no tab bar and is read-only: it follows the game and the quiz live (countdown, game on, quiz questions and
answers, the drawn players) and never answers, advances or reveals anything itself. When no game is running it shows
what Admin -> TV selects: Auto / Lobby (QR code, party code, games) / Team standings / Kahoot Sesh points. A quiz
started directly from the Quiz tab is shown too. The fullscreen button appears on mouse movement and hides after a
few seconds. Needs PART 7 of `supabase/schema.sql` (`game_state.tv_view`).

## Testing on a phone

Run `npm run dev -- --host`, then open the "Network" URL it prints (for example
`http://192.168.1.20:5173`) on your phone. Both devices must be on the same wifi.
The My QR code encodes the address you opened the app from, so open the app via the
Network URL (not localhost) on the device that shows the QR.

## Notes

- The database policies in `schema.sql` are wide open (draft only) and will be tightened later.
- Guests list shows names only; tapping a guest opens their profile (socials + Message button). Chats are 1-to-1 DMs.
- Profile cards live at `/?p=<playerId>` (that is what the QR codes point to).
