'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';
import { apiFetch, formatIqd, getStoredToken, setStoredToken } from '@/lib/api';

export default function AccountPage() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [profile, setProfile] = useState<any>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function loadAccount() {
    if (!getStoredToken('baqi_user_token')) {
      setProfile(null);
      return;
    }
    try {
      const [me, ord] = await Promise.all([
        apiFetch<any>('/api/v1/auth/me', { tokenKey: 'baqi_user_token' }),
        apiFetch<any>('/api/v1/public/orders/mine', { tokenKey: 'baqi_user_token' }),
      ]);
      setProfile(me);
      setOrders(ord.orders || []);
    } catch {
      setStoredToken('baqi_user_token', null);
      setProfile(null);
    }
  }

  useEffect(() => {
    loadAccount();
  }, []);

  async function handleAuth(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    try {
      const endpoint = mode === 'login' ? '/api/v1/auth/login' : '/api/v1/auth/register';
      const res = await apiFetch<any>(endpoint, {
        method: 'POST',
        body: JSON.stringify(
          mode === 'login'
            ? { email, password, channel: 'web', deviceName: 'Web Portal' }
            : { email, password, fullName, channel: 'web', deviceName: 'Web Portal' }
        ),
      });
      setStoredToken('baqi_user_token', res.accessToken);
      setInfo(mode === 'login' ? 'تم تسجيل الدخول بنجاح.' : 'تم إنشاء الحساب بنجاح.');
      await loadAccount();
    } catch (e: any) {
      setError(e.message);
    }
  }

  async function handleLogout() {
    try {
      await apiFetch('/api/v1/auth/logout', { method: 'POST', tokenKey: 'baqi_user_token' });
    } catch {}
    setStoredToken('baqi_user_token', null);
    setProfile(null);
    setOrders([]);
  }

  return (
    <>
      <SiteHeader />
      <main className="container" style={{ paddingTop: 32 }}>
        <h1 style={{ fontSize: 28, fontWeight: 800, marginBottom: 16 }}>حساب العميل وسجل الطلبات</h1>
        {info && <div className="alert alert-info">{info}</div>}
        {error && <div className="alert alert-error">{error}</div>}

        {!profile ? (
          <div className="card" style={{ maxWidth: 480 }}>
            <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
              <button
                type="button"
                className={`btn btn-sm ${mode === 'login' ? 'btn-navy' : 'btn-outline'}`}
                onClick={() => setMode('login')}
              >
                تسجيل الدخول
              </button>
              <button
                type="button"
                className={`btn btn-sm ${mode === 'register' ? 'btn-navy' : 'btn-outline'}`}
                onClick={() => setMode('register')}
              >
                إنشاء حساب جديد
              </button>
            </div>
            <form onSubmit={handleAuth}>
              {mode === 'register' && (
                <div className="field">
                  <label htmlFor="acc-name">الاسم الكامل</label>
                  <input id="acc-name" className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
                </div>
              )}
              <div className="field">
                <label htmlFor="acc-email">البريد الإلكتروني</label>
                <input id="acc-email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </div>
              <div className="field">
                <label htmlFor="acc-password">كلمة المرور</label>
                <input id="acc-password" type="password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} required />
              </div>
              <button id="acc-submit-btn" type="submit" className="btn btn-primary" style={{ width: '100%' }}>
                {mode === 'login' ? 'دخول إلى حسابي' : 'إنشاء الحساب'}
              </button>
            </form>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 20 }}>
            <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
              <div>
                <h2 style={{ fontSize: 20, fontWeight: 800 }}>{profile.user.full_name || profile.user.email}</h2>
                <div style={{ color: 'var(--muted)', fontSize: 14 }}>{profile.user.email}</div>
                <div style={{ marginTop: 8, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span
                    id="customer-entitlement-badge"
                    className={`badge ${profile.entitlement?.tier === 'plus' ? 'badge-petrol' : 'badge-navy'}`}
                  >
                    الصلاحية الحالية: {profile.entitlement?.tier === 'plus' ? 'شكد بلس (Plus)' : 'مجاني (Free)'}
                  </span>
                  {profile.entitlement?.expiresAt && (
                    <span style={{ fontSize: 13.5, color: 'var(--muted)' }}>
                      ينتهي في: {new Date(profile.entitlement.expiresAt).toLocaleDateString('ar-IQ')}
                    </span>
                  )}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <Link href="/plans" className="btn btn-primary btn-sm">الخطط والعروض</Link>
                <button className="btn btn-outline btn-sm" onClick={handleLogout}>تسجيل الخروج</button>
              </div>
            </div>

            <div className="card">
              <h3 style={{ fontSize: 18, fontWeight: 800, marginBottom: 12 }}>سجل طلبات الاشتراك</h3>
              {orders.length === 0 ? (
                <p style={{ color: 'var(--muted)' }}>لا توجد طلبات اشتراك سابقة.</p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>رقم الطلب</th>
                        <th>الخطة</th>
                        <th>المبلغ النهائي</th>
                        <th>المرجع</th>
                        <th>الحالة</th>
                        <th>التاريخ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {orders.map((o) => (
                        <tr key={o.id}>
                          <td><strong>{o.order_number}</strong></td>
                          <td>{o.plan_name_ar}</td>
                          <td>{formatIqd(o.final_amount_minor, o.currency_code)}</td>
                          <td>{o.payment_reference || '-'}</td>
                          <td><span className="badge badge-navy">{o.status}</span></td>
                          <td>{new Date(o.created_at).toLocaleDateString('ar-IQ')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
