-- Seshmas schema. Paste this whole script into the Supabase SQL editor and run it.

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

-- Row Level Security.
-- DRAFT ONLY: these policies let anyone with the anon key read and write everything.
-- They will be tightened later (e.g. only admins can write scores / delete).
alter table teams enable row level security;
alter table players enable row level security;
alter table scores enable row level security;

create policy "draft anon select" on teams   for select to anon using (true);
create policy "draft anon insert" on teams   for insert to anon with check (true);
create policy "draft anon update" on teams   for update to anon using (true) with check (true);
create policy "draft anon delete" on teams   for delete to anon using (true);

create policy "draft anon select" on players for select to anon using (true);
create policy "draft anon insert" on players for insert to anon with check (true);
create policy "draft anon update" on players for update to anon using (true) with check (true);
create policy "draft anon delete" on players for delete to anon using (true);

create policy "draft anon select" on scores  for select to anon using (true);
create policy "draft anon insert" on scores  for insert to anon with check (true);
create policy "draft anon update" on scores  for update to anon using (true) with check (true);
create policy "draft anon delete" on scores  for delete to anon using (true);

-- Realtime: broadcast changes on all three tables.
alter publication supabase_realtime add table teams;
alter publication supabase_realtime add table players;
alter publication supabase_realtime add table scores;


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

-- The team's dedicated drinker; cleared automatically if that player is deleted.
alter table teams add column if not exists drinker_id uuid references players(id) on delete set null;

-- Short slogan shown on the team card.
alter table teams add column if not exists tagline text;

-- One row per team name, so the seed insert below can be re-run without making duplicates.
create unique index if not exists teams_name_key on teams (name);

-- The join screen saves a selfie in these two columns; without them joining fails on a real project.
alter table players add column if not exists photo text;
alter table players add column if not exists avatar_url text;

-- The 4 fixed teams (same names/colours/taglines as INITIAL_TEAMS in src/mockData.js).
-- Guests no longer pick a team: the host shuffles everyone into these rows.
insert into teams (name, color, tagline, max_members) values
  ('Team Hennessy', '#DDA83A', 'Bold, Smooth & Relentless', 6),
  ('Team Moët', '#F4DB8D', 'Champagne Taste & Golden Energy', 6),
  ('Team Bad Santas', '#E63946', 'Always on the Naughty List', 6),
  ('Team Mistletoe', '#2ED573', 'Silent Night, Deadly Strategy', 6)
on conflict (name) do nothing;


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

