import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  appEnv: process.env.APP_ENV || 'local',
  port: Number(process.env.BACKEND_PORT || 4000),
  databaseUrl:
    process.env.NODE_ENV === 'test'
      ? process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || ''
      : process.env.DATABASE_URL || '',
  databaseAdminUrl:
    process.env.NODE_ENV === 'test'
      ? process.env.TEST_DATABASE_ADMIN_URL || process.env.DATABASE_ADMIN_URL || ''
      : process.env.DATABASE_ADMIN_URL || '',
  jwtAccessSecret: process.env.JWT_ACCESS_SECRET || 'dev-access-secret-change-me',
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || 'dev-refresh-secret-change-me',
  entitlementSigningSecret:
    process.env.ENTITLEMENT_SIGNING_SECRET || 'dev-entitlement-secret-change-me',
  totpEncryptionKey:
    process.env.ADMIN_TOTP_ENCRYPTION_KEY || '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000',
  enablePlayBilling: process.env.ENABLE_PLAY_BILLING === 'true',
  playPackageName: process.env.GOOGLE_PLAY_PACKAGE_NAME || 'iq.baqi.app',
  paymentGatewayEnabled: process.env.PAYMENT_GATEWAY_ENABLED === 'true',
  paymentGatewayWebhookSecret: process.env.PAYMENT_GATEWAY_WEBHOOK_SECRET || '',
  allowPaymentSimulation: process.env.ALLOW_PAYMENT_SIMULATION !== 'false',
};
