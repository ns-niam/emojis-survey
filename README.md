# Emoji communication survey

A web application for an academic experiment on emoji use in sarcastic messages.
Participants complete 15 short texts by inserting emojis and marking each emoji's intended
meaning (positive or negative). Answers are stored in a Supabase (PostgreSQL) database.
Researchers use a separate, password-protected dashboard to view, filter and export the data
and to import the ChatGPT runs.

- **Participant survey** (language configured in `src/config/survey.config.ts`): `/`, 18 screens (demographics, instructions, 15 questions, completion)
- **Researcher dashboard** (English): `/researcher/`, a separate page that the survey never links to

Stack: React 19 + TypeScript + Vite, plain CSS, Supabase (Postgres, Row Level Security, Auth).

---

## 1. Project layout

```
src/config/questions.ts      ← the 15 texts (edit here)
src/config/emojis.ts         ← the 20 emojis (edit here)
src/config/survey.config.ts  ← survey version, placeholder flag, randomisation, age range
src/survey/                  ← participant app (state, question screen, drag and drop)
src/researcher/              ← dashboard, CSV/JSON export, AI import
supabase/migrations/…sql     ← database schema, validation functions, security rules
supabase/seed.sql            ← GENERATED from src/config by `npm run gen:sql`
scripts/gen-sql.ts           ← generator for seed.sql
tests/unit, tests/e2e        ← Vitest unit tests and Playwright end-to-end tests
```

---

## 2. Deploying (about 20 minutes, free tiers are enough)

### 2.1 Create the database (Supabase)

1. Create an account and a new project at <https://supabase.com>. Pick a region close to your participants and save the database password.
2. From the repository root, sign in to the Supabase CLI and link the project:
   ```bash
   npx supabase login
   npx supabase link --project-ref <project-ref>
   ```
3. Generate the current survey seed, then apply the migration and seed to the linked project:
   ```bash
   npm run gen:sql
   npx supabase db push --remote --include-seed
   ```
   This creates the schema and registers the current questions/emojis. Do not first run the migration manually in the SQL Editor; that bypasses migration history. If this project already has the schema, inspect `npx supabase migration list --remote` before applying anything.
4. **Authentication → Sign In / Providers**: turn off **Allow new users to sign up**. This means only accounts you create can sign in.
5. **Authentication → Users → Add user → Create new user**: enter an email and a strong password for each researcher.
   Tick "Auto confirm user".
6. Allow those users to read the data. In the SQL Editor, run:
   ```sql
   insert into public.researchers (user_id, note)
   select id, 'Nuray' from auth.users where email = 'researcher@example.com';
   ```
7. **Project Settings → API** (or **API Keys**): copy the **Project URL** and the **anon / publishable** key.
   Never put the `service_role` / secret key in the app.

### 2.2 Publish the website (gives you the public survey URL)

Push the repository to GitHub, then go to <https://vercel.com>, choose **Add New → Project**, and import `ns-niam/emojis-survey`.
Keep the Root Directory as `./` and use the Vite framework preset. The checked-in `vercel.json` sets `npm ci`, `npm run build`, and `dist` as the output directory.
Under **Environment Variables**, add these values for **Production**, **Preview**, and **Development**:

| Name | Value |
|---|---|
| `VITE_SUPABASE_URL` | your Project URL |
| `VITE_SUPABASE_ANON_KEY` | your anon / publishable key |

`VITE_SUPABASE_URL` must be the full URL, such as `https://<project-ref>.supabase.co`—not just the project ref or an API key.

Click **Deploy**. Future pushes to `main` deploy to production; pull requests create preview deployments. GitHub Actions runs typecheck/build and unit tests. The survey needs the two Vercel environment variables above at build time; without them it intentionally shows a backend configuration error.

- **Share with participants:** `https://<your-site>/`
- **Researcher dashboard:** `https://<your-site>/researcher/` (do not share)

Never add Supabase keys to GitHub or commit a `.env` file. The website only uses the anon/publishable key; never expose the `service_role` key.

After the first deploy, add the Vercel production domain to **Supabase → Authentication → URL Configuration → Site URL**. Add the production URL and Vercel preview URL pattern to **Redirect URLs** if you later enable email-based auth flows.

Each time you change environment variables, redeploy the Vercel project so the build picks them up.

### 2.3 Before launch

