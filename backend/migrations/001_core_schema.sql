-- ============================================================================
-- 001_core_schema.sql — باقي (Baqi) Core PostgreSQL & Supabase-Compatible Schema
-- Strictly integer minor units (BIGINT) for all money fields. No FLOAT/DOUBLE.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. User Profiles & Auth
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL DEFAULT '',
  locale TEXT NOT NULL DEFAULT 'ar' CHECK (locale IN ('ar', 'en')),
  default_currency TEXT NOT NULL DEFAULT 'IQD' CHECK (default_currency IN ('IQD', 'USD')),
  salary_day SMALLINT CHECK (salary_day IS NULL OR (salary_day BETWEEN 1 AND 31)),
  timezone TEXT NOT NULL DEFAULT 'Asia/Baghdad',
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  email_verification_token TEXT,
  password_reset_token TEXT,
  password_reset_expires_at TIMESTAMPTZ,
  cloud_suspended BOOLEAN NOT NULL DEFAULT FALSE,
  cloud_suspended_reason TEXT,
  marketing_consent BOOLEAN NOT NULL DEFAULT FALSE,
  marketing_unsubscribed_at TIMESTAMPTZ,
  last_active_approx TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  device_name TEXT NOT NULL,
  platform TEXT NOT NULL DEFAULT 'android',
  app_version TEXT NOT NULL DEFAULT '1.0.0',
  channel TEXT NOT NULL DEFAULT 'play_consumption',
  push_token TEXT,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_devices_user_id ON devices(user_id);

CREATE TABLE IF NOT EXISTS sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  device_id UUID REFERENCES devices(id) ON DELETE SET NULL,
  refresh_token_hash TEXT NOT NULL UNIQUE,
  is_admin_session BOOLEAN NOT NULL DEFAULT FALSE,
  two_fa_verified BOOLEAN NOT NULL DEFAULT FALSE,
  reauth_verified_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

-- 2. Admin Roles & RBAC
CREATE TABLE IF NOT EXISTS admin_roles (
  user_id UUID PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'support', 'marketer', 'accountant')),
  totp_secret_enc TEXT,
  totp_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  invited_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Prevent deleting or demoting the last owner
CREATE OR REPLACE FUNCTION prevent_removing_last_owner()
RETURNS TRIGGER AS $$
DECLARE
  remaining_owners INTEGER;
BEGIN
  IF (TG_OP = 'DELETE' AND OLD.role = 'owner') OR
     (TG_OP = 'UPDATE' AND OLD.role = 'owner' AND NEW.role <> 'owner') THEN
    SELECT COUNT(*) INTO remaining_owners FROM admin_roles WHERE role = 'owner' AND user_id <> OLD.user_id;
    IF remaining_owners < 1 THEN
      RAISE EXCEPTION 'CANNOT_REMOVE_LAST_OWNER';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_prevent_removing_last_owner ON admin_roles;
CREATE TRIGGER trg_prevent_removing_last_owner
BEFORE UPDATE OR DELETE ON admin_roles
FOR EACH ROW EXECUTE FUNCTION prevent_removing_last_owner();

-- 3. Financial Ledger Tables (Private per User, Strict RLS)
CREATE TABLE IF NOT EXISTS accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'cash' CHECK (type IN ('cash', 'bank', 'wallet', 'savings', 'other')),
  currency_code TEXT NOT NULL DEFAULT 'IQD' CHECK (currency_code IN ('IQD', 'USD')),
  opening_balance_minor BIGINT NOT NULL DEFAULT 0,
  is_liquid BOOLEAN NOT NULL DEFAULT TRUE,
  include_in_daily_calc BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_accounts_user_id ON accounts(user_id);

CREATE TABLE IF NOT EXISTS categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('expense', 'income')),
  icon TEXT NOT NULL DEFAULT 'category',
  color_hex TEXT NOT NULL DEFAULT '#087565',
  is_discretionary BOOLEAN NOT NULL DEFAULT TRUE,
  is_default_iraqi BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_categories_user_id ON categories(user_id);

