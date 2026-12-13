create extension if not exists pgcrypto;

create type public.app_role as enum ('admin', 'client', 'subcontractor');
create type public.project_status as enum (
  'lead_received', 'consultation_scheduled', 'estimate_sent', 'contract_signed',
  'materials_ordered', 'construction_started', 'inspection_stage',
  'final_walkthrough', 'completed'
);
create type public.task_type as enum ('task', 'punch_item');
create type public.cost_category as enum ('materials', 'labor', 'subcontractor', 'equipment', 'other');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null default '',
  role public.app_role not null default 'client',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_admin_email_only check (
    (role = 'admin') = (lower(email) = 'jbdstarr@outlook.com')
  )
);

create or replace function public.create_profile_for_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    lower(new.email),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    case when lower(new.email) = 'jbdstarr@outlook.com' then 'admin'::public.app_role else 'client'::public.app_role end
  )
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.create_profile_for_auth_user();
revoke all on function public.create_profile_for_auth_user() from public, anon, authenticated;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.email = 'jbdstarr@outlook.com'
      and lower(coalesce((select auth.jwt() ->> 'email'), '')) = p.email
      and p.role = 'admin'
  );
$$;

create or replace function public.my_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from public.profiles p where p.id = (select auth.uid());
$$;

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text not null,
  client_name text,
  client_email text,
  client_user_id uuid references auth.users(id) on delete set null,
  status public.project_status not null default 'lead_received',
  start_date date,
  target_completion date,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.project_financials (
  project_id uuid primary key references public.projects(id) on delete cascade,
  budget numeric(12,2) not null default 0 check (budget >= 0),
  outstanding numeric(12,2) not null default 0 check (outstanding >= 0),
  updated_at timestamptz not null default now()
);

