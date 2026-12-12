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
