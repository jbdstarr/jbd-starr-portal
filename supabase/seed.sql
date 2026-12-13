-- Optional, clearly labelled sample records for verifying the admin portal.
do $$
declare
  test_project uuid := gen_random_uuid();
begin
  insert into public.projects (
    id, title, client_name, client_email, service_type, status, city, address,
    budget, start_date, end_date, description, notes
  ) values (
    test_project, 'TEST PROJECT - DELETE ME', 'Test Client', 'portal-test@example.invalid',
    'Bathroom renovation', 'construction_started', 'Brampton', 'Test address',
    25000, current_date, current_date + 30, 'Sample project record for portal verification.',
    'This is test data and should be removed after verification.'
  );

  insert into public.estimates (project_id, title, status, line_items, total, notes)
  values (
    test_project, 'Test bathroom estimate', 'draft',
    '[{"description":"Sample materials","quantity":1,"unit_price":5000}]'::jsonb,
    5000, 'Sample estimate'
  );

  insert into public.change_orders (project_id, title, description, amount, status, requested_date)
  values (
    test_project, 'Test change order', 'Sample scope change', 250,
    'pending', current_date
  );

  insert into public.tasks (project_id, type, title, description, status, priority, due_date)
  values (
    test_project, 'task', 'Test installation task', 'Sample task for portal verification.',
    'todo', 'normal', current_date + 5
  );

  insert into public.milestones (project_id, title, start_date, end_date, status, notes)
  values (
    test_project, 'Test inspection', current_date + 2, current_date + 3,
    'upcoming', 'Sample milestone'
  );

  insert into public.project_updates (project_id, update_date, notes, photo_urls)
  values (test_project, current_date, 'Sample daily log entry.', '{}');

  insert into public.cost_entries (project_id, date, category, vendor, description, amount)
  values
    (test_project, current_date, 'materials', 'Test supplier', 'Sample materials', 500),
    (test_project, current_date, 'labor', 'Test crew', 'Sample labor', 300);

  insert into public.bids (
    project_id, trade, subcontractor_name, subcontractor_email,
    amount, status, requested_date, notes
  ) values (
    test_project, 'Electrical', 'Test Subcontractor', 'portal-test@example.invalid',
    null, 'requested', current_date, 'Test bid request'
  );

  insert into public.payments (project_id, amount, description, status, due_date, method)
  values (test_project, 1000, 'Test progress payment', 'pending', current_date + 10, 'bank transfer');

  insert into public.leads (
    full_name, email, phone, city, service_needed, budget_range,
    description, status, source
  ) values (
    'Test inquiry', 'portal-test@example.invalid', null, 'Brampton',
    'Bathroom renovation', '$20,000-$30,000', 'Sample lead for portal verification.',
    'new', 'test seed'
  );
end $$;
