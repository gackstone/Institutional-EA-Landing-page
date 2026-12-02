-- PayHero mobile money orders. Apply only after reviewing the checkout deployment.
create table billing.payhero_orders (
  id uuid primary key,
  plan text not null check (plan in ('monthly', 'annual')),
  amount_kes integer not null check (amount_kes > 0),
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'cancelled', 'expired')),
  provider text not null default 'm-pesa' check (provider = 'm-pesa'),
  provider_reference text unique,
  checkout_request_id text,
  raw_callback jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '15 minutes',
  subscription_id uuid not null,
  receipt_hash text not null,
  issue_receipt boolean not null default true,
  email text check (email is null or length(email) <= 254)
);
create index billing_payhero_expiry on billing.payhero_orders(expires_at) where status = 'pending';
alter table billing.payhero_orders enable row level security;
revoke all on billing.payhero_orders from public, anon, authenticated;
grant select, insert, update, delete on billing.payhero_orders to service_role;

create or replace function billing.create_payhero_order(
  p_id uuid, p_plan text, p_amount_kes integer, p_email text,
  p_subscription_id uuid, p_receipt_hash text, p_issue_receipt boolean
) returns billing.payhero_orders language plpgsql security definer set search_path = '' as $$
declare v_row billing.payhero_orders;
begin
  update billing.payhero_orders set status = 'expired' where status = 'pending' and expires_at <= now();
  if p_plan not in ('monthly', 'annual') or p_amount_kes <= 0 then raise exception 'INVALID_ORDER'; end if;
  insert into billing.payhero_orders(id, plan, amount_kes, email, subscription_id, receipt_hash, issue_receipt)
    values (p_id, p_plan, p_amount_kes, p_email, p_subscription_id, p_receipt_hash, p_issue_receipt)
    returning * into v_row;
  return v_row;
end $$;

create or replace function billing.set_payhero_reference(p_order_id uuid, p_provider_reference text, p_checkout_request_id text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update billing.payhero_orders set provider_reference = p_provider_reference, checkout_request_id = p_checkout_request_id
    where id = p_order_id and status = 'pending' and provider_reference is null;
  return found;
end $$;

create or replace function billing.set_payhero_order_status(p_order_id uuid, p_status text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_status not in ('pending', 'failed', 'cancelled', 'expired') then raise exception 'INVALID_STATUS'; end if;
  update billing.payhero_orders set status = p_status where id = p_order_id and status = 'pending';
  return found;
end $$;

create or replace function billing.save_payhero_callback(p_order_id uuid, p_raw_callback jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update billing.payhero_orders set raw_callback = p_raw_callback where id = p_order_id;
  return found;
end $$;

create or replace function billing.complete_payhero_order(
  p_order_id uuid, p_provider_reference text, p_checkout_request_id text,
  p_expiry timestamptz
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_order billing.payhero_orders;
  v_expiry timestamptz;
begin
  select * into v_order from billing.payhero_orders where id = p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if v_order.status = 'paid' then
    select s.expires_at into v_expiry from billing.subscriptions s where s.id = v_order.subscription_id;
    return jsonb_build_object('already_paid', true, 'expires_at', v_expiry, 'issue_receipt', v_order.issue_receipt);
  end if;
  if v_order.status <> 'pending' or v_order.expires_at <= now() then raise exception 'ORDER_EXPIRED'; end if;
  update billing.payhero_orders set status = 'paid', provider_reference = p_provider_reference,
    checkout_request_id = p_checkout_request_id where id = p_order_id;
  insert into billing.subscriptions(id, receipt_hash, expires_at)
    values (v_order.subscription_id, v_order.receipt_hash,
      greatest(now(), coalesce((select s.expires_at from billing.subscriptions s where s.id = v_order.subscription_id), now()))
        + case v_order.plan when 'monthly' then interval '30 days' else interval '365 days' end)
    on conflict (id) do update set expires_at = greatest(now(), billing.subscriptions.expires_at)
      + case v_order.plan when 'monthly' then interval '30 days' else interval '365 days' end,
      updated_at = now()
    returning expires_at into v_expiry;
  return jsonb_build_object('already_paid', false, 'expires_at', v_expiry, 'issue_receipt', v_order.issue_receipt);
end $$;

revoke all on function billing.complete_payhero_order(uuid,text,text,timestamptz) from public, anon, authenticated;
grant execute on function billing.complete_payhero_order(uuid,text,text,timestamptz) to service_role;
revoke all on function billing.create_payhero_order(uuid,text,integer,text,uuid,text,boolean) from public, anon, authenticated;
revoke all on function billing.set_payhero_reference(uuid,text,text) from public, anon, authenticated;
revoke all on function billing.set_payhero_order_status(uuid,text) from public, anon, authenticated;
revoke all on function billing.save_payhero_callback(uuid,jsonb) from public, anon, authenticated;
grant execute on function billing.create_payhero_order(uuid,text,integer,text,uuid,text,boolean) to service_role;
grant execute on function billing.set_payhero_reference(uuid,text,text) to service_role;
grant execute on function billing.set_payhero_order_status(uuid,text) to service_role;
grant execute on function billing.save_payhero_callback(uuid,jsonb) to service_role;
