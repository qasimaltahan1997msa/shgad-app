-- ============================================================================
-- 002_rls_and_atomic_functions.sql — Row Level Security & Atomic DB Operations
-- ============================================================================

-- Helper functions reading per-transaction session settings set by backend
CREATE OR REPLACE FUNCTION app_current_user_id() RETURNS UUID AS $$
BEGIN
  RETURN NULLIF(current_setting('app.user_id', true), '')::UUID;
EXCEPTION WHEN others THEN
  RETURN NULL;
END;
$$ LANGUAGE plpgsql STABLE;

CREATE OR REPLACE FUNCTION app_current_role() RETURNS TEXT AS $$
BEGIN
  RETURN COALESCE(NULLIF(current_setting('app.role', true), ''), 'anonymous');
END;
$$ LANGUAGE plpgsql STABLE;

-- Grant table privileges to non-superuser baqi_app role
GRANT USAGE ON SCHEMA public TO baqi_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO baqi_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO baqi_app;

-- Enforce immutability of audit_logs: baqi_app may ONLY SELECT and INSERT, NEVER UPDATE or DELETE
REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs FROM baqi_app;

-- ============================================================================
-- STRICT ROW LEVEL SECURITY (RLS) ON ALL PRIVATE FINANCIAL TABLES
-- Note: Even admin roles are DENIED direct read/write on user financial rows!
-- Only the authenticated user matching user_id = app_current_user_id() can access.
-- ============================================================================
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'accounts', 'categories', 'salary_cycles', 'exchange_rates',
      'savings_goals', 'debts', 'obligations', 'transactions',
      'transaction_legs', 'budgets'
    ])
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS user_isolation_%I ON %I', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY user_isolation_%I ON %I FOR ALL USING (user_id = app_current_user_id()) WITH CHECK (user_id = app_current_user_id())',
      tbl, tbl
    );
  END LOOP;
END;
$$;

-- RLS on devices, entitlements, orders (user owns their rows; admin service context permitted via app.role)
ALTER TABLE devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE devices FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS devices_isolation ON devices;
CREATE POLICY devices_isolation ON devices FOR ALL
  USING (user_id = app_current_user_id() OR app_current_role() IN ('owner', 'support', 'system'))
  WITH CHECK (user_id = app_current_user_id() OR app_current_role() IN ('owner', 'support', 'system'));

ALTER TABLE entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE entitlements FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS entitlements_read ON entitlements;
CREATE POLICY entitlements_read ON entitlements FOR SELECT
  USING (user_id = app_current_user_id() OR app_current_role() IN ('owner', 'support', 'accountant', 'marketer', 'system'));
DROP POLICY IF EXISTS entitlements_write ON entitlements;
CREATE POLICY entitlements_write ON entitlements FOR ALL
  USING (app_current_role() IN ('owner', 'accountant', 'system'))
  WITH CHECK (app_current_role() IN ('owner', 'accountant', 'system'));

ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS orders_read ON orders;
CREATE POLICY orders_read ON orders FOR SELECT
  USING (user_id = app_current_user_id() OR app_current_role() IN ('owner', 'accountant', 'support', 'marketer', 'system'));
DROP POLICY IF EXISTS orders_insert ON orders;
CREATE POLICY orders_insert ON orders FOR INSERT
  WITH CHECK (user_id = app_current_user_id() OR app_current_role() IN ('owner', 'system'));
DROP POLICY IF EXISTS orders_update ON orders;
CREATE POLICY orders_update ON orders FOR UPDATE
  USING (user_id = app_current_user_id() OR app_current_role() IN ('owner', 'accountant', 'system'))
  WITH CHECK (user_id = app_current_user_id() OR app_current_role() IN ('owner', 'accountant', 'system'));

