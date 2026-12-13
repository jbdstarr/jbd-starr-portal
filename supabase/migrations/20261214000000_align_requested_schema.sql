do $$
declare
  item record;
begin
  for item in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in (
        'profiles', 'projects', 'project_financials', 'estimates', 'change_orders',
        'tasks', 'milestones', 'project_updates', 'cost_entries', 'bids',
        'payments', 'time_entries', 'messages', 'documents', 'leads',
        'notifications', 'reviews'
      )
  loop
    execute format('drop policy %I on %I.%I', item.policyname, item.schemaname, item.tablename);
  end loop;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
drop trigger if exists change_order_decision_guard on public.change_orders;
drop trigger if exists bid_update_guard on public.bids;
drop trigger if exists task_update_guard on public.tasks;
drop trigger if exists time_entry_update_guard on public.time_entries;
drop trigger if exists notify_new_lead on public.leads;
drop trigger if exists notify_bid_submitted on public.bids;
drop trigger if exists notify_change_order_decision on public.change_orders;

alter table public.estimates drop constraint if exists estimates_status_check;
alter table public.tasks drop constraint if exists tasks_status_check;
alter table public.milestones drop constraint if exists milestones_status_check;
alter table public.bids drop constraint if exists bids_status_check;
alter table public.payments drop constraint if exists payments_status_check;
alter table public.documents drop constraint if exists documents_category_check;

alter table public.profiles rename column full_name to name;

alter table public.projects rename column name to title;
alter table public.projects
  add column service_type text not null default '',
  add column city text not null default '',
  add column budget numeric(12,2) not null default 0,
  add column end_date date,
  add column description text not null default '',
  add column notes text not null default '';
update public.projects p
set budget = coalesce((select f.budget from public.project_financials f where f.project_id = p.id), 0),
    notes = concat_ws(E'\n\n', nullif(p.notes, ''), (
      select 'Legacy outstanding balance: ' || f.outstanding::text
      from public.project_financials f
      where f.project_id = p.id and f.outstanding > 0
    ));

alter table public.estimates rename column description to notes;
alter table public.estimates rename column amount to total;
alter table public.estimates add column line_items jsonb not null default '[]'::jsonb;
update public.estimates
set status = case status
  when 'accepted' then 'approved'
  when 'sent' then 'sent'
  else 'draft'
end;
alter table public.estimates drop column valid_until;
alter table public.estimates drop column created_by;

alter table public.change_orders
  add column requested_date date,
  add column approved_date date;
update public.change_orders
set requested_date = coalesce(created_at::date, current_date),
    approved_date = decided_at::date;
alter table public.change_orders drop column requested_by;
alter table public.change_orders drop column decided_at;

alter table public.tasks rename column assigned_to_email to assignee_email;
alter table public.tasks rename column completed_at to completed_date;
alter table public.tasks alter column completed_date type date using completed_date::date;
update public.tasks set status = case status when 'open' then 'todo' when 'cancelled' then 'todo' else status end;
alter table public.tasks add column priority text not null default 'normal';

alter table public.milestones
  add column start_date date,
  add column end_date date,
  add column notes text not null default '';
update public.milestones
set end_date = due_date,
    notes = coalesce(description, ''),
    status = case status when 'complete' then 'completed' when 'delayed' then 'upcoming' else status end;
alter table public.milestones drop column description;
alter table public.milestones drop column due_date;

alter table public.project_updates
  add column update_date date,
  add column notes text not null default '';
update public.project_updates
set update_date = created_at::date,
    notes = concat_ws(E'\n\n', nullif(title, ''), nullif(body, ''));
alter table public.project_updates rename column photo_paths to photo_urls;
alter table public.project_updates drop column title;
alter table public.project_updates drop column body;
alter table public.project_updates drop column created_by;

alter table public.cost_entries rename column incurred_on to date;
update public.cost_entries
set description = concat_ws(E'\n\n', nullif(description, ''), nullif(notes, ''));
alter table public.cost_entries drop column notes;
alter table public.cost_entries drop column created_by;

alter table public.bids
  add column subcontractor_name text not null default '',
  add column requested_date date,
  add column notes text not null default '';
update public.bids
set requested_date = created_at::date,
    notes = coalesce(description, ''),
    status = case status when 'submitted' then 'received' when 'accepted' then 'awarded' when 'declined' then 'rejected' else status end;
alter table public.bids drop column description;
alter table public.bids drop column submitted_at;

