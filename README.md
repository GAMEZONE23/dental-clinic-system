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

2. Set these public Supabase project values in `.env.local`:

   ```dotenv
   NEXT_PUBLIC_SUPABASE_URL=
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
   ```

3. Apply [`supabase/schema.sql`](./supabase/schema.sql) to the Supabase project. Reapply it
   after schema updates; it also enables the clinic tables for authenticated real-time updates.
4. Start the development server:

   ```sh
   pnpm dev
   ```

## Production

Build and run the production Next.js server:

```sh
pnpm build
pnpm start
```
