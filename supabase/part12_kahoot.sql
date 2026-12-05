-- =====================================================================================
-- PART 12: KAHOOT (a second quiz game next to the Christmas "Sesh Quiz")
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
  if not exists (select 1 from games where title = 'Kahoot') then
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
-- Replace the placeholder row below with the 20 questions (one line each, keep the commas between
-- rows): (position, 'Question', array['A','B','C','D'], correct_index 0-3). Single quotes inside
-- text are doubled (''). The placeholder row has no question text, so it is skipped. Inserted
-- only while the Kahoot set has no questions, so running this file again never duplicates them.
-- Keep the same list in KAHOOT_SEED_QUESTIONS in src/quizLogic.js (used by the offline demo).
insert into quiz_questions (quiz_set, position, prompt, options, correct_index, time_limit_s)
select 'kahoot', v.position, v.prompt, v.options, v.correct_index, 20
from (values
    (0, null::text, array['', '', '', ''], 0)
    -- , (1, 'Second question?', array['Option A', 'Option B', 'Option C', 'Option D'], 2)
) as v(position, prompt, options, correct_index)
where v.prompt is not null
  and not exists (select 1 from quiz_questions where quiz_set = 'kahoot');
