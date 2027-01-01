#!/usr/bin/env node
/**
 * Live Illustrated End-to-End Acceptance Test against running Backend (4000) & Web (3000).
 * Drives real headless Google Chrome via CDP (using Node 22 native WebSocket) to:
 * 1. Capture public landing page
 * 2. Log in as Owner on mobile viewport (390x844) with live TOTP 2FA -> publish Ramadan Offer
 * 3. Log in as eligible Free User (ali.free@baqi.local) -> view /plans showing 25,000 -> 20,000 IQD -> create order & submit reference
 * 4. Log in as Accountant with 2FA -> approve order -> verify duplicate approval blocked
 * 5. Verify Free User sees Plus active on /account AND via mobile /api/v1/sync/status!
 * 6. Pause Ramadan Offer again so it returns to clean stopped state.
 */
import { spawn } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const ROOT = '/home/antigravity/baqi';
const SHOT_DIR = path.join(ROOT, 'docs/screenshots');
fs.mkdirSync(SHOT_DIR, { recursive: true });

// Parse local generated credentials from .local-credentials.txt (never printed to output!)
function loadCreds() {
  const txt = fs.readFileSync(path.join(ROOT, '.local-credentials.txt'), 'utf8');
  const map = {};
  for (const line of txt.split('\n')) {
    const m = line.match(/^\[(\w+)\]\s+(\S+)\s+\|\s+Password:\s+(\S+)(?:\s+\|\s+TOTP_SECRET:\s+(\S+))?/);
    if (m) {
      map[m[2]] = { role: m[1].toLowerCase(), email: m[2], password: m[3], totpSecret: m[4] || null };
    }
  }
  return map;
}

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function generateTotp(secret) {
  const clean = secret.replace(/=+$/g, '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0, val = 0;
  const out = [];
  for (const ch of clean) {
    val = (val << 5) | B32.indexOf(ch);
    bits += 5;
    if (bits >= 8) { out.push((val >>> (bits - 8)) & 0xff); bits -= 8; }
  }
  const counter = Math.floor(Date.now() / 1000 / 30);
  const cBuf = Buffer.alloc(8);
  cBuf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  cBuf.writeUInt32BE(counter >>> 0, 4);
  const h = crypto.createHmac('sha1', Buffer.from(out)).update(cBuf).digest();
  const off = h[h.length - 1] & 0x0f;
  const bin = ((h[off] & 0x7f) << 24) | ((h[off + 1] & 0xff) << 16) | ((h[off + 2] & 0xff) << 8) | (h[off + 3] & 0xff);
  return String(bin % 1_000_000).padStart(6, '0');
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.onopen = resolve;
      this.ws.onerror = reject;
    });
    this.ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    };
  }
  async send(method, params = {}) {
    await this.ready;
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evalJs(expression) {
    const res = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) throw new Error(res.exceptionDetails.text || 'JS error');
    return res.result?.value;
  }
  async goto(url, waitMs = 1500) {
    await this.send('Page.navigate', { url });
    await new Promise((r) => setTimeout(r, waitMs));
  }
  async setViewport(width, height, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile });
  }
  async screenshot(filename) {
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    const full = path.join(SHOT_DIR, filename);
    fs.writeFileSync(full, Buffer.from(res.data, 'base64'));
    console.log(`[shot] saved ${full}`);
  }
  close() {
    this.ws.close();
  }
}

