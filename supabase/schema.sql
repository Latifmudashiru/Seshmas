-- Seshmas schema. Paste this whole script into the Supabase SQL editor and run it.
-- Every part is safe to re-run.

create table if not exists teams (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  color text,
  created_at timestamptz default now()
);

create table if not exists players (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  snapchat text,
  instagram text,
  tiktok text,
  team_id uuid references teams(id) on delete set null,
  created_at timestamptz default now()
);

create table if not exists scores (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references players(id) on delete cascade,
  points int not null,
  note text,
  created_at timestamptz default now()
);

-- Players created before this script may lack these columns.
alter table players add column if not exists snapchat text;
alter table players add column if not exists instagram text;
alter table players add column if not exists tiktok text;
alter table players add column if not exists team_id uuid references teams(id) on delete set null;
alter table players add column if not exists created_at timestamptz default now();

-- Row Level Security.
-- DRAFT ONLY: these policies let anyone with the anon key read and write everything.
-- Fine for a private party between friends. Safe to re-run.
alter table teams enable row level security;
alter table players enable row level security;
alter table scores enable row level security;

do $$
declare t text;
begin
  foreach t in array array['teams','players','scores'] loop
    execute format('drop policy if exists "draft anon select" on %I', t);
    execute format('drop policy if exists "draft anon insert" on %I', t);
    execute format('drop policy if exists "draft anon update" on %I', t);
    execute format('drop policy if exists "draft anon delete" on %I', t);
    execute format('create policy "draft anon select" on %I for select to anon using (true)', t);
    execute format('create policy "draft anon insert" on %I for insert to anon with check (true)', t);
    execute format('create policy "draft anon update" on %I for update to anon using (true) with check (true)', t);
    execute format('create policy "draft anon delete" on %I for delete to anon using (true)', t);
    begin
      execute format('alter publication supabase_realtime add table %I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;


-- =====================================================================================
-- PART 2: DIRECT MESSAGES (1-to-1 chat)
-- Run THIS BLOCK ON ITS OWN if you already ran the script above.
-- It is safe to run more than once. Select from here down to the end of the file.
-- =====================================================================================

create table if not exists messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references players(id) on delete cascade,
  recipient_id uuid not null references players(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz default now()
);

create index if not exists messages_pair_idx on messages (sender_id, recipient_id, created_at);
create index if not exists messages_recipient_idx on messages (recipient_id, created_at);

-- DRAFT ONLY: same wide-open anon policies as the other tables (tighten later, e.g. only
-- let a user read messages they sent or received once real auth exists).
alter table messages enable row level security;

drop policy if exists "draft anon select" on messages;
drop policy if exists "draft anon insert" on messages;
drop policy if exists "draft anon update" on messages;
drop policy if exists "draft anon delete" on messages;

create policy "draft anon select" on messages for select to anon using (true);
create policy "draft anon insert" on messages for insert to anon with check (true);
create policy "draft anon update" on messages for update to anon using (true) with check (true);
create policy "draft anon delete" on messages for delete to anon using (true);

-- Realtime: broadcast changes on messages (does nothing if it was already added).
do $$
begin
  alter publication supabase_realtime add table messages;
exception when duplicate_object then null;
end $$;


-- =====================================================================================
-- PART 3: TEAMS AS REAL ROWS + PLAYER PHOTO COLUMNS
-- Run THIS BLOCK ON ITS OWN if you already ran the scripts above.
-- It is safe to run more than once. Select from here down to the "PART 4" header.
-- =====================================================================================

-- Per-team cap on members (a shuffle raises it when needed so no team looks over capacity).
alter table teams add column if not exists max_members int not null default 6;

-- No longer used by the app (drinkers are drawn from the losing team at the end of every round);
-- the column is kept so existing databases stay as they are.
alter table teams add column if not exists drinker_id uuid references players(id) on delete set null;

-- Short slogan shown on the team card.
alter table teams add column if not exists tagline text;

-- One row per team name, so the seed insert below can be re-run without making duplicates.
create unique index if not exists teams_name_key on teams (name);

-- The join screen saves a selfie in these two columns; without them joining fails on a real project.
alter table players add column if not exists photo text;
alter table players add column if not exists avatar_url text;

-- Teams are created by the admin in the app (no fixed seed teams).


-- =====================================================================================
-- PART 4: SESH QUIZ (live quiz run by the host, answered on every guest's phone)
-- Run THIS BLOCK ON ITS OWN after PART 3 (it needs the players and scores tables).
-- It is safe to run more than once. Select from here down to the end of the file.
-- =====================================================================================

-- The host's question bank.
create table if not exists quiz_questions (
  id uuid primary key default gen_random_uuid(),
  position int not null default 0,
  prompt text not null check (char_length(prompt) between 1 and 200),
  options text[] not null check (array_length(options, 1) = 4),
  correct_index int not null check (correct_index between 0 and 3),
  time_limit_s int not null default 20 check (time_limit_s between 5 and 120),
  created_at timestamptz default now()
);

-- A single shared row (id = 1) that every phone watches to know what the quiz is doing.
create table if not exists quiz_state (
  id int primary key default 1 check (id = 1),
  status text not null default 'idle' check (status in ('idle','question','reveal','finished')),
  run_id uuid,                               -- fresh random id per run so replays never collide with old answers
  question_ids uuid[] not null default '{}', -- question order snapshotted at Start
  question_number int not null default 0,    -- 1-based current question; in 'finished' = number of questions that counted
  current_question_id uuid references quiz_questions(id) on delete set null,
  started_at timestamptz,                    -- when the current question went live
  version int not null default 0,            -- bumped on every transition; hosts compare-and-set on it
  updated_at timestamptz default now()
);

insert into quiz_state (id) values (1) on conflict (id) do nothing;

-- One answer per player per question per run (the unique constraint stops double submits).
create table if not exists quiz_answers (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null,
  question_id uuid not null references quiz_questions(id) on delete cascade,
  player_id uuid not null references players(id) on delete cascade,
  choice int not null check (choice between 0 and 3),
  ms_taken int not null check (ms_taken >= 0),
  created_at timestamptz default now(),
  unique (run_id, question_id, player_id)
);

create index if not exists quiz_answers_run_idx on quiz_answers (run_id, question_id);

-- Quiz points go into the MAIN scores table when a question is revealed. award_key makes that
-- idempotent: it is 'quiz:<run>:<question>:<player>', and the app inserts with
-- ON CONFLICT (award_key) DO NOTHING, so pressing Reveal twice (or two hosts at once) can never
-- award the same answer twice. Ordinary score rows leave award_key NULL, and NULLs never
-- conflict in a unique index, so they are unaffected.
alter table scores add column if not exists award_key text;
create unique index if not exists scores_award_key_key on scores (award_key);

-- 15 starter questions, only if the table is empty (matches SEED_QUESTIONS in src/quizLogic.js).
insert into quiz_questions (position, prompt, options, correct_index, time_limit_s)
select v.position, v.prompt, v.options, v.correct_index, 20
from (values
    (0, 'In Charles Dickens''s ''A Christmas Carol'', what is the first name of Scrooge''s late business partner, Marley?', array['Jacob', 'Bob', 'Edmund', 'Samuel'], 0),
    (1, 'In the film ''Home Alone'', what is the name of the boy who gets left behind?', array['Buzz', 'Kevin', 'Marv', 'Harry'], 1),
    (2, 'Which gas is responsible for the bubbles in champagne?', array['Oxygen', 'Nitrogen', 'Carbon dioxide', 'Helium'], 2),
    (3, 'Hennessy is a famous brand of which type of spirit?', array['Rum', 'Gin', 'Vodka', 'Cognac'], 3),
    (4, 'In ''The Twelve Days of Christmas'', what does your true love send on the fifth day?', array['Five calling birds', 'Five golden rings', 'Five French hens', 'Five turtle doves'], 1),
    (5, 'Which of these was NOT one of the three gifts brought by the Magi in the Nativity story?', array['Silver', 'Gold', 'Frankincense', 'Myrrh'], 0),
    (6, 'Who composed the music for the ballet ''The Nutcracker''?', array['Mozart', 'Beethoven', 'Tchaikovsky', 'Vivaldi'], 2),
    (7, 'In the song ''Jingle Bells'', what kind of sleigh are we riding in?', array['A two-horse covered sleigh', 'A reindeer-drawn carriage', 'A silver snow cart', 'A one-horse open sleigh'], 3),
    (8, 'A classic snowflake crystal has how many sides or arms?', array['Four', 'Six', 'Eight', 'Twelve'], 1),
    (9, 'Which singer''s 1942 recording of ''White Christmas'' featured in the film ''Holiday Inn''?', array['Bing Crosby', 'Frank Sinatra', 'Dean Martin', 'Nat King Cole'], 0),
    (10, 'In the film ''Elf'', what is the name of the human raised among Santa''s elves?', array['Hermey', 'Buddy', 'Kringle', 'Tinsel'], 1),
    (11, 'Which spice is often pushed into an orange to make a festive pomander, or dropped into mulled wine?', array['Saffron', 'Cumin', 'Cloves', 'Paprika'], 2),
    (12, 'Christmas crackers, the paper tubes that go bang when pulled apart, were first made in which country?', array['Sweden', 'Germany', 'Canada', 'United Kingdom'], 3),
    (13, 'Which evergreen plant is traditionally hung overhead for a Christmas kiss?', array['Holly', 'Ivy', 'Mistletoe', 'Poinsettia'], 2),
    (14, 'What is the name of the Grinch''s loyal dog in ''How the Grinch Stole Christmas''?', array['Rex', 'Buddy', 'Rufus', 'Max'], 3)
) as v(position, prompt, options, correct_index)
where not exists (select 1 from quiz_questions);

-- Row Level Security.
-- DRAFT ONLY: same wide-open anon policies as the other tables. Tighten before going public
-- (e.g. only hosts write quiz_state / quiz_questions / scores, guests insert only their own answer).
alter table quiz_questions enable row level security;
alter table quiz_state enable row level security;
alter table quiz_answers enable row level security;

drop policy if exists "draft anon select" on quiz_questions;
drop policy if exists "draft anon insert" on quiz_questions;
drop policy if exists "draft anon update" on quiz_questions;
drop policy if exists "draft anon delete" on quiz_questions;

create policy "draft anon select" on quiz_questions for select to anon using (true);
create policy "draft anon insert" on quiz_questions for insert to anon with check (true);
create policy "draft anon update" on quiz_questions for update to anon using (true) with check (true);
create policy "draft anon delete" on quiz_questions for delete to anon using (true);

drop policy if exists "draft anon select" on quiz_state;
drop policy if exists "draft anon insert" on quiz_state;
drop policy if exists "draft anon update" on quiz_state;
drop policy if exists "draft anon delete" on quiz_state;

create policy "draft anon select" on quiz_state for select to anon using (true);
create policy "draft anon insert" on quiz_state for insert to anon with check (true);
create policy "draft anon update" on quiz_state for update to anon using (true) with check (true);
create policy "draft anon delete" on quiz_state for delete to anon using (true);

drop policy if exists "draft anon select" on quiz_answers;
drop policy if exists "draft anon insert" on quiz_answers;
drop policy if exists "draft anon update" on quiz_answers;
drop policy if exists "draft anon delete" on quiz_answers;

create policy "draft anon select" on quiz_answers for select to anon using (true);
create policy "draft anon insert" on quiz_answers for insert to anon with check (true);
create policy "draft anon update" on quiz_answers for update to anon using (true) with check (true);
create policy "draft anon delete" on quiz_answers for delete to anon using (true);

-- Realtime: broadcast changes on the quiz tables (does nothing if they were already added).
do $$
begin
  alter publication supabase_realtime add table quiz_questions;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table quiz_state;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table quiz_answers;
exception when duplicate_object then null;
end $$;



-- =====================================================================================
-- PART 5: ADMIN ACCOUNTS, GAMES, ROUNDS
-- Admins are ordinary players with is_admin = true (log in with the username, no PIN).
-- The admin picks a game, every phone gets a synced countdown and is locked to the game
-- screen; after the round the admin draws N random players from the losing team.
-- =====================================================================================

alter table players add column if not exists is_admin boolean not null default false;

-- Catalogue of party games. Guests can see the list (view only); admins pick from it.
-- kind 'quiz' launches Kahoot Sesh (the one quiz); 'party' is played in the room.
create table if not exists games (
  id uuid primary key default gen_random_uuid(),
  position int not null default 0,
  title text not null check (char_length(title) between 1 and 80),
  description text,
  kind text not null default 'party' check (kind in ('party','quiz')),
  active boolean not null default true,
  created_at timestamptz default now()
);
create unique index if not exists games_title_key on games (title);

-- A single shared row (id = 1) every phone watches.
-- idle: normal app. countdown: everyone sees the countdown. live: game in progress.
-- results: round over, everyone sees the drawn players. Guests are locked outside 'idle'.
create table if not exists game_state (
  id int primary key default 1 check (id = 1),
  status text not null default 'idle' check (status in ('idle','countdown','live','results')),
  game_id uuid references games(id) on delete set null,
  round_id uuid,
  countdown_s int not null default 10 check (countdown_s between 3 and 60),
  started_at timestamptz,          -- when the countdown began (server time)
  version int not null default 0,  -- bumped on every transition; admins compare-and-set on it
  updated_at timestamptz default now()
);
insert into game_state (id) values (1) on conflict (id) do nothing;

-- One row per played round.
create table if not exists game_rounds (
  id uuid primary key default gen_random_uuid(),
  game_id uuid references games(id) on delete set null,
  game_title text not null,
  winner_team_id uuid references teams(id) on delete set null,
  loser_team_id uuid references teams(id) on delete set null,
  pick_count int not null default 0,
  picked_player_ids uuid[] not null default '{}',
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz default now()
);

-- Points awarded to a whole team (round wins etc.). A team total = the sum of its team_scores rows
-- only: members' individual points (scores) never count towards it.
create table if not exists team_scores (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references teams(id) on delete cascade,
  round_id uuid references game_rounds(id) on delete set null,
  points int not null,
  note text,
  created_at timestamptz default now()
);

-- Server clock for syncing countdowns across phones.
create or replace function server_now() returns timestamptz language sql stable as $$ select now() $$;
grant execute on function server_now() to anon;

insert into games (position, title, description, kind) values
  (0, 'Sesh Quiz', 'Live Christmas trivia on every phone', 'quiz'),
  (1, 'Beer Pong & Cup Flip', 'Team duel at the table', 'party'),
  (2, 'Blind Holiday Drink Tasting', 'Guess the holiday mixes without looking', 'party'),
  (3, 'Dance-Off & Musical Chairs', 'Judged live by PGLA', 'party'),
  (4, 'The SeshMas Grand Finale', 'Double points, double forfeits', 'party')
on conflict (title) do nothing;

do $$
declare t text;
begin
  foreach t in array array['games','game_state','game_rounds','team_scores'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "draft anon select" on %I', t);
    execute format('drop policy if exists "draft anon insert" on %I', t);
    execute format('drop policy if exists "draft anon update" on %I', t);
    execute format('drop policy if exists "draft anon delete" on %I', t);
    execute format('create policy "draft anon select" on %I for select to anon using (true)', t);
    execute format('create policy "draft anon insert" on %I for insert to anon with check (true)', t);
    execute format('create policy "draft anon update" on %I for update to anon using (true) with check (true)', t);
    execute format('create policy "draft anon delete" on %I for delete to anon using (true)', t);
    begin
      execute format('alter publication supabase_realtime add table %I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- =====================================================================================
-- PART 6: TEAM-ONLY POINTS
-- Team points live in team_scores, with an idempotent award_key (used by the one team point
-- Kahoot Sesh gives its winning team, 'kahoot:<run>:team:<team>'). Individual points are in `scores`
-- (PART 7). A team total is the sum of its team_scores rows only.
-- =====================================================================================
alter table team_scores add column if not exists award_key text;
create unique index if not exists team_scores_award_key_key on team_scores (award_key);

-- =====================================================================================
-- PART 7: QUIZ INDIVIDUAL POINTS + TV DISPLAY
-- The quiz awards each player individual points (scores, award_key 'quiz:<run>:<q>:<player>') and
-- nothing per answer to their team. Other games stay team-only.
-- tv_view picks what the big-screen display (?tv) shows when no game is running:
-- 'auto' (follow the game), 'lobby', 'teams' (team standings), 'quiz' (individual quiz board).
-- =====================================================================================
alter table game_state add column if not exists tv_view text not null default 'auto';
do $$
begin
  alter table game_state add constraint game_state_tv_view_check check (tv_view in ('auto','lobby','teams','quiz'));
exception when duplicate_object then null;
end $$;

-- =====================================================================================
-- PART 8: NEXT GAME TIME
-- When the next game starts (set by an admin). Guests see a countdown to it on the Party tab.
-- Cleared automatically when a round's countdown begins.
-- =====================================================================================
alter table game_state add column if not exists next_game_at timestamptz;

-- =====================================================================================
-- PART 9: NON-DRINKERS
-- Guests tick "I don't drink" at sign-up. They are never drawn at the end of a round: only guests
-- who drink can be drawn from the losing team (if nobody on it drinks, nobody is drawn).
-- =====================================================================================
alter table players add column if not exists no_drink boolean not null default false;

-- =====================================================================================
-- PART 10: TWO DEDICATED DRINKERS PER TEAM (no longer used by the app)
-- Kept so existing databases stay as they are; drinkers are now drawn from the losing team of each round.
-- =====================================================================================
alter table teams add column if not exists drinker2_id uuid references players(id) on delete set null;

-- =====================================================================================
-- PART 11: TEAM SYMBOLS
-- Each team has a badge (one of 8: crown, candle, reindeer, bell, bauble, gift, snowflake, tree;
-- images in public/teams/) shown next to its name. Drawn at random when the team is created; the
-- team colour is the badge's own colour (fixed in src/teamActions.js). No two teams share a badge
-- or a colour.
-- =====================================================================================
alter table teams add column if not exists symbol text;
create unique index if not exists teams_color_unique on teams (lower(color)) where color is not null;
create unique index if not exists teams_symbol_unique on teams (symbol) where symbol is not null;

-- =====================================================================================
-- PART 12: KAHOOT (a second quiz game next to the Christmas "Sesh Quiz")
-- NOTE: PART 13 merges the two quizzes into one game, "Kahoot Sesh". Run PART 13 after this part.
-- Questions and games now belong to a quiz set: 'sesh' (the Christmas Sesh Quiz) or 'kahoot'
-- (general knowledge, every player for themselves). Starting a quiz game snapshots only the
-- questions of that game's set and records the set on quiz_state, so every phone and the TV
-- know which mode is running. In a 'kahoot' run correct answers only score individual points
-- (no team_scores per answer); when it finishes the app awards ONE team point to the team with
-- the most high scorers (award_key 'kahoot:<run_id>:team:<team_id>').
-- Safe to run on its own and to run more than once.
-- =====================================================================================
alter table quiz_questions add column if not exists quiz_set text not null default 'sesh';
alter table games add column if not exists quiz_set text;
alter table quiz_state add column if not exists quiz_set text not null default 'sesh';

-- Sesh Quiz is the 'sesh' set (party games keep quiz_set null).
update games set quiz_set = 'sesh' where title = 'Sesh Quiz' and quiz_set is null;

-- The Kahoot game goes right after Sesh Quiz in the running order. Only the first run adds it
-- and moves the games below it down one place.
do $$
declare p int;
begin
  if not exists (select 1 from games where title in ('Kahoot', 'Kahoot Sesh')) then
    select position into p from games where title = 'Sesh Quiz' limit 1;
    if p is null then
      select coalesce(max(position), -1) into p from games;
    else
      update games set position = position + 1 where position > p;
    end if;
    insert into games (position, title, description, kind, quiz_set)
    values (p + 1, 'Kahoot', 'General knowledge — every player for themselves', 'quiz', 'kahoot')
    on conflict (title) do nothing;
  end if;
end $$;

-- KAHOOT QUESTIONS
-- 20 general-knowledge questions, easy (1-6) → medium (7-13) → hard (14-20). Inserted only while the
-- Kahoot set has no questions, so running this again never duplicates them. Mirrors
-- KAHOOT_SEED_QUESTIONS in src/quizLogic.js (used by the offline demo).
insert into quiz_questions (quiz_set, position, prompt, options, correct_index, time_limit_s)
select 'kahoot', v.position, v.prompt, v.options, v.correct_index, v.time_limit_s
from (values
      (0, 'What is the capital city of Australia?', array['Sydney', 'Melbourne', 'Canberra', 'Perth'], 2, 15)
    , (1, 'Which planet is known as the Red Planet?', array['Mars', 'Venus', 'Jupiter', 'Saturn'], 0, 15)
    , (2, 'What is the official language of Brazil?', array['Spanish', 'French', 'Italian', 'Portuguese'], 3, 15)
    , (3, 'Which fruit is the main ingredient in guacamole?', array['Lime', 'Avocado', 'Mango', 'Papaya'], 1, 15)
    , (4, 'How many keys does a standard piano have?', array['76', '80', '88', '92'], 2, 15)
    , (5, 'Who played Jack Dawson in the 1997 film Titanic?', array['Leonardo DiCaprio', 'Brad Pitt', 'Tom Cruise', 'Matt Damon'], 0, 15)
    , (6, 'What is the chemical symbol for iron?', array['Ir', 'In', 'Ni', 'Fe'], 3, 20)
    , (7, 'In which year was the Treaty of Versailles signed?', array['1914', '1919', '1923', '1945'], 1, 20)
    , (8, 'In golf, what is a score of one stroke under par on a hole called?', array['Eagle', 'Bogey', 'Birdie', 'Albatross'], 2, 20)
    , (9, 'Which author wrote the novel Pride and Prejudice?', array['Jane Austen', 'Charlotte Brontë', 'George Eliot', 'Mary Shelley'], 0, 20)
    , (10, 'Who wrote the Beatles song Here Comes the Sun?', array['John Lennon', 'Paul McCartney', 'Ringo Starr', 'George Harrison'], 3, 20)
    , (11, 'Which vitamin does the body make when bare skin is exposed to sunlight?', array['Vitamin C', 'Vitamin D', 'Vitamin A', 'Vitamin K'], 1, 20)
    , (12, 'What is the capital city of Mongolia?', array['Ulaanbaatar', 'Astana', 'Bishkek', 'Tashkent'], 0, 20)
    , (13, 'Which chemical element has atomic number 79?', array['Silver', 'Platinum', 'Gold', 'Mercury'], 2, 25)
    , (14, 'In which year was the Battle of Hastings fought?', array['1055', '1066', '1087', '1215'], 1, 25)
    , (15, 'Which composer wrote the ballet The Rite of Spring, premiered in Paris in 1913?', array['Sergei Rachmaninoff', 'Maurice Ravel', 'Claude Debussy', 'Igor Stravinsky'], 3, 25)
    , (16, 'Who directed the 1968 science fiction film 2001: A Space Odyssey?', array['Stanley Kubrick', 'Ridley Scott', 'Steven Spielberg', 'Andrei Tarkovsky'], 0, 25)
    , (17, 'Which is the only letter of the alphabet that does not appear in any US state name?', array['Q', 'Z', 'X', 'J'], 0, 25)
    , (18, 'What is the capital city of Burkina Faso?', array['Bamako', 'Ouagadougou', 'Niamey', 'Lomé'], 1, 25)
    , (19, 'Which country hosted and won the first FIFA World Cup, in 1930?', array['Brazil', 'Italy', 'Argentina', 'Uruguay'], 3, 25)
) as v(position, prompt, options, correct_index, time_limit_s)
where not exists (select 1 from quiz_questions where quiz_set = 'kahoot');

-- =====================================================================================
-- PART 13: ONE QUIZ (KAHOOT SESH), THE NEW GAMES LIST, AUTO-ADVANCE
-- Running this on a fresh database (after PART 12) gives the state the app expects. It is safe to
-- run on its own and to run more than once.
-- 1) ONE QUIZ. The two quizzes become one game called "Kahoot Sesh" (every player for themselves,
--    individual points per answer, auto-advance, 1 team point at the end for the team with the most
--    high scorers). Every question is now in the 'kahoot' set: the old Christmas ('sesh') questions
--    move to the end of it, after the 20 general-knowledge ones (positions 20-34). The quiz_set
--    columns stay (their default is now 'kahoot'), but there is only one set.
-- 2) GAMES. The catalogue becomes exactly the owner's list, in this order:
--      1 Head, Shoulders, Knees, Toes, Cup   2 Beer Pong   3 Kahoot Sesh   4 Balloon Cup Blow-Off
--      5 Cup Tic-Tac-Toe   6 Uno   7 Don't Touch the Colour   8 Musical Cups
--    The "Kahoot" row (and its id) is kept and renamed "Kahoot Sesh". The old games (Beer Pong &
--    Cup Flip, The SeshMas Grand Finale, Blind Christmas Drink Tasting, Sesh Quiz, Dance-Off &
--    Musical Chairs) are DELETED; finished rounds keep their game_title text. The names and the
--    running order are only set the first time (while "Kahoot Sesh" does not exist yet), so running
--    this again never undoes what the admins changed since.
-- 3) quiz_state.auto_advance (default on) lets an admin pause/resume the automatic reveal and next
--    question. The app treats a missing column as "on", so it keeps working before this part has
--    been run (only the pause switch needs it).
-- =====================================================================================
alter table quiz_state add column if not exists auto_advance boolean not null default true;

-- ONE SET: everything is 'kahoot' from now on
alter table quiz_questions alter column quiz_set set default 'kahoot';
alter table quiz_state alter column quiz_set set default 'kahoot';
update quiz_state set quiz_set = 'kahoot' where quiz_set <> 'kahoot';

-- the former Sesh Quiz (Christmas) questions go after the general-knowledge ones, in their old order
do $$
declare start_pos int;
begin
  if exists (select 1 from quiz_questions where quiz_set <> 'kahoot') then
    select coalesce(max(position) + 1, 0) into start_pos from quiz_questions where quiz_set = 'kahoot';
    update quiz_questions q
    set quiz_set = 'kahoot', position = start_pos + r.n
    from (
      select id, row_number() over (order by position, created_at, id) - 1 as n
      from quiz_questions
      where quiz_set <> 'kahoot'
    ) r
    where q.id = r.id;
  end if;
end $$;

do $$
declare fresh boolean;
begin
  fresh := not exists (select 1 from games where title = 'Kahoot Sesh');

  -- the one quiz game: the old Kahoot row renamed (or created if it is somehow missing)
  if fresh then
    if exists (select 1 from games where title = 'Kahoot') then
      update games
      set title = 'Kahoot Sesh',
          description = 'Trivia on every phone: every player for themselves',
          kind = 'quiz', quiz_set = 'kahoot', active = true
      where title = 'Kahoot';
    else
      insert into games (position, title, description, kind, quiz_set, active)
      values (2, 'Kahoot Sesh', 'Trivia on every phone: every player for themselves', 'quiz', 'kahoot', true);
    end if;
  end if;

  -- the seven party games (never overwrites a game that is already there)
  insert into games (position, title, description, kind, active) values
    (0, 'Head, Shoulders, Knees, Toes, Cup', 'Sing, touch, then grab the cup before anyone else.', 'party', true),
    (1, 'Beer Pong', 'Sink the ball in their cups before they sink yours.', 'party', true),
    (3, 'Balloon Cup Blow-Off', 'Let the balloon fly and knock that cup off the table!', 'party', true),
    (4, 'Cup Tic-Tac-Toe', 'Three cups in a row wins. Outsmart the other team.', 'party', true),
    (5, 'Uno', 'Match the card, dodge the Draw 4 and shout UNO!', 'party', true),
    (6, 'Don''t Touch the Colour', 'One colour is banned. Touch it and you''re out.', 'party', true),
    (7, 'Musical Cups', 'Dance till the music stops, then grab a cup fast!', 'party', true)
  on conflict (title) do nothing;

  -- the old games and the Sesh Quiz game row are removed (rounds and game_state fall back to
  -- game_id = null); a stray extra "Kahoot" row would be a duplicate of Kahoot Sesh
  delete from games where title in (
    'Beer Pong & Cup Flip',
    'The SeshMas Grand Finale',
    'Blind Christmas Drink Tasting',
    'Blind Holiday Drink Tasting',
    'Sesh Quiz',
    'Dance-Off & Musical Chairs',
    'Kahoot'
  );

  -- running order, first run only
  if fresh then
    update games g set position = v.position, active = true
    from (values
      ('Head, Shoulders, Knees, Toes, Cup', 0),
      ('Beer Pong', 1),
      ('Kahoot Sesh', 2),
      ('Balloon Cup Blow-Off', 3),
      ('Cup Tic-Tac-Toe', 4),
      ('Uno', 5),
      ('Don''t Touch the Colour', 6),
      ('Musical Cups', 7)
    ) as v(title, position)
    where g.title = v.title;
  end if;
end $$;

-- =====================================================================================
-- PART 14: QUESTS, PARTY PHOTOS (STORAGE), TV GALLERY, AWARDS SHOW
-- Safe to run on its own (after PART 13) and to run more than once. Nothing here changes or
-- deletes existing data. The app keeps working before this part has been run: quests, the
-- gallery and the awards show simply stay hidden, and selfies fall back to the old storage.
-- 1) STORAGE. A public bucket "party-media" for selfies (selfies/<player id>.jpg) and quest
--    photos (quests/<assignment id>/<file>.jpg). Draft policies: anyone with the anon key can
--    read and write that bucket (and only that bucket).
-- 2) QUESTS. quests = the catalogue (admins switch quests on and off). quest_settings = one
--    row: the phase switch (off / free time / game time) and the scheduler's limits.
--    quest_assignments = one row per quest offered to a guest (the pop-up on their phone);
--    personal quest points live here, never in `scores` (which stays Kahoot-only).
--    quest_photos = the stored photos. quest_presence = "this phone has the app open"
--    heartbeats. quest_driver = one row: which screen runs the scheduler (lease) and when the
--    quest timers stood still. Game-time quests add team points to team_scores with
--    award_key 'quest:<assignment id>'.
-- 3) TV GALLERY. game_state.tv_view gains the value 'gallery'.
-- 4) AWARDS SHOW. award_state = one row (open or not, which slide the TV shows).
--    award_votes = one row per guest per question (a guest can change it while voting is open).
-- =====================================================================================