-- ============================================================================
-- ATOMIC FUNCTION 1: Reserve Offer Quota & Create Order
-- Uses SELECT ... FOR UPDATE on offers row to prevent concurrent over-redemption
-- ============================================================================
CREATE OR REPLACE FUNCTION atomic_create_order_with_offer(
  p_user_id UUID,
  p_plan_id UUID,
  p_price_version_id UUID,
  p_offer_id UUID,
  p_channel TEXT,
  p_collection_method_id UUID,
  p_order_number TEXT,
  p_currency_code TEXT,
  p_base_amount_minor BIGINT,
  p_discount_amount_minor BIGINT,
  p_final_amount_minor BIGINT,
  p_bonus_days INTEGER,
  p_duration_days INTEGER,
  p_renewal_mode TEXT,
  p_terms_snapshot JSONB
) RETURNS UUID AS $$
DECLARE
  v_offer offers%ROWTYPE;
  v_used_total INTEGER;
  v_user_used INTEGER;
  v_order_id UUID;
BEGIN
  IF p_offer_id IS NOT NULL THEN
    -- Lock the offer row atomically
    SELECT * INTO v_offer FROM offers WHERE id = p_offer_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'OFFER_NOT_FOUND';
    END IF;

    -- Expire any timed-out reservations first
    UPDATE offer_reservations
      SET status = 'expired', updated_at = NOW()
      WHERE offer_id = p_offer_id AND status = 'active' AND expires_at <= NOW();

    -- Validate status and time window [starts_at, ends_at) even if cron is down
    IF v_offer.status <> 'active' THEN
      RAISE EXCEPTION 'OFFER_NOT_ACTIVE';
    END IF;
    IF NOW() < v_offer.starts_at OR NOW() >= v_offer.ends_at THEN
      RAISE EXCEPTION 'OFFER_OUTSIDE_WINDOW';
    END IF;

    -- Check total quota (consumed redemptions + active reservations)
    IF v_offer.max_total_redemptions IS NOT NULL THEN
      SELECT
        (SELECT COUNT(*) FROM offer_redemptions WHERE offer_id = p_offer_id) +
        (SELECT COUNT(*) FROM offer_reservations WHERE offer_id = p_offer_id AND status = 'active' AND expires_at > NOW())
      INTO v_used_total;

      IF v_used_total >= v_offer.max_total_redemptions THEN
        RAISE EXCEPTION 'OFFER_QUOTA_EXHAUSTED';
      END IF;
    END IF;

    -- Check per-account limit
    SELECT
      (SELECT COUNT(*) FROM offer_redemptions WHERE offer_id = p_offer_id AND user_id = p_user_id) +
      (SELECT COUNT(*) FROM offer_reservations WHERE offer_id = p_offer_id AND user_id = p_user_id AND status = 'active' AND expires_at > NOW())
    INTO v_user_used;

    IF v_user_used >= v_offer.max_per_account THEN
      RAISE EXCEPTION 'OFFER_PER_ACCOUNT_LIMIT_REACHED';
    END IF;
  END IF;

  INSERT INTO orders (
    order_number, user_id, plan_id, price_version_id, offer_id, channel, status,
    currency_code, base_amount_minor, discount_amount_minor, final_amount_minor,
    bonus_days, duration_days, renewal_mode, terms_snapshot_json, collection_method_id
  ) VALUES (
    p_order_number, p_user_id, p_plan_id, p_price_version_id, p_offer_id, p_channel, 'pending_payment',
    p_currency_code, p_base_amount_minor, p_discount_amount_minor, p_final_amount_minor,
    p_bonus_days, p_duration_days, p_renewal_mode, p_terms_snapshot, p_collection_method_id
  ) RETURNING id INTO v_order_id;

  IF p_offer_id IS NOT NULL THEN
    INSERT INTO offer_reservations (offer_id, user_id, order_id, status, expires_at)
    VALUES (p_offer_id, p_user_id, v_order_id, 'active', NOW() + make_interval(mins => v_offer.reservation_ttl_minutes));
  END IF;

  RETURN v_order_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================================================
