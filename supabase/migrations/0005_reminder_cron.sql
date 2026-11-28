-- Kaka v3: reminders via Supabase cron.
-- Every minute pg_cron collects due task reminders (joined with the user's push devices),
-- marks them as sent, and POSTs them to the app's /api/cron/tick, which sends the web pushes.
-- The shared secret lives in Vault as 'kaka_tick_secret' (created outside this file, never in git).

create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function public.kaka_collect_due_reminders()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare result jsonb;
begin
  with due as (
    update public.tasks t
       set reminded_at = now()
     where t.status = 'open' and t.deleted_at is null
       and t.reminded_at is null and t.remind_at is not null
       and t.remind_at <= now() + interval '30 seconds'
       and t.remind_at > now() - interval '6 hours'
    returning t.id, t.user_id, t.title, t.due_date, t.due_time, t.priority
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'task_id', d.id, 'title', d.title, 'due_date', d.due_date, 'due_time', d.due_time,
           'priority', d.priority, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]'::jsonb)
    into result
    from due d join public.push_subscriptions s on s.user_id = d.user_id;
  return result;
end $$;
revoke all on function public.kaka_collect_due_reminders() from public, anon, authenticated;

create or replace function public.kaka_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare items jsonb; secret text;
begin
  items := public.kaka_collect_due_reminders();
  if jsonb_array_length(items) = 0 then return; end if;
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'kaka_tick_secret';
  perform net.http_post(
    url := 'https://kaka-one-nu.vercel.app/api/cron/tick',
    body := jsonb_build_object('reminders', items),
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || secret),
    timeout_milliseconds := 20000
  );
end $$;
revoke all on function public.kaka_tick() from public, anon, authenticated;

-- the tick endpoint reports dead push endpoints (HTTP 404/410) back here
create or replace function public.kaka_drop_push(p_endpoint text, p_secret text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_secret is null or p_secret <> (select decrypted_secret from vault.decrypted_secrets where name = 'kaka_tick_secret') then
    raise exception 'forbidden';
  end if;
  delete from public.push_subscriptions where endpoint = p_endpoint;
end $$;
revoke all on function public.kaka_drop_push(text, text) from public;
grant execute on function public.kaka_drop_push(text, text) to anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'kaka-tick';
select cron.schedule('kaka-tick', '* * * * *', 'select public.kaka_tick()');
