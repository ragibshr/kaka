-- Kaka v3: settings, push notifications, reminders, budgets, projects, goals

-- ── Settings (one row per user) ─────────────────────────────
create table if not exists public.user_settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  timezone text not null default 'Asia/Dubai',
  currency text not null default 'AED',
  reminder_time time not null default '09:00',       -- for tasks that have a date but no time
  reminder_minutes_before int not null default 30,    -- for tasks that have a time
  voice_enabled boolean not null default true,
  voice_rate numeric not null default 1.0,
  pin_hash text,
  pin_lock_minutes int not null default 5
);

-- ── Web push subscriptions ─────────────────────────────────
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text
);

-- ── Task reminders ─────────────────────────────────────────
alter table public.tasks add column if not exists remind_at timestamptz;
alter table public.tasks add column if not exists reminded_at timestamptz;
create index if not exists idx_tasks_remind on public.tasks (remind_at) where status = 'open' and reminded_at is null and deleted_at is null;

-- ── Money: budget category, remittance in BDT, projects ────
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  name text not null,
  description text,
  budget numeric,
  currency text not null default 'AED',
  status text not null default 'active' check (status in ('active','closed'))
);
alter table public.finance_logs add column if not exists category text;
alter table public.finance_logs add column if not exists amount_bdt numeric;
alter table public.finance_logs add column if not exists rate numeric;
alter table public.finance_logs add column if not exists project_id uuid references public.projects(id) on delete set null;
create index if not exists idx_fin_project on public.finance_logs (project_id);
create index if not exists idx_fin_user_cat on public.finance_logs (user_id, category);

create table if not exists public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  category text not null,
  monthly_limit numeric not null check (monthly_limit > 0),
  currency text not null default 'AED',
  unique (user_id, category)
);

-- alerts already sent (so a budget warning is sent once per month and level)
create table if not exists public.sent_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  key text not null,
  unique (user_id, key)
);

-- ── Goals & habits ─────────────────────────────────────────
create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  title text not null,
  metric text not null default 'custom' check (metric in ('exercise','sleep','custom')),
  times_per_week int not null default 7 check (times_per_week between 1 and 7),
  target_value numeric,          -- e.g. 7 (hours of sleep)
  active boolean not null default true
);
create table if not exists public.goal_checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  goal_id uuid not null references public.goals(id) on delete cascade,
  day date not null,
  unique (goal_id, day)
);

-- ── RLS + triggers for the new tables ──────────────────────
do $$
declare t text;
begin
  foreach t in array array['user_settings','push_subscriptions','projects','budgets','sent_alerts','goals','goal_checkins']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t||'_owner', t);
    execute format('create policy %I on public.%I for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t||'_owner', t);
    execute format('drop trigger if exists %I on public.%I', 'trg_'||t||'_updated_at', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', 'trg_'||t||'_updated_at', t);
  end loop;
end $$;
create index if not exists idx_push_user on public.push_subscriptions (user_id);
create index if not exists idx_projects_user on public.projects (user_id);
create index if not exists idx_budgets_user on public.budgets (user_id);
create index if not exists idx_goals_user on public.goals (user_id);
create index if not exists idx_checkins_goal_day on public.goal_checkins (goal_id, day);
create index if not exists idx_checkins_user on public.goal_checkins (user_id);
create index if not exists idx_alerts_user on public.sent_alerts (user_id);

-- remittance (money sent home) is its own finance type
alter table public.finance_logs drop constraint if exists finance_logs_type_check;
alter table public.finance_logs add constraint finance_logs_type_check
  check (type in ('expense','income','transfer','remittance'));

-- which voice Adriana uses: the phone's own Bengali voice, or Gemini's (female) cloud voice
alter table public.user_settings add column if not exists voice_source text not null default 'device'
  check (voice_source in ('device','cloud'));
