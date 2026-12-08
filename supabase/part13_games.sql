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