- Replace the placeholder content (section 3) and set `CONTENT_IS_PLACEHOLDER = false`.
- Do a pilot run yourself on a phone and a laptop. Then delete the pilot rows in **Dashboard → Participants → Delete**.
- On the free plan, Supabase may pause a project after a period of inactivity. Open the Supabase dashboard
  shortly before you share the link, and keep an eye on it during data collection.

---

## 3. Replacing the 15 questions and the 20 emojis

1. Edit `src/config/questions.ts`. Each question is written as:
   ```ts
   { id: 'Q01', segments: ['Опять дедлайн перенесли на завтра, обожаю ', ''], slotCount: 1 },
   { id: 'Q02', segments: ['Текст до первого слота ', ' текст между слотами ', ' текст после'], slotCount: 2 },
   ```
   A slot is drawn between each pair of segments, so `segments.length` must equal `slotCount + 1`.
   Use `''` when the slot is at the very start or end. Spaces are kept exactly as you type them.
   Paste the researchers' texts unchanged.
2. Edit `src/config/emojis.ts`. You need exactly 20 different emojis. Paste each one exactly as it should be stored.
   Sequences such as ❤️ (with U+FE0F) and 🤦‍♀️ (ZWJ) are stored code point for code point.
3. In `src/config/survey.config.ts`:
   - Change `SURVEY_VERSION`, for example to `'v1'`. **Every content change needs a new version** if any data
     has already been collected. The database refuses to change a version that already has data.
   - Set `CONTENT_IS_PLACEHOLDER = false`. This removes the "test version" notice.
4. Run `npm run gen:sql`. It checks the config (15 questions, 20 unique emojis, correct segment counts) and writes `supabase/seed.sql`.
5. Run `supabase/seed.sql` in the Supabase SQL Editor.
6. Redeploy the site.

Optional settings in `survey.config.ts`: `RANDOMIZE_QUESTION_ORDER` and `RANDOMIZE_EMOJI_ORDER` are off by default
for consistency. The order each participant actually saw is recorded either way. `AGE_MIN` and `AGE_MAX` default to 18–99.

---

## 4. How data is collected

- Each browser session gets a random anonymous UUID. No names, emails or IP addresses are stored.
- When a participant gives consent and presses «Продолжить», a session row is created with status `in_progress`.
  This is how incomplete participations appear in the dashboard.
- Answers are kept in the browser while the participant works. A refresh or an accidental reload does not lose them.
  The local copy is only a backup. The survey counts as completed only once the database confirms the save.
- «Завершить опрос» sends all 15 answers in one call (`submit_survey`). The database validates everything again:
  15 known questions, each answered once, the right slot count, emojis from the configured set, no emoji used twice in one question,
  `positive`/`negative` only, consent, age and gender. Then it saves everything in one transaction and marks the participant
  `completed`. Repeated clicks or retries for the same participant return `already_saved` and never create duplicates.
- If saving fails, the participant sees an error and a «Повторить отправку» button. Their answers stay on screen and in the browser.
- The completion screen is shown only after the database confirms the save.
- Time spent per question counts only while the tab is visible, and adds up across return visits to the same question.

### Security model

| Who | Can do |
|---|---|
| Participants (anon key) | Call `start_session` and `submit_survey` only. They have no read access to any table. |
| Signed-in user not in `researchers` | Nothing (reads return no rows, imports are refused) |
| Researcher | Read all data, import AI runs, delete participants |
| SQL Editor / service role | Register survey content (`register_survey_version`) |

The anon key in the website is designed to be public. Row Level Security and function permissions protect the data.

---

## 5. Researcher dashboard

- Shows counts of completed human surveys, completed AI runs and incomplete sessions.
- **Responses** tab: filter by participant ID or AI run ID, question, source (human/AI), gender and age range. Exports respect these filters,
  so choose Source = Human only or AI only to export the groups separately, or leave both for a combined file.
  - **CSV: one row per question**: `emoji_1`, `emotion_1`, `emoji_2`, `emotion_2` and more
  - **CSV: one row per emoji slot**: `slot_number`, `emoji`, `emotion` (convenient for H1/H2 analyses)
  - **JSON**: participants with nested responses
  - CSV files are UTF-8 with BOM and use CRLF line endings. If Excel shows everything in one column (common with Russian
    regional settings), choose the **Semicolon** separator before exporting.
  - Each emoji also has a `*_codepoints` column (e.g. `U+2764 U+FE0F`) so you can check the exact Unicode sequence.
