-- Run only after applying migrations. Contains sample project records for
-- screen verification; it does not create fictitious users or client identities.
do $$
declare
  test_project uuid := gen_random_uuid();
  test_lead uuid := gen_random_uuid();
  test_estimate uuid := gen_random_uuid();
  test_change uuid := gen_random_uuid();
  test_task uuid := gen_random_uuid();
  test_milestone uuid := gen_random_uuid();
  test_update uuid := gen_random_uuid();
  test_bid uuid := gen_random_uuid();
  test_payment uuid := gen_random_uuid();
  today date := (now() at time zone 'America/Toronto')::date;
begin
  insert into public.projects (id, name, address, status, start_date, target_completion)
  values (test_project, 'TEST PROJECT — DELETE ME', 'Brampton, Ontario', 'construction_started', today, today + 30);
  insert into public.project_financials (project_id, budget, outstanding)
  values (test_project, 25000, 10000);

  insert into public.estimates (id, project_id, title, description, amount, status, valid_until)
  values (test_estimate, test_project, 'Bathroom renovation estimate', 'Sample estimate for the test project.', 25000, 'accepted', current_date + 30);
  insert into public.change_orders (id, project_id, title, description, amount, status)
  values (test_change, test_project, 'Additional vanity lighting', 'Add two vanity sconces to the bathroom scope.', 650, 'pending');
  insert into public.tasks (id, project_id, title, description, type, status, assigned_to_email, due_date)
  values (test_task, test_project, 'Install bathroom tile', 'Install floor tile after waterproofing inspection.', 'task', 'open', 'replace-with-your-subcontractor-email@example.com', current_date + 5);
  insert into public.milestones (id, project_id, title, description, due_date, status)
  values (test_milestone, test_project, 'Waterproofing inspection', 'Confirm waterproofing before tile installation.', today + 3, 'upcoming');
  insert into public.project_updates (id, project_id, title, body)
  values (test_update, test_project, 'Work underway', 'Sample daily log entry for verifying the client progress view.');
  insert into public.cost_entries (project_id, description, category, amount, incurred_on)
  values
    (test_project, 'Tile and setting materials', 'materials', 2400, today),
    (test_project, 'Site labour', 'labor', 1800, today),
    (test_project, 'Plumbing rough-in', 'subcontractor', 1250, today),
    (test_project, 'Tile saw rental', 'equipment', 125, today),
    (test_project, 'Waste disposal', 'other', 95, today);
  insert into public.bids (id, project_id, trade, description, subcontractor_email)
  values (test_bid, test_project, 'Electrical', 'Bathroom lighting and fan work.', 'replace-with-your-subcontractor-email@example.com');
  insert into public.payments (id, project_id, description, amount, due_date, status)
  values (test_payment, test_project, 'Construction progress payment', 7500, today + 10, 'pending');
  insert into public.time_entries (user_id, project_id, clock_in, clock_out, notes)
  select id, test_project, now() - interval '4 hours', now() - interval '1 hour', 'Sample completed shift for time reporting.'
  from auth.users where lower(email) = 'jbdstarr@outlook.com' limit 1;
  insert into public.leads (id, name, email, project_type, message, status)
  values (test_lead, 'Portal test inquiry', 'portal-test@example.invalid', 'Bathroom renovation', 'Sample lead for verifying the lead inbox.', 'new');
  insert into public.messages (project_id, sender_id, body)
  select test_project, id, 'Sample project conversation message for portal verification.'
  from auth.users where lower(email) = 'jbdstarr@outlook.com' limit 1;
end $$;
