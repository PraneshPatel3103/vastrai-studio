-- =====================================================================
-- VastrAI Studio — Supabase schema
-- Run once in Supabase Dashboard → SQL Editor (as the postgres role).
-- Safe to re-run: uses IF NOT EXISTS / CREATE OR REPLACE where possible.
--
-- Prerequisites (Dashboard → Database → Extensions): pg_cron, pg_net.
-- After running, set the two app_config rows at the bottom (site URL + cron secret).
-- =====================================================================

create extension if not exists pgcrypto;
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- ---------------------------------------------------------------------
-- TABLES
-- ---------------------------------------------------------------------

create table if not exists public.profiles (
  id                uuid primary key references auth.users (id) on delete cascade,
  email             text,
  shop_name         text,
  -- The phone number that claimed a trial. UNIQUE: one trial per phone.
  -- If a user signs up with a phone already used, phone stays NULL and the
  -- number they typed is kept in contact_phone (no trial credits are granted).
  phone             text unique,
  contact_phone     text,
  plan_status       text not null default 'trial' check (plan_status in ('trial', 'active_pro', 'expired')),
  trial_starts_at   timestamptz not null default now(),
  trial_expires_at  timestamptz not null default now() + interval '24 hours',
  trial_granted     boolean not null default true,
  pro_expires_at    timestamptz,
  credits_remaining int not null default 5 check (credits_remaining >= 0),
  signup_ip_hash    text,
  created_at        timestamptz not null default now()
);
create index if not exists profiles_signup_ip_hash_idx on public.profiles (signup_ip_hash);
create index if not exists profiles_pro_expires_idx on public.profiles (pro_expires_at);

create table if not exists public.generations (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references public.profiles (id) on delete cascade,
  mode        text check (mode in ('ai_tryon', 'studio')),
  preset_id   text,
  output_path text,
  thumb_path  text,
  sku_code    text,
  fabric      text,
  price       text,
  sizes       text[],
  aspect      text,
  created_at  timestamptz not null default now()
);
create index if not exists generations_user_created_idx on public.generations (user_id, created_at desc);

create table if not exists public.payments (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid references public.profiles (id) on delete cascade,
  provider        text not null check (provider in ('cashfree', 'upi_manual')),
  order_id        text not null unique,
  amount_paise    int not null,
  utr             text unique,
  screenshot_path text,
  status          text not null default 'pending' check (status in ('pending', 'paid', 'rejected', 'failed')),
  reject_reason   text,
  raw             jsonb,
  reviewed_by     text,
  submitted_at    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists payments_user_idx on public.payments (user_id, created_at desc);
create index if not exists payments_status_idx on public.payments (status, created_at desc);

create table if not exists public.daily_usage (
  day      date primary key,
  ai_count int not null default 0
);

-- Private key/value config read only by SECURITY DEFINER cron helpers.
create table if not exists public.app_config (
  key   text primary key,
  value text not null
);

-- updated_at trigger for payments
create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists payments_touch on public.payments;
create trigger payments_touch before update on public.payments
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- ROW LEVEL SECURITY
-- Users can only SELECT their own rows. No user-facing write policies exist:
-- every write goes through API routes using the service role, or through the
-- SECURITY DEFINER functions below (executable by service_role only).
-- ---------------------------------------------------------------------
alter table public.profiles    enable row level security;
alter table public.generations enable row level security;
alter table public.payments    enable row level security;
alter table public.daily_usage enable row level security;
alter table public.app_config  enable row level security;

drop policy if exists "profiles: read own" on public.profiles;
create policy "profiles: read own" on public.profiles
  for select to authenticated using (id = auth.uid());

drop policy if exists "generations: read own" on public.generations;
create policy "generations: read own" on public.generations
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "payments: read own" on public.payments;
create policy "payments: read own" on public.payments
  for select to authenticated using (user_id = auth.uid());

-- Belt and braces: strip write privileges from client roles entirely.
revoke insert, update, delete, truncate on public.profiles, public.generations, public.payments
  from anon, authenticated;
revoke all on public.daily_usage, public.app_config from anon, authenticated;
grant select on public.profiles, public.generations, public.payments to authenticated;

-- Realtime: users receive changes to their own payments (RLS applies).
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'payments'
  ) then
    alter publication supabase_realtime add table public.payments;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- FUNCTIONS (SECURITY DEFINER, service_role only)
