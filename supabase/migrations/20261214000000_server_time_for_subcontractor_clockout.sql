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
    then
      raise exception 'You may only clock out your own open time entry';
    end if;

    if new.clock_out is not null then
      new.clock_out := now();
    end if;
  end if;
  return new;
end;
$$;
