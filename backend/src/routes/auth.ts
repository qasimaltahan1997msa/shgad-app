import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { z } from 'zod';
import { appPool, withRoleTx } from '../db/pool.js';
import { authenticate, signAccessToken, signRefreshToken, AdminRole } from '../middleware/auth.js';
import { decryptSecret, sha256Hex, verifyTotpCode } from '../utils/security.js';
import { getEffectiveEntitlement } from '../services/entitlements.js';
import { writeAuditLog } from '../utils/audit.js';

export const authRouter = Router();

const registerSchema = z.object({
  email: z.string().email().max(180),
  password: z.string().min(8).max(128),
  fullName: z.string().min(1).max(120).optional().default(''),
  locale: z.enum(['ar', 'en']).optional().default('ar'),
  defaultCurrency: z.enum(['IQD', 'USD']).optional().default('IQD'),
  salaryDay: z.number().int().min(1).max(31).nullable().optional(),
  marketingConsent: z.boolean().optional().default(false),
  deviceName: z.string().max(120).optional().default('Web Browser'),
  channel: z.enum(['web', 'play_consumption', 'play_billing']).optional().default('web'),
});

authRouter.post('/register', async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const email = d.email.trim().toLowerCase();

  try {
    const existing = await appPool.query('SELECT id FROM profiles WHERE email = $1', [email]);
    if (existing.rows.length > 0) {
      res.status(409).json({ error: 'EMAIL_EXISTS', message: 'هذا البريد الإلكتروني مسجل مسبقاً.' });
      return;
    }

    const passwordHash = await bcrypt.hash(d.password, 10);
    const verifyToken = crypto.randomBytes(24).toString('hex');

    const { rows } = await appPool.query(
      `INSERT INTO profiles
         (email, password_hash, full_name, locale, default_currency, salary_day, marketing_consent, email_verification_token)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, email, full_name, locale, default_currency, salary_day, email_verified`,
      [email, passwordHash, d.fullName, d.locale, d.defaultCurrency, d.salaryDay ?? null, d.marketingConsent, verifyToken]
    );
    const user = rows[0];

    // Store verification message in local mail outbox
    await appPool.query(
      `INSERT INTO mail_outbox (to_email, subject, body_text, token_preview)
       VALUES ($1, $2, $3, $4)`,
      [
        email,
        'تأكيد البريد الإلكتروني — شكد',
        `مرحباً، رمز تأكيد بريدك الإلكتروني هو: ${verifyToken}`,
        verifyToken,
      ]
    );

    const devRes = await withRoleTx('system', user.id, (c) =>
      c.query(
        `INSERT INTO devices (user_id, device_name, platform, channel)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [user.id, d.deviceName, d.channel === 'web' ? 'web' : 'android', d.channel]
      )
    );
    const deviceId = devRes.rows[0].id;

    const refreshRaw = crypto.randomBytes(32).toString('hex');
    const sessRes = await appPool.query(
      `INSERT INTO sessions (user_id, device_id, refresh_token_hash, expires_at)
       VALUES ($1, $2, $3, NOW() + INTERVAL '30 days') RETURNING id`,
      [user.id, deviceId, sha256Hex(refreshRaw)]
    );
    const sessionId = sessRes.rows[0].id;

    const accessToken = signAccessToken({
      userId: user.id,
      email: user.email,
      sessionId,
      adminRole: null,
      twoFaVerified: false,
      channel: d.channel,
    });
    const refreshToken = signRefreshToken(sessionId, user.id);
    const entitlement = await getEffectiveEntitlement(user.id);

    res.status(201).json({
      user,
      accessToken,
      refreshToken,
      deviceId,
      entitlement,
      verificationNote: 'تم إرسال رسالة تأكيد البريد الإلكتروني.',
    });
  } catch (err) {
    console.error('[register]', err);
    res.status(500).json({ error: 'INTERNAL_ERROR' });
  }
});

authRouter.post('/verify-email', async (req, res) => {
  const token = String(req.body?.token || '').trim();
  if (!token) {
    res.status(400).json({ error: 'MISSING_TOKEN' });
    return;
  }
  const { rows } = await appPool.query(
    `UPDATE profiles
     SET email_verified = TRUE, email_verification_token = NULL, updated_at = NOW()
     WHERE email_verification_token = $1
     RETURNING id, email, email_verified`,
    [token]
  );
  if (rows.length === 0) {
    res.status(400).json({ error: 'INVALID_TOKEN', message: 'رمز التحقق غير صالح أو مستخدم.' });
    return;
  }
  res.json({ verified: true, user: rows[0] });
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  totpCode: z.string().optional(),
  isAdminLogin: z.boolean().optional().default(false),
  deviceName: z.string().max(120).optional().default('Device'),
  channel: z.enum(['web', 'play_consumption', 'play_billing']).optional().default('web'),
});

authRouter.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'VALIDATION_ERROR' });
    return;
  }
  const { email, password, totpCode, isAdminLogin, deviceName, channel } = parsed.data;
  const normalizedEmail = email.trim().toLowerCase();

  try {
    const { rows } = await appPool.query(
      `SELECT p.*, ar.role AS admin_role, ar.totp_secret_enc, ar.totp_enabled
       FROM profiles p
       LEFT JOIN admin_roles ar ON ar.user_id = p.id
       WHERE p.email = $1 AND p.deleted_at IS NULL`,
      [normalizedEmail]
    );

    if (rows.length === 0) {
      res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'البريد أو كلمة المرور غير صحيحة.' });
      return;
    }

    const user = rows[0];
    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) {
      res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'البريد أو كلمة المرور غير صحيحة.' });
      return;
    }

    if (user.cloud_suspended && !user.admin_role) {
      res.status(403).json({
        error: 'CLOUD_SUSPENDED',
        message: 'تم تعليق الوصول السحابي لهذا الحساب مؤقتاً. بياناتك المحلية تبقى متاحة على جهازك.',
      });
      return;
    }

    let twoFaVerified = false;
    if (isAdminLogin) {
      if (!user.admin_role) {
        await writeAuditLog({
          actorId: user.id,
          actorRole: 'user',
          action: 'admin_login',
          targetType: 'admin_portal',
          result: 'denied',
          reason: 'Not an admin staff member',
          ipAddress: req.ip,
        });
        res.status(403).json({ error: 'NOT_ADMIN', message: 'هذا الحساب لا يملك صلاحية الإدارة.' });
        return;
      }

      if (user.totp_enabled && user.totp_secret_enc) {
        if (!totpCode) {
          res.status(200).json({
            requiresTwoFa: true,
            message: 'يرجى إدخال رمز التحقق الثنائي (6 أرقام).',
          });
          return;
        }
        const secret = decryptSecret(user.totp_secret_enc);
        if (!verifyTotpCode(secret, totpCode)) {
          await writeAuditLog({
            actorId: user.id,
            actorRole: user.admin_role,
            action: 'admin_login_2fa',
            targetType: 'admin_portal',
            result: 'denied',
            reason: 'Invalid TOTP code',
            ipAddress: req.ip,
          });
          res.status(401).json({ error: 'INVALID_TOTP', message: 'رمز التحقق الثنائي غير صحيح.' });
          return;
        }
        twoFaVerified = true;
      }
    }

    const devRes = await withRoleTx('system', user.id, (c) =>
      c.query(
        `INSERT INTO devices (user_id, device_name, platform, channel)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [user.id, deviceName, channel === 'web' ? 'web' : 'android', channel]
      )
    );
    const deviceId = devRes.rows[0].id;

    const refreshRaw = crypto.randomBytes(32).toString('hex');
    const sessRes = await appPool.query(
      `INSERT INTO sessions
         (user_id, device_id, refresh_token_hash, is_admin_session, two_fa_verified, reauth_verified_at, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW() + INTERVAL '30 days')
       RETURNING id`,
      [
        user.id,
        deviceId,
        sha256Hex(refreshRaw),
        isAdminLogin,
        twoFaVerified,
        isAdminLogin && twoFaVerified ? new Date() : null,
      ]
    );
    const sessionId = sessRes.rows[0].id;

    const accessToken = signAccessToken({
      userId: user.id,
      email: user.email,
      sessionId,
      adminRole: (user.admin_role as AdminRole) || null,
      twoFaVerified,
      channel,
    });
    const refreshToken = signRefreshToken(sessionId, user.id);
    const entitlement = await getEffectiveEntitlement(user.id);

    if (isAdminLogin) {
      await writeAuditLog({
        actorId: user.id,
        actorRole: user.admin_role,
        action: 'admin_login',
        targetType: 'session',
        targetId: sessionId,
        result: 'success',
        ipAddress: req.ip,
      });
    }

    res.json({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        locale: user.locale,
        defaultCurrency: user.default_currency,
        salaryDay: user.salary_day,
        emailVerified: user.email_verified,
        adminRole: user.admin_role || null,
      },
      accessToken,
      refreshToken,
      deviceId,
      entitlement,
    });
  } catch (err) {
    console.error('[login]', err);
    res.status(500).json({ error: 'INTERNAL_ERROR' });
  }
});