CREATE TABLE IF NOT EXISTS salary_cycles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  cycle_key TEXT NOT NULL,
  cycle_start_date DATE NOT NULL,
  cycle_end_date DATE NOT NULL,
  salary_day SMALLINT NOT NULL CHECK (salary_day BETWEEN 1 AND 31),
  discretionary_cap_minor BIGINT CHECK (discretionary_cap_minor IS NULL OR discretionary_cap_minor >= 0),
  currency_code TEXT NOT NULL DEFAULT 'IQD' CHECK (currency_code IN ('IQD', 'USD')),
  notes TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, cycle_key, currency_code)
);

CREATE TABLE IF NOT EXISTS exchange_rates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  base_currency TEXT NOT NULL CHECK (base_currency IN ('IQD', 'USD')),
  quote_currency TEXT NOT NULL CHECK (quote_currency IN ('IQD', 'USD')),
  rate_numerator BIGINT NOT NULL CHECK (rate_numerator > 0),
  rate_denominator BIGINT NOT NULL DEFAULT 100 CHECK (rate_denominator > 0),
  effective_date DATE NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_exchange_rates_user_id ON exchange_rates(user_id, effective_date DESC);

CREATE TABLE IF NOT EXISTS savings_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  target_minor BIGINT NOT NULL CHECK (target_minor > 0),
  current_minor BIGINT NOT NULL DEFAULT 0 CHECK (current_minor >= 0),
  currency_code TEXT NOT NULL DEFAULT 'IQD' CHECK (currency_code IN ('IQD', 'USD')),
  linked_account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
  is_reserved_in_liquid BOOLEAN NOT NULL DEFAULT TRUE,
  target_date DATE,
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_savings_goals_user_id ON savings_goals(user_id);

CREATE TABLE IF NOT EXISTS debts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  counterparty_name TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('owed_to_me', 'owed_by_me')),
  principal_minor BIGINT NOT NULL CHECK (principal_minor > 0),
  remaining_minor BIGINT NOT NULL CHECK (remaining_minor >= 0),
  cost_minor BIGINT NOT NULL DEFAULT 0 CHECK (cost_minor >= 0),
  currency_code TEXT NOT NULL DEFAULT 'IQD' CHECK (currency_code IN ('IQD', 'USD')),
  due_date DATE,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'settled')),
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_debts_user_id ON debts(user_id);

CREATE TABLE IF NOT EXISTS obligations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category_id UUID REFERENCES categories(id) ON DELETE SET NULL,
  account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  paid_minor BIGINT NOT NULL DEFAULT 0 CHECK (paid_minor >= 0),
  currency_code TEXT NOT NULL DEFAULT 'IQD' CHECK (currency_code IN ('IQD', 'USD')),
  due_date DATE NOT NULL,
  recurrence TEXT NOT NULL DEFAULT 'monthly' CHECK (recurrence IN ('none', 'monthly', 'weekly', 'yearly')),
  cycle_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'partial', 'paid', 'skipped')),
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_obligations_user_id ON obligations(user_id, due_date);

CREATE TABLE IF NOT EXISTS transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('expense', 'income', 'transfer', 'refund', 'debt_give', 'debt_take', 'debt_repay', 'debt_collect', 'fee')),
  occurred_at TIMESTAMPTZ NOT NULL,
  local_date DATE NOT NULL,
  category_id UUID REFERENCES categories(id) ON DELETE SET NULL,
  parent_transaction_id UUID REFERENCES transactions(id) ON DELETE SET NULL,
  obligation_id UUID REFERENCES obligations(id) ON DELETE SET NULL,
  debt_id UUID REFERENCES debts(id) ON DELETE SET NULL,
  note TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_transactions_user_date ON transactions(user_id, local_date DESC);

