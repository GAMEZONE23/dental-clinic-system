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

2. Set the public Supabase project values in `.env.local`:

   ```dotenv
   NEXT_PUBLIC_SUPABASE_URL=
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
   ```

3. Apply [`supabase/schema.sql`](./supabase/schema.sql) to the Supabase project. Reapply it
   after schema updates; it enables authenticated real-time updates and schedules automatic
   deletion of consented assistant transcripts after 90 days using Supabase Cron (`pg_cron`).
4. The clinic assistant uses an in-app clinic knowledge guide and does not send chat messages to
   an external AI provider. With patient consent, transcripts are saved in Supabase for up to 90
   days so authenticated clinic staff can review them, then deleted automatically. The assistant
   provides general information, not diagnosis or treatment. Patients can submit appointment
   requests from the assistant or appointments page, but clinic staff must confirm them.
5. Start the development server:

   ```sh
   pnpm dev
   ```

## Confirmation email branding

Supabase Auth controls confirmation email delivery and templates. To send from the clinic address,
configure custom SMTP in the Supabase project's Authentication settings with an authorized Google
Workspace sender. Use the sender name `University of Antique Hamtic-Campus Dental Clinic` and
sender address `dentalclinic@antiquespride.edu.ph`. Google Workspace may require its administrator
to enable SMTP relay; enter SMTP credentials directly in Supabase and never commit or share them.
Authenticate the sending domain with the DNS records provided by the mail administrator.

Then open Authentication > Email Templates > Confirm signup and paste
[`supabase/email-templates/confirmation.html`](./supabase/email-templates/confirmation.html).
The template loads the clinic logo from the production site.

## Production

Build and run the production Next.js server:

```sh
pnpm build
pnpm start
```