-- ---- 1) storage bucket + policies ----
insert into storage.buckets (id, name, public) values ('party-media', 'party-media', true)
on conflict do nothing;
update storage.buckets set public = true where id = 'party-media' and public is not true;

do $$ begin
  create policy "party-media anon select" on storage.objects for select to anon using (bucket_id = 'party-media');
exception when duplicate_object then null; end $$;
do $$ begin
  create policy "party-media anon insert" on storage.objects for insert to anon with check (bucket_id = 'party-media');
exception when duplicate_object then null; end $$;
do $$ begin
  create policy "party-media anon update" on storage.objects for update to anon using (bucket_id = 'party-media') with check (bucket_id = 'party-media');
exception when duplicate_object then null; end $$;
do $$ begin
  create policy "party-media anon delete" on storage.objects for delete to anon using (bucket_id = 'party-media');
exception when duplicate_object then null; end $$;

-- ---- 2) quests ----
-- The catalogue. {name} in a title = the target guest.
create table if not exists quests (
  id uuid primary key default gen_random_uuid(),
  code int not null,                              -- the owner's quest number (1-13 free time, 16-21 game time)
  phase text not null check (phase in ('free','game')),
  kind text not null check (kind in ('photo','video','done','shot','pick')),
  title text not null,
  title_lemon text,                               -- wording for guests who don't drink (lemon shot)
  label text not null default '',                 -- short name used in photo captions
  instructions text not null default '',
  needs_target boolean not null default false,    -- the title has a {name}
  duo boolean not null default false,             -- the target gets the pop-up too
  points int not null default 5,                  -- personal quest points for the guest
  partner_points int not null default 0,          -- personal quest points for the duo partner
  team_points int not null default 0,             -- game time: team points on completion
  team_points_per_photo int not null default 0,   -- game time: team points per stored photo
  max_photos int not null default 1,
  time_limit_s int,                               -- seconds to finish after accepting (null = quest_settings.complete_window_s)
  active boolean not null default true,
  position int not null default 0,
  created_at timestamptz default now()
);
create unique index if not exists quests_code_key on quests (code);

