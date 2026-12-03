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
4. Create and confirm an account for the person who will be the first administrator. Then promote
   that profile from the Supabase SQL Editor:

   ```sql
   update public.clinic_profiles
   set role = 'admin'
   where lower(email) = lower('admin@example.edu')
   returning id, email, role;
   ```

   Replace the example email with the confirmed account's email. The query should return one row.
   The administrator can then manage all accounts from the admin dashboard, including editing
   profile details and roles, sending password-reset emails, and removing sign-in access while
   preserving clinic records.
   Review existing `staff` and `admin` profile roles in Supabase when upgrading; this schema does
   not automatically revoke existing role assignments.

   Add `SUPABASE_SERVICE_ROLE_KEY` (or `SUPABASE_SECRET_KEY`) to the hosting environment for
   account administration. Keep it server-only; never add a `NEXT_PUBLIC_` prefix or commit the key.

5. The clinic assistant uses an in-app clinic knowledge guide and does not send chat messages to
   an external AI provider. With patient consent, transcripts are saved in Supabase for up to 90
   days so authenticated clinic staff can review them, then deleted automatically. The assistant
   provides general information, not diagnosis or treatment. Patients can submit appointment
   requests from the assistant or appointments page, but clinic staff must confirm them.
6. Start the development server:

   ```sh
   pnpm dev
   ```

## Manual queue workflow

Clinic staff manage the queue from the dashboard: call the next waiting patient, start the visit
when the patient is ready, then complete the current visit and call the next patient. The queue
shows ticket status only and does not provide wait-time estimates. Apply the updated
[`supabase/schema.sql`](./supabase/schema.sql) to Supabase to enable the atomic complete-and-call-next
action.

Appointment availability is published one time at a time by an administrator and must be assigned
to an active doctor. Oral Extraction is available Monday–Thursday, 8:30–11:30 AM, and is limited
to five patients per clinic day. Oral Consultation is available Monday–Thursday and Friday,
8:00 AM–12:00 PM and 1:00–5:00 PM. The clinic is closed for lunch from 12:00–1:00 PM; Friday
appointments are limited to patients whose affiliation is Staff or Faculty. Administrators can add
doctors from the Availability page.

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

For confirmation links to return to the app, set `NEXT_PUBLIC_SITE_URL` in the hosting environment
to `https://dental-clinic-system-virid.vercel.app`. In Supabase, open Authentication > URL
Configuration, set the Site URL to that same origin, and add
`https://dental-clinic-system-virid.vercel.app/auth/callback` to the Redirect URLs list. For a
custom domain, use that domain consistently for all three settings.

The sign-up confirmation dialog can resend the confirmation message for an unconfirmed account.
Supabase does not send a new signup confirmation when an Auth user already exists or is already
confirmed. Deleting only that user's row from `public.clinic_profiles` does not delete the Auth
account; the schema recreates a missing profile at the user's next sign-in. To permanently remove
an account and free its email for a new signup, use Authentication > Users, and first consider any
clinic records that must be retained.

## Production

Build and run the production Next.js server:

```sh
pnpm build
pnpm start
```
