'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch, formatIqd, getStoredToken, setStoredToken } from '@/lib/api';

type AdminTab = 'overview' | 'offers' | 'finance' | 'users' | 'staff' | 'cms' | 'ops';

export default function AdminPortalPage() {
  const [adminUser, setAdminUser] = useState<any>(null);
  const [tab, setTab] = useState<AdminTab>('overview');
  const [periodDays, setPeriodDays] = useState(30);

  // Login + 2FA state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [needs2fa, setNeeds2fa] = useState(false);

  // Data slices
  const [dashboard, setDashboard] = useState<any>(null);
  const [offers, setOffers] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [financeSummary, setFinanceSummary] = useState<any>(null);
  const [collectionMethods, setCollectionMethods] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [selectedUserDetail, setSelectedUserDetail] = useState<any>(null);
  const [staff, setStaff] = useState<any[]>([]);
  const [cmsItems, setCmsItems] = useState<any[]>([]);
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [tickets, setTickets] = useState<any[]>([]);
  const [ops, setOps] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  // 4-step Offer Wizard state
  const [showWizard, setShowWizard] = useState(false);
  const [wizStep, setWizStep] = useState(1);
  const [wiz, setWiz] = useState({
    code: 'PROMO2026',
    nameAr: 'عرض خاص جديد',
    nameEn: 'New Special Offer',
    descriptionAr: 'خصم خاص على الاشتراك السنوي في الموقع',
    channel: 'web',
    audienceType: 'free_only',
    benefitType: 'percent_off',
    benefitValue: 20,
    targetPlanCode: 'plus_yearly',
    promoCode: '',
    maxTotalRedemptions: 100,
    maxPerAccount: 1,
    startsAt: new Date().toISOString().slice(0, 16),
    endsAt: new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 16),
    badgeAr: 'خصم 20% — وفر 5,000 د.ع',
  });

  // Finance OpEx form
  const [opexTitle, setOpexTitle] = useState('');
  const [opexAmount, setOpexAmount] = useState('');
  const [opexCurrency, setOpexCurrency] = useState<'IQD' | 'USD'>('IQD');

  // Grant days form
  const [grantDays, setGrantDays] = useState('14');
  const [grantReason, setGrantReason] = useState('');

  // Invite staff form
  const [staffEmail, setStaffEmail] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffRole, setStaffRole] = useState<'support' | 'marketer' | 'accountant' | 'owner'>('support');
  const [newStaffSecret, setNewStaffSecret] = useState<string | null>(null);

  // Feedback
  const [toast, setToast] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const role: string = adminUser?.admin_role || adminUser?.adminRole || '';

  async function initSession() {
    if (!getStoredToken('baqi_admin_token')) return;
    try {
      const me = await apiFetch<any>('/api/v1/auth/me', { tokenKey: 'baqi_admin_token' });
      if (!me.user?.admin_role) {
        setStoredToken('baqi_admin_token', null);
        return;
      }
      setAdminUser(me.user);
    } catch {
      setStoredToken('baqi_admin_token', null);
    }
  }

  useEffect(() => {
    initSession();
  }, []);

  useEffect(() => {
    if (!adminUser) return;
    loadTab(tab);
  }, [adminUser, tab, periodDays]);

  async function loadTab(activeTab: AdminTab) {
    setErr(null);
    try {
      if (activeTab === 'overview') {
        const d = await apiFetch(`/api/v1/admin/dashboard?days=${periodDays}`, { tokenKey: 'baqi_admin_token' });
        setDashboard(d);
      } else if (activeTab === 'offers') {
        const r = await apiFetch<any>('/api/v1/admin/offers', { tokenKey: 'baqi_admin_token' });
        setOffers(r.offers || []);
      } else if (activeTab === 'finance') {
        const [o, s, p] = await Promise.all([
          apiFetch<any>('/api/v1/admin/finance/orders', { tokenKey: 'baqi_admin_token' }),
          apiFetch<any>('/api/v1/admin/finance/summary', { tokenKey: 'baqi_admin_token' }),
          apiFetch<any>('/api/v1/admin/plans', { tokenKey: 'baqi_admin_token' }),
        ]);
        setOrders(o.orders || []);
        setFinanceSummary(s);
        setCollectionMethods(p.collectionMethods || []);
      } else if (activeTab === 'users') {
        const r = await apiFetch<any>(`/api/v1/admin/users?q=${encodeURIComponent(userSearch)}`, {
          tokenKey: 'baqi_admin_token',
        });
        setUsers(r.users || []);
      } else if (activeTab === 'staff') {
        const r = await apiFetch<any>('/api/v1/admin/staff', { tokenKey: 'baqi_admin_token' });
        setStaff(r.staff || []);
      } else if (activeTab === 'cms') {
        const [c, camp] = await Promise.all([
          apiFetch<any>('/api/v1/admin/cms', { tokenKey: 'baqi_admin_token' }),
          apiFetch<any>('/api/v1/admin/campaigns', { tokenKey: 'baqi_admin_token' }),
        ]);
        setCmsItems(c.items || []);
        setCampaigns(camp.campaigns || []);
      } else if (activeTab === 'ops') {
        const [t, o, a] = await Promise.all([
          apiFetch<any>('/api/v1/admin/support/tickets', { tokenKey: 'baqi_admin_token' }),
          apiFetch<any>('/api/v1/admin/operations', { tokenKey: 'baqi_admin_token' }),
          role === 'owner' || role === 'accountant'
            ? apiFetch<any>('/api/v1/admin/audit-logs', { tokenKey: 'baqi_admin_token' })
            : Promise.resolve({ logs: [] }),
        ]);
        setTickets(t.tickets || []);
        setOps(o);
        setAuditLogs(a.logs || []);
      }
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function handleAdminLogin(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    try {
      const res = await apiFetch<any>('/api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email,
          password,
          totpCode: totpCode.trim() || undefined,
          isAdminLogin: true,
          deviceName: 'Owner Admin Browser',
        }),
      });
      if (res.requiresTwoFa) {
        setNeeds2fa(true);
        return;
      }
      setStoredToken('baqi_admin_token', res.accessToken);
      setAdminUser(res.user);
      setToast('تم تسجيل الدخول إلى مركز الإدارة بنجاح.');
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function handleCreateOffer(publishNow: boolean) {
    setErr(null);
    try {
      const res = await apiFetch<any>('/api/v1/admin/offers', {
        method: 'POST',
        tokenKey: 'baqi_admin_token',
        body: JSON.stringify({
          code: wiz.code,
          nameAr: wiz.nameAr,
          nameEn: wiz.nameEn,
          descriptionAr: wiz.descriptionAr,
          channel: wiz.channel,
          status: publishNow ? 'active' : 'draft',
          audienceType: wiz.audienceType,
          benefitType: wiz.benefitType,
          benefitValue: Number(wiz.benefitValue),
          targetPlanCodes: [wiz.targetPlanCode],
          promoCode: wiz.promoCode.trim() || null,
          maxTotalRedemptions: wiz.maxTotalRedemptions ? Number(wiz.maxTotalRedemptions) : null,
          maxPerAccount: Number(wiz.maxPerAccount || 1),
          startsAt: new Date(wiz.startsAt).toISOString(),
          endsAt: new Date(wiz.endsAt).toISOString(),
          badgeAr: wiz.badgeAr,
        }),
      });
      setToast(publishNow ? `تم نشر العرض ${res.offer.name_ar} فوراً دون تحديث التطبيق.` : `تم حفظ المسودة ${res.offer.name_ar}.`);
      setShowWizard(false);
      setWizStep(1);
      await loadTab('offers');
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function handleOfferAction(id: string, action: string) {
    setErr(null);
    try {
      await apiFetch(`/api/v1/admin/offers/${id}/${action}`, {
        method: 'POST',
        tokenKey: 'baqi_admin_token',
        body: JSON.stringify({ reason: `Admin action: ${action}` }),
      });
      setToast(`تم تنفيذ (${action}) على العرض بنجاح.`);
      await loadTab('offers');
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function handleApproveOrder(order: any) {
    setErr(null);
    const ref = order.payment_reference || window.prompt('أدخل رقم مرجع الدفع المطابق لكشف التحصيل:');
    if (!ref) return;
    try {
      await apiFetch(`/api/v1/admin/finance/orders/${order.id}/approve`, {
        method: 'POST',
        tokenKey: 'baqi_admin_token',
        body: JSON.stringify({
          externalReference: ref,
          feeAmountMinor: 0,
          notes: 'تمت المطابقة مع كشف التحصيل',
        }),
      });
      setToast(`تم اعتماد الطلب ${order.order_number} وتفعيل شكد بلس للعميل.`);
      await loadTab('finance');
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function handleRejectOrder(order: any) {
    const reason = window.prompt('اذكر سبب الرفض (سيُحفظ في سجل التدقيق):', 'المرجع غير مطابق لكشف التحصيل');
    if (!reason) return;
    try {
      await apiFetch(`/api/v1/admin/finance/orders/${order.id}/reject`, {
        method: 'POST',
        tokenKey: 'baqi_admin_token',
        body: JSON.stringify({ reason }),
      });
      setToast(`تم رفض الطلب ${order.order_number} وتحرير حصة العرض إن وجدت.`);
      await loadTab('finance');
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function handleRefundOrder(order: any) {
    const reason = window.prompt('اذكر سبب الاسترداد الموثق:', 'استرداد بناءً على طلب العميل');
    if (!reason) return;
    try {
      await apiFetch(`/api/v1/admin/finance/orders/${order.id}/refund`, {
        method: 'POST',
        tokenKey: 'baqi_admin_token',
        body: JSON.stringify({ reason }),
      });
      setToast(`تم تسجيل الاسترداد وإلغاء صلاحية الطلب ${order.order_number}.`);
      await loadTab('finance');
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function handleAddOpex(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/v1/admin/finance/expenses', {
        method: 'POST',
        tokenKey: 'baqi_admin_token',
        body: JSON.stringify({
          title: opexTitle,
          currencyCode: opexCurrency,
          amountMinor: Number(opexAmount),
          incurredDate: new Date().toISOString().slice(0, 10),
        }),
      });
      setOpexTitle('');
      setOpexAmount('');
      setToast('تم تسجيل المصروف التشغيلي منفصلاً عن إيراد الاشتراكات.');
      await loadTab('finance');
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function handleExportCsv() {
    const token = getStoredToken('baqi_admin_token');
    const res = await fetch('/api/v1/admin/finance/export.csv', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'baqi-finance-report.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function openUserDetail(id: string) {
    try {
      const d = await apiFetch<any>(`/api/v1/admin/users/${id}`, { tokenKey: 'baqi_admin_token' });
      setSelectedUserDetail(d);
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function handleGrantDays(userId: string) {
    if (!grantReason.trim()) {
      setErr('يجب كتابة سبب موثق لمنح الأيام المجانية.');
      return;
    }
    try {
      await apiFetch(`/api/v1/admin/users/${userId}/grant-days`, {
        method: 'POST',
        tokenKey: 'baqi_admin_token',
        body: JSON.stringify({ days: Number(grantDays), reason: grantReason }),
      });
      setToast('تم منح الأيام المجانية وتوثيقها في سجل التدقيق (منفصلة عن الإيراد).');
      setGrantReason('');
      await openUserDetail(userId);
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function handleInviteStaff(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch<any>('/api/v1/admin/staff', {
        method: 'POST',
        tokenKey: 'baqi_admin_token',
        body: JSON.stringify({ email: staffEmail, fullName: staffName, role: staffRole }),
      });
      setNewStaffSecret(
        `تمت إضافة ${res.staff.email} بدور ${res.staff.role}. كلمة المرور: ${res.generatedPassword || '(حساب قائم)'} | سر 2FA: ${res.totpSetupSecret}`
      );
      setStaffEmail('');
      setStaffName('');
      await loadTab('staff');
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function toggleMaintenance(currentVal: string) {
    const next = currentVal === 'true' ? 'false' : 'true';
    await apiFetch('/api/v1/admin/cms/cloud_maintenance_mode', {
      method: 'PUT',
      tokenKey: 'baqi_admin_token',
      body: JSON.stringify({ valueAr: next, valueEn: next, contentType: 'boolean' }),
    });
    setToast(
      next === 'true'
        ? 'تم تفعيل الصيانة السحابية (إدخال المصروفات محلياً على هواتف المستخدمين يبقى يعمل بشكل طبيعي).'
        : 'تم إنهاء الصيانة السحابية وعودة المزامنة.'
    );
    await loadTab('cms');
  }

  // Preview calculation for 4-step wizard (e.g. 25,000 -> 20,000 saving 5,000)
  const previewBase = wiz.targetPlanCode === 'plus_yearly' ? 25000 : 3000;
  const previewDiscount =
    wiz.benefitType === 'percent_off'
      ? Math.floor((previewBase * Number(wiz.benefitValue || 0)) / 100)
      : wiz.benefitType === 'fixed_off'
      ? Math.min(previewBase, Number(wiz.benefitValue || 0))
      : 0;
  const previewFinal = Math.max(0, previewBase - previewDiscount);

  if (!adminUser) {
    return (
      <main className="container" style={{ maxWidth: 460, paddingTop: 64 }}>
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
            <img src="/images/baqi-logo.svg" alt="باقي" width={44} height={44} />
            <div>
              <h1 style={{ fontSize: 22, fontWeight: 800 }}>مركز إدارة المالك — شكد</h1>
              <div style={{ fontSize: 13, color: 'var(--muted)' }}>مسار محمي بالتحقق الثنائي (TOTP 2FA)</div>
            </div>
          </div>
          {err && <div className="alert alert-error">{err}</div>}
          <form onSubmit={handleAdminLogin}>
            <div className="field">
              <label htmlFor="admin-email">البريد الإداري</label>
              <input
                id="admin-email"
                type="email"
                className="input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="admin-password">كلمة المرور</label>
              <input
                id="admin-password"
                type="password"
                className="input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="admin-totp">رمز التحقق الثنائي (6 أرقام من تطبيق المصادقة)</label>
              <input
                id="admin-totp"
                className="input"
                placeholder="123456"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                required={needs2fa}
              />
            </div>
            <button id="admin-login-btn" type="submit" className="btn btn-primary" style={{ width: '100%' }}>
              دخول آمن إلى لوحة الإدارة
            </button>
          </form>
          <div style={{ marginTop: 14, textAlign: 'center', fontSize: 13.5 }}>
            <Link href="/" style={{ color: 'var(--petrol)', fontWeight: 700 }}>
              ← العودة إلى الموقع العام
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const allNavItems: Array<{ id: AdminTab; label: string; roles: string[] }> = [
    { id: 'overview', label: 'الرئيسية', roles: ['owner', 'support', 'marketer', 'accountant'] },
    { id: 'offers', label: 'العروض والخطط', roles: ['owner', 'marketer', 'accountant'] },
    { id: 'finance', label: 'المالية والمطابقة', roles: ['owner', 'accountant'] },
    { id: 'users', label: 'المستخدمون', roles: ['owner', 'support', 'accountant'] },
    { id: 'staff', label: 'الموظفون والصلاحيات', roles: ['owner'] },
    { id: 'cms', label: 'المحتوى والإشعارات', roles: ['owner', 'marketer'] },
    { id: 'ops', label: 'الدعم والتشغيل والتدقيق', roles: ['owner', 'support', 'accountant'] },
  ];
  const navItems = allNavItems.filter((item) => item.roles.includes(role));

  return (
    <div>
      {/* Mobile Compact Navigation Bar for Owner Phone Management */}
      <div className="mobile-admin-bar" aria-label="قائمة الإدارة للهاتف">
        {navItems.map((n) => (
          <button
            key={n.id}
            className={tab === n.id ? 'active' : ''}
            onClick={() => setTab(n.id)}
          >
            {n.label}
          </button>
        ))}
        <button
          onClick={() => {
            setStoredToken('baqi_admin_token', null);
            setAdminUser(null);
          }}
        >
          خروج
        </button>
      </div>

      <div className="admin-shell">
        {/* Desktop Sidebar */}
        <aside className="admin-sidebar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px 18px' }}>
            <img src="/images/baqi-logo.svg" alt="باقي" width={36} height={36} />
            <div>
              <div style={{ fontWeight: 800, fontSize: 17 }}>إدارة شكد</div>
              <div style={{ fontSize: 12, color: '#9AC2DF' }}>
                {adminUser.email} ({role})
              </div>
            </div>
          </div>
          {navItems.map((n) => (
            <button
              key={n.id}
              id={`admin-nav-${n.id}`}
              className={`admin-nav-btn ${tab === n.id ? 'active' : ''}`}
              onClick={() => setTab(n.id)}
            >
              {n.label}
            </button>
          ))}
          <div style={{ marginTop: 'auto', paddingTop: 20 }}>
            <Link href="/" className="admin-nav-btn">الموقع العام ↗</Link>
            <button
              className="admin-nav-btn"
              onClick={() => {
                setStoredToken('baqi_admin_token', null);
                setAdminUser(null);
              }}
            >
              تسجيل الخروج
            </button>
          </div>
        </aside>

        {/* Main Content */}
        <main className="admin-main">
          {toast && <div className="alert alert-info" id="admin-toast">{toast}</div>}
          {err && <div className="alert alert-error">{err}</div>}

          {/* 1. OVERVIEW */}
          {tab === 'overview' && (
            <div style={{ display: 'grid', gap: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <h1 style={{ fontSize: 24, fontWeight: 800 }}>لوحة التحكم السريعة للمالك</h1>
                <select
                  className="select"
                  style={{ width: 170 }}
                  value={periodDays}
                  onChange={(e) => setPeriodDays(Number(e.target.value))}
                >
                  <option value={7}>آخر 7 أيام</option>
                  <option value={30}>آخر 30 يوماً</option>
                  <option value={90}>آخر 90 يوماً</option>
                </select>
              </div>

              {/* Three primary mobile-first owner action buttons */}
              <div className="grid-3">
                <button
                  id="quick-new-offer-btn"
                  className="btn btn-primary"
                  onClick={() => {
                    setTab('offers');
                    setShowWizard(true);
                  }}
                >
                  + عرض جديد
                </button>
                <button
                  id="quick-review-payments-btn"
                  className="btn btn-navy"
                  onClick={() => setTab('finance')}
                >
                  مراجعة المدفوعات ({dashboard?.pendingPaymentsCount ?? 0})
                </button>
                <button
                  id="quick-search-user-btn"
                  className="btn btn-outline"
                  onClick={() => setTab('users')}
                >
                  بحث عن مستخدم
                </button>
              </div>

              {dashboard && (
                <>
                  <div className="grid-4">
                    <div className="card" style={{ cursor: 'pointer' }} onClick={() => setTab('users')}>
                      <div style={{ color: 'var(--muted)', fontSize: 13 }}>إجمالي المستخدمين</div>
                      <div style={{ fontSize: 28, fontWeight: 800 }}>{dashboard.usersTotal}</div>
                      <div style={{ fontSize: 12.5, color: 'var(--petrol)' }}>+{dashboard.newUsersInPeriod} خلال {periodDays} يوم</div>
                    </div>
                    <div className="card" style={{ cursor: 'pointer' }} onClick={() => setTab('users')}>
                      <div style={{ color: 'var(--muted)', fontSize: 13 }}>مشتركو شكد بلس النشطون</div>
                      <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--petrol)' }}>{dashboard.activePlusUsers}</div>
                      <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>التحول: {dashboard.conversionRate?.ratePercent}%</div>
                    </div>
                    <div className="card" style={{ cursor: 'pointer' }} onClick={() => setTab('finance')}>
                      <div style={{ color: 'var(--muted)', fontSize: 13 }}>دفعات بانتظار المطابقة</div>
                      <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--warning)' }}>{dashboard.pendingPaymentsCount}</div>
                      <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>لا تُحتسب كإيراد قبل الاعتماد</div>
                    </div>
                    <div className="card" style={{ cursor: 'pointer' }} onClick={() => setTab('offers')}>
                      <div style={{ color: 'var(--muted)', fontSize: 13 }}>العروض النشطة حالياً</div>
                      <div style={{ fontSize: 28, fontWeight: 800 }}>{dashboard.activeOffersCount}</div>
                      <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>تذاكر الدعم المفتوحة: {dashboard.openTicketsCount}</div>
                    </div>
                  </div>
                  <div className="card">
                    <strong>تعريف معدل التحول:</strong> {dashboard.conversionRate?.definitionAr}
                  </div>
                </>
              )}
            </div>
          )}

          {/* 2. OFFERS & 4-STEP WIZARD */}
          {tab === 'offers' && (
            <div style={{ display: 'grid', gap: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <h1 style={{ fontSize: 24, fontWeight: 800 }}>العروض والخصومات (توقيت بغداد)</h1>
                <button className="btn btn-primary" onClick={() => setShowWizard(!showWizard)}>
                  {showWizard ? 'إغلاق المعالج' : '+ إنشاء عرض جديد (4 خطوات)'}
                </button>
              </div>

              {showWizard && (
                <div className="card" style={{ borderColor: 'var(--petrol)', borderWidth: 2 }}>
                  <h2 style={{ fontSize: 18, fontWeight: 800, marginBottom: 12 }}>
                    معالج إنشاء عرض — الخطوة {wizStep} من 4
                  </h2>

                  {wizStep === 1 && (
                    <div className="grid-2">
                      <div className="field">
                        <label>القناة</label>
                        <select className="select" value={wiz.channel} onChange={(e) => setWiz({ ...wiz, channel: e.target.value })}>
                          <option value="web">الموقع الإلكتروني المستقل (الافتراضي)</option>
                          <option value="play_billing">Google Play Billing (عند التفعيل فقط)</option>
                        </select>
                      </div>
                      <div className="field">
                        <label>الجمهور المستهدف (لا يستهدف بناءً على المصروفات أبداً)</label>
                        <select className="select" value={wiz.audienceType} onChange={(e) => setWiz({ ...wiz, audienceType: e.target.value })}>
                          <option value="free_only">المستخدمون المجانيون فقط</option>
                          <option value="all_new">المستخدمون الجدد</option>
                          <option value="expired_only">المنتهية اشتراكاتهم</option>
                          <option value="allowlist">قائمة بريدية مخوّلة</option>
                        </select>
                      </div>
                      <div className="field">
                        <label>الخطة المستهدفة</label>
                        <select className="select" value={wiz.targetPlanCode} onChange={(e) => setWiz({ ...wiz, targetPlanCode: e.target.value })}>
                          <option value="plus_yearly">شكد بلس سنوي (25,000 د.ع)</option>
                          <option value="plus_monthly">شكد بلس شهري (3,000 د.ع)</option>
                        </select>
                      </div>
                    </div>
                  )}

                  {wizStep === 2 && (
                    <div className="grid-2">
                      <div className="field">
                        <label>نوع الفائدة</label>
                        <select className="select" value={wiz.benefitType} onChange={(e) => setWiz({ ...wiz, benefitType: e.target.value })}>
                          <option value="percent_off">نسبة خصم (%)</option>
                          <option value="fixed_off">قيمة خصم ثابتة (د.ع)</option>
                          <option value="bonus_days">أيام هدية إضافية</option>
                        </select>
                      </div>
                      <div className="field">
                        <label>قيمة الفائدة</label>
                        <input
                          type="number"
                          className="input"
                          value={wiz.benefitValue}
                          onChange={(e) => setWiz({ ...wiz, benefitValue: Number(e.target.value) })}
                        />
                      </div>
                      <div className="field">
                        <label>السقف الإجمالي للحصص (اختياري)</label>
                        <input
                          type="number"
                          className="input"
                          value={wiz.maxTotalRedemptions}
                          onChange={(e) => setWiz({ ...wiz, maxTotalRedemptions: Number(e.target.value) })}
                        />
                      </div>
                      <div className="field">
                        <label>كود خصم اختياري (اتركه فارغاً للتطبيق التلقائي)</label>
                        <input
                          className="input"
                          value={wiz.promoCode}
                          onChange={(e) => setWiz({ ...wiz, promoCode: e.target.value })}
                        />
                      </div>
                    </div>
                  )}

                  {wizStep === 3 && (
                    <div className="grid-2">
                      <div className="field">
                        <label>الرمز البرمجي الفريد</label>
                        <input className="input" value={wiz.code} onChange={(e) => setWiz({ ...wiz, code: e.target.value })} />
                      </div>
                      <div className="field">
                        <label>اسم العرض بالعربية</label>
                        <input className="input" value={wiz.nameAr} onChange={(e) => setWiz({ ...wiz, nameAr: e.target.value })} />
                      </div>
                      <div className="field">
                        <label>بداية العرض (شاملة — توقيت بغداد)</label>
                        <input type="datetime-local" className="input" value={wiz.startsAt} onChange={(e) => setWiz({ ...wiz, startsAt: e.target.value })} />
                      </div>
                      <div className="field">
                        <label>نهاية العرض (غير شاملة — توقيت بغداد)</label>
                        <input type="datetime-local" className="input" value={wiz.endsAt} onChange={(e) => setWiz({ ...wiz, endsAt: e.target.value })} />
                      </div>
                    </div>
                  )}

                  {wizStep === 4 && (
                    <div className="alert alert-info">
                      <div><strong>معاينة قبل النشر:</strong> {wiz.nameAr} ({wiz.code})</div>
                      <div>
                        السعر قبل العرض: <strong>{formatIqd(previewBase)}</strong> ← بعد العرض:{' '}
                        <strong>{formatIqd(previewFinal)}</strong> (التوفير: <strong>{formatIqd(previewDiscount)}</strong>)
                      </div>
                      <div>السقف: {wiz.maxTotalRedemptions} حساب • مرة لكل حساب • يتحقق الخادم من الصلاحية عند كل طلب.</div>
                    </div>
                  )}

                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 14 }}>
                    <button className="btn btn-outline btn-sm" disabled={wizStep === 1} onClick={() => setWizStep(wizStep - 1)}>
                      السابق
                    </button>
                    {wizStep < 4 ? (
                      <button className="btn btn-navy btn-sm" onClick={() => setWizStep(wizStep + 1)}>
                        التالي ←
                      </button>
                    ) : (
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button className="btn btn-outline btn-sm" onClick={() => handleCreateOffer(false)}>
                          حفظ كمسودة
                        </button>
                        <button id="wizard-publish-now-btn" className="btn btn-primary btn-sm" onClick={() => handleCreateOffer(true)}>
                          نشر فوري الآن
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="grid-2">
                {offers.map((o) => (
                  <div key={o.id} className="card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <h3 style={{ fontSize: 18, fontWeight: 800 }}>{o.name_ar}</h3>
                      <span className={`badge ${o.status === 'active' ? 'badge-petrol' : o.status === 'paused' ? 'badge-warning' : 'badge-navy'}`}>
                        {o.status}
                      </span>
                    </div>
                    <div style={{ fontSize: 13.5, color: 'var(--muted)', marginBottom: 10 }}>{o.description_ar}</div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, background: '#F8FAFC', padding: 10, borderRadius: 10, fontSize: 12.5, marginBottom: 12 }}>
                      <div>المشاهدات<br /><strong>{o.unique_views}</strong></div>
                      <div>الطلبات<br /><strong>{o.orders_count}</strong></div>
                      <div>الموافقات<br /><strong>{o.approved_redemptions}/{o.max_total_redemptions ?? '∞'}</strong></div>
                      <div>صافي المحصّل<br /><strong>{formatIqd(o.net_collected_after_refunds)}</strong></div>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {o.status !== 'active' && (
                        <button
                          id={`publish-offer-${o.code}`}
                          className="btn btn-primary btn-sm"
                          onClick={() => handleOfferAction(o.id, 'publish')}
                        >
                          نشر / تفعيل
                        </button>
                      )}
                      {o.status === 'active' && (
                        <button
                          id={`pause-offer-${o.code}`}
                          className="btn btn-danger btn-sm"
                          onClick={() => handleOfferAction(o.id, 'pause')}
                        >
                          إيقاف سريع
                        </button>
                      )}
                      <button className="btn btn-outline btn-sm" onClick={() => handleOfferAction(o.id, 'duplicate')}>
                        نسخ
                      </button>
                      <button className="btn btn-outline btn-sm" onClick={() => handleOfferAction(o.id, 'archive')}>
                        أرشفة
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 3. FINANCE & PAYMENT VERIFICATION */}
          {tab === 'finance' && (
            <div style={{ display: 'grid', gap: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <h1 style={{ fontSize: 24, fontWeight: 800 }}>المالية والمطابقة والتسوية</h1>
                <button id="export-finance-csv-btn" className="btn btn-navy btn-sm" onClick={handleExportCsv}>
                  تصدير CSV متوافق مع Excel
                </button>
              </div>

              {financeSummary && (
                <div className="alert alert-info">
                  <strong>قاعدة محاسبية:</strong> {financeSummary.accountingNoteAr} • الطلبات المعلقة المستبعدة من الإيراد:{' '}
                  <strong>{financeSummary.pendingOrdersExcludedFromRevenue?.count ?? 0}</strong> • المنح المجانية المنفصلة:{' '}
                  <strong>{financeSummary.ownerGrantsSeparated?.count ?? 0} منحة ({financeSummary.ownerGrantsSeparated?.total_days ?? 0} يوم)</strong>
                </div>
              )}

              <div className="card">
                <h2 style={{ fontSize: 18, fontWeight: 800, marginBottom: 12 }}>قائمة الطلبات والمطابقة المالية</h2>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>رقم الطلب</th>
                        <th>المستخدم</th>
                        <th>الخطة / العرض</th>
                        <th>المبلغ</th>
                        <th>مرجع الدفع</th>
                        <th>الحالة</th>
                        <th>إجراءات المطابقة</th>
                      </tr>
                    </thead>
                    <tbody>
                      {orders.map((o) => (
                        <tr key={o.id}>
                          <td><strong>{o.order_number}</strong></td>
                          <td>{o.user_email}</td>
                          <td>{o.plan_name_ar} {o.offer_name_ar ? `(${o.offer_name_ar})` : ''}</td>
                          <td>{formatIqd(o.final_amount_minor, o.currency_code)}</td>
                          <td>
                            {o.payment_reference || '-'}
                            {o.late_payment_flag && <span className="badge badge-warning">دفعة متأخرة</span>}
                          </td>
                          <td><span className="badge badge-navy">{o.status}</span></td>
                          <td style={{ display: 'flex', gap: 6 }}>
                            {o.status === 'awaiting_review' && (
                              <>
                                <button
                                  id={`approve-order-${o.order_number}`}
                                  className="btn btn-primary btn-sm"
                                  onClick={() => handleApproveOrder(o)}
                                >
                                  مطابقة واعتماد
                                </button>
                                <button className="btn btn-danger btn-sm" onClick={() => handleRejectOrder(o)}>
                                  رفض مسبب
                                </button>
                              </>
                            )}
                            {o.status === 'approved' && (
                              <button className="btn btn-outline btn-sm" onClick={() => handleRefundOrder(o)}>
                                استرداد موثق
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {role === 'owner' && collectionMethods.length > 0 && (
                <div className="card">
                  <h2 style={{ fontSize: 18, fontWeight: 800, marginBottom: 12 }}>
                    وسائل التحصيل (محفظة سوبركي وغيرها)
                  </h2>
                  <div style={{ display: 'grid', gap: 10 }}>
                    {collectionMethods.map((m) => (
                      <div
                        key={m.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: 10,
                          padding: 12,
                          borderRadius: 12,
                          border: '1px solid var(--border)',
                          background: m.is_enabled ? '#F8FAFC' : '#FEF6E7',
                        }}
                      >
                        <div>
                          <strong>{m.label_ar}</strong>{' '}
                          <span className={`badge ${m.is_enabled ? 'badge-petrol' : 'badge-warning'}`}>
                            {m.is_enabled ? 'مفعّلة' : 'متوقفة'}
                          </span>
                          <div style={{ fontSize: 13.5, color: 'var(--muted)', marginTop: 4 }}>
                            رقم المحفظة / المعرّف:{' '}
                            <strong style={{ fontFamily: 'monospace', color: 'var(--navy)' }}>
                              {m.account_identifier || 'غير مضبوط'}
                            </strong>
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <button
                            className="btn btn-outline btn-sm"
                            onClick={async () => {
                              const nextNum = window.prompt(
                                'أدخل رقم المحفظة الجديد:',
                                m.account_identifier || ''
                              );
                              if (nextNum === null) return;
                              try {
                                await apiFetch(`/api/v1/admin/collection-methods/${m.id}`, {
                                  method: 'PATCH',
                                  tokenKey: 'baqi_admin_token',
                                  body: JSON.stringify({
                                    accountIdentifier: nextNum.trim(),
                                    isVerifiedByOwner: !m.is_simulation,
                                  }),
                                });
                                setToast('تم تحديث رقم محفظة التحصيل بنجاح.');
                                await loadTab('finance');
                              } catch (e: any) {
                                setErr(e.message);
                              }
                            }}
                          >
                            تعديل الرقم
                          </button>
                          <button
                            className={`btn btn-sm ${m.is_enabled ? 'btn-danger' : 'btn-primary'}`}
                            onClick={async () => {
                              try {
                                await apiFetch(`/api/v1/admin/collection-methods/${m.id}`, {
                                  method: 'PATCH',
                                  tokenKey: 'baqi_admin_token',
                                  body: JSON.stringify({ isEnabled: !m.is_enabled }),
                                });
                                setToast(m.is_enabled ? 'تم إيقاف وسيلة التحصيل.' : 'تم تفعيل وسيلة التحصيل.');
                                await loadTab('finance');
                              } catch (e: any) {
                                setErr(e.message);
                              }
                            }}
                          >
                            {m.is_enabled ? 'إيقاف' : 'تفعيل'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="card">
                <h2 style={{ fontSize: 18, fontWeight: 800, marginBottom: 12 }}>تسجيل مصروف تشغيلي (منفصل لتقدير صافي النتيجة)</h2>
                <form onSubmit={handleAddOpex} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                  <div className="field" style={{ flex: 2, minWidth: 180, marginBottom: 0 }}>
                    <label>البيان</label>
                    <input className="input" placeholder="استضافة / نطاق / بريد" value={opexTitle} onChange={(e) => setOpexTitle(e.target.value)} required />
                  </div>
                  <div className="field" style={{ flex: 1, minWidth: 120, marginBottom: 0 }}>
                    <label>المبلغ (بالوحدة الصغرى)</label>
                    <input type="number" className="input" value={opexAmount} onChange={(e) => setOpexAmount(e.target.value)} required />
                  </div>
                  <div className="field" style={{ width: 110, marginBottom: 0 }}>
                    <label>العملة</label>
                    <select className="select" value={opexCurrency} onChange={(e) => setOpexCurrency(e.target.value as any)}>
                      <option value="IQD">IQD</option>
                      <option value="USD">USD</option>
                    </select>
                  </div>
                  <button type="submit" className="btn btn-navy">تسجيل</button>
                </form>
              </div>
            </div>
          )}

          {/* 4. USERS (Privacy-preserving!) */}
          {tab === 'users' && (
            <div style={{ display: 'grid', gap: 20 }}>
              <h1 style={{ fontSize: 24, fontWeight: 800 }}>إدارة المستخدمين (خصوصية محمية)</h1>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input"
                  placeholder="ابحث بالبريد أو المعرّف أو الاسم..."
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                />
                <button className="btn btn-navy" onClick={() => loadTab('users')}>بحث</button>
              </div>

              <div className="card table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>البريد</th>
                      <th>الخطة</th>
                      <th>الانتهاء</th>
                      <th>الأجهزة</th>
                      <th>السحابة</th>
                      <th>تفاصيل</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((u) => (
                      <tr key={u.id}>
                        <td>{u.email}</td>
                        <td><span className={`badge ${u.active_tier === 'plus' ? 'badge-petrol' : 'badge-navy'}`}>{u.active_tier}</span></td>
                        <td>{u.active_expires_at ? new Date(u.active_expires_at).toLocaleDateString('ar-IQ') : '-'}</td>
                        <td>{u.active_devices_count}</td>
                        <td>{u.cloud_suspended ? 'معلّق' : 'نشط'}</td>
                        <td>
                          <button className="btn btn-outline btn-sm" onClick={() => openUserDetail(u.id)}>إدارة</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {selectedUserDetail && (
                <div className="card" style={{ borderColor: 'var(--navy)' }}>
                  <h3 style={{ fontSize: 18, fontWeight: 800, marginBottom: 8 }}>
                    تفاصيل الحساب: {selectedUserDetail.user.email}
                  </h3>
                  <div className="alert alert-info">{selectedUserDetail.privacyNotice}</div>
                  {role === 'owner' && (
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', marginTop: 12 }}>
                      <div className="field" style={{ width: 120, marginBottom: 0 }}>
                        <label>أيام مجانية</label>
                        <input type="number" className="input" value={grantDays} onChange={(e) => setGrantDays(e.target.value)} />
                      </div>
                      <div className="field" style={{ flex: 1, minWidth: 200, marginBottom: 0 }}>
                        <label>سبب المنحة (إلزامي للتدقيق)</label>
                        <input className="input" value={grantReason} onChange={(e) => setGrantReason(e.target.value)} placeholder="تعويض / هدية اختبار" />
                      </div>
                      <button className="btn btn-primary" onClick={() => handleGrantDays(selectedUserDetail.user.id)}>
                        منح أيام مجانية
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 5. STAFF & RBAC (Owner Only) */}
          {tab === 'staff' && role === 'owner' && (
            <div style={{ display: 'grid', gap: 20 }}>
              <h1 style={{ fontSize: 24, fontWeight: 800 }}>فريق الإدارة والصلاحيات (RBAC)</h1>
              {newStaffSecret && <div className="alert alert-warn">{newStaffSecret}</div>}
              <form onSubmit={handleInviteStaff} className="card" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <div className="field" style={{ flex: 1, minWidth: 180, marginBottom: 0 }}>
                  <label>البريد الإلكتروني</label>
                  <input type="email" className="input" value={staffEmail} onChange={(e) => setStaffEmail(e.target.value)} required />
                </div>
                <div className="field" style={{ flex: 1, minWidth: 160, marginBottom: 0 }}>
                  <label>الاسم</label>
                  <input className="input" value={staffName} onChange={(e) => setStaffName(e.target.value)} required />
                </div>
                <div className="field" style={{ width: 160, marginBottom: 0 }}>
                  <label>الدور</label>
                  <select className="select" value={staffRole} onChange={(e) => setStaffRole(e.target.value as any)}>
                    <option value="support">دعم فني</option>
                    <option value="marketer">مسوّق</option>
                    <option value="accountant">محاسب</option>
                    <option value="owner">مالك مشارك</option>
                  </select>
                </div>
                <button type="submit" className="btn btn-primary">دعوة وتوليد 2FA</button>
              </form>

              <div className="card table-wrap">
                <table className="data-table">
                  <thead>
                    <tr><th>البريد</th><th>الاسم</th><th>الدور</th><th>2FA</th></tr>
                  </thead>
                  <tbody>
                    {staff.map((st) => (
                      <tr key={st.user_id}>
                        <td>{st.email}</td>
                        <td>{st.full_name}</td>
                        <td><span className="badge badge-petrol">{st.role}</span></td>
                        <td>{st.totp_enabled ? 'مفعّل ✓' : 'غير مفعّل'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 6. CMS & MAINTENANCE & CAMPAIGNS */}
          {tab === 'cms' && (
            <div style={{ display: 'grid', gap: 20 }}>
              <h1 style={{ fontSize: 24, fontWeight: 800 }}>المحتوى والصيانة السحابية والإشعارات</h1>
              {cmsItems
                .filter((i) => i.key === 'cloud_maintenance_mode')
                .map((m) => (
                  <div key={m.key} className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                    <div>
                      <strong>وضع الصيانة السحابية:</strong> {m.value_en === 'true' ? 'مفعّل الآن' : 'غير مفعّل (طبيعي)'}
                      <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                        عند التفعيل تتوقف المزامنة السحابية مؤقتاً دون تعطيل إدخال المصروفات محلياً على هواتف المستخدمين.
                      </div>
                    </div>
                    <button className="btn btn-navy btn-sm" onClick={() => toggleMaintenance(m.value_en)}>
                      {m.value_en === 'true' ? 'إيقاف الصيانة' : 'تفعيل الصيانة السحابية'}
                    </button>
                  </div>
                ))}

              <div className="card">
                <h2 style={{ fontSize: 18, fontWeight: 800, marginBottom: 10 }}>النصوص المركزية (CMS)</h2>
                {cmsItems.map((c) => (
                  <div key={c.key} style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
                    <strong>{c.key}</strong>
                    <div style={{ fontSize: 13.5, color: 'var(--muted)' }}>{c.value_ar.slice(0, 140)}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 7. SUPPORT, OPERATIONS & AUDIT LOG */}
          {tab === 'ops' && (
            <div style={{ display: 'grid', gap: 20 }}>
              <h1 style={{ fontSize: 24, fontWeight: 800 }}>الدعم والتشغيل وسجل التدقيق غير القابل للتعديل</h1>
              {ops && (
                <div className="grid-3">
                  <div className="card">
                    <div style={{ color: 'var(--muted)', fontSize: 13 }}>حالة الخادم</div>
                    <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--petrol)' }}>{ops.serverHealth.status} ✓</div>
                    <div style={{ fontSize: 12.5 }}>مدة التشغيل: {ops.serverHealth.uptimeSeconds} ثانية</div>
                  </div>
                  <div className="card">
                    <div style={{ color: 'var(--muted)', fontSize: 13 }}>طلبات حذف الحساب</div>
                    <div style={{ fontSize: 22, fontWeight: 800 }}>{ops.deletionRequests.length}</div>
                  </div>
                  <div className="card">
                    <div style={{ color: 'var(--muted)', fontSize: 13 }}>سجلات النسخ الاحتياطي</div>
                    <div style={{ fontSize: 22, fontWeight: 800 }}>{ops.backupLogs.length}</div>
                  </div>
                </div>
              )}

              <div className="card table-wrap">
                <h2 style={{ fontSize: 18, fontWeight: 800, marginBottom: 10 }}>تذاكر الدعم الفني</h2>
                <table className="data-table">
                  <thead>
                    <tr><th>الرقم</th><th>البريد</th><th>الموضوع</th><th>الحالة</th></tr>
                  </thead>
                  <tbody>
                    {tickets.map((t) => (
                      <tr key={t.id}>
                        <td><strong>{t.ticket_number}</strong></td>
                        <td>{t.email}</td>
                        <td>{t.subject}</td>
                        <td><span className="badge badge-navy">{t.status}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {auditLogs.length > 0 && (
                <div className="card table-wrap">
                  <h2 style={{ fontSize: 18, fontWeight: 800, marginBottom: 10 }}>سجل التدقيق (Immutable Audit Log)</h2>
                  <table className="data-table">
                    <thead>
                      <tr><th>الوقت</th><th>الفاعل</th><th>الدور</th><th>الإجراء</th><th>النتيجة</th><th>السبب</th></tr>
                    </thead>
                    <tbody>
                      {auditLogs.slice(0, 25).map((l) => (
                        <tr key={l.id}>
                          <td>{new Date(l.created_at).toLocaleString('ar-IQ')}</td>
                          <td>{l.actor_email || '-'}</td>
                          <td>{l.actor_role}</td>
                          <td><code>{l.action}</code></td>
                          <td><span className="badge badge-petrol">{l.result}</span></td>
                          <td>{l.reason || '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