-- One shared row: the phase switch and the scheduler's limits.
create table if not exists quest_settings (
  id int primary key default 1 check (id = 1),
  phase text not null default 'off' check (phase in ('off','free','game')),
  started_at timestamptz,                         -- first time quests were switched on (server time)
  photo_budget int not null default 300,          -- photo quests stop around this many stored photos
  player_photo_cap int not null default 8,        -- soft cap of stored photos per guest
  max_offers_per_min int not null default 4,      -- pop-ups per minute, party-wide
  accept_window_s int not null default 300,       -- time to tap "Let's go"
  complete_window_s int not null default 600,     -- time to finish after accepting
  pace numeric not null default 1,                -- multiplies every interval (0.5 = twice as often)
  updated_at timestamptz default now()
);
insert into quest_settings (id) values (1) on conflict (id) do nothing;

-- One row: which screen is running the scheduler, and when the quest timers stood still.
create table if not exists quest_driver (
  id int primary key default 1 check (id = 1),
  lease_owner text,
  lease_until timestamptz,
  pauses jsonb not null default '[]'::jsonb,      -- [[start, end or null], ...]
  version int not null default 0,
  updated_at timestamptz default now()
);
insert into quest_driver (id) values (1) on conflict (id) do nothing;

-- One row per quest offered to a guest. The quest's wording and points are copied in when it is
-- offered, so a phone needs nothing but its own rows.
create table if not exists quest_assignments (
  id uuid primary key default gen_random_uuid(),
  quest_id uuid references quests(id) on delete set null,
  quest_code int,
  phase text not null default 'free' check (phase in ('free','game')),
  kind text not null check (kind in ('photo','video','done','shot','pick')),
  title text not null,
  title_lemon text,
  label text not null default '',
  instructions text not null default '',
  player_id uuid not null references players(id) on delete cascade,
  partner_id uuid references players(id) on delete set null,       -- the {name} guest
  partner_notified boolean not null default false,                 -- duo: the partner gets the pop-up too
  team_id uuid references teams(id) on delete set null,            -- the guest's team when offered (game time)
  status text not null default 'offered'
    check (status in ('offered','accepted','completed','skipped','expired','cancelled')),
  source text not null default 'auto' check (source in ('auto','manual')),
  seq int not null default 1,                                      -- nth quest for this guest
  offered_at timestamptz not null default now(),
  expires_at timestamptz not null,                                 -- end of the accept window (server time)
  accepted_at timestamptz,
  accepted_by uuid references players(id) on delete set null,
  deadline_at timestamptz,                                         -- finish by (set when accepted)
  resolved_at timestamptz,                                         -- when it was completed, skipped, expired or cancelled
  completed_by uuid references players(id) on delete set null,
  skipped_by uuid references players(id) on delete set null,
  picked_player_id uuid references players(id) on delete set null, -- "pick" quests
  points int not null default 0,                                   -- personal points for player_id once completed
  partner_points int not null default 0,                           -- personal points for partner_id once completed
  team_points int not null default 0,
  team_points_per_photo int not null default 0,
  max_photos int not null default 1,
  time_limit_s int,
  photo_count int not null default 0,
  created_at timestamptz default now()
);
create index if not exists quest_assignments_player_idx on quest_assignments (player_id);
create index if not exists quest_assignments_partner_idx on quest_assignments (partner_id);
create index if not exists quest_assignments_status_idx on quest_assignments (status);
-- only one quest on the go per guest
create unique index if not exists quest_assignments_one_active
  on quest_assignments (player_id) where status in ('offered','accepted');

