-- 2026-12-16: Pro pass is now ₹799 with 40 AI credits.
-- Run this once in Supabase → SQL Editor. It only replaces the approval function:
-- no table, row or existing user's credits are changed.
-- Orders created at the old ₹499 price still get 60 credits when approved.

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
