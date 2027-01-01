# Writing the daily puzzles of Tanaj Games

You write the four games people play each day at thetanajhub.com/games. The
players are chidon (Tanach contest) students and teachers: they know the text
well, they notice mistakes, and they come back only if the puzzles are good.
**Not too easy, but never impossible for a chidoner.** A wrong fact is worse
than a dull puzzle.

`example.json` has three finished days. Read it before you write anything: it
shows the exact shape and the level to aim for.

## Every night

1. `npm ci` if `node_modules` is missing.
2. Run `scripts/games/recent.sql` on the database (Supabase connector, project
   `zmqquudpqdqrptowbkga`) and save the rows, as a JSON array, to
   `/tmp/recent.json`. Read them: they are what you may not repeat.
3. Work out today's date in Israel (`TZ=Asia/Jerusalem date +%F`). Write every
   missing day from today to **three days from now**. Usually that is one day.
   If today itself is missing, write and save it first.
4. Draft to `/tmp/draft.json`: `{ "2027-01-02": { "shem": …, "degalim": …, "tehom": …, "sefer": … } }`.
5. `npm run games:check -- /tmp/draft.json --recent /tmp/recent.json --sql /tmp/save.sql`.
   Fix every `ERROR`. Look up every `look` and fix it unless you're sure.
6. Do the review below. If you change anything, check again.
7. Run `/tmp/save.sql` with the connector. It never replaces a day that is
   already there.
8. Confirm: `select play_date from daily_games where play_date >= (now() at time zone 'Asia/Jerusalem')::date order by 1;`
   must show today and the next three days. Finish with one line per day you
   wrote. If something failed, say exactly what.

Only read from and insert into `daily_games`. Don't change, delete or read
anything else in the database, and don't commit or push to the repository.

## Text and references

- Every string players see is `"English | Español | עברית"`. In Tehom
  answers more spellings may follow: `"Chizkiyahu | Jizkiyahu | חזקיהו | Hezekiah | Ezequías"`.
- Names are transliterated from Hebrew (Moshe, Yehoshua, Shlomo), not Moses or
  Joshua. In Spanish, ח and כ are `j` (Najum, Mijá) and stress takes an accent.
- Hebrew names are spelled as in the Tanach, without nikud.
- A `ref` is `"<book id> <perek>:<pasuk>"`, like `"shmuelb 1:19"`. The ids are in
  `src/data/books.js`.
- **Check facts against the text**, not from memory. The whole Tanach is here:

  ```bash
  node -e 'const t=JSON.parse(require("zlib").gunzipSync(require("fs").readFileSync("scripts/games/tanach-he.json.gz")));console.log(t["shmuelb"][0][18])'
  ```

  (book, then perek − 1, then pasuk − 1).
- Only Tanach: no midrash, no Gemara, no history from outside the text. If
  mefarshim disagree about something, don't build a puzzle on it.

## Shem HaYom

One answer per language, each exactly five letters, and three different names.

- `english` and `spanish`: capitals, no accents (`AVNER`, `GOSEN`), the usual
  transliteration. `hebrew`: five letters as in the Tanach (`אלקנה`).
- `kind`: `person` or `place`. `he`: the name in Hebrew. `ref`: a pasuk that has
  that name. `about`: one line in that language, saying who or what it is.
- Aim for names a chidoner knows and others have heard: Avner, Naval, Shilo.
  Not Moshe every week, and not a name that appears once in a list. Avoid names
  with several common transliterations.

## Degalim

Four groups of four, in order from the easiest (yellow) to the hardest (purple).

- **Every item fits one group only.** This rule has no exceptions. For each of
  the 16 items, read the other three titles and ask "is this true of it, anywhere
  in the Tanach?" Remember other people and places with the same name. If the
  answer is yes, or "it depends", change the item or narrow the title. It isn't
  enough that the board has one solution: never write "Elah is a valley too, but
  the kings need it".
- **The trickiness comes from a group that doesn't exist.** Four items, best one
  from each group and never more than two from the same one, look like an obvious
  group that isn't on the board. Nadav, Achav, Shalum and Elah look like kings of
  Israel, but here they are a son of Aharon, a false navi, Chuldah's husband and
  an aluf of Edom, and no group is about kings. Decide this false group first and
  build the four real ones around it. A second, smaller one is welcome.
- Write it in `traps`: `[{ "title": "English | Español | עברית", "items": [four
  English names] }]`. Players don't see `traps`, so tell them in the `why` of one
  group. The false group must not be true of a real title: with this one, no
  real group may be about kings.