create table if not exists quest_photos (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid references quest_assignments(id) on delete set null,
  quest_id uuid references quests(id) on delete set null,
  uploader_id uuid references players(id) on delete set null,
  player_id uuid references players(id) on delete set null,
  partner_id uuid references players(id) on delete set null,
  path text not null,                             -- object path in the party-media bucket
  url text not null,                              -- public URL
  thumb_path text,
  thumb_url text,                                 -- small copy for lists on phones
  caption text not null default '',               -- e.g. "Latif x Chris - Sneaky pic" (written by the app)
  width int,
  height int,
  hidden boolean not null default false,          -- admins can hide a photo from the TV
  created_at timestamptz default now()
);
create index if not exists quest_photos_created_idx on quest_photos (created_at);
create index if not exists quest_photos_assignment_idx on quest_photos (assignment_id);
create index if not exists quest_photos_player_idx on quest_photos (player_id);

-- "This phone has the app open": one row per guest, refreshed every few seconds while visible.
create table if not exists quest_presence (
  player_id uuid primary key references players(id) on delete cascade,
  last_seen timestamptz not null default now()
);

-- The catalogue. Never overwrites a quest that is already there, so switching quests off or
-- rewording them survives a re-run.
insert into quests
  (code, position, phase, kind, title, title_lemon, label, instructions,
   needs_target, duo, points, partner_points, team_points, team_points_per_photo, max_photos, time_limit_s)
