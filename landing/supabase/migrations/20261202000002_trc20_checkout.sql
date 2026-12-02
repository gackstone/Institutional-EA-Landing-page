-- Keep the transfer ID globally unique and shorten unexpired checkout orders.
-- This migration is intentionally not applied as part of this task.
create unique index if not exists billing_payments_txid_unique
  on billing.payments (txid);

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
    values (p_id, p_plan, v_price, p_exact_amount, now() + interval '30 minutes', p_email,
      p_subscription_id, p_receipt_hash, p_issue_receipt)
    on conflict (exact_amount) where status = 'pending' do nothing
    returning * into v_row;
  if not found then return null; end if;
  return v_row;
end $$;