CREATE TABLE IF NOT EXISTS transaction_legs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id UUID NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IQD', 'USD')),
  direction TEXT NOT NULL CHECK (direction IN ('debit', 'credit')),
  exchange_rate_num BIGINT,
  exchange_rate_den BIGINT,
  is_fee BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_transaction_legs_tx ON transaction_legs(transaction_id);
CREATE INDEX IF NOT EXISTS idx_transaction_legs_account ON transaction_legs(account_id);

CREATE TABLE IF NOT EXISTS budgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  category_id UUID REFERENCES categories(id) ON DELETE CASCADE,
  cycle_key TEXT NOT NULL,
  limit_minor BIGINT NOT NULL CHECK (limit_minor >= 0),
  currency_code TEXT NOT NULL DEFAULT 'IQD' CHECK (currency_code IN ('IQD', 'USD')),
  alert_80 BOOLEAN NOT NULL DEFAULT TRUE,
  alert_100 BOOLEAN NOT NULL DEFAULT TRUE,
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_budgets_user_cycle ON budgets(user_id, cycle_key);

-- 4. Plans, Pricing Versions, Offers, Orders, Payments, Entitlements
CREATE TABLE IF NOT EXISTS plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  tier TEXT NOT NULL CHECK (tier IN ('free', 'plus')),
  billing_period TEXT NOT NULL CHECK (billing_period IN ('none', 'monthly', 'yearly')),
  duration_days INTEGER NOT NULL DEFAULT 0,
  max_wallets INTEGER,
  features_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  play_product_id TEXT,
  play_base_plan_id TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS plan_price_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id UUID NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  currency_code TEXT NOT NULL DEFAULT 'IQD' CHECK (currency_code IN ('IQD', 'USD')),
  amount_minor BIGINT NOT NULL CHECK (amount_minor >= 0),
  renewal_mode TEXT NOT NULL DEFAULT 'manual' CHECK (renewal_mode IN ('manual', 'auto')),
  trial_days INTEGER NOT NULL DEFAULT 0 CHECK (trial_days >= 0),
  terms_ar TEXT NOT NULL,
  terms_en TEXT NOT NULL,
  effective_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  effective_to TIMESTAMPTZ,
  is_current BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS collection_methods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  label_ar TEXT NOT NULL,
  label_en TEXT NOT NULL,
  instructions_ar TEXT NOT NULL,
  instructions_en TEXT NOT NULL,
  account_identifier TEXT,
  currency_code TEXT NOT NULL DEFAULT 'IQD' CHECK (currency_code IN ('IQD', 'USD')),
  is_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  is_verified_by_owner BOOLEAN NOT NULL DEFAULT FALSE,
  is_simulation BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  description_ar TEXT NOT NULL DEFAULT '',
  description_en TEXT NOT NULL DEFAULT '',
  channel TEXT NOT NULL DEFAULT 'web' CHECK (channel IN ('web', 'play_billing')),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'scheduled', 'active', 'paused', 'ended', 'archived')),
  audience_type TEXT NOT NULL DEFAULT 'free_only' CHECK (audience_type IN ('all_new', 'free_only', 'expired_only', 'allowlist')),
  allowlist_emails TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  benefit_type TEXT NOT NULL CHECK (benefit_type IN ('percent_off', 'fixed_off', 'bonus_days')),
  benefit_value BIGINT NOT NULL CHECK (benefit_value > 0),
  target_plan_codes TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  promo_code TEXT,
  priority INTEGER NOT NULL DEFAULT 100,
  max_total_redemptions INTEGER CHECK (max_total_redemptions IS NULL OR max_total_redemptions > 0),
  max_per_account INTEGER NOT NULL DEFAULT 1 CHECK (max_per_account > 0),
  reservation_ttl_minutes INTEGER NOT NULL DEFAULT 30 CHECK (reservation_ttl_minutes BETWEEN 5 AND 1440),
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  badge_ar TEXT DEFAULT '',
  badge_en TEXT DEFAULT '',
  play_offer_id TEXT,
  created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (ends_at > starts_at)
);
CREATE INDEX IF NOT EXISTS idx_offers_status_window ON offers(status, starts_at, ends_at);

