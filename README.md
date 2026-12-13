# JBD Starr Portal

A mobile-first construction project portal for JBD Starr, built with React, TypeScript, Vite, Tailwind CSS, Supabase, and GitHub Pages.

## What is included

- Password-based Supabase Auth with separate admin, client, and subcontractor entry points.
- Admin project, estimate, bid, time, payment, lead, calendar, and notification workspaces.
- Project status tracking, job-cost totals, approved change-order adjustments, and over-budget warnings.
- Client progress, daily logs, change-order decisions, payment schedule, documents, and project messaging.
- Subcontractor bid submission, assigned task completion, project calendar, and time clock.
- Public lead submission and private project file storage.
- PostgreSQL row-level security across every application table and storage object policies.

## Set up Supabase

1. Create a Supabase project on the free plan and open its SQL Editor.
2. Run the migrations in order: `supabase/migrations/20261213000000_initial_schema.sql`, then `supabase/migrations/20261214000000_align_requested_schema.sql`. The second migration moves project budgets into `projects`, aligns the application fields, and rebuilds row-level security. It removes the unsupported legacy `reviews` table.
3. Create the administrator Auth user with the exact email `jbdstarr@outlook.com`. A database trigger creates its profile as an admin. Do not grant the admin role to any other user.
4. Create client and subcontractor accounts in Supabase Auth. New accounts are assigned the client role by default; change a subcontractor profile role from the SQL Editor:

   ```sql
   update public.profiles
   set role = 'subcontractor'
   where lower(email) = lower('the-subcontractor-email@example.com');
   ```

   To connect a client account to a project, set `client_email` to the client's sign-in email.
5. In Supabase Authentication settings, configure the site URL and redirect URL for your GitHub Pages origin, for example `https://jbdstarr.github.io`.
6. For sample records, optionally run `supabase/seed.sql`. The sample project and lead are explicitly marked test records. Delete them with `delete from public.projects where title = 'TEST PROJECT - DELETE ME';` and `delete from public.leads where email = 'portal-test@example.invalid';`.

## Configure and run locally

```sh
cp .env.example .env
```

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env`, then run:

```sh
npm install
npm run dev
```

The Supabase anon/publishable key is intended for browser use; access to private records is protected by database and Storage RLS. Never place a Supabase service-role key in the frontend or GitHub Pages.

## Deploy to GitHub Pages

1. In repository **Settings → Pages**, choose **GitHub Actions** as the build and deployment source.
2. Add repository Actions variable `VITE_SUPABASE_URL` and Actions secret `VITE_SUPABASE_ANON_KEY`.
3. Push to `main` or run the **Build and deploy to GitHub Pages** workflow manually.
4. The **Keep Supabase active** workflow uses the same variable and secret to make a daily read-only REST request. Scheduled GitHub Actions can be delayed or disabled by GitHub; this is a best-effort free-tier keep-alive, not an uptime guarantee.

Vite uses a relative base (`./`) and React Router uses hash routing so assets and client-side routes work from the GitHub Pages project path.

## Security and free-tier notes

- Clients have no row-level access to `cost_entries`, `bids`, or `time_entries`. Cost entries are administrator-only; subcontractors can see only their own bids and time entries.
- Client change-order updates and subcontractor bid/task/time updates are additionally constrained by database triggers; presentation-level controls are not the security boundary.
- Supabase free-tier quotas for database, storage, bandwidth, and inactivity may change. The scheduled GitHub Actions ping helps prevent inactivity pauses but cannot bypass quotas or guarantee uptime.
- GitHub Pages serves a static frontend; it does not provide server-side functions, private environment variables at runtime, scheduled jobs, or transactional email. Public inquiries are saved to Supabase, but email alerts, SMS, payment processing, and automated reminders are not represented as working features.
- Google/review-platform imports are not included.
- Uploaded project photos and documents are stored in the private `project-files` bucket. The configured per-object upload limit is 50 MB and accepted file types are listed in the migration.

## Database field reference

The migrations define `profiles`, `projects`, `estimates`, `change_orders`, `tasks`, `milestones`, `project_updates`, `cost_entries`, `bids`, `payments`, `time_entries`, `messages`, `documents`, `leads`, and `notifications`, including their status/category constraints, indexes, triggers, and RLS policies. Generated IDs and audit timestamps are included in addition to the application fields.
