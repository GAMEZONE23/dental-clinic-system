# University Dental Clinic System

The application is a standalone Next.js app. Supabase provides authentication
and the clinic database.

## Requirements

- Node.js `^24.22.3` or `>=26.13.1`
- pnpm `9`, `10`, or `11`
- A Supabase project

## Setup

1. Install dependencies:

   ```sh
   pnpm install
   ```

2. Set the public Supabase project values and server-side Gemini key in `.env.local`:

   ```dotenv
   NEXT_PUBLIC_SUPABASE_URL=
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
   GEMINI_API_KEY=
   # Optional; defaults to gemini-3.5-flash-lite
   GEMINI_MODEL=
   ```

3. Apply [`supabase/schema.sql`](./supabase/schema.sql) to the Supabase project. Reapply it
   after schema updates; it also enables the clinic tables for authenticated real-time updates.
4. Configure `GEMINI_API_KEY` as a server-side secret in `.env.local` and in the production
   hosting environment. Never use a `NEXT_PUBLIC_` prefix for this key. The assistant sends
   opted-in recent chat history (not clinic profile identifiers) to Google Gemini and does not
   save the chat to the clinic database. Gemini's free tier may use prompts and responses to
   improve Google's products; the UI informs patients before they opt in. The assistant provides
   general information, not diagnosis or treatment.
5. Start the development server:

   ```sh
   pnpm dev
   ```

## Production

Build and run the production Next.js server:

```sh
pnpm build
pnpm start
```
