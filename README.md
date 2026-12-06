# Oxford 5000 Vocabulary Flashcards

Static flashcard app built with HTML and Supabase. Users enter a username for a browser-session cookie; the `admin` username can add vocabulary after a separate server-verified admin password.

The username cookie identifies the progress row; it does not authenticate ownership. Anyone who knows a username can view or overwrite that account's progress, so use it only with a trusted group and do not store sensitive data. Admin vocabulary writes are protected by a server-only password and session; the service-role key is never sent to the browser. Without Supabase, progress stays in the current browser.

Each username gets a stable randomized word order from a saved shuffle seed. Progress is stored as completed binary chunk names plus the current word ID; IDs are only retained individually for partially completed two-word chunks. The chunk tree is derived from the vocabulary IDs and that account's seed, so the progress row does not need to store the word order. Existing progress is converted on the next save. If the set of vocabulary IDs changes, the account starts a new progress cycle to avoid applying old chunk names to a different chunk tree.

## Requirements

- Node.js 20 or newer
- A Supabase project
- A Vercel account for deployment

## Install and load vocabulary

1. Install the project dependencies:

   ```sh
   npm install
   ```

2. In the Supabase dashboard, open **SQL Editor**, run `supabase/schema.sql`, and wait for it to finish. This creates or upgrades the `username_vocab_progress` table for chunk-based progress and enables progress sync by username.

3. Copy `.env.example` to `.env.local`. Set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` from **Project Settings → API**. Also set an `ADMIN_PASSWORD` of at least 16 characters and a random `ADMIN_SESSION_SECRET` of at least 32 characters.

   The service-role key bypasses row-level security. It is read only by the server-side admin API and local seed script; never expose it in browser code or use a `NEXT_PUBLIC_` prefix. The public Supabase URL and anon key are generated into the browser bundle.

4. Validate the CSV and import its 500 vocabulary rows into the shared Supabase vocabulary table:

   ```sh
   npm run check:csv
   npm run seed
   ```

   The import is safe to rerun: rows are upserted by their CSV `id`, and the identity sequence is reset to the highest imported ID. Admins can also add individual words through the app.

5. Start the local site:

   ```sh
   npm run dev
   ```

   Open `http://localhost:4173`. The local server supports both the app and the admin API. The build reads the public Supabase URL and anon key from `.env.local` and writes them to `supabase-config.js`.

## Deploy to Vercel

1. Push this project to a GitHub repository and import it into Vercel.
2. Use the repository root as the project root. Vercel reads `vercel.json`; the build command is `npm run build` and the output directory is `public`.
3. In **Project Settings → Environment Variables**, add:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (server-side API only)
   - `ADMIN_PASSWORD` (at least 16 characters)
   - `ADMIN_SESSION_SECRET` (at least 32 random characters)
4. Redeploy after setting the variables.

The service-role key is available to Vercel serverless functions but is never bundled into the browser. Vercel uses `SUPABASE_URL` and `SUPABASE_ANON_KEY` at build time for public reads and progress sync. Keep RLS enabled. The browser can read vocabulary and access progress rows by username; usernames are not secrets and do not protect progress against impersonation.

## Administrative CSV import

The server-side seed script maps CSV columns by header. `oxford_5000_words_1_500.csv` currently uses:

```text
id,word,pronunciation,part_of_speech,meaning,example_en,example_th,example_en_2,example_th_2,example_en_3,example_th_3,example_en_4,example_th_4,example_en_5,example_th_5
```

The numbered `example_en_N` and `example_th_N` columns are imported as aligned arrays, so the selected English sentence displays its matching Thai translation. The app assigns phrases across known usernames so users get distinct phrases when possible and phrase counts stay balanced when there are more users than examples; users can also reroll. Run `supabase/schema.sql` again on existing projects to add the phrase and translation columns before seeding.

Run `npm run check:csv`, then `npm run seed` from a trusted administrator machine. The seed script preserves CSV IDs, upserts records into Supabase, and resets the identity sequence to the highest imported ID. Alternatively, sign in with username `admin`, authenticate with `ADMIN_PASSWORD`, and use **เพิ่มคำศัพท์** to upload a CSV file (up to 1 MB and 1,000 rows). The CSV must include `word` and `meaning` columns; other recognized columns are documented above. Existing rows with matching CSV IDs are updated, and new rows without IDs receive generated IDs.

Run `npm run measure:progress` to compare approximate serialized Supabase progress-row sizes for the old ID-array format and the chunk format.
