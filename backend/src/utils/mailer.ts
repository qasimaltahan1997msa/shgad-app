import { appPool } from '../db/pool.js';

/**
 * Unified Mailer:
 * - Always logs a local record into `mail_outbox` in dev/local mode.
 * - When `RESEND_API_KEY` is set in production `.env`, sends real transactional email via Resend HTTPS API (Free tier: 3,000 emails/month).
 */
export async function sendTransactionalEmail(params: {
  to: string;
  subject: string;
  text: string;
  tokenPreview?: string;
}): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY || '';
  const from = process.env.MAIL_FROM || 'no-reply@baqi.example';

  if (apiKey) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [params.to],
          subject: params.subject,
          text: params.text,
        }),
      });
      if (!res.ok) {
        console.error('[mailer] Resend API returned', res.status, await res.text());
      }
      return;
    } catch (err) {
      console.error('[mailer] Failed sending via Resend:', err);
    }
  }

  // Local / fallback outbox
  await appPool.query(
    `INSERT INTO mail_outbox (to_email, subject, body_text, token_preview) VALUES ($1, $2, $3, $4)`,
    [params.to, params.subject, params.text, params.tokenPreview || null]
  );
}