authRouter.post('/reauth', authenticate, async (req, res) => {
  const { password, totpCode } = req.body || {};
  const { rows } = await appPool.query(
    `SELECT p.password_hash, ar.totp_secret_enc, ar.totp_enabled
     FROM profiles p
     LEFT JOIN admin_roles ar ON ar.user_id = p.id
     WHERE p.id = $1`,
    [req.auth!.userId]
  );
  if (rows.length === 0) {
    res.status(404).json({ error: 'NOT_FOUND' });
    return;
  }
  const u = rows[0];
  let valid = false;
  if (password && (await bcrypt.compare(String(password), u.password_hash))) {
    valid = true;
  }
  if (!valid && totpCode && u.totp_enabled && u.totp_secret_enc) {
    valid = verifyTotpCode(decryptSecret(u.totp_secret_enc), String(totpCode));
  }
  if (!valid) {
    res.status(401).json({ error: 'REAUTH_FAILED', message: 'فشل إعادة التحقق.' });
    return;
  }
  await appPool.query(
    'UPDATE sessions SET reauth_verified_at = NOW() WHERE id = $1',
    [req.auth!.sessionId]
  );
  res.json({ reauthenticated: true, validMinutes: 15 });
});

authRouter.post('/forgot-password', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email) {
    res.status(400).json({ error: 'MISSING_EMAIL' });
    return;
  }
  const token = crypto.randomBytes(24).toString('hex');
  const { rows } = await appPool.query(
    `UPDATE profiles
     SET password_reset_token = $1, password_reset_expires_at = NOW() + INTERVAL '1 hour'
     WHERE email = $2 AND deleted_at IS NULL
     RETURNING id`,
    [token, email]
  );
  if (rows.length > 0) {
    await appPool.query(
      `INSERT INTO mail_outbox (to_email, subject, body_text, token_preview)
       VALUES ($1, $2, $3, $4)`,
      [
        email,
        'استعادة كلمة المرور — شكد',
        `رمز استعادة كلمة المرور (صالح لمدة ساعة): ${token}`,
        token,
      ]
    );
  }
  res.json({
    sent: true,
    message: 'إذا كان البريد مسجلاً لدينا، فقد تم إرسال رابط الاستعادة.',
  });
});