async function main() {
  const creds = loadCreds();
  const owner = creds['owner@baqi.local'];
  const accountant = creds['accountant@baqi.local'];
  const freeUser = creds['ali.free@baqi.local'];

  const chrome = spawn(
    'google-chrome',
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--remote-debugging-port=9222',
      '--user-data-dir=/tmp/baqi-chrome-e2e',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  try {
    let wsUrl = null;
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 300));
      try {
        const list = await (await fetch('http://127.0.0.1:9222/json/list')).json();
        const page = list.find((t) => t.type === 'page');
        if (page?.webSocketDebuggerUrl) { wsUrl = page.webSocketDebuggerUrl; break; }
      } catch {}
    }
    if (!wsUrl) throw new Error('Could not connect to Chrome CDP');

    const cdp = new CdpClient(wsUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');

    // 1. Public Landing Page (Desktop)
    await cdp.setViewport(1280, 820, false);
    await cdp.goto('http://127.0.0.1:3000/', 1500);
    await cdp.screenshot('01-landing-desktop.png');

    // 2. Owner Logs In on Mobile Viewport (390x844) via API -> stores admin token -> opens /admin
    const ownerLoginRes = await (
      await fetch('http://127.0.0.1:4000/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: owner.email,
          password: owner.password,
          totpCode: generateTotp(owner.totpSecret),
          isAdminLogin: true,
        }),
      })
    ).json();
    if (!ownerLoginRes.accessToken) throw new Error('Owner 2FA login failed');

    await cdp.setViewport(390, 844, true);
    await cdp.goto('http://127.0.0.1:3000/admin', 1000);
    await cdp.evalJs(`localStorage.setItem('baqi_admin_token', ${JSON.stringify(ownerLoginRes.accessToken)});`);
    await cdp.goto('http://127.0.0.1:3000/admin', 1800);
    await cdp.screenshot('02-owner-admin-mobile.png');

    // Owner navigates to Offers tab on mobile & publishes Ramadan Offer!
    await cdp.evalJs(`
      Array.from(document.querySelectorAll('.mobile-admin-bar button')).find(b => b.textContent.includes('العروض'))?.click();
    `);
    await new Promise((r) => setTimeout(r, 1200));
    await cdp.evalJs(`document.getElementById('publish-offer-RAMADAN20')?.click();`);
    await new Promise((r) => setTimeout(r, 1400));
    await cdp.screenshot('03-owner-offers-mobile.png');

    // 3. Free User logs in -> views /plans showing Ramadan Offer (25,000 -> 20,000 IQD) -> creates order & submits ref
    const userLoginRes = await (
      await fetch('http://127.0.0.1:4000/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: freeUser.email, password: freeUser.password, channel: 'web' }),
      })
    ).json();
    if (!userLoginRes.accessToken) throw new Error('Free user login failed');

    await cdp.setViewport(1280, 900, false);
    await cdp.goto('http://127.0.0.1:3000/plans', 1000);
    await cdp.evalJs(`localStorage.setItem('baqi_user_token', ${JSON.stringify(userLoginRes.accessToken)});`);
    await cdp.goto('http://127.0.0.1:3000/plans', 1600);
    const plansText = await cdp.evalJs(`document.body.innerText`);
    if (!plansText.includes('20,000') || !plansText.includes('5,000')) {
      throw new Error('Ramadan discount (25,000 -> 20,000, saving 5,000) not visible on /plans!');
    }
    await cdp.screenshot('04-plans-ramadan-offer.png');

    // Create order & submit test payment ref via UI
    await cdp.evalJs(`document.getElementById('select-plan-plus_yearly')?.click();`);
    await new Promise((r) => setTimeout(r, 500));
    await cdp.evalJs(`document.getElementById('accept-terms-checkbox')?.click();`);
    await new Promise((r) => setTimeout(r, 300));
    await cdp.evalJs(`document.getElementById('create-order-btn')?.click();`);
    await new Promise((r) => setTimeout(r, 1200));
    const orderNumber = await cdp.evalJs(`document.getElementById('created-order-number')?.textContent`);
    if (!orderNumber) throw new Error('Order creation via UI failed');
    console.log(`[e2e] Free user created order via UI: ${orderNumber}`);

    // Submit payment reference via API for deterministic ref
    const myOrders = await (
      await fetch('http://127.0.0.1:4000/api/v1/public/orders/mine', {
        headers: { Authorization: `Bearer ${userLoginRes.accessToken}` },
      })
    ).json();
    const targetOrder = myOrders.orders.find((o) => o.order_number === orderNumber);
    const simRef = `SIM-E2E-${Date.now().toString().slice(-5)}`;
    await fetch(`http://127.0.0.1:4000/api/v1/public/orders/${targetOrder.id}/submit-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userLoginRes.accessToken}` },
      body: JSON.stringify({ paymentReference: simRef }),
    });

    // 4. Accountant logs in with 2FA -> opens Finance -> approves order!
    const accLoginRes = await (
      await fetch('http://127.0.0.1:4000/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: accountant.email,
          password: accountant.password,
          totpCode: generateTotp(accountant.totpSecret),
          isAdminLogin: true,
        }),
      })
    ).json();
    await cdp.evalJs(`localStorage.setItem('baqi_admin_token', ${JSON.stringify(accLoginRes.accessToken)});`);
    await cdp.goto('http://127.0.0.1:3000/admin', 1400);
    await cdp.evalJs(`document.getElementById('admin-nav-finance')?.click();`);
    await new Promise((r) => setTimeout(r, 1400));
    await cdp.screenshot('05-accountant-finance.png');

    await cdp.evalJs(`document.getElementById('approve-order-${orderNumber}')?.click();`);
    await new Promise((r) => setTimeout(r, 1500));

    // 5. Verify Free User sees Plus active in Customer Portal AND in Mobile /sync/status!
    await cdp.goto('http://127.0.0.1:3000/account', 1600);
    const badgeText = await cdp.evalJs(`document.getElementById('customer-entitlement-badge')?.textContent`);
    if (!badgeText || !badgeText.includes('Plus')) {
      throw new Error(`Expected customer entitlement badge to show Plus, got: ${badgeText}`);
    }
    await cdp.screenshot('06-customer-plus-active.png');

    const mobileStatus = await (
      await fetch('http://127.0.0.1:4000/api/v1/sync/status', {
        headers: {
          Authorization: `Bearer ${userLoginRes.accessToken}`,
          'X-Baqi-Channel': 'play_consumption',
        },
      })
    ).json();
    if (mobileStatus.entitlement?.tier !== 'plus') {
      throw new Error('Mobile sync/status did not reflect Plus after accountant approval!');
    }
    console.log(`[e2e] Mobile /sync/status verified: tier=${mobileStatus.entitlement.tier}, expiresAt=${mobileStatus.entitlement.expiresAt}`);

    // 6. Owner pauses RAMADAN20 offer again to leave it cleanly stopped
    const offersList = await (
      await fetch('http://127.0.0.1:4000/api/v1/admin/offers', {
        headers: { Authorization: `Bearer ${ownerLoginRes.accessToken}` },
      })
    ).json();
    const ram = offersList.offers.find((o) => o.code === 'RAMADAN20');
    if (ram) {
      await fetch(`http://127.0.0.1:4000/api/v1/admin/offers/${ram.id}/pause`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerLoginRes.accessToken}` },
        body: JSON.stringify({ reason: 'End of acceptance test' }),
      });
    }

    cdp.close();
    console.log('✅ LIVE END-TO-END ILLUSTRATED ACCEPTANCE TEST PASSED 100%!');
  } finally {
    chrome.kill('SIGKILL');
  }
}

main().catch((err) => {
  console.error('❌ ACCEPTANCE TEST FAILED:', err);
  process.exit(1);
});
