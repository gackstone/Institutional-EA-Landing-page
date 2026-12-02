-- Dedicated billing schema. Do not apply until reviewed and a separate project is ready.
create schema if not exists billing;
revoke all on schema billing from public, anon, authenticated;
grant usage on schema billing to service_role;

create table billing.orders (
  id uuid primary key,
  plan text not null check (plan in ('monthly', 'annual')),
  price_usdt numeric(10,3) not null check (price_usdt in (50, 300)),
  exact_amount numeric(10,3) not null check (exact_amount > price_usdt and exact_amount < price_usdt + 1),
  status text not null default 'pending' check (status in ('pending', 'paid', 'expired')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  email text check (email is null or length(email) <= 254),
  subscription_id uuid not null,
  receipt_hash text not null,
  issue_receipt boolean not null default true
);
create unique index billing_open_amount_unique on billing.orders(exact_amount) where status = 'pending';
create index billing_order_expiry on billing.orders(expires_at) where status = 'pending';

create table billing.payments (
  txid text primary key check (txid ~ '^[a-f0-9]{64}$'),
  order_id uuid not null unique references billing.orders(id),
  token_contract text not null,
  recipient text not null,
  amount numeric(20,6) not null,
  block_timestamp timestamptz not null,
  solidified boolean not null check (solidified),
  confirmed_at timestamptz not null default now()
);

create table billing.subscriptions (
  id uuid primary key,
  receipt_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table billing.download_events (
  id bigint generated always as identity primary key,
  subscription_id uuid not null references billing.subscriptions(id),
  ip_hash text not null,
  created_at timestamptz not null default now()
);
create index billing_download_window on billing.download_events(subscription_id, ip_hash, created_at desc);

create table billing.rate_limits (
  key_hash text not null,
  window_started timestamptz not null,
  hits integer not null,
  primary key (key_hash, window_started)
);

alter table billing.orders enable row level security;
alter table billing.payments enable row level security;
alter table billing.subscriptions enable row level security;
alter table billing.download_events enable row level security;
alter table billing.rate_limits enable row level security;
revoke all on all tables in schema billing from public, anon, authenticated;
grant select, insert, update, delete on all tables in schema billing to service_role;
grant usage, select on all sequences in schema billing to service_role;

-- Server-signed downloads only; public storage access remains disabled.
insert into storage.buckets (id, name, public)
values ('installers', 'installers', false)
on conflict (id) do update set public = false;

create or replace function billing.create_order(
  p_id uuid, p_plan text, p_exact_amount numeric, p_email text,
  p_subscription_id uuid, p_receipt_hash text, p_issue_receipt boolean
) returns billing.orders language plpgsql security definer set search_path = '' as $$
declare
  v_price numeric;
  v_row billing.orders;
begin
  update billing.orders set status = 'expired'
    where status = 'pending' and expires_at <= now();
  if p_plan = 'monthly' then v_price := 50;
  elsif p_plan = 'annual' then v_price := 300;
  else raise exception 'INVALID_PLAN'; end if;
  if p_exact_amount <= v_price or p_exact_amount >= v_price + 1
     or round(p_exact_amount, 3) <> p_exact_amount then raise exception 'INVALID_AMOUNT'; end if;
  insert into billing.orders(id, plan, price_usdt, exact_amount, expires_at, email,
      subscription_id, receipt_hash, issue_receipt)
    values (p_id, p_plan, v_price, p_exact_amount, now() + interval '60 minutes', p_email,
      p_subscription_id, p_receipt_hash, p_issue_receipt)
    on conflict (exact_amount) where status = 'pending' do nothing
    returning * into v_row;
  if not found then return null; end if;
  return v_row;
end $$;

create or replace function billing.complete_order(
  p_order_id uuid, p_txid text, p_token_contract text, p_recipient text,
  p_amount numeric, p_block_timestamp timestamptz
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_order billing.orders;
  v_expiry timestamptz;
begin
  select * into v_order from billing.orders where id = p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if v_order.status <> 'pending' then raise exception 'ORDER_NOT_PENDING'; end if;
  if p_amount <> v_order.exact_amount or p_block_timestamp < v_order.created_at
      or p_block_timestamp >= v_order.expires_at then raise exception 'PAYMENT_MISMATCH'; end if;
  insert into billing.payments(txid, order_id, token_contract, recipient, amount, block_timestamp, solidified)
    values (lower(p_txid), p_order_id, p_token_contract, p_recipient, p_amount, p_block_timestamp, true)
    on conflict do nothing;
  if not found then raise exception 'TXID_USED'; end if;
  insert into billing.subscriptions(id, receipt_hash, expires_at)
    values (v_order.subscription_id, v_order.receipt_hash,
      greatest(now(), coalesce((select s.expires_at from billing.subscriptions s where s.id = v_order.subscription_id), now()))
        + case v_order.plan when 'monthly' then interval '30 days' else interval '365 days' end)
    on conflict (id) do update set expires_at = greatest(now(), billing.subscriptions.expires_at)
      + case v_order.plan when 'monthly' then interval '30 days' else interval '365 days' end,
      updated_at = now()
    returning expires_at into v_expiry;
  update billing.orders set status = 'paid' where id = p_order_id;
  return jsonb_build_object('expires_at', v_expiry, 'subscription_id', v_order.subscription_id,
    'issue_receipt', v_order.issue_receipt);
end $$;

create or replace function billing.consume_rate_limit(p_key_hash text, p_limit integer, p_window_seconds integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_start timestamptz; v_hits integer;
begin
  delete from billing.rate_limits where window_started < now() - interval '30 days';
  v_start := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  insert into billing.rate_limits(key_hash, window_started, hits) values (p_key_hash, v_start, 1)
    on conflict (key_hash, window_started) do update set hits = billing.rate_limits.hits + 1
    returning hits into v_hits;
  return v_hits <= p_limit;
end $$;

create or replace function billing.record_download(p_subscription_id uuid, p_ip_hash text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_subscription_id::text || ':' || p_ip_hash, 0));
  delete from billing.download_events where created_at < now() - interval '1 day';
  select count(*) into v_count from billing.download_events
    where subscription_id = p_subscription_id and ip_hash = p_ip_hash and created_at > now() - interval '1 hour';
  if v_count >= 5 then return false; end if;
  insert into billing.download_events(subscription_id, ip_hash) values (p_subscription_id, p_ip_hash);
  return true;
end $$;

revoke all on function billing.create_order(uuid,text,numeric,text,uuid,text,boolean) from public, anon, authenticated;
revoke all on function billing.complete_order(uuid,text,text,text,numeric,timestamptz) from public, anon, authenticated;
revoke all on function billing.consume_rate_limit(text,integer,integer) from public, anon, authenticated;
revoke all on function billing.record_download(uuid,text) from public, anon, authenticated;
grant execute on function billing.create_order(uuid,text,numeric,text,uuid,text,boolean) to service_role;
grant execute on function billing.complete_order(uuid,text,text,text,numeric,timestamptz) to service_role;
grant execute on function billing.consume_rate_limit(text,integer,integer) to service_role;
grant execute on function billing.record_download(uuid,text) to service_role;