-- ATOMIC FUNCTION 2: Approve Payment & Activate Entitlement
-- Prevents double approval, prevents duplicate payment reference, and extends
-- from GREATEST(NOW(), current active expiry).
-- ============================================================================
CREATE OR REPLACE FUNCTION atomic_approve_order_payment(
  p_order_id UUID,
  p_reviewer_id UUID,
  p_external_reference TEXT,
  p_fee_amount_minor BIGINT,
  p_notes TEXT
) RETURNS TABLE(payment_id UUID, entitlement_id UUID, new_expires_at TIMESTAMPTZ) AS $$
DECLARE
  v_order orders%ROWTYPE;
  v_existing_ref INTEGER;
  v_base_start TIMESTAMPTZ;
  v_new_expiry TIMESTAMPTZ;
  v_payment_id UUID;
  v_entitlement_id UUID;
  v_total_days INTEGER;
BEGIN
  -- Lock order row atomically
  SELECT * INTO v_order FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND';
  END IF;

  IF v_order.status = 'approved' THEN
    RAISE EXCEPTION 'ORDER_ALREADY_APPROVED';
  END IF;

  IF v_order.status NOT IN ('awaiting_review', 'disputed') THEN
    RAISE EXCEPTION 'ORDER_NOT_REVIEWABLE';
  END IF;

  -- Check duplicate external payment reference
  SELECT COUNT(*) INTO v_existing_ref FROM payments WHERE external_reference = p_external_reference;
  IF v_existing_ref > 0 THEN
    RAISE EXCEPTION 'DUPLICATE_PAYMENT_REFERENCE';
  END IF;

  -- Record actual payment
  INSERT INTO payments (
    order_id, user_id, channel, currency_code,
    gross_amount_minor, fee_amount_minor, net_amount_minor,
    external_reference, is_simulation, recorded_by
  ) VALUES (
    v_order.id, v_order.user_id, v_order.channel, v_order.currency_code,
    v_order.final_amount_minor, COALESCE(p_fee_amount_minor, 0),
    GREATEST(0, v_order.final_amount_minor - COALESCE(p_fee_amount_minor, 0)),
    p_external_reference, (v_order.channel = 'web_simulation'), p_reviewer_id
  ) RETURNING id INTO v_payment_id;

  -- Mark order approved
  UPDATE orders
    SET status = 'approved',
        payment_reference = p_external_reference,
        review_notes = p_notes,
        reviewed_by = p_reviewer_id,
        reviewed_at = NOW(),
        updated_at = NOW()
    WHERE id = v_order.id;

  -- Consume offer reservation & log redemption if offer was used
  IF v_order.offer_id IS NOT NULL THEN
    UPDATE offer_reservations
      SET status = 'consumed', updated_at = NOW()
      WHERE order_id = v_order.id;

    INSERT INTO offer_redemptions (offer_id, user_id, order_id)
    VALUES (v_order.offer_id, v_order.user_id, v_order.id)
    ON CONFLICT (order_id) DO NOTHING;
  END IF;

  -- Compute entitlement window from GREATEST(NOW(), current active expiry)
  SELECT COALESCE(MAX(expires_at), NOW()) INTO v_base_start
  FROM entitlements
  WHERE user_id = v_order.user_id
    AND tier = 'plus'
    AND status = 'active'
    AND expires_at > NOW();

  v_base_start := GREATEST(NOW(), v_base_start);
  v_total_days := v_order.duration_days + v_order.bonus_days;
  v_new_expiry := v_base_start + make_interval(days => v_total_days);

  INSERT INTO entitlements (
    user_id, tier, source, source_ref_id, starts_at, expires_at, status, auto_renew
  ) VALUES (
    v_order.user_id, 'plus', 'web_order', v_order.id, v_base_start, v_new_expiry, 'active', (v_order.renewal_mode = 'auto')
  ) RETURNING id INTO v_entitlement_id;

  RETURN QUERY SELECT v_payment_id, v_entitlement_id, v_new_expiry;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION app_current_user_id() TO baqi_app;
GRANT EXECUTE ON FUNCTION app_current_role() TO baqi_app;
GRANT EXECUTE ON FUNCTION atomic_create_order_with_offer(UUID, UUID, UUID, UUID, TEXT, UUID, TEXT, TEXT, BIGINT, BIGINT, BIGINT, INTEGER, INTEGER, TEXT, JSONB) TO baqi_app;
GRANT EXECUTE ON FUNCTION atomic_approve_order_payment(UUID, UUID, TEXT, BIGINT, TEXT) TO baqi_app;