-- ---------------------------------------------------------------------

create or replace function public.ist_today() returns date
language sql stable set search_path = public as $$
  select (now() at time zone 'Asia/Kolkata')::date;
$$;

create or replace function public.effective_plan(p_user_id uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare
  p public.profiles%rowtype;
begin
  select * into p from public.profiles where id = p_user_id;
  if not found then
    return 'expired';
  end if;
  if p.pro_expires_at is not null and p.pro_expires_at > now() then
    return 'active_pro';
  end if;
  if p.trial_expires_at > now() and p.credits_remaining > 0 then
    return 'trial';
  end if;
  return 'expired';
end $$;

create or replace function public.decrement_credit_safe(p_user_id uuid, p_cap int) returns int
language plpgsql security definer set search_path = public as $$
declare
  p public.profiles%rowtype;
  v_plan text;
  v_count int;
begin
  -- Row lock serialises concurrent generations for the same user.
  select * into p from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'PLAN_EXPIRED' using errcode = 'P0001', detail = 'profile not found';
  end if;

  if p.pro_expires_at is not null and p.pro_expires_at > now() then
    v_plan := 'active_pro';
  elsif p.trial_expires_at > now() then
    v_plan := 'trial';
  else
    v_plan := 'expired';
  end if;

  if v_plan = 'expired' then
    raise exception 'PLAN_EXPIRED' using errcode = 'P0001';
  end if;
  if p.credits_remaining <= 0 then
    raise exception 'NO_CREDITS' using errcode = 'P0001';
  end if;
  if p_cap is null or p_cap < 1 then
    raise exception 'GLOBAL_CAP_REACHED' using errcode = 'P0001';
  end if;

  -- Atomic upsert that only increments while below the cap.
  insert into public.daily_usage as d (day, ai_count)
  values (public.ist_today(), 1)
  on conflict (day) do update
    set ai_count = d.ai_count + 1
    where d.ai_count < p_cap
  returning d.ai_count into v_count;

  if v_count is null then
    raise exception 'GLOBAL_CAP_REACHED' using errcode = 'P0001';
  end if;

  update public.profiles
     set credits_remaining = credits_remaining - 1
   where id = p_user_id
  returning credits_remaining into v_count;

  return v_count;
end $$;

create or replace function public.refund_credit(p_user_id uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_credits int;
begin
  update public.profiles
     set credits_remaining = credits_remaining + 1
   where id = p_user_id
  returning credits_remaining into v_credits;

  update public.daily_usage
     set ai_count = greatest(ai_count - 1, 0)
   where day = public.ist_today();

  return coalesce(v_credits, 0);
end $$;

create or replace function public.activate_pro_pass(p_order_id text, p_reviewer text default null)
returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  pay public.payments%rowtype;
  v_expires timestamptz;
begin
  select * into pay from public.payments where order_id = p_order_id for update;
  if not found then
    raise exception 'PAYMENT_NOT_FOUND' using errcode = 'P0001';
  end if;

  -- Idempotent: a payment that is already paid never grants twice.
  if pay.status = 'paid' then
    select pro_expires_at into v_expires from public.profiles where id = pay.user_id;
    return v_expires;
  end if;

  update public.payments
     set status = 'paid',
         reviewed_by = coalesce(p_reviewer, reviewed_by),
         reject_reason = null
   where id = pay.id;

  update public.profiles
     set pro_expires_at = greatest(now(), coalesce(pro_expires_at, now())) + interval '30 days',
         -- Orders made at the old ₹499 price keep the 60 credits they were promised.
         credits_remaining = credits_remaining + case when pay.amount_paise <= 49900 then 60 else 40 end,
         plan_status = 'active_pro'
   where id = pay.user_id
  returning pro_expires_at into v_expires;

  return v_expires;
end $$;

create or replace function public.reject_payment(p_order_id text, p_reason text, p_reviewer text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  pay public.payments%rowtype;
begin
  select * into pay from public.payments where order_id = p_order_id for update;
  if not found then
    raise exception 'PAYMENT_NOT_FOUND' using errcode = 'P0001';
  end if;
  if pay.status <> 'pending' then
    raise exception 'PAYMENT_NOT_PENDING' using errcode = 'P0001';
  end if;
  update public.payments
     set status = 'rejected',
         reject_reason = left(coalesce(p_reason, 'Payment could not be verified'), 300),
         reviewed_by = p_reviewer
   where id = pay.id;
end $$;

-- Nightly refresh so plan_status mirrors the timestamps (UI uses timestamps directly).
create or replace function public.refresh_plan_status() returns int
language plpgsql security definer set search_path = public as $$
declare
  v_rows int;
begin
  update public.profiles p
     set plan_status = case
       when p.pro_expires_at is not null and p.pro_expires_at > now() then 'active_pro'
       when p.trial_expires_at > now() and p.credits_remaining > 0 then 'trial'
       else 'expired'
     end
   where p.plan_status is distinct from case
       when p.pro_expires_at is not null and p.pro_expires_at > now() then 'active_pro'
       when p.trial_expires_at > now() and p.credits_remaining > 0 then 'trial'
       else 'expired'
     end;
  get diagnostics v_rows = row_count;
  return v_rows;
end $$;

-- Storage objects that should be deleted. Supabase blocks direct SQL deletes
-- on storage.objects, so /api/cron/cleanup removes these via the Storage API
-- and then calls cleanup_finalize().
create or replace function public.cleanup_candidates()
returns table (bucket text, path text, reason text)
language sql stable security definer set search_path = public, storage as $$
  -- 1) tmp/ objects older than 24 h (AI results of non-Pro users)
  select o.bucket_id::text, o.name::text, 'tmp_24h'
    from storage.objects o
   where o.bucket_id = 'catalog'
     and o.name like 'tmp/%'
     and o.created_at < now() - interval '24 hours'
  union all
  -- 2) cloud history of accounts whose Pro expired more than 30 days ago
  select 'catalog', x.p, 'pro_expired_30d'
    from public.generations g
    join public.profiles pr on pr.id = g.user_id
    cross join lateral (values (g.output_path), (g.thumb_path)) as x(p)
   where pr.pro_expires_at is not null
     and pr.pro_expires_at < now() - interval '30 days'
     and x.p is not null
     and x.p not like 'tmp/%'
  union all
  -- 3) payment screenshots 30 days after approval / rejection
  select 'payments', pay.screenshot_path, 'payment_screenshot_30d'
    from public.payments pay
   where pay.screenshot_path is not null
     and pay.status in ('paid', 'rejected')
     and pay.updated_at < now() - interval '30 days'
  limit 1000;