create table public.estimates (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null,
  description text,
  amount numeric(12,2) not null check (amount >= 0),
  status text not null default 'draft' check (status in ('draft', 'sent', 'accepted', 'declined', 'expired')),
  valid_until date,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.change_orders (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null,
  description text,
  amount numeric(12,2) not null check (amount >= 0),
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  requested_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null,
  description text,
  type public.task_type not null default 'task',
  status text not null default 'open' check (status in ('open', 'in_progress', 'done', 'cancelled')),
  assigned_to_email text,
  due_date date,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.milestones (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null,
  description text,
  due_date date not null,
  status text not null default 'upcoming' check (status in ('upcoming', 'in_progress', 'complete', 'delayed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.project_updates (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null,
  body text not null,
  photo_paths text[] not null default '{}',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.cost_entries (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  description text not null,
  category public.cost_category not null,
  amount numeric(12,2) not null check (amount >= 0),
  incurred_on date not null default (now() at time zone 'America/Toronto')::date,
  vendor text,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.bids (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  trade text not null,
  description text,
  subcontractor_email text not null,
  amount numeric(12,2) check (amount is null or amount >= 0),
  status text not null default 'requested' check (status in ('requested', 'submitted', 'accepted', 'declined')),
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  description text not null,
  amount numeric(12,2) not null check (amount >= 0),
  due_date date,
  status text not null default 'pending' check (status in ('pending', 'paid', 'overdue', 'cancelled')),
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.time_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  clock_in timestamptz not null default now(),
  clock_out timestamptz,
  hours numeric(8,2) generated always as (
    case when clock_out is null then null else round((extract(epoch from (clock_out - clock_in)) / 3600)::numeric, 2) end
  ) stored,
  notes text,
  created_at timestamptz not null default now(),
  check (clock_out is null or clock_out >= clock_in)
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (length(trim(body)) > 0),
  created_at timestamptz not null default now()
);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null,
  category text not null default 'project document',
  file_path text not null,
  file_url text,
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  phone text,
  project_type text not null,
  message text not null,
  status text not null default 'new' check (status in ('new', 'contacted', 'qualified', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('change_order_decision', 'bid_submitted', 'new_lead')),
  title text not null,
  body text not null,
  project_id uuid references public.projects(id) on delete cascade,
  record_id uuid,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete set null,
  client_name text not null,
  rating smallint not null check (rating between 1 and 5),
  body text not null,
  published boolean not null default false,
  created_at timestamptz not null default now()
);

create index projects_client_user_idx on public.projects(client_user_id);
create index projects_client_email_idx on public.projects(lower(client_email));
create index tasks_assigned_email_idx on public.tasks(lower(assigned_to_email));
create index bids_assigned_email_idx on public.bids(lower(subcontractor_email));
create index milestones_project_date_idx on public.milestones(project_id, due_date);
create index tasks_project_date_idx on public.tasks(project_id, due_date);
create index updates_project_date_idx on public.project_updates(project_id, created_at desc);
create index payments_due_date_idx on public.payments(due_date);
create unique index time_entries_one_open_per_user_idx on public.time_entries(user_id) where clock_out is null;

create or replace function public.can_access_project(target_project uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin() or exists (
    select 1 from public.projects p
    where p.id = target_project
      and (
        (
          public.my_role() = 'client'
          and (
            p.client_user_id = (select auth.uid())
            or lower(coalesce(p.client_email, '')) = lower(coalesce((select auth.jwt() ->> 'email'), ''))
          )
        )
        or (
          public.my_role() = 'subcontractor'
          and (
            exists (select 1 from public.tasks t where t.project_id = p.id and lower(t.assigned_to_email) = lower((select auth.jwt() ->> 'email')))
            or exists (select 1 from public.bids b where b.project_id = p.id and lower(b.subcontractor_email) = lower((select auth.jwt() ->> 'email')))
          )
        )
      )
  );
$$;
revoke all on function public.is_admin() from public, anon;
revoke all on function public.my_role() from public, anon;
revoke all on function public.can_access_project(uuid) from public, anon;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.my_role() to authenticated;
grant execute on function public.can_access_project(uuid) to authenticated;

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
      or new.title is distinct from old.title
      or new.description is distinct from old.description
      or new.amount is distinct from old.amount
      or new.project_id is distinct from old.project_id
      or new.requested_by is distinct from old.requested_by
      or new.created_at is distinct from old.created_at
    then
      raise exception 'Clients may only approve or decline a pending change order';
    end if;
    new.decided_at := now();
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger change_order_decision_guard before update on public.change_orders
for each row execute function public.guard_client_change_order_decision();
revoke all on function public.guard_client_change_order_decision() from public, anon, authenticated;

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
      or new.description is distinct from old.description
      or new.subcontractor_email is distinct from old.subcontractor_email
      or new.created_at is distinct from old.created_at
      or new.amount is null
      or new.status not in ('submitted')
      or old.status not in ('requested', 'submitted')
    then
      raise exception 'Subcontractors may only submit or update their own bid amount';
    end if;
    new.submitted_at := now();
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger bid_update_guard before update on public.bids
for each row execute function public.guard_subcontractor_bid_update();
revoke all on function public.guard_subcontractor_bid_update() from public, anon, authenticated;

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
      or new.assigned_to_email is distinct from old.assigned_to_email
      or new.due_date is distinct from old.due_date
      or new.created_at is distinct from old.created_at
      or new.status <> 'done'
    then
      raise exception 'Subcontractors may only mark their assigned tasks done';
    end if;
    new.completed_at := now();
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger task_update_guard before update on public.tasks
for each row execute function public.guard_subcontractor_task_update();
revoke all on function public.guard_subcontractor_task_update() from public, anon, authenticated;

create or replace function public.guard_time_entry_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.my_role() = 'subcontractor' and not public.is_admin() then
    if old.user_id <> (select auth.uid())
      or old.clock_out is not null
      or new.user_id is distinct from old.user_id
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
revoke all on function public.guard_time_entry_update() from public, anon, authenticated;

create or replace function public.notify_admins()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  item_title text;
  item_body text;
  item_type text;
  item_project uuid;
begin
  if tg_table_name = 'leads' then
    item_type := 'new_lead';
    item_title := 'New project inquiry';
    item_body := new.name || ' · ' || new.project_type;
    item_project := null;
  elsif tg_table_name = 'bids' and new.status = 'submitted' and (tg_op = 'INSERT' or old.status is distinct from new.status or old.amount is distinct from new.amount) then
    item_type := 'bid_submitted';
    item_title := 'Bid submitted';
    item_body := new.trade || ' bid received';
    item_project := new.project_id;
  elsif tg_table_name = 'change_orders' and new.status in ('approved', 'declined') and old.status = 'pending' then
    item_type := 'change_order_decision';
    item_title := 'Change order ' || new.status;
    item_body := new.title;
    item_project := new.project_id;
  else
    return new;
  end if;
  insert into public.notifications(type, title, body, project_id, record_id)
  values (item_type, item_title, item_body, item_project, new.id);
  return new;
end;
$$;
create trigger notify_new_lead after insert on public.leads
for each row execute function public.notify_admins();
create trigger notify_bid_submitted after insert or update on public.bids
for each row execute function public.notify_admins();
create trigger notify_change_order_decision after update on public.change_orders
for each row execute function public.notify_admins();
revoke all on function public.notify_admins() from public, anon, authenticated;

alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.project_financials enable row level security;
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
alter table public.reviews enable row level security;

create policy "Profiles are visible to their owner and admin" on public.profiles
for select to authenticated using (id = (select auth.uid()) or (select public.is_admin()));
create policy "Admin manages profiles" on public.profiles
for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "Project access is scoped by role" on public.projects
for select to authenticated using ((select public.can_access_project(id)));
create policy "Admin manages projects" on public.projects
for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "Project financials visible to client and admin" on public.project_financials
for select to authenticated using (
  (select public.is_admin())
  or (
    (select public.my_role()) = 'client'
    and exists (
      select 1 from public.projects p
      where p.id = project_id and (
        p.client_user_id = (select auth.uid())
        or lower(coalesce(p.client_email, '')) = lower(coalesce((select auth.jwt() ->> 'email'), ''))
      )
    )
  )
);
create policy "Admin manages project financials" on public.project_financials
for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "Project estimates visible to client and admin" on public.estimates
for select to authenticated using ((select public.is_admin()) or (
  (select public.my_role()) = 'client' and exists (
    select 1 from public.projects p where p.id = project_id and (
      p.client_user_id = (select auth.uid())
      or lower(coalesce(p.client_email, '')) = lower(coalesce((select auth.jwt() ->> 'email'), ''))
    )
  )
));
create policy "Admin manages estimates" on public.estimates
for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "Change orders visible to project client and admin" on public.change_orders
for select to authenticated using ((select public.is_admin()) or (
  (select public.my_role()) = 'client' and exists (
    select 1 from public.projects p where p.id = project_id and (
      p.client_user_id = (select auth.uid())
      or lower(coalesce(p.client_email, '')) = lower(coalesce((select auth.jwt() ->> 'email'), ''))
    )
  )
));
create policy "Clients decide their pending change orders" on public.change_orders
for update to authenticated using (
  status = 'pending' and (select public.my_role()) = 'client' and exists (
    select 1 from public.projects p where p.id = project_id and (
      p.client_user_id = (select auth.uid())
      or lower(coalesce(p.client_email, '')) = lower(coalesce((select auth.jwt() ->> 'email'), ''))
    )
  )
) with check (status in ('approved', 'declined'));
create policy "Admin manages change orders" on public.change_orders
for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "Assigned subcontractors and admin see tasks" on public.tasks
for select to authenticated using (
  (select public.is_admin())
  or ((select public.my_role()) = 'subcontractor' and lower(assigned_to_email) = lower((select auth.jwt() ->> 'email')))
);
create policy "Assigned subcontractors complete tasks" on public.tasks
for update to authenticated using (
  (select public.my_role()) = 'subcontractor'
  and lower(assigned_to_email) = lower((select auth.jwt() ->> 'email'))
) with check (
  (select public.my_role()) = 'subcontractor'
  and lower(assigned_to_email) = lower((select auth.jwt() ->> 'email'))
  and status = 'done'
);
create policy "Admin manages tasks" on public.tasks
for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "Project milestones visible to authorized users" on public.milestones
for select to authenticated using (
  (select public.is_admin())
  or ((select public.my_role()) = 'subcontractor' and (select public.can_access_project(project_id)))
  or ((select public.my_role()) = 'client' and exists (
    select 1 from public.projects p where p.id = project_id and (
      p.client_user_id = (select auth.uid())
      or lower(coalesce(p.client_email, '')) = lower(coalesce((select auth.jwt() ->> 'email'), ''))
    )
  ))
);
create policy "Admin manages milestones" on public.milestones
for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "Client and admin read project updates" on public.project_updates
for select to authenticated using (
  (select public.is_admin())
  or ((select public.my_role()) = 'client' and exists (
    select 1 from public.projects p where p.id = project_id and (
      p.client_user_id = (select auth.uid())
      or lower(coalesce(p.client_email, '')) = lower(coalesce((select auth.jwt() ->> 'email'), ''))
    )
  ))
);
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
  and status = 'submitted'
);
create policy "Admin manages bids" on public.bids
for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "Payments visible to project client and admin" on public.payments
for select to authenticated using ((select public.is_admin()) or (
  (select public.my_role()) = 'client' and exists (
    select 1 from public.projects p where p.id = project_id and (
      p.client_user_id = (select auth.uid())
      or lower(coalesce(p.client_email, '')) = lower(coalesce((select auth.jwt() ->> 'email'), ''))
    )
  )
));
create policy "Admin manages payments" on public.payments
for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "Admin and owner subcontractor read time entries" on public.time_entries
for select to authenticated using ((select public.is_admin()) or (
  (select public.my_role()) = 'subcontractor' and user_id = (select auth.uid())
));
create policy "Subcontractor clocks in for self" on public.time_entries
for insert to authenticated with check (
  (select public.my_role()) = 'subcontractor' and user_id = (select auth.uid())
  and (project_id is null or (select public.can_access_project(project_id)))
);
create policy "Subcontractor clocks out own entry" on public.time_entries
for update to authenticated using (
  (select public.my_role()) = 'subcontractor' and user_id = (select auth.uid())
) with check ((select public.my_role()) = 'subcontractor' and user_id = (select auth.uid()));
create policy "Admin manages time entries" on public.time_entries
for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "Project client and admin read messages" on public.messages
for select to authenticated using ((select public.is_admin()) or (
  (select public.my_role()) = 'client' and exists (
    select 1 from public.projects p where p.id = project_id and (
      p.client_user_id = (select auth.uid())
      or lower(coalesce(p.client_email, '')) = lower(coalesce((select auth.jwt() ->> 'email'), ''))
    )
  )
));
create policy "Project client sends messages" on public.messages
for insert to authenticated with check (
  sender_id = (select auth.uid())
  and (select public.my_role()) = 'client'
  and exists (
    select 1 from public.projects p where p.id = project_id and (
      p.client_user_id = (select auth.uid())
      or lower(coalesce(p.client_email, '')) = lower(coalesce((select auth.jwt() ->> 'email'), ''))
    )
  )
);
create policy "Admin manages messages" on public.messages
for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "Client and admin see project documents" on public.documents
for select to authenticated using ((select public.is_admin()) or (
  (select public.my_role()) = 'client' and exists (
    select 1 from public.projects p where p.id = project_id and (
      p.client_user_id = (select auth.uid())
      or lower(coalesce(p.client_email, '')) = lower(coalesce((select auth.jwt() ->> 'email'), ''))
    )
  )
));
create policy "Admin uploads project documents" on public.documents
for insert to authenticated with check ((select public.is_admin()) and uploaded_by = (select auth.uid()));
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

create policy "Only admin manages reviews" on public.reviews
for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('project-files', 'project-files', false, 52428800, array[
  'image/jpeg', 'image/png', 'image/webp', 'application/pdf',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
])
on conflict (id) do nothing;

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
      and (
        p.client_user_id = (select auth.uid())
        or lower(coalesce(p.client_email, '')) = lower(coalesce((select auth.jwt() ->> 'email'), ''))
      )
  )
);
