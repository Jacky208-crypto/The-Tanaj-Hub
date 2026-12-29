# The Tanaj Hub

A free website for studying Tanach (Tanaj), in Hebrew, Spanish and English.
Live at **[thetanajhub.com](https://thetanajhub.com)**.

## Why I built it

I participated in the International Chidon HaTanach, the Bible Competition for Jewish Youth. In my studying journey, I was always looking for a partner or a place where I could study Tanach at its fullest — reading, practicing with questions, logging notes, and discovering new things. But I couldn’t find anything like that. So during and after my participation, I started working on the project, a home for Tanach study with all of the parts to discover the Tanach at its fullest, which is now the Tanaj Hub.

## What it does

- **Texts and commentary:** read every book of Torah, Nevi'im and Ketuvim chapter by chapter, with classical commentaries.
- **Search:** search across the Tanach in all three languages.
- **Practice questions, quizzes and tests:** by book and topic, with printable versions.
- **Notes and summaries:** study notes for each topic, plus your own notes on any verse. Share them by link or email, or publish them (after review) for everyone.
- **Biblical map:** places linked to the verses that mention them.
- **Tanaj Games:** four daily games (Shem HaYom, Degalim, Tehom, Guess the Sefer). A scheduled Claude agent writes the puzzles, following [`scripts/games/GUIDE.md`](scripts/games/GUIDE.md).
- **Midrash highlights:** shown on the verses that have an interesting midrash.
- **Tools for teachers:** classes with join codes, assignments with due dates, results per student, live quiz games, and printable worksheets.
- **Accounts:** sign up to save progress and notes; accounts can be deleted at any time.

## Built with

- **Front end:** React 19, Vite, React Router, Leaflet (map), TipTap (notes editor)
- **Back end and database:** Supabase (Postgres, authentication, row-level security)
- **Text source:** [Sefaria API](https://developers.sefaria.org/)
- **Translations:** DeepL, through a Vercel serverless function, with a custom fix list for Spanish (`src/lib/spanishText.js`)
- **Hosting:** Vercel
- **Sign-up protection:** Cloudflare Turnstile (optional)

## Running it locally

You need Node.js 22 or newer and a Supabase project.

1. Install the dependencies:
   ```
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in your own Supabase URL and publishable key.
3. Set up the database by running the SQL files in `supabase/` in the order described in [`supabase/README.md`](supabase/README.md), then load the content with `npm run import:content`.
4. Start the site:
   ```
   npm run dev
   ```
   It opens at http://localhost:3000.

Other commands: `npm run build` (production build), `npm run lint` (code checks).

Never put secret keys in a variable that starts with `VITE_`, because those are published with the site. The secret and DeepL keys in `.env.example` are for server-side scripts and the Vercel function only.

## Project layout

| Folder           | What is in it                                                          |
| ---------------- | ---------------------------------------------------------------------- |
| `src/pages`      | One file per page of the site                                          |
| `src/components` | Shared interface pieces                                                |
| `src/lib`        | Logic: search, Sefaria access, caching, live games, translations       |
| `src/i18n`       | Interface text in English, Spanish and Hebrew                          |
| `src/data`       | Book list, parashot, places, question types                            |
| `api`            | Vercel serverless functions (commentary translation, account deletion) |
| `scripts`        | Content import, export and validation tools                            |
| `supabase`       | Database setup SQL and the site content as JSON                        |

## Suggest a question or report a problem

Visitors can suggest quiz questions from the site (`/suggest`). For bugs or ideas, open an issue on GitHub.

## AI use

Parts of this code were written with the help of an AI coding assistant (Claude Code), nothing was pushed or commited without careful human revision first.

## License

The **source code** is released under the [MIT License](LICENSE).

The MIT License does **not** cover:

- **Site content** in `supabase/content/` (quiz questions, notes, midrash highlights, place data), which is my own work and all rights are reserved unless I say otherwise.
- **The name "The Tanaj Hub" and its logo** in `public/brand/`.
- **Texts and commentaries from Sefaria**, which stay under the licenses Sefaria lists for each text.