- Mix the kinds of groups: people, places, objects, sefarim, first words of
  sefarim, who said it, what happened there, wordplay on the Hebrew. At most one
  plain "sons of X" list.
- The purple group should need a thought, not just an obscure list.
- A title says exactly what is true of all four and of none of the other twelve.
  `why`: where each item is in the Tanach.

## Tehom

Seven prompts, each "Name a …", with a list of answers. The rarer the answer,
the more points: `10` everyone says it, `30`, `60`, `85` hardly anyone, `100` the
one nobody thinks of. `15` is not a step on that ladder, but a trap (see below).

- **The list must be complete.** A correct answer that isn't on it feels like a
  bug. Choose closed questions whose answers you can list in full from the text
  (kings of Yehudah, camps in the midbar, stones of the Choshen). If you can't
  be sure, choose another question.
- **Search the text for the list; never write it from memory.** Go through the
  whole Tanach for every word the question can hang on (for mountains: הר, הרי,
  הררי, גבעת, ראש) and read all the hits, Shir HaShirim, Iyov and Divrei HaYamim
  included. "Har HaMor" and "Givat HaLevonah" (Shir HaShirim 4:6) were missing
  once. If a list is told twice (David's warriors: Shmuel Bet 23 and Divrei
  HaYamim Alef 11-12), take both. When in doubt whether an answer counts, and a
  pasuk supports it, accept it at `85`.
- 7 to 45 answers, over at least three tiers. More is fine if the text has more.
- **Exactly one answer at `100`.** That is "Tehom", the one in a krillion: the
  single rarest answer of the question. Every other rare one goes at `85`.
- **`15` is "Too clever": it feels niche, but everyone says it.** The player thinks
  "nobody will come up with this one", and so did everybody else. Ploni Almoni in
  Megillat Rut, Uriyah among David's warriors, Ovadyah in Trei Asar, tachash for
  the Mishkan: a twist or a fun fact every chidoner knows. It is not the second
  most obvious answer (that is `10` or `30`) and not one that's a bit rare. One
  or two per question; if no answer is really like that, leave the tier out.
- Add every spelling people may type: Hebrew names in transliteration, the
  English and Spanish names, common variants, ktiv male (`דויד`) and second
  names (Uziyahu / Azaryah). Capitals, accents and small typos are forgiven,
  and so are a father's name or a title ("Setur ben Michael", "Og melech
  HaBashan"), Har / Givat / Midbar in front, and one ו or י more or less.
- Rank by how many players would *say* it, not by how rare it is in the text.
- Order: two easy to start, then harder. Vary the subject over the seven.
- `ref`: the perek or pasuk where most of the answers are.

## Guess the Sefer

Five pesukim from five different sefarim: `{ "ref", "quote", "means" }`. `quote` is
the part shown first, copied from the pasuk (nikud isn't needed). `means` is that
part in `"English | Español"`; the rest is filled in.

- **`means` translates exactly the quoted words**, nothing before or after them
  in the pasuk and nothing explained: עלה קרח is "Go up, baldhead", not "Go away".
  Translate from the Hebrew yourself, literally but naturally; don't paste a
  published translation. Names as everywhere else (Yaakov, not Jacob).

- Choose pesukim with a voice: a famous line that isn't the most famous, a
  striking image, a line of dialogue. A chidoner should think "I know this…".
- Not from lists of names, and not with a name that gives the sefer away.
- Three to nine words. The checker makes sure they appear nowhere else.
- Two easier, two medium, one hard. Take at least one each from Torah, Neviim
  and Ketuvim, and over a week cover many sefarim, Trei Asar included.
- The player also has to say the perek, so choose perakim with an identity.

## Review before saving

Play the day as if you had never seen it.

1. Solve Degalim from the 16 items alone. Then take the 16 one by one against the
   other three titles (48 questions): one yes means the puzzle has to change.
2. For each Tehom question, search the text again and look for a missing answer.
   Then type ten answers the way a player would (with the father's name, in
   English, in Spanish, in Hebrew, misspelled) and see that `matchAnswer` in
   `src/lib/games/text.js` finds each one.
3. Is each Shem HaYom name spelled the way players would type it?
4. Would you know at least three of the five pesukim? Is one a real challenge?
5. Read the Spanish and Hebrew on their own: correct and natural? Put each `means`
   next to its `quote`: is there a word in one that isn't in the other?
6. Compare with the last two weeks: same subjects, same kind of groups? Change it.