$$;

create or replace function public.cleanup_finalize() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_gen int; v_tmp int; v_shots int; v_attempts int;
begin
  delete from public.generations g
   using public.profiles pr
   where pr.id = g.user_id
     and pr.pro_expires_at is not null
     and pr.pro_expires_at < now() - interval '30 days';
  get diagnostics v_gen = row_count;

  delete from public.generations
   where output_path like 'tmp/%' and created_at < now() - interval '24 hours';
  get diagnostics v_tmp = row_count;

  update public.payments
     set screenshot_path = null
   where screenshot_path is not null
     and status in ('paid', 'rejected')
     and updated_at < now() - interval '30 days';
  get diagnostics v_shots = row_count;

  -- Abandoned UPI attempts (QR shown, no UTR ever submitted)
  delete from public.payments
   where provider = 'upi_manual' and status = 'pending' and utr is null
     and created_at < now() - interval '48 hours';
  get diagnostics v_attempts = row_count;

  return jsonb_build_object('history_rows', v_gen, 'tmp_rows', v_tmp,
                            'screenshots', v_shots, 'abandoned_attempts', v_attempts);
end $$;

-- Called by pg_cron: pings the app's cleanup route through pg_net.
create or replace function public.trigger_storage_cleanup() returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_url text;
  v_secret text;