CREATE TABLE IF NOT EXISTS offer_views (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id UUID NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
  viewer_key TEXT NOT NULL,
  viewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(offer_id, viewer_key)
);

CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  plan_id UUID NOT NULL REFERENCES plans(id),
  price_version_id UUID NOT NULL REFERENCES plan_price_versions(id),
  offer_id UUID REFERENCES offers(id),
  channel TEXT NOT NULL CHECK (channel IN ('web_manual', 'web_simulation', 'web_gateway', 'play_billing')),
  status TEXT NOT NULL DEFAULT 'pending_payment' CHECK (status IN ('pending_payment', 'awaiting_review', 'approved', 'rejected', 'expired', 'refunded', 'disputed', 'cancelled')),
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IQD', 'USD')),
  base_amount_minor BIGINT NOT NULL CHECK (base_amount_minor >= 0),
  discount_amount_minor BIGINT NOT NULL DEFAULT 0 CHECK (discount_amount_minor >= 0),
  final_amount_minor BIGINT NOT NULL CHECK (final_amount_minor >= 0),
  bonus_days INTEGER NOT NULL DEFAULT 0 CHECK (bonus_days >= 0),
  duration_days INTEGER NOT NULL CHECK (duration_days > 0),
  renewal_mode TEXT NOT NULL DEFAULT 'manual' CHECK (renewal_mode IN ('manual', 'auto')),
  terms_snapshot_json JSONB NOT NULL,
  collection_method_id UUID REFERENCES collection_methods(id),
  payment_reference TEXT,
  payment_submitted_at TIMESTAMPTZ,
  late_payment_flag BOOLEAN NOT NULL DEFAULT FALSE,
  review_notes TEXT,
  reviewed_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status, created_at DESC);

CREATE TABLE IF NOT EXISTS offer_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id UUID NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  order_id UUID NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'consumed', 'released', 'expired')),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_offer_reservations_offer ON offer_reservations(offer_id, status);

CREATE TABLE IF NOT EXISTS offer_redemptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id UUID NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  order_id UUID NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  redeemed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_offer_redemptions_offer_user ON offer_redemptions(offer_id, user_id);

CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL UNIQUE REFERENCES orders(id),
  user_id UUID NOT NULL REFERENCES profiles(id),
  channel TEXT NOT NULL,
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IQD', 'USD')),
  gross_amount_minor BIGINT NOT NULL CHECK (gross_amount_minor >= 0),
  fee_amount_minor BIGINT NOT NULL DEFAULT 0 CHECK (fee_amount_minor >= 0),
  net_amount_minor BIGINT NOT NULL CHECK (net_amount_minor >= 0),
  external_reference TEXT NOT NULL UNIQUE,
  is_simulation BOOLEAN NOT NULL DEFAULT FALSE,
  collected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  recorded_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id UUID NOT NULL REFERENCES payments(id),
  order_id UUID NOT NULL REFERENCES orders(id),
  user_id UUID NOT NULL REFERENCES profiles(id),
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IQD', 'USD')),
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  reason TEXT NOT NULL,
  external_refund_ref TEXT,
  refunded_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  refunded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS entitlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  tier TEXT NOT NULL CHECK (tier IN ('free', 'plus')),
  source TEXT NOT NULL CHECK (source IN ('web_order', 'owner_grant', 'play_billing', 'trial')),
  source_ref_id UUID,
  starts_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'revoked', 'grace', 'on_hold')),
  auto_renew BOOLEAN NOT NULL DEFAULT FALSE,
  revoked_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_entitlements_user ON entitlements(user_id, expires_at DESC);

