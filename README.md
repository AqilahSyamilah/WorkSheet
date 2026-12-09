# Worksheet

A private work log using Next.js App Router, TypeScript and Supabase. The reference prototype, `Worksheet-Project.html`, is preserved; `Worksheet-Project-v10.html` was found in Documents/ChatGPT/Aqilah Intern and Downloads and is byte-for-byte identical to the preserved workspace prototype (SHA-256 EC90BE955B461C4AD6734791D55D880F56B62C49CECFF77A168A2AF4C1E7B0A4). The app uses a warm cream, terracotta and moss palette with project tags and Home, Calendar, Worksheets and Settings navigation. The original prototype remains unchanged. No prototype data is imported.

## Local setup

Prioritise lets you click each pasted line or list item to cross it out; click again to undo. Next Step remains formatted notes without click-to-cross-out behavior. New items join the same continuous list. Use Manage items to edit or delete saved entries. Completion is saved compactly in the existing content field, so no additional database migration is required.

Only Prioritise displays item progress: completed/total, pending count, and a progress bar. Home shows pending priorities across worksheet dates with previews and links that open the relevant Prioritise card. The reminder disappears when no priorities remain pending; Next Step notes are excluded.

1. Install Node.js 22.16 or later. Run `npm ci`.
2. Create a Supabase project. In Authentication settings, **disable Allow new users to sign up** and anonymous sign-ins. Keep email/password enabled. Create your own confirmed email/password user from the Supabase dashboard. There is no sign-up form in this app.
3. For a new database, apply all SQL files in `supabase/migrations` in filename order through the SQL Editor. For an existing database, apply only pending migrations. CSV import requires migration 005; see Import logbook below. Alternatively, with the Supabase CLI installed: `supabase login`, `supabase link --project-ref YOUR_PROJECT_REF`, then `supabase db push`.
4. Copy the blank settings from `.env` to `.env.local` if `.env.local` does not already exist. Set your Supabase URL and public anon/publishable key in `.env.local`. Never use a service-role or secret key. Both environment files are ignored by Git.
5. Run `npm run dev` and open <http://localhost:3000>.

Sign in, add a project in Settings, then add a work update in Worksheets. Each date has one worksheet with multiple updates and separate editable Prioritise and Next Step items. Project links are optional. Calendar has Month, Week and Day views, plus case-insensitive keyword, project and date filters across saved records, including the individual items. Home calculates Work by project from update counts, including unassigned updates. Today uses Asia/Kuala_Lumpur.

Public sign-up is disabled in `supabase/config.toml` for the local Supabase stack. **This file and `supabase db push` do not change hosted Auth settings**; disable hosted sign-up explicitly in step 2. The migrations insert no users or demo records.

## Access rules

All five tables, including countdowns, have RLS and owner checks. The anon role has no table privileges. Authenticated users can manage only their own rows; composite foreign keys and RLS prevent linking logs/items to someone else's worksheet or project. One worksheet per user/date is enforced by a unique constraint. Authenticated clients cannot truncate tables or bypass RLS. The app uses the public key and the signed-in user's session; it never uses a service-role key. Session responses are marked private/no-store.

