-- What was used in the last 120 days (and which days are already written).
-- Save the result as JSON and pass it to: npm run games:check -- draft.json --recent <file>
select play_date,
  (select jsonb_agg(w.value ->> 'answer') from jsonb_each(puzzles -> 'shem') w) as words,
  (select jsonb_agg(g -> 'title') from jsonb_array_elements(puzzles -> 'degalim' -> 'groups') g) as groups,
  (select jsonb_agg(p -> 'q') from jsonb_array_elements(puzzles -> 'tehom' -> 'prompts') p) as prompts,
  (select jsonb_agg(p -> 'ref') from jsonb_array_elements(puzzles -> 'sefer' -> 'pesukim') p) as pesukim
from public.daily_games
where play_date > (now() at time zone 'Asia/Jerusalem')::date - 120
order by play_date;