values
  (1, 1, 'free', 'photo', 'Sneaky pic with {name} without them noticing', null, 'Sneaky pic',
   'Get {name} in a photo with you without them catching on. They only find out afterwards.',
   true, false, 10, 0, 0, 0, 1, null),
  (2, 2, 'free', 'photo', 'Selfie with {name}, both pulling faces', null, 'Funny faces',
   'Find {name} and take a selfie together, both pulling your best faces.',
   true, true, 15, 15, 0, 0, 1, null),
  (3, 3, 'free', 'photo', 'Group photo with 5 or more people', null, 'Group photo',
   'Round up at least five people and get everyone into one photo.',
   false, false, 10, 0, 0, 0, 1, null),
  (4, 4, 'free', 'photo', 'Photo with someone you''ve never met before tonight', null, 'New friend',
   'Find a guest you had never met before tonight and take a photo together.',
   false, false, 10, 0, 0, 0, 1, null),
  (5, 5, 'free', 'video', '10-second video of {name} telling you their best Christmas memory', null, 'Christmas memory',
   'Find {name} and film them telling their best Christmas memory. The video is not saved anywhere.',
   true, true, 15, 15, 0, 0, 1, null),
  (6, 6, 'free', 'video', 'Record {name} doing their best Santa laugh', null, 'Santa laugh',
   'Find {name} and film their best Santa laugh. The video is not saved anywhere.',
   true, true, 15, 15, 0, 0, 1, null),
  (7, 7, 'free', 'video', 'Take 2 shots and record yourself, or have someone record you',
   'Take 2 lemon shots and record yourself, or have someone record you', 'Double shot',
   'Get it on camera. The video is not saved anywhere.',
   false, false, 10, 0, 0, 0, 1, null),
  (8, 8, 'free', 'shot', 'IT''S YOUR TURN TO TAKE A SHOT!!!', 'TAKE A LEMON SHOT', 'Shot',
   'Head to the bar, take it, then tap Done.',
   false, false, 5, 0, 0, 0, 1, null),
  (9, 9, 'free', 'shot', 'Take a shot with the person next to you',
   'Take a lemon shot with the person next to you', 'Shot for two',
   'Turn to whoever is next to you and take one together.',
   false, false, 5, 0, 0, 0, 1, null),
  (10, 10, 'free', 'shot', 'Cheers with {name} and take a shot together',
   'Cheers with {name} and take a lemon shot together', 'Cheers',
   'Find {name}, say cheers and take one together.',
   true, true, 10, 10, 0, 0, 1, null),
  (11, 11, 'free', 'pick', 'Introduce yourself to someone new', null, 'New intro',
   'Say hi to someone you have not spoken to yet, then pick them from the list.',
   false, false, 5, 0, 0, 0, 1, null),
  (12, 12, 'free', 'done', 'Introduce 2 people who haven''t met but you know both', null, 'Matchmaker',
   'Bring together two of your friends who have not met yet.',
   false, false, 5, 0, 0, 0, 1, null),
  (13, 13, 'free', 'pick', 'Find someone with the same birth month as you', null, 'Birthday twin',
   'Ask around until you find one, then pick them from the list.',
   false, false, 5, 0, 0, 0, 1, null),
  (16, 16, 'game', 'photo', 'Photo with someone from another team', null, 'Rival photo',
   'Grab someone from a different team and take a photo together.',
   false, false, 10, 0, 5, 0, 1, null),
  (17, 17, 'game', 'done', 'Shout "HO HO HO" out loud', null, 'Ho ho ho',
   'Loud enough for the whole room to hear, then tap Done.',
   false, false, 5, 0, 5, 0, 1, null),
  (18, 18, 'game', 'photo', 'Sneaky pics of other teams within 1 minute', null, 'Team spy',
   'You have 1 minute from the moment you tap Let''s go. Every sneaky photo of another team scores, up to 5.',
   false, false, 10, 0, 0, 2, 5, 60),
  (19, 19, 'game', 'photo', 'Your whole team in one photo within 2 minutes', null, 'Team photo',
   'You have 2 minutes from the moment you tap Let''s go. Get your whole team into one photo.',
   false, false, 10, 0, 10, 0, 1, 120),
  (20, 20, 'game', 'video', '10-second video of your team doing a chant', null, 'Team chant',
   'Gather your team and film your chant. The video is not saved anywhere.',
   false, false, 10, 0, 10, 0, 1, null),
  (21, 21, 'game', 'video', 'Get someone from your same team to sing a Christmas song line with you', null, 'Christmas duet',
   'Find a teammate and film one line of a Christmas song together. The video is not saved anywhere.',
   false, false, 10, 0, 5, 0, 1, null)