begin
  select value into v_url from public.app_config where key = 'site_url';
  select value into v_secret from public.app_config where key = 'cron_secret';
  if v_url is null or v_secret is null then
    raise notice 'app_config site_url / cron_secret not set; skipping cleanup';
    return null;
  end if;
  return net.http_post(
    url := rtrim(v_url, '/') || '/api/cron/cleanup',
    headers := jsonb_build_object('content-type', 'application/json', 'x-cron-secret', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
end $$;

-- Lock every function down to service_role.
do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.effective_plan(uuid)',
    'public.decrement_credit_safe(uuid, int)',
    'public.refund_credit(uuid)',
    'public.activate_pro_pass(text, text)',
    'public.reject_payment(text, text, text)',
    'public.refresh_plan_status()',
    'public.cleanup_candidates()',
    'public.cleanup_finalize()',
    'public.trigger_storage_cleanup()',
    'public.ist_today()'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', fn);
    execute format('grant execute on function %s to service_role', fn);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- SERVICE ROLE GRANTS
-- Some projects have automatic API grants for new tables turned off, which
-- leaves service_role unable to touch these tables ("permission denied for
-- table profiles"). Grant explicitly. anon/authenticated stay restricted
-- by the revokes above; authenticated only needs schema usage for its
-- RLS-filtered SELECTs.
-- ---------------------------------------------------------------------
grant usage on schema public to service_role, authenticated, anon;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant all on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant all on functions to service_role;

-- ---------------------------------------------------------------------
-- STORAGE (both buckets private; downloads only via signed URLs)
-- Paths: catalog/<user_id>/...  catalog/tmp/<user_id>/...  payments/<user_id>/...
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('catalog',  'catalog',  false, 5242880, array['image/webp', 'image/jpeg', 'image/png']),
  ('payments', 'payments', false, 2097152, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "catalog: read own folder" on storage.objects;
create policy "catalog: read own folder" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'catalog'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or ((storage.foldername(name))[1] = 'tmp' and (storage.foldername(name))[2] = auth.uid()::text)
    )
  );

drop policy if exists "payments: read own folder" on storage.objects;
create policy "payments: read own folder" on storage.objects
  for select to authenticated
  using (bucket_id = 'payments' and (storage.foldername(name))[1] = auth.uid()::text);
-- No insert/update/delete policies: uploads happen server-side with the service role.

-- ---------------------------------------------------------------------
-- CRON (pg_cron). Times are UTC. 20:30 UTC = 02:00 IST.
-- ---------------------------------------------------------------------
do $$
begin
  perform cron.unschedule(jobid) from cron.job
   where jobname in ('vastrai-storage-cleanup', 'vastrai-plan-refresh', 'vastrai-usage-prune');
end $$;

-- Hourly: delete tmp/ objects > 24 h, expired-Pro history > 30 days, reviewed screenshots > 30 days.
select cron.schedule('vastrai-storage-cleanup', '15 * * * *', $$select public.trigger_storage_cleanup();$$);
-- Nightly: refresh plan_status.
select cron.schedule('vastrai-plan-refresh', '30 20 * * *', $$select public.refresh_plan_status();$$);
-- Weekly: prune old daily_usage rows.
select cron.schedule('vastrai-usage-prune', '0 21 * * 0', $$delete from public.daily_usage where day < public.ist_today() - 90;$$);

-- ---------------------------------------------------------------------
-- ONE-TIME CONFIG — replace values, then run these two lines:
-- insert into public.app_config (key, value) values
--   ('site_url', 'https://app.yourdomain.in'),
--   ('cron_secret', 'SAME_VALUE_AS_CRON_SECRET_ENV')
-- on conflict (key) do update set value = excluded.value;
-- ---------------------------------------------------------------------
