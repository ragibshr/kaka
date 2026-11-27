-- Kaka — tasks (to-do list)
alter table public.entries drop constraint if exists entries_category_check;
alter table public.entries add constraint entries_category_check
  check (category in ('work','food','finance','debt','health','social','career','note','task'));

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  entry_id uuid references public.entries(id) on delete set null,
  title text not null,
  notes text,
  due_date date,
  due_time time,
  priority text not null default 'normal' check (priority in ('high','normal','low')),
  status text not null default 'open' check (status in ('open','done')),
  done_at timestamptz
);

alter table public.tasks enable row level security;
drop policy if exists tasks_owner on public.tasks;
create policy tasks_owner on public.tasks for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop trigger if exists trg_tasks_updated_at on public.tasks;
create trigger trg_tasks_updated_at before update on public.tasks
  for each row execute function public.set_updated_at();
create index if not exists idx_tasks_user on public.tasks (user_id);
create index if not exists idx_tasks_user_status_due on public.tasks (user_id, status, due_date);
create index if not exists idx_tasks_entry on public.tasks (entry_id);