authRouter.post('/reset-password', async (req, res) => {
  const { token, newPassword } = req.body || {};
  if (!token || !newPassword || String(newPassword).length < 8) {
    res.status(400).json({ error: 'VALIDATION_ERROR', message: 'كلمة المرور يجب أن تكون 8 أحرف على الأقل.' });
    return;
  }
  const hash = await bcrypt.hash(String(newPassword), 10);
  const { rows } = await appPool.query(
    `UPDATE profiles
     SET password_hash = $1, password_reset_token = NULL, password_reset_expires_at = NULL, updated_at = NOW()
     WHERE password_reset_token = $2 AND password_reset_expires_at > NOW()
     RETURNING id`,
    [hash, String(token)]
  );
  if (rows.length === 0) {
    res.status(400).json({ error: 'INVALID_OR_EXPIRED_TOKEN' });
    return;
  }
  // Revoke all active sessions on password reset
  await appPool.query('UPDATE sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [
    rows[0].id,
  ]);
  res.json({ reset: true });
});

authRouter.post('/logout', authenticate, async (req, res) => {
  await appPool.query('UPDATE sessions SET revoked_at = NOW() WHERE id = $1', [req.auth!.sessionId]);
  res.json({ loggedOut: true });
});

authRouter.get('/me', authenticate, async (req, res) => {
  const { rows } = await appPool.query(
    `SELECT p.id, p.email, p.full_name, p.locale, p.default_currency, p.salary_day,
            p.timezone, p.email_verified, p.marketing_consent, p.cloud_suspended, p.created_at,
            ar.role AS admin_role
     FROM profiles p
     LEFT JOIN admin_roles ar ON ar.user_id = p.id
     WHERE p.id = $1`,
    [req.auth!.userId]
  );
  if (rows.length === 0) {
    res.status(404).json({ error: 'NOT_FOUND' });
    return;
  }
  const entitlement = await getEffectiveEntitlement(req.auth!.userId);
  const devicesRes = await withRoleTx('system', req.auth!.userId, (c) =>
    c.query(
      'SELECT id, device_name, platform, app_version, channel, last_seen_at, revoked_at FROM devices WHERE user_id = $1 ORDER BY last_seen_at DESC',
      [req.auth!.userId]
    )
  );
  res.json({
    user: rows[0],
    entitlement,
    devices: devicesRes.rows,
  });
});

