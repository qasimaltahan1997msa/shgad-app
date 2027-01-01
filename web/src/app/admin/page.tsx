'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  collection,
  doc,
  getDocs,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { GoogleSignInCard, useFirebaseAuth } from '@/components/FirebaseProvider';
import {
  appendOwnerAuditLog,
  bootstrapOwnerCatalogIfEmpty,
  db,
  handleFirestoreError,
  OperationType,
} from '@/lib/firebase';
import { formatIqd, SOLE_OWNER_EMAIL } from '@/lib/shgadDefaults';

type AdminTab = 'overview' | 'offers' | 'finance' | 'users' | 'security' | 'cms' | 'ops';

function csvSafe(val: unknown): string {
  const s = String(val ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export default function AdminPortalPage() {
  const { user, loading, isOwner, signOutUser } = useFirebaseAuth();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [bootstrapped, setBootstrapped] = useState(false);

  const [offers, setOffers] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [collectionMethods, setCollectionMethods] = useState<any[]>([]);
  const [opexExpenses, setOpexExpenses] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [selectedUser, setSelectedUser] = useState<any>(null);
  const [cmsItems, setCmsItems] = useState<any[]>([]);
  const [tickets, setTickets] = useState<any[]>([]);
  const [deletionRequests, setDeletionRequests] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  // 4-step Offer Wizard
  const [showWizard, setShowWizard] = useState(false);
  const [wizStep, setWizStep] = useState(1);
  const [wiz, setWiz] = useState({
    code: `SHGAD${new Date().getFullYear()}`,
    nameAr: 'عرض إطلاق شكد',
    descriptionAr: 'خصم خاص على الاشتراك السنوي عبر محفظة سوبركي',
    channel: 'web' as 'web' | 'play_billing',
    audienceType: 'free_only',
    benefitType: 'percent_off' as 'percent_off' | 'fixed_off' | 'bonus_days',
    benefitValue: 20,
    targetPlanCode: 'plus_yearly',
    promoCode: '',
    maxTotalRedemptions: 100,
    startsAt: new Date().toISOString().slice(0, 16),
    endsAt: new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 16),
    badgeAr: 'خصم 20% — وفر 5,000 د.ع',
  });

  // Forms
  const [opexTitle, setOpexTitle] = useState('');
  const [opexAmount, setOpexAmount] = useState('');
  const [opexCurrency, setOpexCurrency] = useState<'IQD' | 'USD'>('IQD');
  const [grantDays, setGrantDays] = useState('14');
  const [grantReason, setGrantReason] = useState('');

  const [toast, setToast] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function refreshAllOwnerData() {
    if (!user || !isOwner) return;
    setErr(null);
    setBusy(true);
    try {
      if (!bootstrapped) {
        await bootstrapOwnerCatalogIfEmpty(user);
        setBootstrapped(true);
      }

      const [
        offersSnap,
        ordersSnap,
        methodsSnap,
        opexSnap,
        usersSnap,
        usersPrivSnap,
        cmsSnap,
        ticketsSnap,
        delSnap,
        auditSnap,
      ] = await Promise.all([
        getDocs(collection(db, 'offers')).catch((e) => handleFirestoreError(e, OperationType.LIST, 'offers')),
        getDocs(collection(db, 'orders')).catch((e) => handleFirestoreError(e, OperationType.LIST, 'orders')),
        getDocs(collection(db, 'collection_methods')).catch((e) =>
          handleFirestoreError(e, OperationType.LIST, 'collection_methods')
        ),
        getDocs(collection(db, 'opex_expenses')).catch((e) =>
          handleFirestoreError(e, OperationType.LIST, 'opex_expenses')
        ),
        getDocs(collection(db, 'users')).catch((e) => handleFirestoreError(e, OperationType.LIST, 'users')),
        getDocs(collection(db, 'users_private')).catch((e) =>
          handleFirestoreError(e, OperationType.LIST, 'users_private')
        ),
        getDocs(collection(db, 'cms_content')).catch((e) =>
          handleFirestoreError(e, OperationType.LIST, 'cms_content')
        ),
        getDocs(collection(db, 'support_tickets')).catch((e) =>
          handleFirestoreError(e, OperationType.LIST, 'support_tickets')
        ),
        getDocs(collection(db, 'deletion_requests')).catch((e) =>
          handleFirestoreError(e, OperationType.LIST, 'deletion_requests')
        ),
        getDocs(collection(db, 'audit_logs')).catch((e) =>
          handleFirestoreError(e, OperationType.LIST, 'audit_logs')
        ),
      ]);

      const emailByUid = new Map<string, string>();
      usersPrivSnap.docs.forEach((d) => {
        const data = d.data();
        emailByUid.set(d.id, String(data.email || ''));
      });

      setOffers(
        offersSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a: any, b: any) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
      );
      setOrders(
        ordersSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a: any, b: any) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
      );
      setCollectionMethods(methodsSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
      setOpexExpenses(
        opexSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a: any, b: any) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
      );
      setUsers(
        usersSnap.docs.map((d) => ({
          id: d.id,
          ...d.data(),
          email: emailByUid.get(d.id) || '-',
        }))
      );
      setCmsItems(cmsSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
      setTickets(
        ticketsSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a: any, b: any) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
      );
      setDeletionRequests(
        delSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a: any, b: any) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
      );
      setAuditLogs(
        auditSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a: any, b: any) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
      );
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'تعذّر تحميل بيانات الإدارة.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (user && isOwner) {
      refreshAllOwnerData();
    }
  }, [user, isOwner]);

  async function handleCreateOffer(publishNow: boolean) {
    if (!user || !isOwner) return;
    setErr(null);
    const now = Timestamp.now();
    const startsAt = Timestamp.fromDate(new Date(wiz.startsAt));
    const endsAt = Timestamp.fromDate(new Date(wiz.endsAt));
    if (endsAt.toMillis() <= startsAt.toMillis()) {
      setErr('يجب أن يكون تاريخ نهاية العرض بعد تاريخ بدايته.');
      return;
    }

    const offerId = `off_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    try {
      await setDoc(doc(db, 'offers', offerId), {
        code: wiz.code.trim().slice(0, 60),
        nameAr: wiz.nameAr.trim().slice(0, 120),
        descriptionAr: wiz.descriptionAr.trim().slice(0, 500),
        badgeAr: wiz.badgeAr.trim().slice(0, 100),
        channel: wiz.channel,
        status: publishNow ? 'active' : 'draft',
        audienceType: wiz.audienceType,
        targetPlanCode: wiz.targetPlanCode,
        benefitType: wiz.benefitType,
        benefitValue: Math.max(0, Math.round(Number(wiz.benefitValue || 0))),
        promoCode: wiz.promoCode.trim().slice(0, 50),
        maxTotalRedemptions: Math.max(0, Math.round(Number(wiz.maxTotalRedemptions || 0))),
        approvedRedemptions: 0,
        startsAt,
        endsAt,
        createdAt: now,
        updatedAt: now,
      });
      await appendOwnerAuditLog(
        user,
        publishNow ? 'offer.publish' : 'offer.create_draft',
        offerId,
        'success',
        `Offer ${wiz.code}`
      );
      setToast(publishNow ? `تم نشر العرض «${wiz.nameAr}» فوراً على الموقع.` : `تم حفظ المسودة «${wiz.nameAr}».`);
      setShowWizard(false);
      setWizStep(1);
      await refreshAllOwnerData();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'تعذّر حفظ العرض.');
    }
  }

  async function handleOfferStatus(offer: any, nextStatus: 'active' | 'paused' | 'archived') {
    if (!user || !isOwner) return;
    setErr(null);
    try {
      await updateDoc(doc(db, 'offers', offer.id), {
        status: nextStatus,
        updatedAt: Timestamp.now(),
      });
      await appendOwnerAuditLog(user, `offer.${nextStatus}`, offer.id, 'success', `Status -> ${nextStatus}`);
      setToast(`تم تحديث حالة العرض إلى (${nextStatus}).`);
      await refreshAllOwnerData();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'تعذّر تحديث العرض.');
    }
  }

  async function handleApproveOrder(order: any) {
    if (!user || !isOwner) return;
    setErr(null);
    const ref =
      order.paymentReference ||
      window.prompt('أدخل رقم مرجع عملية سوبركي المطابق لكشف المحفظة:');
    if (!ref) return;

    try {
      const now = Timestamp.now();
      const totalDays = Number(order.durationDays || 30) + Number(order.bonusDays || 0);
      const targetUser = users.find((u) => u.id === order.ownerId);
      const currentExpMs = targetUser?.expiresAt?.toMillis?.() || 0;
      const baseMs = Math.max(Date.now(), currentExpMs);
      const newExpiry = Timestamp.fromMillis(baseMs + totalDays * 86400_000);

      await updateDoc(doc(db, 'orders', order.id), {
        status: 'approved',
        paymentReference: ref.trim().slice(0, 120),
        adminNotes: 'تمت المطابقة مع محفظة سوبركي وتفعيل شكد بلس',
        updatedAt: now,
      });

      await updateDoc(doc(db, 'users', order.ownerId), {
        activeTier: 'plus',
        expiresAt: newExpiry,
        updatedAt: now,
      });

      await appendOwnerAuditLog(
        user,
        'order.approve',
        order.orderNumber,
        'success',
        `Approved SuperQi ref ${ref.trim()} (+${totalDays}d)`
      );
      setToast(`تم اعتماد الطلب ${order.orderNumber} وتفعيل شكد بلس للعميل لمدة ${totalDays} يوماً.`);
      await refreshAllOwnerData();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'تعذّر اعتماد الطلب.');
    }
  }

  async function handleRejectOrder(order: any) {
    if (!user || !isOwner) return;
    const reason = window.prompt('اذكر سبب الرفض (يُحفظ بسجل التدقيق):', 'المرجع غير مطابق لكشف سوبركي');
    if (!reason) return;
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        status: 'rejected',
        adminNotes: reason.trim().slice(0, 500),
        updatedAt: Timestamp.now(),
      });
      await appendOwnerAuditLog(user, 'order.reject', order.orderNumber, 'success', reason);
      setToast(`تم رفض الطلب ${order.orderNumber}.`);
      await refreshAllOwnerData();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'تعذّر رفض الطلب.');
    }
  }

  async function handleRefundOrder(order: any) {
    if (!user || !isOwner) return;
    const reason = window.prompt('اذكر سبب الاسترداد الموثق:', 'استرداد بناءً على طلب العميل');
    if (!reason) return;
    try {
      const now = Timestamp.now();
      await updateDoc(doc(db, 'orders', order.id), {
        status: 'refunded',
        adminNotes: reason.trim().slice(0, 500),
        updatedAt: now,
      });
      await updateDoc(doc(db, 'users', order.ownerId), {
        activeTier: 'free',
        expiresAt: null,
        updatedAt: now,
      });
      await appendOwnerAuditLog(user, 'order.refund', order.orderNumber, 'success', reason);
      setToast(`تم تسجيل الاسترداد وإلغاء صلاحية شكد بلس للطلب ${order.orderNumber}.`);
      await refreshAllOwnerData();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'تعذّر تسجيل الاسترداد.');
    }
  }

  async function handleAddOpex(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !isOwner) return;
    const amount = Math.round(Number(opexAmount));
    if (!opexTitle.trim() || amount <= 0) return;
    const expId = `opex_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    try {
      await setDoc(doc(db, 'opex_expenses', expId), {
        title: opexTitle.trim().slice(0, 200),
        currencyCode: opexCurrency,
        amountMinor: amount,
        incurredDate: new Date().toISOString().slice(0, 10),
        createdAt: Timestamp.now(),
      });
      await appendOwnerAuditLog(user, 'opex.create', expId, 'success', `${opexTitle} (${amount} ${opexCurrency})`);
      setOpexTitle('');
      setOpexAmount('');
      setToast('تم تسجيل المصروف التشغيلي منفصلاً عن إيراد الاشتراكات.');
      await refreshAllOwnerData();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'تعذّر تسجيل المصروف.');
    }
  }

  function handleExportCsv() {
    const header = ['OrderNumber', 'Email', 'Plan', 'Currency', 'FinalAmount', 'Reference', 'Status', 'CreatedAt'];
    const rows = orders.map((o) => [
      csvSafe(o.orderNumber),
      csvSafe(o.userEmail),
      csvSafe(o.planNameAr),
      csvSafe(o.currencyCode),
      csvSafe(o.finalAmountMinor),
      csvSafe(o.paymentReference),
      csvSafe(o.status),
      csvSafe(o.createdAt?.toDate?.()?.toISOString?.() || ''),
    ]);
    const csv = '\uFEFF' + [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shgad-finance-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleGrantDays(targetUser: any) {
    if (!user || !isOwner) return;
    if (!grantReason.trim()) {
      setErr('يجب كتابة سبب موثق لمنح الأيام المجانية.');
      return;
    }
    const days = Math.max(1, Math.round(Number(grantDays || 14)));
    const currentExpMs = targetUser.expiresAt?.toMillis?.() || 0;
    const baseMs = Math.max(Date.now(), currentExpMs);
    const newExpiry = Timestamp.fromMillis(baseMs + days * 86400_000);
    try {
      await updateDoc(doc(db, 'users', targetUser.id), {
        activeTier: 'plus',
        expiresAt: newExpiry,
        updatedAt: Timestamp.now(),
      });
      await appendOwnerAuditLog(
        user,
        'user.grant_days',
        targetUser.email,
        'success',
        `+${days} days: ${grantReason.trim()}`
      );
      setToast(`تم منح ${days} يوماً مجانياً للحساب ${targetUser.email} وتوثيقها في سجل التدقيق.`);
      setGrantReason('');
      await refreshAllOwnerData();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'تعذّر منح الأيام.');
    }
  }

  async function toggleMaintenance(currentVal: string) {
    if (!user || !isOwner) return;
    const next = currentVal === 'true' ? 'false' : 'true';
    try {
      await setDoc(doc(db, 'cms_content', 'cloud_maintenance_mode'), {
        key: 'cloud_maintenance_mode',
        valueAr: next,
        valueEn: next,
        updatedAt: Timestamp.now(),
      });
      await appendOwnerAuditLog(user, 'cms.maintenance_toggle', 'cloud_maintenance_mode', 'success', `-> ${next}`);
      setToast(
        next === 'true'
          ? 'تم تفعيل وضع الصيانة السحابية (التطبيق المحلي على هواتف المستخدمين يبقى يعمل طبيعياً).'
          : 'تم إنهاء وضع الصيانة السحابية.'
      );
      await refreshAllOwnerData();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'تعذّر تحديث الصيانة.');
    }
  }

  // Loading state
  if (loading) {
    return (
      <main className="container" style={{ maxWidth: 480, paddingTop: 64 }}>
        <div className="card">جارٍ التحقق من هوية المالك...</div>
      </main>
    );
  }

  // Not signed in -> Google Sign-In Only
  if (!user) {
    return (
      <main className="container" style={{ maxWidth: 480, paddingTop: 64 }}>
        <GoogleSignInCard
          title="مركز إدارة المالك — شكد"
          subtitle="مسار محمي ومغلق حصرياً لحساب المالك الرئيسي عبر تسجيل الدخول الموثّق بـ Google."
          buttonLabel="دخول المالك بحساب Google"
        />
        <div style={{ marginTop: 16, textAlign: 'center', fontSize: 14 }}>
          <Link href="/" style={{ color: 'var(--petrol)', fontWeight: 700 }}>
            ← العودة إلى الموقع العام
          </Link>
        </div>
      </main>
    );
  }

  // Signed in, but NOT the sole owner -> Immediate strict lock screen!
  if (!isOwner) {
    return (
      <main className="container" style={{ maxWidth: 540, paddingTop: 64 }}>
        <div className="card" style={{ borderColor: '#B42318', borderWidth: 2 }}>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: '#B42318', marginBottom: 10 }}>
            غير مصرح بالدخول — لوحة المالك الحصرية فقط
          </h1>
          <p style={{ marginBottom: 14, lineHeight: 1.8 }}>
            أنت مسجّل الدخول حالياً بالحساب <strong>{user.email}</strong>. مركز إدارة «شكد» محمي بقواعد أمان Firestore ومغلق بالكامل على حساب المالك الوحيد فقط، ولا يمكن لأي حساب آخر الوصول إليه أو التعديل عليه.
          </p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Link href="/account" className="btn btn-primary btn-sm">
              الذهاب إلى حسابي الشخصي
            </Link>
            <button className="btn btn-outline btn-sm" onClick={signOutUser}>
              تسجيل الخروج والتبديل لحساب المالك
            </button>
          </div>
        </div>
      </main>
    );
  }

  // KPI calculations
  const activePlusCount = users.filter((u) => u.activeTier === 'plus').length;
  const pendingOrdersCount = orders.filter(
    (o) => o.status === 'awaiting_review' || o.status === 'pending_payment'
  ).length;
  const approvedRevenueIqd = orders
    .filter((o) => o.status === 'approved' && o.currencyCode === 'IQD')
    .reduce((acc, o) => acc + Number(o.finalAmountMinor || 0), 0);
  const totalOpexIqd = opexExpenses
    .filter((e) => e.currencyCode === 'IQD')
    .reduce((acc, e) => acc + Number(e.amountMinor || 0), 0);
  const activeOffersCount = offers.filter((o) => o.status === 'active').length;
  const openTicketsCount = tickets.filter((t) => t.status === 'open').length;

  const filteredUsers = users.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      String(u.email || '').toLowerCase().includes(q) ||
      String(u.displayName || '').toLowerCase().includes(q) ||
      String(u.uid || '').toLowerCase().includes(q)
    );
  });

  const previewBase = wiz.targetPlanCode === 'plus_yearly' ? 25000 : 3000;
  const previewDiscount =
    wiz.benefitType === 'percent_off'
      ? Math.floor((previewBase * Number(wiz.benefitValue || 0)) / 100)
      : wiz.benefitType === 'fixed_off'
      ? Math.min(previewBase, Number(wiz.benefitValue || 0))
      : 0;
  const previewFinal = Math.max(0, previewBase - previewDiscount);

  const navItems: Array<{ id: AdminTab; label: string }> = [
    { id: 'overview', label: 'الرئيسية' },
    { id: 'offers', label: 'العروض والخطط' },
    { id: 'finance', label: 'سوبركي والمالية' },
    { id: 'users', label: 'المستخدمون' },
    { id: 'security', label: 'الملكية الحصرية' },
    { id: 'cms', label: 'الصيانة والمحتوى' },
    { id: 'ops', label: 'الدعم والتدقيق' },
  ];

  return (
    <div>
      {/* Mobile Bar */}
      <div className="mobile-admin-bar" aria-label="قائمة الإدارة للهاتف">
        {navItems.map((n) => (
          <button key={n.id} className={tab === n.id ? 'active' : ''} onClick={() => setTab(n.id)}>
            {n.label}
          </button>
        ))}
        <button onClick={signOutUser}>خروج</button>
      </div>

      <div className="admin-shell">
        <aside className="admin-sidebar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px 18px' }}>
            <img src="/images/baqi-logo.svg" alt="شكد" width={36} height={36} />
            <div>
              <div style={{ fontWeight: 800, fontSize: 17 }}>إدارة شكد ★</div>
              <div style={{ fontSize: 11.5, color: '#9AC2DF', wordBreak: 'break-all' }}>
                {user.email}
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
            <Link href="/" className="admin-nav-btn">
              الموقع العام ↗
            </Link>
            <button className="admin-nav-btn" onClick={signOutUser}>
              تسجيل الخروج
            </button>
          </div>
        </aside>

        <main className="admin-main">
          {toast && (
            <div className="alert alert-info" id="admin-toast">
              {toast}
            </div>
          )}
          {err && <div className="alert alert-error">{err}</div>}

          {/* 1. OVERVIEW */}
          {tab === 'overview' && (
            <div style={{ display: 'grid', gap: 20 }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 12,
                }}
              >
                <h1 style={{ fontSize: 24, fontWeight: 800 }}>لوحة التحكم الحصرية للمالك</h1>
                <button className="btn btn-outline btn-sm" onClick={refreshAllOwnerData} disabled={busy}>
                  {busy ? 'جارٍ التحديث...' : 'تحديث البيانات ↻'}
                </button>
              </div>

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
                  مراجعة دفعات سوبركي ({pendingOrdersCount})
                </button>
                <button
                  id="quick-search-user-btn"
                  className="btn btn-outline"
                  onClick={() => setTab('users')}
                >
                  إدارة المستخدمين ({users.length})
                </button>
              </div>

              <div className="grid-4">
                <div className="card" style={{ cursor: 'pointer' }} onClick={() => setTab('users')}>
                  <div style={{ color: 'var(--muted)', fontSize: 13 }}>إجمالي المستخدمين</div>
                  <div style={{ fontSize: 28, fontWeight: 800 }}>{users.length}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--petrol)' }}>
                    مشتركو بلس: {activePlusCount}
                  </div>
                </div>
                <div className="card" style={{ cursor: 'pointer' }} onClick={() => setTab('finance')}>
                  <div style={{ color: 'var(--muted)', fontSize: 13 }}>صافي الإيراد المعتمد</div>
                  <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--petrol)' }}>
                    {formatIqd(approvedRevenueIqd)}
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                    المصاريف التشغيلية: {formatIqd(totalOpexIqd)}
                  </div>
                </div>
                <div className="card" style={{ cursor: 'pointer' }} onClick={() => setTab('finance')}>
                  <div style={{ color: 'var(--muted)', fontSize: 13 }}>دفعات سوبركي بانتظار المطابقة</div>
                  <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--warning)' }}>
                    {pendingOrdersCount}
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>لا تُحتسب قبل موافقتك</div>
                </div>
                <div className="card" style={{ cursor: 'pointer' }} onClick={() => setTab('offers')}>
                  <div style={{ color: 'var(--muted)', fontSize: 13 }}>العروض النشطة</div>
                  <div style={{ fontSize: 28, fontWeight: 800 }}>{activeOffersCount}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                    تذاكر دعم مفتوحة: {openTicketsCount}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 2. OFFERS */}
          {tab === 'offers' && (
            <div style={{ display: 'grid', gap: 20 }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 12,
                }}
              >
                <h1 style={{ fontSize: 24, fontWeight: 800 }}>العروض والخصومات</h1>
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
                        <select
                          className="select"
                          value={wiz.channel}
                          onChange={(e) => setWiz({ ...wiz, channel: e.target.value as any })}
                        >
                          <option value="web">الموقع الإلكتروني المستقل (الافتراضي)</option>
                          <option value="play_billing">Google Play Billing (مستقبلاً)</option>
                        </select>
                      </div>
                      <div className="field">
                        <label>الخطة المستهدفة</label>
                        <select
                          className="select"
                          value={wiz.targetPlanCode}
                          onChange={(e) => setWiz({ ...wiz, targetPlanCode: e.target.value })}
                        >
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
                        <select
                          className="select"
                          value={wiz.benefitType}
                          onChange={(e) => setWiz({ ...wiz, benefitType: e.target.value as any })}
                        >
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
                        <label>السقف الإجمالي (0 = غير محدود)</label>
                        <input
                          type="number"
                          className="input"
                          value={wiz.maxTotalRedemptions}
                          onChange={(e) =>
                            setWiz({ ...wiz, maxTotalRedemptions: Number(e.target.value) })
                          }
                        />
                      </div>
                      <div className="field">
                        <label>كود خصم اختياري (فارغ = تطبيق تلقائي)</label>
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
                        <label>الرمز البرمجي</label>
                        <input
                          className="input"
                          value={wiz.code}
                          onChange={(e) => setWiz({ ...wiz, code: e.target.value })}
                        />
                      </div>
                      <div className="field">
                        <label>اسم العرض بالعربية</label>
                        <input
                          className="input"
                          value={wiz.nameAr}
                          onChange={(e) => setWiz({ ...wiz, nameAr: e.target.value })}
                        />
                      </div>
                      <div className="field">
                        <label>بداية العرض</label>
                        <input
                          type="datetime-local"
                          className="input"
                          value={wiz.startsAt}
                          onChange={(e) => setWiz({ ...wiz, startsAt: e.target.value })}
                        />
                      </div>
                      <div className="field">
                        <label>نهاية العرض</label>
                        <input
                          type="datetime-local"
                          className="input"
                          value={wiz.endsAt}
                          onChange={(e) => setWiz({ ...wiz, endsAt: e.target.value })}
                        />
                      </div>
                    </div>
                  )}

                  {wizStep === 4 && (
                    <div className="alert alert-info">
                      <div>
                        <strong>معاينة قبل النشر:</strong> {wiz.nameAr} ({wiz.code})
                      </div>
                      <div>
                        السعر قبل العرض: <strong>{formatIqd(previewBase)}</strong> ← بعد العرض:{' '}
                        <strong>{formatIqd(previewFinal)}</strong> (التوفير:{' '}
                        <strong>{formatIqd(previewDiscount)}</strong>)
                      </div>
                    </div>
                  )}

                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 14 }}>
                    <button
                      className="btn btn-outline btn-sm"
                      disabled={wizStep === 1}
                      onClick={() => setWizStep(wizStep - 1)}
                    >
                      السابق
                    </button>
                    {wizStep < 4 ? (
                      <button className="btn btn-navy btn-sm" onClick={() => setWizStep(wizStep + 1)}>
                        التالي ←
                      </button>
                    ) : (
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          className="btn btn-outline btn-sm"
                          onClick={() => handleCreateOffer(false)}
                        >
                          حفظ كمسودة
                        </button>
                        <button
                          id="wizard-publish-now-btn"
                          className="btn btn-primary btn-sm"
                          onClick={() => handleCreateOffer(true)}
                        >
                          نشر فوري الآن
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="grid-2">
                {offers.length === 0 && (
                  <div className="card" style={{ color: 'var(--muted)' }}>
                    لا توجد عروض مسجلة بعد. اضغط «+ إنشاء عرض جديد» لإطلاق أول عرض ترويجي!
                  </div>
                )}
                {offers.map((o) => (
                  <div key={o.id} className="card">
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: 8,
                      }}
                    >
                      <h3 style={{ fontSize: 18, fontWeight: 800 }}>{o.nameAr}</h3>
                      <span
                        className={`badge ${
                          o.status === 'active'
                            ? 'badge-petrol'
                            : o.status === 'paused'
                            ? 'badge-warning'
                            : 'badge-navy'
                        }`}
                      >
                        {o.status}
                      </span>
                    </div>
                    <div style={{ fontSize: 13.5, color: 'var(--muted)', marginBottom: 12 }}>
                      {o.descriptionAr} • الخطة: <strong>{o.targetPlanCode}</strong>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {o.status !== 'active' && (
                        <button
                          className="btn btn-primary btn-sm"
                          onClick={() => handleOfferStatus(o, 'active')}
                        >
                          نشر / تفعيل
                        </button>
                      )}
                      {o.status === 'active' && (
                        <button
                          className="btn btn-danger btn-sm"
                          onClick={() => handleOfferStatus(o, 'paused')}
                        >
                          إيقاف سريع
                        </button>
                      )}
                      <button
                        className="btn btn-outline btn-sm"
                        onClick={() => handleOfferStatus(o, 'archived')}
                      >
                        أرشفة
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 3. FINANCE & SUPERQI */}
          {tab === 'finance' && (
            <div style={{ display: 'grid', gap: 20 }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 12,
                }}
              >
                <h1 style={{ fontSize: 24, fontWeight: 800 }}>محفظة سوبركي والمطابقة المالية</h1>
                <button id="export-finance-csv-btn" className="btn btn-navy btn-sm" onClick={handleExportCsv}>
                  تصدير CSV متوافق مع Excel
                </button>
              </div>

              <div className="card">
                <h2 style={{ fontSize: 18, fontWeight: 800, marginBottom: 12 }}>
                  وسائل التحصيل (محفظة سوبركي الخاصة بك)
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
                        background: m.isEnabled ? '#F8FAFC' : '#FEF6E7',
                      }}
                    >
                      <div>
                        <strong>{m.labelAr}</strong>{' '}
                        <span className={`badge ${m.isEnabled ? 'badge-petrol' : 'badge-warning'}`}>
                          {m.isEnabled ? 'مفعّلة' : 'متوقفة'}
                        </span>
                        <div style={{ fontSize: 13.5, color: 'var(--muted)', marginTop: 4 }}>
                          رقم المحفظة:{' '}
                          <strong style={{ fontFamily: 'monospace', color: 'var(--navy)' }}>
                            {m.accountIdentifier}
                          </strong>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          className="btn btn-outline btn-sm"
                          onClick={async () => {
                            const nextNum = window.prompt(
                              'أدخل رقم محفظة سوبركي الجديد:',
                              m.accountIdentifier || ''
                            );
                            if (nextNum === null || !nextNum.trim()) return;
                            try {
                              await updateDoc(doc(db, 'collection_methods', m.id), {
                                accountIdentifier: nextNum.trim().slice(0, 60),
                                updatedAt: Timestamp.now(),
                              });
                              await appendOwnerAuditLog(
                                user,
                                'collection_method.update_wallet',
                                m.id,
                                'success',
                                `Updated wallet to ${nextNum.trim()}`
                              );
                              setToast('تم تحديث رقم محفظة سوبركي بنجاح.');
                              await refreshAllOwnerData();
                            } catch (e: unknown) {
                              setErr(e instanceof Error ? e.message : 'تعذّر التحديث.');
                            }
                          }}
                        >
                          تعديل الرقم
                        </button>
                        <button
                          className={`btn btn-sm ${m.isEnabled ? 'btn-danger' : 'btn-primary'}`}
                          onClick={async () => {
                            try {
                              await updateDoc(doc(db, 'collection_methods', m.id), {
                                isEnabled: !m.isEnabled,
                                updatedAt: Timestamp.now(),
                              });
                              await appendOwnerAuditLog(
                                user,
                                'collection_method.toggle',
                                m.id,
                                'success',
                                `isEnabled -> ${!m.isEnabled}`
                              );
                              setToast(m.isEnabled ? 'تم إيقاف وسيلة التحصيل.' : 'تم تفعيل وسيلة التحصيل.');
                              await refreshAllOwnerData();
                            } catch (e: unknown) {
                              setErr(e instanceof Error ? e.message : 'تعذّر التحديث.');
                            }
                          }}
                        >
                          {m.isEnabled ? 'إيقاف' : 'تفعيل'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="card">
                <h2 style={{ fontSize: 18, fontWeight: 800, marginBottom: 12 }}>
                  طلبات الاشتراك والمطابقة المالية ({orders.length})
                </h2>
                {orders.length === 0 ? (
                  <p style={{ color: 'var(--muted)' }}>لا توجد طلبات اشتراك مسجلة حتى الآن.</p>
                ) : (
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>رقم الطلب</th>
                          <th>المستخدم</th>
                          <th>الخطة</th>
                          <th>المبلغ</th>
                          <th>مرجع سوبركي</th>
                          <th>الحالة</th>
                          <th>إجراءات</th>
                        </tr>
                      </thead>
                      <tbody>
                        {orders.map((o) => (
                          <tr key={o.id}>
                            <td>
                              <strong>{o.orderNumber}</strong>
                            </td>
                            <td>{o.userEmail}</td>
                            <td>
                              {o.planNameAr}
                              <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                                {o.durationDays} يوم{o.bonusDays > 0 ? ` + ${o.bonusDays} هدية` : ''}
                                {o.offerNameAr ? ` • ${o.offerNameAr}` : ''}
                              </div>
                            </td>
                            <td>{formatIqd(o.finalAmountMinor, o.currencyCode)}</td>
                            <td>{o.paymentReference || '-'}</td>
                            <td>
                              <span
                                className={`badge ${
                                  o.status === 'approved' ? 'badge-petrol' : 'badge-navy'
                                }`}
                              >
                                {o.status}
                              </span>
                            </td>
                            <td style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              {(o.status === 'awaiting_review' || o.status === 'pending_payment') && (
                                <>
                                  <button
                                    className="btn btn-primary btn-sm"
                                    onClick={() => handleApproveOrder(o)}
                                  >
                                    مطابقة واعتماد
                                  </button>
                                  <button
                                    className="btn btn-danger btn-sm"
                                    onClick={() => handleRejectOrder(o)}
                                  >
                                    رفض
                                  </button>
                                </>
                              )}
                              {o.status === 'approved' && (
                                <button
                                  className="btn btn-outline btn-sm"
                                  onClick={() => handleRefundOrder(o)}
                                >
                                  استرداد
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="card">
                <h2 style={{ fontSize: 18, fontWeight: 800, marginBottom: 12 }}>
                  تسجيل مصروف تشغيلي (منفصل عن الإيراد)
                </h2>
                <form
                  onSubmit={handleAddOpex}
                  style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}
                >
                  <div className="field" style={{ flex: 2, minWidth: 180, marginBottom: 0 }}>
                    <label>البيان</label>
                    <input
                      className="input"
                      placeholder="استضافة / نطاق / تسويق"
                      value={opexTitle}
                      onChange={(e) => setOpexTitle(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field" style={{ flex: 1, minWidth: 120, marginBottom: 0 }}>
                    <label>المبلغ</label>
                    <input
                      type="number"
                      className="input"
                      value={opexAmount}
                      onChange={(e) => setOpexAmount(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field" style={{ width: 110, marginBottom: 0 }}>
                    <label>العملة</label>
                    <select
                      className="select"
                      value={opexCurrency}
                      onChange={(e) => setOpexCurrency(e.target.value as any)}
                    >
                      <option value="IQD">IQD</option>
                      <option value="USD">USD</option>
                    </select>
                  </div>
                  <button type="submit" className="btn btn-navy">
                    تسجيل
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* 4. USERS */}
          {tab === 'users' && (
            <div style={{ display: 'grid', gap: 20 }}>
              <h1 style={{ fontSize: 24, fontWeight: 800 }}>إدارة المستخدمين (خصوصية محمية)</h1>
              <input
                className="input"
                placeholder="ابحث بالبريد أو الاسم..."
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
              />
              <div className="card table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>البريد</th>
                      <th>الاسم</th>
                      <th>الخطة</th>
                      <th>الانتهاء</th>
                      <th>إجراء</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsers.map((u) => (
                      <tr key={u.id}>
                        <td>{u.email}</td>
                        <td>{u.displayName}</td>
                        <td>
                          <span
                            className={`badge ${
                              u.activeTier === 'plus' ? 'badge-petrol' : 'badge-navy'
                            }`}
                          >
                            {u.activeTier}
                          </span>
                        </td>
                        <td>
                          {u.expiresAt?.toDate ? u.expiresAt.toDate().toLocaleDateString('ar-IQ') : '-'}
                        </td>
                        <td>
                          <button
                            className="btn btn-outline btn-sm"
                            onClick={() => setSelectedUser(u)}
                          >
                            منح أيام بلس
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {selectedUser && (
                <div className="card" style={{ borderColor: 'var(--navy)' }}>
                  <h3 style={{ fontSize: 18, fontWeight: 800, marginBottom: 8 }}>
                    منح أيام مجانية للحساب: {selectedUser.email}
                  </h3>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                    <div className="field" style={{ width: 120, marginBottom: 0 }}>
                      <label>عدد الأيام</label>
                      <input
                        type="number"
                        className="input"
                        value={grantDays}
                        onChange={(e) => setGrantDays(e.target.value)}
                      />
                    </div>
                    <div className="field" style={{ flex: 1, minWidth: 200, marginBottom: 0 }}>
                      <label>سبب المنحة (إلزامي للتدقيق)</label>
                      <input
                        className="input"
                        value={grantReason}
                        onChange={(e) => setGrantReason(e.target.value)}
                        placeholder="هدية / تعويض دعم فني"
                      />
                    </div>
                    <button className="btn btn-primary" onClick={() => handleGrantDays(selectedUser)}>
                      تفعيل الأيام المجانية
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 5. SOLE OWNERSHIP & SECURITY */}
          {tab === 'security' && (
            <div style={{ display: 'grid', gap: 20 }}>
              <h1 style={{ fontSize: 24, fontWeight: 800 }}>قفل الملكية الحصرية والأمان</h1>
              <div className="card" style={{ borderColor: 'var(--petrol)', borderWidth: 2 }}>
                <h2 style={{ fontSize: 19, fontWeight: 800, marginBottom: 10 }}>
                  المالك الوحيد المعتمد في قواعد قاعدة البيانات (Firestore Rules)
                </h2>
                <div className="alert alert-info">
                  البريد الحصري الوحيد: <strong style={{ fontFamily: 'monospace' }}>{SOLE_OWNER_EMAIL}</strong> (يشترط تحقق Google Email Verified)
                </div>
                <ul style={{ paddingRight: 20, display: 'grid', gap: 8, fontSize: 14.5 }}>
                  <li>لا يوجد أي حساب إداري ثانٍ أو حساب تجريبي أو كلمة مرور مخزنة في الكود.</li>
                  <li>لا يمكن لأي مستخدم ترقية نفسه إلى <code>owner</code> أو <code>plus</code> — قواعد Firestore ترفض ذلك تلقائياً على مستوى الخادم.</li>
                  <li>تعديل رقم محفظة سوبركي (<code>5408867991</code>) والخطط والعروض واعتماد الطلبات محصور بك وحدك فقط.</li>
                  <li>سجل التدقيق <code>audit_logs</code> والطلبات المالية <code>orders</code> محمية ضد الحذف والتلاعب.</li>
                </ul>
              </div>
            </div>
          )}

          {/* 6. CMS & MAINTENANCE */}
          {tab === 'cms' && (
            <div style={{ display: 'grid', gap: 20 }}>
              <h1 style={{ fontSize: 24, fontWeight: 800 }}>الصيانة السحابية والمحتوى المركزي</h1>
              {cmsItems
                .filter((i) => i.key === 'cloud_maintenance_mode')
                .map((m) => (
                  <div
                    key={m.key}
                    className="card"
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 12,
                    }}
                  >
                    <div>
                      <strong>وضع الصيانة السحابية:</strong>{' '}
                      {m.valueEn === 'true' ? 'مفعّل الآن' : 'غير مفعّل (طبيعي)'}
                      <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                        عند التفعيل يبقى التطبيق على هواتف المستخدمين يعمل بدون إنترنت بشكل طبيعي.
                      </div>
                    </div>
                    <button className="btn btn-navy btn-sm" onClick={() => toggleMaintenance(m.valueEn)}>
                      {m.valueEn === 'true' ? 'إيقاف الصيانة' : 'تفعيل الصيانة السحابية'}
                    </button>
                  </div>
                ))}
            </div>
          )}

          {/* 7. SUPPORT, DELETION & AUDIT LOG */}
          {tab === 'ops' && (
            <div style={{ display: 'grid', gap: 20 }}>
              <h1 style={{ fontSize: 24, fontWeight: 800 }}>الدعم وطلبات الحذف وسجل التدقيق</h1>

              <div className="card table-wrap">
                <h2 style={{ fontSize: 18, fontWeight: 800, marginBottom: 10 }}>
                  تذاكر الدعم الفني ({tickets.length})
                </h2>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>الرقم</th>
                      <th>البريد</th>
                      <th>الموضوع</th>
                      <th>الحالة</th>
                      <th>إجراء</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tickets.map((t) => (
                      <tr key={t.id}>
                        <td>
                          <strong>{t.ticketNumber}</strong>
                        </td>
                        <td>{t.email}</td>
                        <td>{t.subject}</td>
                        <td>
                          <span className="badge badge-navy">{t.status}</span>
                        </td>
                        <td>
                          {t.status === 'open' && (
                            <button
                              className="btn btn-primary btn-sm"
                              onClick={async () => {
                                await updateDoc(doc(db, 'support_tickets', t.id), {
                                  status: 'resolved',
                                  adminReply: 'تمت المعالجة من المالك',
                                  updatedAt: Timestamp.now(),
                                });
                                await appendOwnerAuditLog(
                                  user,
                                  'support.resolve',
                                  t.ticketNumber,
                                  'success',
                                  'Marked resolved'
                                );
                                await refreshAllOwnerData();
                              }}
                            >
                              إغلاق كمحلولة
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="card table-wrap">
                <h2 style={{ fontSize: 18, fontWeight: 800, marginBottom: 10 }}>
                  طلبات حذف الحساب ({deletionRequests.length})
                </h2>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>البريد</th>
                      <th>السبب</th>
                      <th>الحالة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {deletionRequests.map((d) => (
                      <tr key={d.id}>
                        <td>{d.email}</td>
                        <td>{d.reason || '-'}</td>
                        <td>
                          <span className="badge badge-navy">{d.status}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="card table-wrap">
                <h2 style={{ fontSize: 18, fontWeight: 800, marginBottom: 10 }}>
                  سجل التدقيق غير القابل للتعديل (Immutable Audit Log)
                </h2>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>الوقت</th>
                      <th>الفاعل</th>
                      <th>الإجراء</th>
                      <th>الهدف</th>
                      <th>السبب</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditLogs.slice(0, 30).map((l) => (
                      <tr key={l.id}>
                        <td>{l.createdAt?.toDate ? l.createdAt.toDate().toLocaleString('ar-IQ') : '-'}</td>
                        <td>{l.actorEmail}</td>
                        <td>
                          <code>{l.action}</code>
                        </td>
                        <td>{l.targetId}</td>
                        <td>{l.reason || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
