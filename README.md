# JBD Starr Portal

A mobile-first construction project portal for JBD Starr, built with React, TypeScript, Vite, Tailwind CSS, Supabase, and GitHub Pages.

## What is included

- Password-based Supabase Auth with separate admin, client, and subcontractor entry points.
- Admin project, estimate, bid, time, payment, lead, calendar, notification, and review workspaces.
- Project status tracking, job-cost totals, approved change-order adjustments, and over-budget warnings.
- Client progress, daily logs, change-order decisions, payment schedule, documents, and project messaging.
- Subcontractor bid submission, assigned task completion, project calendar, and time clock.
- Public lead submission and private project file storage.
- PostgreSQL row-level security across every application table and storage object policies.

## Set up Supabase

1. Create a Supabase project on the free plan and open its SQL Editor.
2. Run `supabase/migrations/20261213000000_initial_schema.sql`.
3. Create the administrator Auth user with the exact email `jbdstarr@outlook.com`. A database trigger creates its profile as an admin. Do not grant the admin role to any other user.
4. To test the client and subcontractor portals, create one account for each from **Authentication → Users → Add user** (or sign them up through your approved account-creation flow). Use a test email address and password for each account, then set the subcontractor's profile role in the SQL Editor; new profiles default to `client`:

   ```sql
   update public.profiles
   set role = 'subcontractor'
   where lower(email) = lower('test-subcontractor@example.com');
   ```

   To show a project in the client portal, set its `client_email` to the client's Auth email. For example:

   ```sql
   update public.projects
   set client_email = 'test-client@example.com'
   where id = 'your-project-uuid';
   ```

   You can find the project UUID in the `projects` table. Alternatively, bind the project to the client's Auth user ID using `client_user_id`.
5. In Supabase **Authentication → URL Configuration**, set the Site URL to `https://portal.jbdstarr.ca` and add it to the allowed redirect URLs. Password resets and admin verification links return to that address. After an admin enters their password, open the email's sign-in link to complete verification; if the email includes a one-time code, it can also be entered on the portal.
6. For sample records, optionally run `supabase/seed.sql`. Its test project has no invented client identity; set its `client_email` to the test client's Auth email as above. Replace the sample subcontractor email in the task and bid rows with the test subcontractor account to test those screens.
7. The seed contains fictional records explicitly labelled for testing. Remove them with `delete from public.projects where name = 'TEST PROJECT — DELETE ME';` and delete the sample lead separately (`delete from public.leads where email = 'portal-test@example.invalid';`). Project-related records cascade on project deletion.
8. For an existing Supabase project, apply `supabase/migrations/20261214000000_server_time_for_subcontractor_clockout.sql` in the SQL Editor; the GitHub Pages deployment does not apply database migrations. It makes PostgreSQL timestamp a subcontractor's clock-out while preserving the existing owner-only update guard and RLS policies. The migration is safe to rerun.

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

Vite is configured for this repository's Pages path (`/jbd-starr-portal/`), and React Router uses hash routing so client-side routes survive page refreshes.

## Security and free-tier notes

- `cost_entries` is administrator-only. Subcontractors cannot read project financials, costs, or another subcontractor's bids. Client financials are in a separate table so client project access does not expose budget or outstanding amounts to subcontractors.
- Client change-order updates and subcontractor bid/task/time updates are additionally constrained by database triggers; presentation-level controls are not the security boundary.
- Supabase free-tier quotas for database, storage, bandwidth, and inactivity may change. The app does not bypass those quotas; exceeding them or requiring guaranteed uptime may require a paid plan.
- GitHub Pages serves a static frontend; it does not provide server-side functions, private environment variables at runtime, scheduled jobs, or transactional email. Public inquiries are saved to Supabase, but email alerts, SMS, payment processing, and automated reminders are not represented as working features.
- Google/review-platform imports are not included. The Reviews workspace only shows records explicitly added by an administrator; no sample or fabricated testimonials are provided.
- Uploaded project photos and documents are stored in the private `project-files` bucket. The configured per-object upload limit is 50 MB and accepted file types are listed in the migration.

## Database field reference

The migration is the source of truth for full fields, enums, checks, indexes, triggers, and RLS policies for profiles, projects, project financials, estimates, change orders, tasks, milestones, project updates, cost entries, bids, payments, time entries, messages, documents, leads, notifications, and reviews.
