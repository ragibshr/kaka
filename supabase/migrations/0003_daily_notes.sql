-- Kaka — one row per user per local day:
--   digest   = short summary of that day's chat + entries (written the next morning)
--   briefing = Adriana's morning briefing shown when the app is first opened that day
create table if not exists public.daily_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  day date not null,
  digest text,
  digest_at timestamptz,
  briefing text,
  briefing_at timestamptz,
  unique (user_id, day)
);

alter table public.daily_notes enable row level security;
drop policy if exists daily_notes_owner on public.daily_notes;
create policy daily_notes_owner on public.daily_notes for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop trigger if exists trg_daily_notes_updated_at on public.daily_notes;
create trigger trg_daily_notes_updated_at before update on public.daily_notes
  for each row execute function public.set_updated_at();
create index if not exists idx_daily_notes_user_day on public.daily_notes (user_id, day desc);
