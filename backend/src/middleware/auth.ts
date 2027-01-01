import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { appPool } from '../db/pool.js';

export type AdminRole = 'owner' | 'support' | 'marketer' | 'accountant';

export interface AuthContext {
  userId: string;
  email: string;
  sessionId: string;
  adminRole: AdminRole | null;
  twoFaVerified: boolean;
  channel: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export function signAccessToken(ctx: AuthContext): string {
  return jwt.sign(ctx, env.jwtAccessSecret, { expiresIn: '2h' });
}

export function signRefreshToken(sessionId: string, userId: string): string {
  return jwt.sign({ sessionId, userId }, env.jwtRefreshSecret, { expiresIn: '30d' });
}

export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    const cookieToken = req.cookies?.baqi_access;
    const token = authHeader?.startsWith('Bearer ')
      ? authHeader.slice(7)
      : cookieToken;

    if (!token) {
      res.status(401).json({ error: 'UNAUTHORIZED', message: 'يلزم تسجيل الدخول للمتابعة.' });
      return;
    }

    const decoded = jwt.verify(token, env.jwtAccessSecret) as AuthContext;

    // Verify session is not revoked and derive role fresh from DB (never trust client-supplied role)
    const { rows } = await appPool.query(
      `SELECT s.id, s.revoked_at, s.expires_at, s.two_fa_verified, s.reauth_verified_at,
              p.email, p.cloud_suspended, p.deleted_at, ar.role AS admin_role
       FROM sessions s
       JOIN profiles p ON p.id = s.user_id
       LEFT JOIN admin_roles ar ON ar.user_id = p.id
       WHERE s.id = $1 AND s.user_id = $2`,
      [decoded.sessionId, decoded.userId]
    );

    if (rows.length === 0) {
      res.status(401).json({ error: 'SESSION_NOT_FOUND', message: 'انتهت الجلسة.' });
      return;
    }

    const row = rows[0];
    if (row.revoked_at || new Date(row.expires_at) <= new Date() || row.deleted_at) {
      res.status(401).json({ error: 'SESSION_EXPIRED', message: 'انتهت الجلسة أو تم إبطالها.' });
      return;
    }

    req.auth = {
      userId: decoded.userId,
      email: row.email,
      sessionId: decoded.sessionId,
      adminRole: (row.admin_role as AdminRole) || null,
      twoFaVerified: Boolean(row.two_fa_verified),
      channel: decoded.channel || 'web',
    };

    // Update approximate last activity
    appPool
      .query('UPDATE profiles SET last_active_approx = NOW() WHERE id = $1', [decoded.userId])
      .catch(() => {});

    next();
  } catch {
    res.status(401).json({ error: 'INVALID_TOKEN', message: 'رمز الجلسة غير صالح.' });
  }
}

export async function optionalAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  const cookieToken = req.cookies?.baqi_access;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : cookieToken;
  if (!token) {
    next();
    return;
  }
  try {
    const decoded = jwt.verify(token, env.jwtAccessSecret) as AuthContext;
    const { rows } = await appPool.query(
      `SELECT s.id, s.revoked_at, s.expires_at, s.two_fa_verified, p.email, ar.role AS admin_role
       FROM sessions s
       JOIN profiles p ON p.id = s.user_id
       LEFT JOIN admin_roles ar ON ar.user_id = p.id
       WHERE s.id = $1 AND s.user_id = $2 AND s.revoked_at IS NULL AND s.expires_at > NOW()`,
      [decoded.sessionId, decoded.userId]
    );
    if (rows.length > 0) {
      req.auth = {
        userId: decoded.userId,
        email: rows[0].email,
        sessionId: decoded.sessionId,
        adminRole: (rows[0].admin_role as AdminRole) || null,
        twoFaVerified: Boolean(rows[0].two_fa_verified),
        channel: decoded.channel || 'web',
      };
    }
  } catch {
    // ignore invalid optional token
  }
  next();
}

export function requireAdmin(allowedRoles: AdminRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({ error: 'UNAUTHORIZED', message: 'يلزم تسجيل الدخول.' });
      return;
    }
    if (!req.auth.adminRole || !allowedRoles.includes(req.auth.adminRole)) {
      res.status(403).json({
        error: 'FORBIDDEN_ROLE',
        message: 'لا تملك صلاحية تنفيذ هذا الإجراء.',
      });
      return;
    }
    if (!req.auth.twoFaVerified) {
      res.status(403).json({
        error: 'TWO_FA_REQUIRED',
        message: 'يلزم إتمام التحقق الثنائي (2FA) لدخول لوحة الإدارة.',
      });
      return;
    }
    next();
  };
}

/**
 * Requires recent re-authentication (within last 15 minutes) for sensitive owner/admin operations.
 */
export async function requireRecentReauth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!req.auth) {
    res.status(401).json({ error: 'UNAUTHORIZED' });
    return;
  }
  const { rows } = await appPool.query(
    'SELECT reauth_verified_at FROM sessions WHERE id = $1',
    [req.auth.sessionId]
  );
  const reauthAt = rows[0]?.reauth_verified_at ? new Date(rows[0].reauth_verified_at) : null;
  if (!reauthAt || Date.now() - reauthAt.getTime() > 15 * 60 * 1000) {
    res.status(428).json({
      error: 'REAUTH_REQUIRED',
      message: 'هذه عملية حساسة؛ يرجى إعادة تأكيد كلمة المرور أو رمز 2FA للمتابعة.',
    });
    return;
  }
  next();
}
