-- =====================================================================================
-- PART 13: NEW GAMES LIST + KAHOOT AUTO-ADVANCE
-- 1) The game catalogue becomes exactly the owner's list, in this order:
--      1 Head, Shoulders, Knees, Toes, Cup   2 Beer Pong   3 Kahoot   4 Balloon Cup Blow-Off
--      5 Cup Tic-Tac-Toe   6 Uno   7 Don't Touch the Colour   8 Musical Cups
--    The older games (Beer Pong & Cup Flip, The SeshMas Grand Finale, Blind Christmas Drink
--    Tasting, Sesh Quiz, Dance-Off & Musical Chairs) are switched off (active = false), never
--    deleted, because rounds and history point at them. Admins can switch any game back on from
--    Admin > Games > Game list > Edit. The Kahoot row (and its id) is kept, only moved.
--    The block runs ONCE (it is skipped when the first new game already exists), so running this
--    file again never undoes what the admins have changed since. The Sesh Quiz questions are untouched.
-- 2) Kahoot auto-advance: quiz_state.auto_advance (default on) lets an admin pause/resume the
--    automatic reveal and next question. The app treats a missing column as "on", so the app keeps
--    working before this part has been run (only the pause switch needs it).
-- Safe to run on its own and to run more than once.
-- =====================================================================================
alter table quiz_state add column if not exists auto_advance boolean not null default true;

do $$
begin
  if not exists (select 1 from games where title = 'Head, Shoulders, Knees, Toes, Cup') then
    insert into games (position, title, description, kind, active) values
      (0, 'Head, Shoulders, Knees, Toes, Cup', 'Sing, touch, then grab the cup before anyone else.', 'party', true),
      (1, 'Beer Pong', 'Sink the ball in their cups before they sink yours.', 'party', true),
      (3, 'Balloon Cup Blow-Off', 'Let the balloon fly and knock that cup off the table!', 'party', true),
      (4, 'Cup Tic-Tac-Toe', 'Three cups in a row wins. Outsmart the other team.', 'party', true),
      (5, 'Uno', 'Match the card, dodge the Draw 4 and shout UNO!', 'party', true),
      (6, 'Don''t Touch the Colour', 'One colour is banned. Touch it and you''re out.', 'party', true),
      (7, 'Musical Cups', 'Dance till the music stops, then grab a cup fast!', 'party', true)
    on conflict (title) do nothing;

    -- running order (Kahoot keeps its row and id, it only moves to place 3)
    update games g set position = v.position, active = true
    from (values
      ('Head, Shoulders, Knees, Toes, Cup', 0),
      ('Beer Pong', 1),
      ('Kahoot', 2),
      ('Balloon Cup Blow-Off', 3),
      ('Cup Tic-Tac-Toe', 4),
      ('Uno', 5),
      ('Don''t Touch the Colour', 6),
      ('Musical Cups', 7)
    ) as v(title, position)
    where g.title = v.title;

    -- the old games are hidden from guests, admins and the TV, but kept for the history
    update games g set active = false, position = v.position
    from (values
      ('Beer Pong & Cup Flip', 100),
      ('The SeshMas Grand Finale', 101),
      ('Blind Christmas Drink Tasting', 102),
      ('Blind Holiday Drink Tasting', 102),
      ('Sesh Quiz', 103),
      ('Dance-Off & Musical Chairs', 104)
    ) as v(title, position)
    where g.title = v.title;
  end if;
end $$;