Database rules and SSR session handling follow the [Supabase RLS guide](https://supabase.com/docs/guides/database/postgres/row-level-security) and [Supabase Next.js guide](https://supabase.com/docs/guides/auth/server-side/nextjs).

## Verification

- `npm run build` - production build.
- `npm run typecheck` - strict TypeScript checks (run the build first on a fresh checkout to generate route types).
- `npm test` - date/calendar boundaries, search and project shares; applies the actual SQL migrations to ephemeral PostgreSQL through PGlite and tests anonymous access, two-account isolation, forged ownership/links, mutations, daily uniqueness and deletion behavior. The test creates a minimal `auth.users`/`auth.uid()` fixture; it does not test hosted GoTrue/JWT verification.
- `npx playwright install chromium`, then `npm run test:e2e` - browser flow with an in-memory Supabase HTTP fixture. Covers sign-in errors, project creation, save failure/draft retention, saved entries surviving reload, Calendar views/search, item editing/deletion, mobile width and sign-out. To use installed Chrome instead, set `PLAYWRIGHT_CHROME_PATH` to its executable. Test servers bind only to localhost and need free ports 3100/54329. Fixture records never reach a live database.

Current checks include the production build, TypeScript, 26 database/domain tests, the existing Worksheet browser flow, countdown management, pending-migration behavior and the CSV importer. Screenshots from browser checks are written to ignored `test-results/`.

Still required with your Supabase account: apply migrations, disable hosted public sign-up, create your user, set real environment values, and repeat sign-in/save/search against the hosted database. Database tests verify PostgreSQL policy behavior; the browser test uses a fixture rather than your hosted service.

## Vercel deployment

1. Commit the app and `package-lock.json` to your Git repository, then import it into Vercel as a Next.js project. Use Node.js 22.x and the default `npm run build` command.
2. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in Vercel for each intended environment. These public values are included at build time; redeploy after changing them. Keep `.env.local` out of Git.
3. Apply pending migrations and verify hosted sign-up is disabled. Set your production Site URL in Supabase Authentication URL Configuration; allow any URLs you will use for future email/redirect-based auth. This version uses password sign-in without redirects.
4. Approve publishing in your Vercel account, deploy, then smoke-test sign-in, create a project, save a daily update, find it in Calendar/search, then sign out. A signed-out visit must show sign-in and no saved records.

The app dev/start commands bind to 127.0.0.1. The three migrations have now been applied through the SQL Editor to the dedicated test project. Nothing was published to Vercel. Supabase/Vercel credentials and deployment approval remain with you. Recheck dependency advisories before publishing.


## Comparison with v10

| Behavior | Correction in the Next.js app |
| --- | --- |
| Daily log supports multiple updates and one Save log action for a new day | Migration 003 saves all rows/items in one transaction and rejects a second daily log for the same date; saved updates can be edited individually |
| New log chooses the next date without a saved daily log | Restored, with Cancel returning to the previously selected day |
| Empty calendar dates open a new daily editor | Restored |
| Daily log, Prioritise and Next Step sections collapse; add forms have Cancel | Restored; Daily log opens automatically for dates with work updates, while empty dates start collapsed. Only one card expands at a time |
| Calendar search opens/closes and shows all saved results before entering a keyword | Restored; project-filtered summaries now show the relevant project's updates |
| Home/Month details open beside the calendar and close with Close/Escape | Restored, including keyboard focus restoration |
| Week view has a month picker and highlights the selected week | Restored |
| Settings saves the default Calendar view and dashboard period | Restored per account in this browser, matching the prototype's browser-local preference storage |
| Project history and days logged are available from Settings | Restored |
| Home lists three recent worksheets | Restored |
| Date links must open the requested worksheet, including query-string navigation | Route remounts when the requested date changes |

Intentional changes retained from the migration brief: Supabase sign-in/RLS instead of localStorage work records, empty starting data, Malaysia's real current date instead of the hardcoded demo date, optional project links, editable project colours, and the label **Work by project**. Individual update editing/deletion remains available alongside the restored whole-day editor. Search also includes Prioritise and Next Step items.

## Dedicated Supabase test project: current handoff

The public project configuration is now saved in ignored `.env.local`. The three migrations were applied through the hosted SQL Editor after confirming the public schema was empty. Hosted checks confirmed RLS on all four tables, one owner policy per table, no anonymous SELECT privileges, and no authenticated TRUNCATE privileges. API checks deny signed-out access to all four tables. Public sign-up disabling and the authenticated save/refresh/search flow are still pending. Do not rerun migrations 001-003 against this project; when switching to CLI migrations, reconcile the applied versions with `supabase migration repair --status applied` first.

1. Create a new dedicated project named, for example, `worksheet-local-test` at <https://supabase.com/dashboard>. Keep its database password in your own password manager; the app does not need it.
2. In that project's SQL Editor, run the three migrations in order: `202612070001_initial_schema.sql`, `202612070002_explicit_privileges.sql`, `202612070003_daily_log_editor.sql`. Use a fresh project; do not rerun initial schema SQL over an already migrated database. No seed/demo SQL is needed.
3. In Authentication settings, turn off **Allow new users to sign up** and anonymous sign-ins. Keep email/password sign-in enabled. Set Site URL to `http://localhost:3000` for this test project. Create your own confirmed email/password user in Authentication > Users.
4. In Project Connect/API keys, copy the project URL and public publishable key (or legacy anon key). Enter these only into `.env.local`:

   ```dotenv
   NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_PUBLIC_PUBLISHABLE_OR_ANON_KEY
   ```

   Never use a service-role/secret key here. Enter your sign-in email/password in the app's sign-in form, not in this file or chat.
5. Tell the agent the project/environment is ready. The next steps are to restart the localhost app, run `npm run check:supabase` (read-only hosted signup/anonymous-access checks), and verify real sign-in, save, refresh and Calendar keyword search. Existing automated browser tests use an isolated fixture and are not a substitute for this hosted verification.

The supplied `supabase/config.toml` only controls a local CLI stack; it does not disable sign-ups in the hosted test project. No Vercel work is needed for this handoff.


## Visual design

The interface uses clear section headings, consistent navigation icons, generous spacing, distinct Daily log/Prioritise/Next Step accents, and collapsible secondary controls. Brief entrance, save-feedback and button animations respect the system reduced-motion setting; no decorative motion loops. Existing page features, database records and access rules are preserved. The default project palette is warm; the old default slate colour is presented as terracotta without changing saved project data.

The Worksheets page groups Daily log, Prioritise and Next Step into overlapping paper cards with item counts. Selecting a date with saved work updates automatically expands Daily log; dates without updates start collapsed. This also works after refresh and when opening a worksheet from Calendar search, including imported logs. Clicking a card header (or using Enter/Space) still expands or closes it, and opens at most one card at a time. Manual choices remain until the date or page changes. Add/edit controls remain available, and unfinished item drafts survive switching cards. Expansion respects reduced-motion settings.

For saved daily logs, **Delete updates** opens checkbox selection with Select all, a selected count, and confirmation before deletion. Only selected work updates for that day are deleted; unselected updates, the worksheet, Prioritise and Next Step items are preserved. Individual Edit and Delete controls remain available outside selection mode.


## Text formatting

Work updates, Prioritise and Next Step items have a Tiptap formatting toolbar: bold, italic, underline, strikethrough, bullet/numbered lists, text sizes, preset/custom colours, clear formatting, undo and redo. Select text first, then choose the format; Ctrl+B, Ctrl+I and Ctrl+U also work. The whole-day editor keeps each optional item separate so its formatting survives edits.

Formatting is stored as versioned structured content inside the existing content columns; no additional Supabase migration is needed. Existing plain-text entries remain supported. Display uses an allowlist of React elements/styles rather than executing stored HTML, and keyword search extracts the visible text. Existing database length limits include formatting data; the editor prevents saving an overlong entry and asks the user to shorten it or add another item.

Formatting save/refresh/reopen, bullet lists, colours/sizes and Calendar search passed the isolated browser workflow. Integration follows the [Tiptap Next.js guide](https://tiptap.dev/docs/editor/getting-started/install/nextjs). This change did not insert test records into the hosted database or publish the app.


## Personal greeting

Home greets the signed-in user using Asia/Kuala_Lumpur time: morning from 05:00 to 11:59, afternoon from 12:00 to 16:59, and evening otherwise. The greeting refreshes every minute and when the window regains focus. Set **Greeting name** under Settings > Your account to choose a preferred name; it is saved in your Supabase user metadata. Existing profile names or the email username provide a fallback.

## Countdowns

Settings → Countdowns manages titled, date-only reminders, including ended ones. Show on Home is off by default. Home shows only opted-in upcoming countdowns, sorted by target date. Calendar shows each upcoming countdown in its own card above the calendar controls, sorted by target date; click a card for its exact date and Edit. Calendar menu (•••) → Add countdown reuses the Settings form and prefills the selected day.

Remaining time always uses today's Asia/Kuala_Lumpur date, independently of the browsed date. Month uses whole calendar months (clamped at month ends), with remaining weeks/days; Week uses weeks/days; Day uses days. Under seven days always uses days. A target is Today for its entire Malaysia date, then Ended, hidden from Home/Calendar and retained in Settings. Open pages update the current date every minute and on window focus.

Migration 004 creates the countdowns table. If it is already present in your project, do not run this migration again. If missing, Settings explains the pending migration. To enable it:

1. Open Supabase → SQL Editor for the intended dedicated Worksheet project.
2. Paste the complete contents of `supabase/migrations/202612070004_countdowns.sql` and Run once (001–003 are already applied in the current test project). This creates only the countdowns table, its index, owner RLS policy and limited grants; it inserts no demo data.
3. In Settings → Countdowns, click Reload countdowns or refresh localhost, then create a countdown. Repeat sign-in/read/edit on a second device with your account to verify hosted persistence.

For a CLI-managed project whose existing migration history is reconciled, use `supabase db push --dry-run` to review pending files, then `supabase db push` when you choose to apply them. No migration or deployment command is run automatically by the app.

Local verification includes real PostgreSQL RLS checks for anonymous access, two-account isolation, forged ownership, owner CRUD, a date column and the false Home default; date-unit/month-end/leap-year/Malaysia-midnight tests; and browser CRUD, refresh persistence, opt-in Home visibility, Calendar units/date independence, full list, selected-date prefill, failed-save draft retention and responsive layout. Browser tests use the localhost fixture, never the hosted project.


## Import logbook (migration 005 pending)

Settings → Import logbook reads a CSV locally with Papa Parse, without AI or external parsing services. Files must have a header row, be UTF-8 (Excel CSV UTF-8 works), and contain at most 1,000 data rows / 2 MB. Quoted commas, escaped quotes and quoted multiline cells are supported. The CSV is never uploaded or saved to Supabase Storage or localStorage; only confirmed, mapped entries are sent to the app server and saved as normal records. Clearing the import or leaving Settings discards its in-memory file data.

1. Upload a CSV. Map Date and Work Log; map Project, Prioritise and Next Step if needed. Aliases such as Activity are suggested deterministically, and every column can be changed.
2. Select the date order when needed: day/month/year, month/day/year or year/month/day. ISO dates are accepted in every mode. Unambiguous numeric dates can be detected; ambiguous values require a choice. A four-digit year is required. Impossible dates and malformed rows are flagged by their physical starting CSV line number, including lines within multiline cells.
3. Blank projects use the optional existing-project default or stay unassigned. Unknown named projects require an explicit existing-project match or Leave unassigned; no projects are created automatically.
4. Preview valid records grouped by date, with rejected rows listed separately. Confirm appends the valid rows to one worksheet per date and preserves original wording, whitespace and line breaks. Each optional mapped cell becomes one item. Invalid rows are omitted, and no file data is saved before confirmation.
5. The result counts entries added, exact duplicate entries skipped, and CSV rows rejected. Work-log duplicates mean the same date, project (including unassigned) and exact stored content. Item duplicates mean the same date, kind and exact stored content. Duplicate checks include existing manually saved records with identical stored content, earlier rows in the file and prior imports. Different projects, whitespace or formatting are distinct. Changing a mapping can therefore create a different entry on re-import.

The server rechecks the signed-in session, ISO dates, field types/lengths, project ownership, row count and request size. Work Log allows 4,000 stored characters; optional items allow 1,000. Only mapped rows are accepted, with a 3 MB request cap. Migration 005 adds `import_logbook(jsonb)`, a SECURITY INVOKER function using existing table RLS, limited authenticated execution, a per-account transaction lock for imports, and per-date worksheet locks. It only appends; it does not replace existing rows. Each rejected database row rolls back its own changes. An interrupted request can be safely retried because duplicate checks run again. No extra import-history or file-storage table is created.

**Migration `202612070005_import_logbook.sql` has not been applied to hosted Supabase.** Upload/mapping/preview work before applying it; confirmation shows the pending migration and keeps the preview available. When ready, after migrations 001–004 are present, open the intended Supabase project's SQL Editor, run the complete contents of `supabase/migrations/202612070005_import_logbook.sql` once, then retry confirmation on localhost. No environment changes are needed. Do not re-run the earlier create-table migrations. This implementation does not push to GitHub, deploy to Vercel or apply hosted migrations.

Verification uses ephemeral PostgreSQL and a localhost HTTP fixture: multiple updates on one date, appending to an existing worksheet, exact duplicate/manual-entry checks, repeats within a file and across imports, whitespace/line-break preservation, invalid dates/fields, owner isolation, anonymous denial, project mapping/defaults, confirmation-only writes, failed/missing-migration retries, reload persistence and Calendar search. The actual Next.js API handler runs in the browser test; hosted GoTrue/JWT validation and hosted migration application remain account-side checks.

## Notes (migration 202612090001 pending)

The Notes tab provides searchable notebook pages with rich text, a next-small-step field, colour-coded sticky notes, and a flowchart canvas. Add steps or decisions, drag them (or use arrow keys while focused), select to edit their text, and connect them with optional labels. Removing a step also removes its connections. Focus mode hides the page list, stickies, and flowchart while you write. On phones the notebook stacks vertically; the canvas scrolls within its own area.

Changes autosave after a short pause. Unsaved drafts are stored in this browser under an account-specific localStorage key for recovery after reload or navigating away; they are removed from that key after a successful save. A save failure keeps the draft and shows Retry notes. Browser storage failure is reported; keep the tab open until saved. Concurrent editing of the same page in different tabs/devices uses last-write-wins; there is no collaboration or revision history. Page deletion requires confirmation and waits for pending saves.

Apply `supabase/migrations/202612090001_notes.sql` once to the intended Supabase project (after earlier pending migrations have been reconciled) to enable cloud persistence. It creates only the notes table, index, owner-only RLS policy, and authenticated CRUD grants. No hosted migration, deployment, or Git push has been performed. Until applied, Notes explains that it cannot load; existing features continue working.

Validation includes real PostgreSQL anonymous denial, two-account isolation, forged-owner rejection, owner CRUD, and content bounds; note search and dangling-connection cleanup; and a local browser workflow covering writing, stickies, connections, reload persistence, failed-save recovery, focus mode, search, mobile width, and confirmed deletion.
