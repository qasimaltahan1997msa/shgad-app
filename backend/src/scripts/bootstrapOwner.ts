/**
 * One-time secure Owner bootstrap command.
 * Refuses to run if an owner already exists in admin_roles.
 * Usage: OWNER_EMAIL=you@domain.com OWNER_NAME="المالك" npm run bootstrap-owner
 */
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { adminPool } from '../db/pool.js';
import { encryptSecret, generateBase32Secret } from '../utils/security.js';
import { writeAuditLog } from '../utils/audit.js';

async function main() {
  const email = (process.env.OWNER_EMAIL || '').trim().toLowerCase();
  const fullName = (process.env.OWNER_NAME || 'المالك الرئيسي').trim();
  const password = process.env.OWNER_PASSWORD || `BqOwner!${crypto.randomBytes(8).toString('base64url')}`;

  if (!email || !email.includes('@')) {
    console.error('يرجى تمرير OWNER_EMAIL صالح.');
    process.exit(1);
  }

  const existingOwners = await adminPool.query("SELECT COUNT(*)::int AS cnt FROM admin_roles WHERE role = 'owner'");
  if (Number(existingOwners.rows[0].cnt) > 0) {
    console.error('يوجد مالك رئيسي مسبقاً في النظام. هذا الأمر يعمل لمرة واحدة فقط.');
    process.exit(1);
  }

  const hash = await bcrypt.hash(password, 12);
  const totpSecret = generateBase32Secret();
  const totpEnc = encryptSecret(totpSecret);

  const userRes = await adminPool.query(
    `INSERT INTO profiles (email, password_hash, full_name, locale, default_currency, email_verified)
     VALUES ($1,$2,$3,'ar','IQD',TRUE)
     ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash
     RETURNING id`,
    [email, hash, fullName]
  );
  const ownerId = userRes.rows[0].id;

  await adminPool.query(
    `INSERT INTO admin_roles (user_id, role, totp_secret_enc, totp_enabled)
     VALUES ($1, 'owner', $2, TRUE)`,
    [ownerId, totpEnc]
  );

  await writeAuditLog({
    actorId: ownerId,
    actorRole: 'owner',
    action: 'bootstrap_owner',
    targetType: 'admin_role',
    targetId: ownerId,
    result: 'success',
    diff: { email },
  });

  console.log('====================================================');
  console.log('تم إنشاء حساب المالك الرئيسي بنجاح (احفظ البيانات في مدير كلمات السر):');
  console.log(`Email:       ${email}`);
  console.log(`Password:    ${password}`);
  console.log(`TOTP Secret: ${totpSecret}`);
  console.log(`OTPAuth URI: otpauth://totp/ShgadAdmin:${encodeURIComponent(email)}?secret=${totpSecret}&issuer=Shgad`);
  console.log('====================================================');
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