alter table public.payments rename column paid_at to paid_date;
alter table public.payments alter column paid_date type date using paid_date::date;
update public.payments set status = 'pending' where status = 'cancelled';

alter table public.time_entries
  add column worker_name text not null default '',
  add column worker_email text not null default '';
update public.time_entries t
set worker_name = coalesce(p.name, ''),
    worker_email = coalesce(p.email, u.email, '')
from auth.users u
left join public.profiles p on p.id = u.id
where t.user_id = u.id;
alter table public.time_entries drop column user_id;

alter table public.messages
  add column sender_name text not null default '',
  add column sender_email text not null default '',
  add column is_from_client boolean not null default false,
  add column read boolean not null default false;
update public.messages m
set sender_name = coalesce(p.name, ''),
    sender_email = coalesce(p.email, u.email, ''),
    is_from_client = coalesce(p.role = 'client', false)
from auth.users u
left join public.profiles p on p.id = u.id
where m.sender_id = u.id;
alter table public.messages rename column body to content;
alter table public.messages drop column sender_id;

alter table public.documents rename column file_path to file_url;
alter table public.documents drop column uploaded_by;
update public.documents
set category = case
  when category in ('contract', 'blueprint', 'permit', 'invoice', 'photo', 'other') then category
  else 'other'
end;

alter table public.leads
  add column city text not null default '',
  add column budget_range text not null default '',
  add column source text not null default 'website';
alter table public.leads rename column name to full_name;
alter table public.leads rename column project_type to service_needed;
alter table public.leads rename column message to description;

alter table public.notifications rename column read to is_read;
alter table public.notifications drop column project_id;
alter table public.notifications drop column record_id;

alter table public.projects drop column client_user_id;
alter table public.projects drop column target_completion;
alter table public.projects drop column created_by;
drop table public.project_financials;
drop table public.reviews;

alter table public.estimates drop constraint if exists estimates_status_check;
alter table public.estimates add constraint estimates_status_check
  check (status in ('draft', 'sent', 'approved'));
alter table public.change_orders drop constraint if exists change_orders_status_check;
alter table public.change_orders add constraint change_orders_status_check
  check (status in ('pending', 'approved', 'declined'));
alter table public.tasks drop constraint if exists tasks_status_check;
alter table public.tasks add constraint tasks_status_check
  check (status in ('todo', 'in_progress', 'done'));
alter table public.tasks add constraint tasks_priority_check
  check (priority in ('low', 'normal', 'high', 'urgent'));
alter table public.milestones drop constraint if exists milestones_status_check;
alter table public.milestones add constraint milestones_status_check
  check (status in ('upcoming', 'in_progress', 'completed'));
alter table public.bids drop constraint if exists bids_status_check;
alter table public.bids add constraint bids_status_check
  check (status in ('requested', 'received', 'awarded', 'rejected'));
alter table public.payments drop constraint if exists payments_status_check;
alter table public.payments add constraint payments_status_check
  check (status in ('pending', 'paid', 'overdue'));
alter table public.documents drop constraint if exists documents_category_check;
alter table public.documents add constraint documents_category_check
  check (category in ('contract', 'blueprint', 'permit', 'invoice', 'photo', 'other'));
alter table public.documents alter column category set default 'other';
alter table public.projects add constraint projects_budget_nonnegative check (budget >= 0);
alter table public.notifications drop constraint if exists notifications_type_check;

drop index if exists public.projects_client_user_idx;
drop index if exists public.projects_client_email_idx;
drop index if exists public.tasks_assigned_email_idx;
drop index if exists public.bids_assigned_email_idx;
drop index if exists public.milestones_project_date_idx;
drop index if exists public.tasks_project_date_idx;
drop index if exists public.updates_project_date_idx;
drop index if exists public.payments_due_date_idx;
drop index if exists public.time_entries_one_open_per_user_idx;
create index projects_client_email_idx on public.projects(lower(client_email));
create index tasks_assignee_email_idx on public.tasks(lower(assignee_email));
create index bids_subcontractor_email_idx on public.bids(lower(subcontractor_email));
create index milestones_project_dates_idx on public.milestones(project_id, start_date, end_date);
create index tasks_project_due_date_idx on public.tasks(project_id, due_date);
create index updates_project_date_idx on public.project_updates(project_id, update_date desc);
create index payments_due_date_idx on public.payments(due_date);
create unique index time_entries_one_open_per_worker_idx on public.time_entries(lower(worker_email)) where clock_out is null;