- **Participants** tab: all participants, including AI metadata, with a delete button for pilot or test rows.
- **Incomplete** tab: sessions that were started but never finished. These are never included in the response exports.

### Export columns

Participant columns: `participant_id, source (human|ai), survey_version, status, gender (female|male|other|prefer_not_to_say), age, consent,
started_at, completed_at, ai_run_id, ai_model_name, ai_model_version, ai_generation_date, ai_prompt_version`

Question columns: `question_id, question_text` (template with `[1]`/`[2]` for slots), `presentation_order` (1–15),
`slot_count, emoji_*, emotion_* (positive|negative), completed_text` (the sentence with emojis inserted),
`emoji_presentation_order` (the 20 emojis in the order shown, separated by spaces), `time_spent_seconds` (empty for AI).

---

## 6. Importing the ChatGPT runs

Dashboard → **Import AI responses**. Download the JSON or CSV template, fill in one run per ChatGPT conversation, and upload it.
The file is checked in the browser, and you see a preview before importing. The database validates it again, and the
import is all or nothing.

JSON:
```json
{
  "survey_version": "v1",
  "runs": [
    {
      "ai_run_id": "run01",
      "model_name": "ChatGPT",
      "model_version": "the exact model shown in ChatGPT",
      "generation_date": "2026-12-22",
      "prompt_version": "P1",
      "answers": [
        { "question_id": "Q01", "emoji_1": "😂", "emotion_1": "negative" },
        { "question_id": "Q02", "emoji_1": "🙃", "emotion_1": "positive", "emoji_2": "💀", "emotion_2": "negative" }
      ]
    }
  ]
}
```

CSV (one row per run per question, comma or semicolon separated):
```
ai_run_id,model_name,model_version,generation_date,prompt_version,question_id,emoji_1,emotion_1,emoji_2,emotion_2
run01,ChatGPT,<version>,2026-12-22,P1,Q01,😂,negative,,
```

Rules: every run must answer all 15 questions, use only the 20 configured emojis, use no emoji twice within a question,
and use `positive`/`negative` (`позитивный`/`негативный` are also accepted and converted). If an emoji differs from the configured one
only by the invisible U+FE0F variation selector (common when copying from chat interfaces), it is mapped to the configured emoji
and reported as a warning. A run ID can be imported only once per survey version. Nothing is ever generated automatically.

---

## 7. Local development and tests

```bash
npm install
cp .env.example .env.local        # fill in your Supabase URL and anon key
npm run dev                       # http://localhost:5173 and http://localhost:5173/researcher/
```

You can also use a fully local backend (requires Docker): `npx supabase start` (prints a local URL and anon key) and
`npx supabase db reset`, which applies the migration and `seed.sql`.

Tests:
```bash
npm test                                  # unit tests (config, slot logic, CSV, AI import parser)
npx supabase start                        # local backend for end-to-end tests
export SUPABASE_URL=http://127.0.0.1:54321 ANON_KEY=<anon key> SERVICE_ROLE_KEY=<service_role key>
npx playwright install chromium
npm run test:e2e                          # wipes the LOCAL participants table. Never point it at production.
```

The end-to-end suite covers the following:
- consent and demographics validation
- one- and two-slot questions
- mouse drag and drop, and touch drag on a mobile viewport
- tap-to-insert and tap-to-remove
- duplicate-emoji prevention, and the emotion resetting on removal
- the «Далее» button staying disabled until a question is complete
- back navigation restoring answers
- full submission with exact Unicode checks
- double-click and refresh not creating duplicates
- failed-submission recovery and retry
- incomplete sessions
- the layout on desktop and mobile
- backend validation of invalid payloads
- database permissions for anonymous users, signed-in non-researchers and researchers
- dashboard login, AI import, filters, and the CSV (BOM) and JSON exports

---

## 8. Accessibility and interaction notes

- Emojis can be dragged with a mouse or by touch. You can always tap or click an emoji and then tap an empty slot instead.
  Keyboard users can Tab to an emoji, press Enter, then Tab to a slot and press Enter. Escape cancels a selection.
- Tap an emoji inside the sentence to remove it. It goes back to its place in the circle, and the emotion choice for that slot is cleared.
- An emoji already used in a question is greyed out in the circle until it is removed. Every new question starts with all 20 available.
- The emoji buttons have no tooltips, names or labels beyond the emoji character itself. Screen readers announce the character.
