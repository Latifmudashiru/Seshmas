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