create or replace function public.create_profile_for_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, name, role)
  values (
    new.id,
    lower(new.email),
    coalesce(new.raw_user_meta_data ->> 'name', new.raw_user_meta_data ->> 'full_name', ''),
    case when lower(new.email) = 'jbdstarr@outlook.com' then 'admin'::public.app_role else 'client'::public.app_role end
  )
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.create_profile_for_auth_user();

create or replace function public.can_access_project(target_project uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin() or exists (
    select 1
    from public.projects p
    where p.id = target_project
      and (
        ((select public.my_role()) = 'client'
          and lower(coalesce(p.client_email, '')) = lower(coalesce((select auth.jwt() ->> 'email'), '')))
        or ((select public.my_role()) = 'subcontractor'
          and (
            exists (select 1 from public.tasks t where t.project_id = p.id and lower(t.assignee_email) = lower((select auth.jwt() ->> 'email')))
            or exists (select 1 from public.bids b where b.project_id = p.id and lower(b.subcontractor_email) = lower((select auth.jwt() ->> 'email')))
          ))
      )
  );
$$;

create or replace function public.guard_client_change_order_decision()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.my_role() = 'client' and not public.is_admin() then
    if old.status <> 'pending'
      or new.status not in ('approved', 'declined')
      or new.project_id is distinct from old.project_id
      or new.title is distinct from old.title
      or new.description is distinct from old.description
      or new.amount is distinct from old.amount
      or new.requested_date is distinct from old.requested_date
      or new.created_at is distinct from old.created_at
    then
      raise exception 'Clients may only approve or decline a pending change order';
    end if;
    new.approved_date := current_date;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger change_order_decision_guard before update on public.change_orders
for each row execute function public.guard_client_change_order_decision();

create or replace function public.guard_subcontractor_bid_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.my_role() = 'subcontractor' and not public.is_admin() then
    if new.id is distinct from old.id
      or new.project_id is distinct from old.project_id
      or new.trade is distinct from old.trade
      or new.subcontractor_name is distinct from old.subcontractor_name
      or new.subcontractor_email is distinct from old.subcontractor_email
      or new.requested_date is distinct from old.requested_date
      or new.created_at is distinct from old.created_at
      or new.amount is null
      or new.status <> 'received'
      or old.status not in ('requested', 'received')
    then
      raise exception 'Subcontractors may only submit or update their own bid';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger bid_update_guard before update on public.bids
for each row execute function public.guard_subcontractor_bid_update();

create or replace function public.guard_subcontractor_task_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.my_role() = 'subcontractor' and not public.is_admin() then
    if new.id is distinct from old.id
      or new.project_id is distinct from old.project_id
      or new.title is distinct from old.title
      or new.description is distinct from old.description
      or new.type is distinct from old.type
      or new.priority is distinct from old.priority
      or new.assignee_email is distinct from old.assignee_email
      or new.due_date is distinct from old.due_date
      or new.created_at is distinct from old.created_at
      or new.status not in ('in_progress', 'done')
    then
      raise exception 'Subcontractors may only update their assigned task status';
    end if;
    if new.status = 'done' then
      new.completed_date := current_date;
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger task_update_guard before update on public.tasks
for each row execute function public.guard_subcontractor_task_update();

create or replace function public.guard_time_entry_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.my_role() = 'subcontractor' and not public.is_admin() then
    if lower(old.worker_email) <> lower(coalesce((select auth.jwt() ->> 'email'), ''))
      or old.clock_out is not null
      or new.worker_name is distinct from old.worker_name
      or new.worker_email is distinct from old.worker_email
      or new.project_id is distinct from old.project_id
      or new.clock_in is distinct from old.clock_in
      or new.created_at is distinct from old.created_at
      or (new.clock_out is not null and new.clock_out > now())
    then
      raise exception 'You may only clock out your own open time entry';
    end if;
  end if;
  return new;
end;
$$;
create trigger time_entry_update_guard before update on public.time_entries
for each row execute function public.guard_time_entry_update();

create or replace function public.notify_admins()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  item_type text;
  item_title text;
  item_body text;
begin
  if tg_table_name = 'leads' then
    item_type := 'new_lead';
    item_title := 'New project inquiry';
    item_body := new.full_name || ' · ' || new.service_needed;
  elsif tg_table_name = 'bids' and new.status = 'received'
    and (tg_op = 'INSERT' or old.status is distinct from new.status or old.amount is distinct from new.amount) then
    item_type := 'bid_received';
    item_title := 'Bid received';
    item_body := new.trade || ' bid received';
  elsif tg_table_name = 'change_orders' and new.status in ('approved', 'declined') and old.status = 'pending' then
    item_type := 'change_order_decision';
    item_title := 'Change order ' || new.status;
    item_body := new.title;
  else
    return new;
  end if;
  insert into public.notifications(type, title, body)
  values (item_type, item_title, item_body);
  return new;
end;
$$;
create trigger notify_new_lead after insert on public.leads
for each row execute function public.notify_admins();
create trigger notify_bid_received after insert or update on public.bids
for each row execute function public.notify_admins();
create trigger notify_change_order_decision after update on public.change_orders
for each row execute function public.notify_admins();

revoke all on function public.guard_client_change_order_decision() from public, anon, authenticated;
revoke all on function public.guard_subcontractor_bid_update() from public, anon, authenticated;
revoke all on function public.guard_subcontractor_task_update() from public, anon, authenticated;
revoke all on function public.guard_time_entry_update() from public, anon, authenticated;
revoke all on function public.notify_admins() from public, anon, authenticated;

alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.estimates enable row level security;
alter table public.change_orders enable row level security;
alter table public.tasks enable row level security;
alter table public.milestones enable row level security;
alter table public.project_updates enable row level security;
alter table public.cost_entries enable row level security;
alter table public.bids enable row level security;
alter table public.payments enable row level security;
alter table public.time_entries enable row level security;
alter table public.messages enable row level security;
alter table public.documents enable row level security;
alter table public.leads enable row level security;
alter table public.notifications enable row level security;

create policy "Profiles are visible to their owner and admin" on public.profiles
for select to authenticated using (id = (select auth.uid()) or (select public.is_admin()));
create policy "Admin manages profiles" on public.profiles
for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "Project access is scoped by role" on public.projects
for select to authenticated using ((select public.can_access_project(id)));
create policy "Admin manages projects" on public.projects
for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "Clients and admin read estimates" on public.estimates
for select to authenticated using ((select public.is_admin()) or (
  (select public.my_role()) = 'client' and exists (
    select 1 from public.projects p where p.id = project_id
      and lower(coalesce(p.client_email, '')) = lower(coalesce((select auth.jwt() ->> 'email'), ''))
  )
));
create policy "Admin manages estimates" on public.estimates
for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "Clients and admin read change orders" on public.change_orders
for select to authenticated using ((select public.is_admin()) or (
  (select public.my_role()) = 'client' and exists (
    select 1 from public.projects p where p.id = project_id
      and lower(coalesce(p.client_email, '')) = lower(coalesce((select auth.jwt() ->> 'email'), ''))
  )
));
create policy "Clients decide pending change orders" on public.change_orders
for update to authenticated using (
  status = 'pending' and (select public.my_role()) = 'client' and exists (
    select 1 from public.projects p where p.id = project_id
      and lower(coalesce(p.client_email, '')) = lower(coalesce((select auth.jwt() ->> 'email'), ''))
  )
) with check (status in ('approved', 'declined'));
create policy "Admin manages change orders" on public.change_orders
for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "Assigned subcontractors and admin see tasks" on public.tasks
for select to authenticated using (
  (select public.is_admin())
  or ((select public.my_role()) = 'subcontractor' and lower(assignee_email) = lower((select auth.jwt() ->> 'email')))
);
create policy "Assigned subcontractors complete tasks" on public.tasks
for update to authenticated using (
  (select public.my_role()) = 'subcontractor'
  and lower(assignee_email) = lower((select auth.jwt() ->> 'email'))
) with check (
  (select public.my_role()) = 'subcontractor'
  and lower(assignee_email) = lower((select auth.jwt() ->> 'email'))
  and status in ('in_progress', 'done')
);
create policy "Admin manages tasks" on public.tasks
for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "Project milestones visible to authorized users" on public.milestones
for select to authenticated using ((select public.is_admin()) or (select public.can_access_project(project_id)));
create policy "Admin manages milestones" on public.milestones
for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "Clients and admin read project updates" on public.project_updates
for select to authenticated using ((select public.is_admin()) or (
  (select public.my_role()) = 'client' and exists (
    select 1 from public.projects p where p.id = project_id
      and lower(coalesce(p.client_email, '')) = lower(coalesce((select auth.jwt() ->> 'email'), ''))
  )
));
create policy "Admin manages project updates" on public.project_updates
for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "Only admin can access cost entries" on public.cost_entries
for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "Admin and assigned subcontractor read bids" on public.bids
for select to authenticated using (
  (select public.is_admin())
  or ((select public.my_role()) = 'subcontractor' and lower(subcontractor_email) = lower((select auth.jwt() ->> 'email')))
);
create policy "Assigned subcontractor submits own bid" on public.bids
for update to authenticated using (
  (select public.my_role()) = 'subcontractor'
  and lower(subcontractor_email) = lower((select auth.jwt() ->> 'email'))
) with check (
  (select public.my_role()) = 'subcontractor'
  and lower(subcontractor_email) = lower((select auth.jwt() ->> 'email'))
  and status = 'received'
);
create policy "Admin manages bids" on public.bids
for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "Payments visible to project client and admin" on public.payments
for select to authenticated using ((select public.is_admin()) or (
  (select public.my_role()) = 'client' and exists (
    select 1 from public.projects p where p.id = project_id
      and lower(coalesce(p.client_email, '')) = lower(coalesce((select auth.jwt() ->> 'email'), ''))
  )
));
create policy "Admin manages payments" on public.payments
for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "Admin and owner subcontractor read time entries" on public.time_entries
for select to authenticated using ((select public.is_admin()) or (
  (select public.my_role()) = 'subcontractor'
  and lower(worker_email) = lower((select auth.jwt() ->> 'email'))
));
create policy "Subcontractor clocks in for self" on public.time_entries
for insert to authenticated with check (
  (select public.my_role()) = 'subcontractor'
  and lower(worker_email) = lower((select auth.jwt() ->> 'email'))
  and clock_out is null
  and (project_id is null or (select public.can_access_project(project_id)))
);
create policy "Subcontractor clocks out own entry" on public.time_entries
for update to authenticated using (
  (select public.my_role()) = 'subcontractor'
  and lower(worker_email) = lower((select auth.jwt() ->> 'email'))
) with check (
  (select public.my_role()) = 'subcontractor'
  and lower(worker_email) = lower((select auth.jwt() ->> 'email'))
);
create policy "Admin manages time entries" on public.time_entries
for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "Project client and admin read messages" on public.messages
for select to authenticated using ((select public.is_admin()) or (
  (select public.my_role()) = 'client' and exists (
    select 1 from public.projects p where p.id = project_id
      and lower(coalesce(p.client_email, '')) = lower(coalesce((select auth.jwt() ->> 'email'), ''))
  )
));
create policy "Clients send project messages" on public.messages
for insert to authenticated with check (
  (select public.my_role()) = 'client'
  and is_from_client
  and lower(sender_email) = lower((select auth.jwt() ->> 'email'))
  and exists (
    select 1 from public.projects p where p.id = project_id
      and lower(coalesce(p.client_email, '')) = lower(coalesce((select auth.jwt() ->> 'email'), ''))
  )
);
create policy "Admin manages messages" on public.messages
for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "Client and admin see project documents" on public.documents
for select to authenticated using ((select public.is_admin()) or (
  (select public.my_role()) = 'client' and exists (
    select 1 from public.projects p where p.id = project_id
      and lower(coalesce(p.client_email, '')) = lower(coalesce((select auth.jwt() ->> 'email'), ''))
  )
));
create policy "Admin manages project documents" on public.documents
for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "Public can submit project inquiries" on public.leads
for insert to anon, authenticated with check (status = 'new');
create policy "Admin manages leads" on public.leads
for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "Only admin reads notifications" on public.notifications
for select to authenticated using ((select public.is_admin()));
create policy "Admin manages notifications" on public.notifications
for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

drop policy if exists "Admin can manage project file objects" on storage.objects;
drop policy if exists "Clients read files in their projects" on storage.objects;
create policy "Admin can manage project file objects" on storage.objects
for all to authenticated using (
  bucket_id = 'project-files' and (select public.is_admin())
) with check (
  bucket_id = 'project-files' and (select public.is_admin())
);
create policy "Clients read files in their projects" on storage.objects
for select to authenticated using (
  bucket_id = 'project-files'
  and (select public.my_role()) = 'client'
  and exists (
    select 1 from public.projects p
    where p.id::text = (storage.foldername(name))[1]
      and lower(coalesce(p.client_email, '')) = lower(coalesce((select auth.jwt() ->> 'email'), ''))
  )
);