CREATE TABLE IF NOT EXISTS owner_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  entitlement_id UUID NOT NULL REFERENCES entitlements(id) ON DELETE CASCADE,
  days_granted INTEGER NOT NULL CHECK (days_granted > 0),
  reason TEXT NOT NULL,
  granted_by UUID NOT NULL REFERENCES profiles(id),
  revoked_by UUID REFERENCES profiles(id),
  revoked_at TIMESTAMPTZ,
  revoke_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS play_billing_purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  purchase_token TEXT NOT NULL UNIQUE,
  product_id TEXT NOT NULL,
  base_plan_id TEXT,
  offer_id TEXT,
  order_id_play TEXT,
  purchase_state TEXT NOT NULL,
  acknowledgement_state TEXT NOT NULL DEFAULT 'pending',
  expires_at TIMESTAMPTZ,
  raw_state_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. CMS, Campaigns, Support, Deletion, Operations, Audit
CREATE TABLE IF NOT EXISTS cms_content (
  key TEXT PRIMARY KEY,
  value_ar TEXT NOT NULL,
  value_en TEXT NOT NULL,
  content_type TEXT NOT NULL DEFAULT 'text' CHECK (content_type IN ('text', 'markdown', 'json', 'boolean')),
  updated_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notifications_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel TEXT NOT NULL CHECK (channel IN ('web_campaign', 'app_service')),
  title_ar TEXT NOT NULL,
  title_en TEXT NOT NULL,
  body_ar TEXT NOT NULL,
  body_en TEXT NOT NULL,
  target_audience TEXT NOT NULL DEFAULT 'all',
  quiet_hours_start SMALLINT NOT NULL DEFAULT 22 CHECK (quiet_hours_start BETWEEN 0 AND 23),
  quiet_hours_end SMALLINT NOT NULL DEFAULT 8 CHECK (quiet_hours_end BETWEEN 0 AND 23),
  frequency_cap_days INTEGER NOT NULL DEFAULT 7,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'tested', 'sent', 'cancelled')),
  test_sent_to TEXT,
  sent_at TIMESTAMPTZ,
  created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS support_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number TEXT NOT NULL UNIQUE,
  user_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  email TEXT NOT NULL,
  subject TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
  assigned_to UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS support_ticket_replies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  author_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  author_role TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS account_deletion_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  email TEXT NOT NULL,
  verification_code TEXT NOT NULL,
  verified_at TIMESTAMPTZ,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'pending_verification' CHECK (status IN ('pending_verification', 'verified', 'processing', 'completed', 'cancelled')),
  requested_via TEXT NOT NULL CHECK (requested_via IN ('mobile_app', 'web_public')),
  retention_acknowledged BOOLEAN NOT NULL DEFAULT TRUE,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS operational_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'hosting',
  currency_code TEXT NOT NULL DEFAULT 'IQD' CHECK (currency_code IN ('IQD', 'USD')),
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  incurred_date DATE NOT NULL,
  notes TEXT,
  recorded_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS backup_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  backup_file TEXT NOT NULL,
  size_bytes BIGINT NOT NULL DEFAULT 0,
  sha256 TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('success', 'failed')),
  restore_tested_at TIMESTAMPTZ,
  restore_test_result TEXT,
  created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sync_job_failures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  device_id UUID REFERENCES devices(id) ON DELETE SET NULL,
  operation TEXT NOT NULL,
  error_code TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS crash_stats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  app_version TEXT NOT NULL,
  platform TEXT NOT NULL DEFAULT 'android',
  error_signature TEXT NOT NULL,
  occurrences INTEGER NOT NULL DEFAULT 1,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(app_version, platform, error_signature)
);

CREATE TABLE IF NOT EXISTS mail_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  to_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  body_text TEXT NOT NULL,
  token_preview TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Immutable Audit Log (No UPDATE/DELETE permitted for app role)
CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  actor_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  reason TEXT,
  result TEXT NOT NULL CHECK (result IN ('success', 'denied', 'failed')),
  diff_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