on conflict (code) do nothing;

-- ---- 3) TV gallery ----
alter table game_state drop constraint if exists game_state_tv_view_check;
alter table game_state add constraint game_state_tv_view_check
  check (tv_view in ('auto','lobby','teams','quiz','gallery'));

-- ---- 4) awards show ----
create table if not exists award_state (
  id int primary key default 1 check (id = 1),
  status text not null default 'idle' check (status in ('idle','open','ended')),
  slide int not null default 0,                   -- which slide the TV shows
  step text not null default 'bars' check (step in ('bars','podium')),
  started_at timestamptz,
  ended_at timestamptz,
  version int not null default 0,                 -- admins compare-and-set on it
  updated_at timestamptz default now()
);
insert into award_state (id) values (1) on conflict (id) do nothing;

create table if not exists award_votes (
  id uuid primary key default gen_random_uuid(),
  vote_key text not null,                         -- '<voter id>:<question>': one vote per guest per question
  voter_id uuid not null references players(id) on delete cascade,
  question text not null,
  target_id uuid references players(id) on delete cascade,
  value int check (value is null or value between 1 and 10),
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  constraint award_votes_no_self_vote check (target_id is null or target_id <> voter_id)
);
create unique index if not exists award_votes_vote_key_key on award_votes (vote_key);
create index if not exists award_votes_question_idx on award_votes (question);

-- ---- draft policies + realtime ----
do $$
declare t text;
begin
  foreach t in array array['quests','quest_settings','quest_driver','quest_assignments','quest_photos','quest_presence','award_state','award_votes'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "draft anon select" on %I', t);
    execute format('drop policy if exists "draft anon insert" on %I', t);
    execute format('drop policy if exists "draft anon update" on %I', t);
    execute format('drop policy if exists "draft anon delete" on %I', t);
    execute format('create policy "draft anon select" on %I for select to anon using (true)', t);
    execute format('create policy "draft anon insert" on %I for insert to anon with check (true)', t);
    execute format('create policy "draft anon update" on %I for update to anon using (true) with check (true)', t);
    execute format('create policy "draft anon delete" on %I for delete to anon using (true)', t);
  end loop;
  -- Realtime for what phones and the TV watch. quest_presence and quest_driver are only polled
  -- by the scheduler, so a heartbeat never wakes every phone.
  foreach t in array array['quests','quest_settings','quest_assignments','quest_photos','award_state','award_votes'] loop
    begin
      execute format('alter publication supabase_realtime add table %I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- make the API see the new tables straight away
notify pgrst, 'reload schema';