// Prevent client from changing role, tier, or payment status!
authRouter.patch('/me', authenticate, async (req, res) => {
  const body = req.body || {};
  if ('role' in body || 'admin_role' in body || 'tier' in body || 'entitlement' in body) {
    res.status(403).json({
      error: 'FORBIDDEN_FIELD',
      message: 'لا يمكن تعديل الصلاحيات أو خطة الاشتراك من جانب العميل.',
    });
    return;
  }
  const schema = z.object({
    fullName: z.string().max(120).optional(),
    locale: z.enum(['ar', 'en']).optional(),
    defaultCurrency: z.enum(['IQD', 'USD']).optional(),
    salaryDay: z.number().int().min(1).max(31).nullable().optional(),
    marketingConsent: z.boolean().optional(),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    res.status(400).json({ error: 'VALIDATION_ERROR' });
    return;
  }
  const d = parsed.data;
  const { rows } = await appPool.query(
    `UPDATE profiles
     SET full_name = COALESCE($1, full_name),
         locale = COALESCE($2, locale),
         default_currency = COALESCE($3, default_currency),
         salary_day = COALESCE($4, salary_day),
         marketing_consent = COALESCE($5, marketing_consent),
         marketing_unsubscribed_at = CASE WHEN $5 = FALSE THEN NOW() ELSE marketing_unsubscribed_at END,
         updated_at = NOW()
     WHERE id = $6
     RETURNING id, email, full_name, locale, default_currency, salary_day, marketing_consent`,
    [d.fullName ?? null, d.locale ?? null, d.defaultCurrency ?? null, d.salaryDay ?? null, d.marketingConsent ?? null, req.auth!.userId]
  );
  res.json({ user: rows[0] });
});

authRouter.delete('/devices/:deviceId', authenticate, async (req, res) => {
  const deviceId = req.params.deviceId;
  await withRoleTx('system', req.auth!.userId, async (c) => {
    await c.query(
      'UPDATE devices SET revoked_at = NOW() WHERE id = $1 AND user_id = $2',
      [deviceId, req.auth!.userId]
    );
    await c.query(
      'UPDATE sessions SET revoked_at = NOW() WHERE device_id = $1 AND user_id = $2',
      [deviceId, req.auth!.userId]
    );
  });
  res.json({ revoked: true });
});

// Public + In-app Account Deletion Request (with email verification)
authRouter.post('/deletion-request', async (req, res) => {
  const schema = z.object({
    email: z.string().email(),
    reason: z.string().max(500).optional().default(''),
    requestedVia: z.enum(['mobile_app', 'web_public']).default('web_public'),
    retentionAcknowledged: z.literal(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'VALIDATION_ERROR', message: 'يرجى إدخال بريد صحيح والموافقة على إشعار الحذف.' });
    return;
  }
  const email = parsed.data.email.trim().toLowerCase();
  const code = crypto.randomInt(100000, 999999).toString();
  const userRes = await appPool.query('SELECT id FROM profiles WHERE email = $1', [email]);
  const userId = userRes.rows[0]?.id || null;

  const { rows } = await appPool.query(
    `INSERT INTO account_deletion_requests
       (user_id, email, verification_code, reason, requested_via, retention_acknowledged)
     VALUES ($1, $2, $3, $4, $5, TRUE)
     RETURNING id, status, created_at`,
    [userId, email, code, parsed.data.reason, parsed.data.requestedVia]
  );

  await appPool.query(
    `INSERT INTO mail_outbox (to_email, subject, body_text, token_preview)
     VALUES ($1, $2, $3, $4)`,
    [
      email,
      'تأكيد طلب حذف الحساب — شكد',
      `رمز تأكيد حذف الحساب: ${code}. ملاحظة: تُحذف بياناتك المالية الشخصية فور التنفيذ، بينما تُحفظ سجلات الفواتير والمدفوعات القانونية بصيغة محاسبية وفق المتطلبات التنظيمية، وتُمسح النسخ الاحتياطية وفق دورة التدوير (30 يوماً).`,
      code,
    ]
  );

  res.status(201).json({
    requestId: rows[0].id,
    status: rows[0].status,
    message: 'تم إرسال رمز التحقق إلى بريدك الإلكتروني لتأكيد طلب الحذف.',
  });
});

authRouter.post('/deletion-request/:id/confirm', async (req, res) => {
  const code = String(req.body?.code || '').trim();
  const { rows } = await appPool.query(
    `UPDATE account_deletion_requests
     SET status = 'verified', verified_at = NOW()
     WHERE id = $1 AND verification_code = $2 AND status = 'pending_verification'
     RETURNING id, status, verified_at`,
    [req.params.id, code]
  );
  if (rows.length === 0) {
    res.status(400).json({ error: 'INVALID_CODE', message: 'رمز التحقق غير صحيح.' });
    return;
  }
  res.json({ confirmed: true, request: rows[0] });
});
