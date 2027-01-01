'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  collection,
  doc,
  getDocs,
  onSnapshot,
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
import {
  convertBetweenCurrencies,
  formatCurrencyAmount,
  WORLD_CURRENCIES,
} from '@/lib/currencies';
import { SHGAD_THEMES } from '@/lib/themes';

type AdminTab =
  | 'overview'
  | 'live'
  | 'finance'
  | 'offers'
  | 'currencies'
  | 'users'
  | 'broadcast'
  | 'ops'
  | 'security';

function csvSafe(val: unknown): string {
  const s = String(val ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function isPresenceLive(p: any, nowMs: number): boolean {
  if (!p?.isOnline) return false;
  const seenMs = p.lastSeenAt?.toMillis?.() || 0;
  return nowMs - seenMs < 95_000;
}

function timeAgoAr(ms: number, nowMs: number): string {
  if (!ms) return 'غير معروف';
  const diffSec = Math.max(0, Math.floor((nowMs - ms) / 1000));
  if (diffSec < 45) return 'الآن';
  if (diffSec < 3600) return `منذ ${Math.floor(diffSec / 60)} دقيقة`;
  if (diffSec < 86400) return `منذ ${Math.floor(diffSec / 3600)} ساعة`;
  return `منذ ${Math.floor(diffSec / 86400)} يوم`;
}

export default function AdminPortalPage() {
  const {
    user,
    loading,
    isOwner,
    signOutUser,
    theme,
    setTheme,
    ratesPerUsd,
    customOverrides,
    setCustomOverride,
    ratesProvider,
    ratesLive,
    refreshLiveRates,
  } = useFirebaseAuth();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [bootstrapped, setBootstrapped] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());

  // Live real-time presence
  const [presenceList, setPresenceList] = useState<any[]>([]);

  // Core collections
  const [plans, setPlans] = useState<any[]>([]);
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

  // Currencies manager state
  const [adminBaseCurr, setAdminBaseCurr] = useState('IQD');
  const [useIqdMarket, setUseIqdMarket] = useState(true);
  const [iqdMarketRate, setIqdMarketRate] = useState(String(customOverrides.IQD || 1500));
  const [currSearch, setCurrSearch] = useState('');

  // Broadcast banner form
  const [bcEnabled, setBcEnabled] = useState(false);
  const [bcTitle, setBcTitle] = useState('عرض إطلاق شكد بلس!');
  const [bcBody, setBcBody] = useState('اشترك عبر سوبركي (5408867991) واحصل على 30+ عملة و5 ثيمات فاخرة.');
  const [bcCtaLabel, setBcCtaLabel] = useState('استعرض الخطط');
  const [bcCtaHref, setBcCtaHref] = useState('/plans');
  const [bcTone, setBcTone] = useState<'info' | 'promo' | 'warning'>('promo');

  // Add payment method form
  const [newMethodCode, setNewMethodCode] = useState('');
  const [newMethodLabel, setNewMethodLabel] = useState('');
  const [newMethodAccount, setNewMethodAccount] = useState('');
  const [newMethodInstr, setNewMethodInstr] = useState('');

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

  // Other forms
  const [opexTitle, setOpexTitle] = useState('');
  const [opexAmount, setOpexAmount] = useState('');
  const [opexCurrency, setOpexCurrency] = useState<'IQD' | 'USD'>('IQD');
  const [grantDays, setGrantDays] = useState('14');
  const [grantReason, setGrantReason] = useState('');
  const [ownerNoteDraft, setOwnerNoteDraft] = useState('');

  const [toast, setToast] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Tick every 15s to recalculate live status badges
  useEffect(() => {
    const t = setInterval(() => setNowTick(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);

  // Real-time presence listener (SOLE OWNER ONLY)
  useEffect(() => {
    if (!user || !isOwner) return;
    const unsub = onSnapshot(
      collection(db, 'presence'),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a: any, b: any) => (b.lastSeenAt?.toMillis?.() || 0) - (a.lastSeenAt?.toMillis?.() || 0));
        setPresenceList(list);
      },
      (error) => {
        console.error('Presence stream error:', error);
      }
    );
    return () => unsub();
  }, [user, isOwner]);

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
        plansSnap,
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
        bcSnap,
        notesSnap,
      ] = await Promise.all([
        getDocs(collection(db, 'plans')).catch((e) => handleFirestoreError(e, OperationType.LIST, 'plans')),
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
        getDocs(collection(db, 'broadcasts')).catch(() => null),
        getDocs(collection(db, 'user_admin_notes')).catch(() => null),
      ]);

      const emailByUid = new Map<string, string>();
      usersPrivSnap.docs.forEach((d) => {
        emailByUid.set(d.id, String(d.data().email || ''));
      });
      const noteByUid = new Map<string, string>();
      notesSnap?.docs.forEach((d) => {
        noteByUid.set(d.id, String(d.data().note || ''));
      });

      setPlans(
        plansSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a: any, b: any) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0))
      );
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
          ownerNote: noteByUid.get(d.id) || '',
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

      if (bcSnap && !bcSnap.empty) {
        const activeBc = bcSnap.docs.find((d) => d.id === 'active')?.data();
        if (activeBc) {
          setBcEnabled(Boolean(activeBc.enabled));
          setBcTitle(String(activeBc.titleAr || ''));
          setBcBody(String(activeBc.bodyAr || ''));
          setBcCtaLabel(String(activeBc.ctaLabelAr || ''));
          setBcCtaHref(String(activeBc.ctaHref || '/plans'));
          setBcTone((activeBc.tone as any) || 'promo');
        }
      }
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

  async function handlePublishExchangeRates() {
    if (!user || !isOwner) return;
    setErr(null);
    const marketVal = Math.max(500, Math.min(10000, Math.round(Number(iqdMarketRate) || 1500)));
    const nextOverrides: Record<string, number> = { ...customOverrides };
    if (useIqdMarket) {
      nextOverrides.IQD = marketVal;
    } else {
      delete nextOverrides.IQD;
    }

    try {
      await setDoc(doc(db, 'exchange_rates', 'global'), {
        docId: 'global',
        baseCurrency: adminBaseCurr,
        sourceLabel: ratesProvider.slice(0, 120),
        useMarketIqdOverride: useIqdMarket,
        iraqiMarketUsdToIqd: marketVal,
        ratesJson: JSON.stringify(ratesPerUsd).slice(0, 8000),
        customOverridesJson: JSON.stringify(nextOverrides).slice(0, 4000),
        updatedAt: Timestamp.now(),
      });
      setCustomOverride('IQD', useIqdMarket ? marketVal : null);
      await appendOwnerAuditLog(
        user,
        'rates.publish',
        'global',
        'success',
        `Base ${adminBaseCurr}, IQD Market ${useIqdMarket ? marketVal : 'Official'}`
      );
      setToast('تم نشر أسعار الصرف وإعدادات السوق العراقي لجميع المستخدمين بنجاح!');
      await refreshAllOwnerData();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'تعذّر حفظ أسعار الصرف.');
    }
  }

  async function handleSaveBroadcast(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !isOwner) return;
    setErr(null);
    const rawHref = bcCtaHref.trim();
    const safeHref =
      rawHref.startsWith('/') && !rawHref.startsWith('//') ? rawHref.slice(0, 120) : '';
    try {
      await setDoc(doc(db, 'broadcasts', 'active'), {
        docId: 'active',
        enabled: bcEnabled,
        titleAr: bcTitle.trim().slice(0, 160),
        bodyAr: bcBody.trim().slice(0, 400),
        ctaLabelAr: bcCtaLabel.trim().slice(0, 60),
        ctaHref: safeHref,
        tone: bcTone,
        updatedAt: Timestamp.now(),
      });
      await appendOwnerAuditLog(
        user,
        'broadcast.update',
        'active',
        'success',
        `enabled=${bcEnabled}, title=${bcTitle.slice(0, 60)}`
      );
      setToast(bcEnabled ? 'تم تفعيل الشريط الإعلاني الحي عبر كل الموقع!' : 'تم إخفاء الشريط الإعلاني.');
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'تعذّر حفظ الشريط الإعلاني.');
    }
  }

  async function handleEditPlanPrice(plan: any) {
    if (!user || !isOwner) return;
    const nextPriceStr = window.prompt(
      `أدخل السعر الجديد لخطة «${plan.nameAr}» بعملة ${plan.currencyCode}:`,
      String(plan.baseAmountMinor)
    );
    if (nextPriceStr === null) return;
    const nextPrice = Math.max(0, Math.round(Number(nextPriceStr)));
    if (!Number.isFinite(nextPrice)) return;

    try {
      await updateDoc(doc(db, 'plans', plan.code), {
        baseAmountMinor: nextPrice,
        updatedAt: Timestamp.now(),
      });
      await appendOwnerAuditLog(
        user,
        'plan.update_price',
        plan.code,
        'success',
        `${plan.baseAmountMinor} -> ${nextPrice} ${plan.currencyCode}`
      );
      setToast(`تم تحديث سعر «${plan.nameAr}» إلى ${formatIqd(nextPrice, plan.currencyCode)}.`);
      await refreshAllOwnerData();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'تعذّر تحديث الخطة.');
    }
  }

  async function handleAddPaymentMethod(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !isOwner) return;
    const code = newMethodCode.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
    if (!code || !newMethodLabel.trim() || !newMethodAccount.trim()) return;
    try {
      await setDoc(doc(db, 'collection_methods', code), {
        code,
        labelAr: newMethodLabel.trim().slice(0, 120),
        instructionsAr: (
          newMethodInstr.trim() ||
          `حوّل المبلغ للرقم ${newMethodAccount.trim()} واكتب رقم الطلب بالملاحظات ثم أرسل رقم العملية هنا.`
        ).slice(0, 1000),
        accountIdentifier: newMethodAccount.trim().slice(0, 60),
        isEnabled: true,
        isSimulation: false,
        updatedAt: Timestamp.now(),
      });
      await appendOwnerAuditLog(user, 'collection_method.create', code, 'success', newMethodAccount.trim());
      setNewMethodCode('');
      setNewMethodLabel('');
      setNewMethodAccount('');
      setNewMethodInstr('');
      setToast('تمت إضافة وسيلة الدفع الجديدة بنجاح وتفعيلها فوراً!');
      await refreshAllOwnerData();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'تعذّر إضافة وسيلة الدفع.');
    }
  }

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
      order.paymentReference || window.prompt('أدخل رقم مرجع عملية سوبركي المطابق لكشف المحفظة:');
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
        `Approved ref ${ref.trim()} (+${totalDays}d)`
      );
      setToast(`تم اعتماد الطلب ${order.orderNumber} وتفعيل شكد بلس لمدة ${totalDays} يوماً.`);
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
      setToast('تم تسجيل المصروف التشغيلي منفصلاً عن الإيراد.');
      await refreshAllOwnerData();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'تعذّر تسجيل المصروف.');
    }
  }

  function handleExportCsv(kind: 'finance' | 'users') {
    let csv = '';
    if (kind === 'finance') {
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
      csv = '\uFEFF' + [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    } else {
      const header = ['Email', 'DisplayName', 'Tier', 'ExpiresAt', 'Suspended', 'OwnerNote'];
      const rows = users.map((u) => [
        csvSafe(u.email),
        csvSafe(u.displayName),
        csvSafe(u.activeTier),
        csvSafe(u.expiresAt?.toDate?.()?.toISOString?.() || ''),
        csvSafe(u.cloudSuspended ? 'Yes' : 'No'),
        csvSafe(u.ownerNote || ''),
      ]);
      csv = '\uFEFF' + [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    }
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shgad-${kind}-${new Date().toISOString().slice(0, 10)}.csv`;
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
        `+${days}d: ${grantReason.trim()}`
      );
      setToast(`تم منح ${days} يوماً مجانياً للحساب ${targetUser.email}.`);
      setGrantReason('');
      await refreshAllOwnerData();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'تعذّر منح الأيام.');
    }
  }

  async function handleRevokePlus(targetUser: any) {
    if (!user || !isOwner) return;
    const reason = window.prompt(`سبب إلغاء شكد بلس عن ${targetUser.email}:`, 'إنهاء الاشتراك يدوياً من المالك');
    if (!reason) return;
    try {
      await updateDoc(doc(db, 'users', targetUser.id), {
        activeTier: 'free',
        expiresAt: null,
        updatedAt: Timestamp.now(),
      });
      await appendOwnerAuditLog(user, 'user.revoke_plus', targetUser.email, 'success', reason);
      setToast(`تم إرجاع ${targetUser.email} إلى الخطة المجانية.`);
      await refreshAllOwnerData();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'تعذّر إلغاء الصلاحية.');
    }
  }

  async function handleToggleSuspend(targetUser: any) {
    if (!user || !isOwner) return;
    const next = !targetUser.cloudSuspended;
    try {
      await updateDoc(doc(db, 'users', targetUser.id), {
        cloudSuspended: next,
        updatedAt: Timestamp.now(),
      });
      await appendOwnerAuditLog(
        user,
        next ? 'user.suspend' : 'user.unsuspend',
        targetUser.email,
        'success',
        `cloudSuspended -> ${next}`
      );
      setToast(next ? `تم تعليق الحساب ${targetUser.email}.` : `تم فك تعليق الحساب ${targetUser.email}.`);
      await refreshAllOwnerData();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'تعذّر تغيير حالة الحساب.');
    }
  }

  async function handleSaveOwnerNote(targetUser: any) {
    if (!user || !isOwner) return;
    try {
      await setDoc(doc(db, 'user_admin_notes', targetUser.id), {
        uid: targetUser.id,
        note: ownerNoteDraft.trim().slice(0, 300),
        updatedAt: Timestamp.now(),
      });
      await appendOwnerAuditLog(user, 'user.owner_note', targetUser.email, 'success', 'Updated private owner note');
      setToast('تم حفظ ملاحظتك السرية في مجموعة المالك المعزولة (لا يراها المستخدم أبداً).');
      await refreshAllOwnerData();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'تعذّر حفظ الملاحظة.');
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
          ? 'تم تفعيل وضع الصيانة السحابية (التطبيق المحلي يعمل طبيعياً).'
          : 'تم إنهاء وضع الصيانة السحابية.'
      );
      await refreshAllOwnerData();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'تعذّر تحديث الصيانة.');
    }
  }

  if (loading) {
    return (
      <main className="container" style={{ maxWidth: 480, paddingTop: 64 }}>
        <div className="card">جارٍ التحقق من هوية المالك...</div>
      </main>
    );
  }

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

  const onlinePresence = presenceList.filter((p) => isPresenceLive(p, nowTick));
  const onlineUidSet = new Set(onlinePresence.map((p) => p.uid));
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

  const filteredCurrencies = WORLD_CURRENCIES.filter((c) => {
    const q = currSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      c.code.toLowerCase().includes(q) ||
      c.nameAr.includes(q) ||
      c.nameEn.toLowerCase().includes(q)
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

  const navItems: Array<{ id: AdminTab; label: string; badge?: string }> = [
    { id: 'overview', label: 'الرئيسية والملخص' },
    { id: 'live', label: 'المتصلون لايف', badge: `🟢 ${onlinePresence.length}` },
    { id: 'finance', label: 'سوبركي والمالية', badge: pendingOrdersCount ? `${pendingOrdersCount}` : undefined },
    { id: 'offers', label: 'الخطط والعروض' },
    { id: 'currencies', label: 'العملات وأسعار الصرف' },
    { id: 'users', label: 'المستخدمون', badge: `${users.length}` },
    { id: 'broadcast', label: 'الإعلانات والثيمات' },
    { id: 'ops', label: 'الدعم والتدقيق', badge: openTicketsCount ? `${openTicketsCount}` : undefined },
    { id: 'security', label: 'الملكية الحصرية' },
  ];

  return (
    <div>
      {/* Mobile Compact Bar */}
      <div className="mobile-admin-bar" aria-label="قائمة الإدارة للهاتف">
        {navItems.map((n) => (
          <button key={n.id} className={tab === n.id ? 'active' : ''} onClick={() => setTab(n.id)}>
            {n.label} {n.badge ? `(${n.badge})` : ''}
          </button>
        ))}
        <button onClick={signOutUser}>خروج</button>
      </div>

      <div className="admin-shell">
        <aside className="admin-sidebar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px 14px' }}>
            <img src="/images/baqi-logo.svg" alt="شكد" width={36} height={36} />
            <div>
              <div style={{ fontWeight: 800, fontSize: 17 }}>إدارة شكد ★</div>
              <div style={{ fontSize: 11.5, color: '#9AC2DF', wordBreak: 'break-all' }}>{user.email}</div>
            </div>
          </div>

          <div className="theme-dots" style={{ margin: '0 8px 12px', justifyContent: 'center' }}>
            {SHGAD_THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                title={t.nameAr}
                className={`theme-dot ${theme === t.id ? 'active' : ''}`}
                style={{
                  background: `linear-gradient(135deg, ${t.swatchPrimary} 50%, ${t.swatchAccent} 50%)`,
                }}
                onClick={() => setTheme(t.id)}
              />
            ))}
          </div>

          {navItems.map((n) => (
            <button
              key={n.id}
              id={`admin-nav-${n.id}`}
              className={`admin-nav-btn ${tab === n.id ? 'active' : ''}`}
              onClick={() => setTab(n.id)}
            >
              <span>{n.label}</span>
              {n.badge && (
                <span style={{ fontSize: 11.5, background: 'rgba(255,255,255,0.16)', padding: '2px 8px', borderRadius: 99 }}>
                  {n.badge}
                </span>
              )}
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
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <h1 style={{ fontSize: 24, fontWeight: 800 }}>مركز القيادة الحصري للمالك</h1>
                  <div style={{ fontSize: 13.5, color: 'var(--muted)' }}>
                    تحكم كامل بالموقع، المتصلين لايف، محفظة سوبركي، العملات وأسعار الصرف، والخطط والعروض.
                  </div>
                </div>
                <button className="btn btn-outline btn-sm" onClick={refreshAllOwnerData} disabled={busy}>
                  {busy ? 'جارٍ التحديث...' : 'تحديث فوري ↻'}
                </button>
              </div>

              <div className="grid-4">
                <div className="card" style={{ cursor: 'pointer', borderColor: '#22C55E' }} onClick={() => setTab('live')}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--muted)', fontSize: 13 }}>
                    <span className="live-dot" />
                    <span>متصلون الآن لايف</span>
                  </div>
                  <div style={{ fontSize: 30, fontWeight: 800, color: '#16A34A' }}>{onlinePresence.length}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>إجمالي الجلسات: {presenceList.length}</div>
                </div>

                <div className="card" style={{ cursor: 'pointer' }} onClick={() => setTab('users')}>
                  <div style={{ color: 'var(--muted)', fontSize: 13 }}>المستخدمون والمشتركون</div>
                  <div style={{ fontSize: 30, fontWeight: 800 }}>{users.length}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--petrol)' }}>شكد بلس النشطون: {activePlusCount}</div>
                </div>

                <div className="card" style={{ cursor: 'pointer' }} onClick={() => setTab('finance')}>
                  <div style={{ color: 'var(--muted)', fontSize: 13 }}>صافي الإيراد المعتمد</div>
                  <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--petrol)' }}>
                    {formatIqd(approvedRevenueIqd)}
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>مصاريف: {formatIqd(totalOpexIqd)}</div>
                </div>

                <div className="card" style={{ cursor: 'pointer' }} onClick={() => setTab('finance')}>
                  <div style={{ color: 'var(--muted)', fontSize: 13 }}>طلبات سوبركي المعلّقة</div>
                  <div style={{ fontSize: 30, fontWeight: 800, color: 'var(--warning)' }}>{pendingOrdersCount}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>تذاكر دعم مفتوحة: {openTicketsCount}</div>
                </div>
              </div>

              <div className="grid-4">
                <button className="btn btn-primary" onClick={() => setTab('live')}>
                  🟢 رادار المتصلين لايف
                </button>
                <button className="btn btn-navy" onClick={() => setTab('finance')}>
                  💳 مراجعة دفعات سوبركي
                </button>
                <button className="btn btn-outline" onClick={() => setTab('currencies')}>
                  💱 إدارة 30+ عملة وسعر الصرف
                </button>
                <button className="btn btn-outline" onClick={() => setTab('broadcast')}>
                  📣 نشر إعلان شريطي فوري
                </button>
              </div>
            </div>
          )}

          {/* 2. LIVE ONLINE RADAR */}
          {tab === 'live' && (
            <div style={{ display: 'grid', gap: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <h1 style={{ fontSize: 24, fontWeight: 800 }}>🟢 رادار المتصلين لايف (تحديث لحظي تلقائي)</h1>
                  <p style={{ color: 'var(--muted)', fontSize: 14 }}>
                    يعرض لك فوراً منو شغّال على الموقع الآن، الصفحة اللي فاتحها، نوع جهازه، ومتى كان آخر نشاط لكل مستخدم.
                  </p>
                </div>
                <span className="badge badge-live" style={{ fontSize: 14, padding: '8px 16px' }}>
                  <span className="live-dot" /> {onlinePresence.length} شغّال لايف الآن
                </span>
              </div>

              <div className="card table-wrap">
                {presenceList.length === 0 ? (
                  <p style={{ color: 'var(--muted)' }}>لا توجد جلسات مسجلة بعد.</p>
                ) : (
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>الحالة</th>
                        <th>المستخدم</th>
                        <th>البريد الإلكتروني</th>
                        <th>الصفحة الحالية</th>
                        <th>الجهاز</th>
                        <th>آخر نشاط</th>
                      </tr>
                    </thead>
                    <tbody>
                      {presenceList.map((p) => {
                        const live = isPresenceLive(p, nowTick);
                        return (
                          <tr key={p.id}>
                            <td>
                              {live ? (
                                <span className="badge badge-live">
                                  <span className="live-dot" /> شغّال لايف
                                </span>
                              ) : (
                                <span className="badge badge-navy">
                                  <span className="offline-dot" /> أوفلاين
                                </span>
                              )}
                            </td>
                            <td>
                              <strong>{p.displayName}</strong>
                            </td>
                            <td>{p.email}</td>
                            <td>
                              <code>{p.currentPath}</code>
                            </td>
                            <td>{p.deviceType === 'mobile' ? '📱 موبايل' : '💻 كمبيوتر'}</td>
                            <td>{timeAgoAr(p.lastSeenAt?.toMillis?.() || 0, nowTick)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* 3. CURRENCIES & LIVE EXCHANGE RATES */}
          {tab === 'currencies' && (
            <div style={{ display: 'grid', gap: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <h1 style={{ fontSize: 24, fontWeight: 800 }}>💱 إدارة العملات وأسعار الصرف (30+ عملة)</h1>
                  <p style={{ fontSize: 13.5, color: 'var(--muted)' }}>
                    المصدر: <strong>{ratesProvider}</strong> {ratesLive && <span className="badge badge-live">مباشر ✓</span>}
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button className="btn btn-outline btn-sm" onClick={() => refreshLiveRates(true)}>
                    جلب الأسعار الحية الآن ↻
                  </button>
                  <button className="btn btn-primary btn-sm" onClick={handlePublishExchangeRates}>
                    حفظ ونشر الأسعار للجميع ✓
                  </button>
                </div>
              </div>

              <div className="card grid-3">
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>العملة الأساسية للعرض والتحويل</label>
                  <select className="select" value={adminBaseCurr} onChange={(e) => setAdminBaseCurr(e.target.value)}>
                    {WORLD_CURRENCIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.flag} {c.code} — {c.nameAr}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field" style={{ marginBottom: 0 }}>
                  <label>سعر السوق العراقي المخصّص (د.ع لكل 1$)</label>
                  <input
                    type="number"
                    className="input"
                    value={iqdMarketRate}
                    onChange={(e) => setIqdMarketRate(e.target.value)}
                  />
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <input
                    id="toggle-iqd-override"
                    type="checkbox"
                    checked={useIqdMarket}
                    onChange={(e) => setUseIqdMarket(e.target.checked)}
                    style={{ width: 20, height: 20 }}
                  />
                  <label htmlFor="toggle-iqd-override" style={{ fontWeight: 700, fontSize: 14 }}>
                    اعتماد سعر السوق الموازي العراقي بدل الرسمي ({Math.round(ratesPerUsd.IQD || 1310)} د.ع)
                  </label>
                </div>
              </div>

              <div className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 14, flexWrap: 'wrap' }}>
                  <h2 style={{ fontSize: 18, fontWeight: 800 }}>جدول العملات المعتمدة مقابل {adminBaseCurr}</h2>
                  <input
                    className="input"
                    style={{ maxWidth: 260, minHeight: 40 }}
                    placeholder="ابحث باسم أو رمز العملة..."
                    value={currSearch}
                    onChange={(e) => setCurrSearch(e.target.value)}
                  />
                </div>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>العملة</th>
                        <th>الرمز</th>
                        <th>السعر مقابل 1 USD</th>
                        <th>قيمة 1 وحدة بـ {adminBaseCurr}</th>
                        <th>تعديل مخصّص</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredCurrencies.map((c) => {
                        const effectiveOverrides = useIqdMarket
                          ? { ...customOverrides, IQD: Number(iqdMarketRate) || 1500 }
                          : customOverrides;
                        const activeRate = effectiveOverrides[c.code] ?? ratesPerUsd[c.code] ?? c.defaultRatePerUsd;
                        const oneUnitInBase = convertBetweenCurrencies(
                          1,
                          c.code,
                          adminBaseCurr,
                          ratesPerUsd,
                          effectiveOverrides
                        );
                        return (
                          <tr key={c.code}>
                            <td>
                              {c.flag} <strong>{c.nameAr}</strong>
                            </td>
                            <td>
                              <code>{c.code}</code> ({c.symbol})
                            </td>
                            <td>
                              {activeRate.toLocaleString('en-US', { maximumFractionDigits: 4 })}
                              {effectiveOverrides[c.code] && (
                                <span className="badge badge-warning" style={{ marginRight: 6 }}>
                                  مخصّص
                                </span>
                              )}
                            </td>
                            <td>
                              <strong>{formatCurrencyAmount(oneUnitInBase, adminBaseCurr)}</strong>
                            </td>
                            <td>
                              <button
                                className="btn btn-outline btn-sm"
                                onClick={() => {
                                  const val = window.prompt(
                                    `أدخل سعر صرف مخصّص لـ ${c.nameAr} (${c.code}) مقابل 1 USD (اتركه فارغاً للعودة للسعر الحي):`,
                                    String(activeRate)
                                  );
                                  if (val === null) return;
                                  if (!val.trim()) {
                                    setCustomOverride(c.code, null);
                                  } else {
                                    const num = Number(val);
                                    if (num > 0) setCustomOverride(c.code, num);
                                  }
                                }}
                              >
                                تعديل السعر
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 4. OFFERS & PLANS EDITOR */}
          {tab === 'offers' && (
            <div style={{ display: 'grid', gap: 20 }}>
              <div className="card">
                <h2 style={{ fontSize: 20, fontWeight: 800, marginBottom: 12 }}>
                  إدارة أسعار الخطط مباشرة (تحديث فوري على الموقع)
                </h2>
                <div className="grid-3">
                  {plans.map((p) => (
                    <div key={p.code} className="card-alt">
                      <div style={{ fontWeight: 800, fontSize: 16 }}>{p.nameAr}</div>
                      <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--petrol)', margin: '6px 0' }}>
                        {p.baseAmountMinor === 0 ? 'مجاناً' : formatIqd(p.baseAmountMinor, p.currencyCode)}
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 10 }}>
                        المدة: {p.durationDays} يوماً • الحالة: {p.isActive ? 'نشطة ✓' : 'مخفية'}
                      </div>
                      {p.tier === 'plus' && (
                        <button className="btn btn-outline btn-sm" onClick={() => handleEditPlanPrice(p)}>
                          تعديل السعر
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <h2 style={{ fontSize: 22, fontWeight: 800 }}>العروض والخصومات الترويجية</h2>
                <button className="btn btn-primary" onClick={() => setShowWizard(!showWizard)}>
                  {showWizard ? 'إغلاق المعالج' : '+ إنشاء عرض جديد (4 خطوات)'}
                </button>
              </div>

              {showWizard && (
                <div className="card" style={{ borderColor: 'var(--petrol)', borderWidth: 2 }}>
                  <h3 style={{ fontSize: 18, fontWeight: 800, marginBottom: 12 }}>
                    معالج إنشاء عرض — الخطوة {wizStep} من 4
                  </h3>
                  {wizStep === 1 && (
                    <div className="grid-2">
                      <div className="field">
                        <label>القناة</label>
                        <select className="select" value={wiz.channel} onChange={(e) => setWiz({ ...wiz, channel: e.target.value as any })}>
                          <option value="web">الموقع الإلكتروني المستقل (الافتراضي)</option>
                          <option value="play_billing">Google Play Billing</option>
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
                        <select className="select" value={wiz.benefitType} onChange={(e) => setWiz({ ...wiz, benefitType: e.target.value as any })}>
                          <option value="percent_off">نسبة خصم (%)</option>
                          <option value="fixed_off">قيمة خصم ثابتة (د.ع)</option>
                          <option value="bonus_days">أيام هدية إضافية</option>
                        </select>
                      </div>
                      <div className="field">
                        <label>قيمة الفائدة</label>
                        <input type="number" className="input" value={wiz.benefitValue} onChange={(e) => setWiz({ ...wiz, benefitValue: Number(e.target.value) })} />
                      </div>
                      <div className="field">
                        <label>السقف الإجمالي (0 = غير محدود)</label>
                        <input type="number" className="input" value={wiz.maxTotalRedemptions} onChange={(e) => setWiz({ ...wiz, maxTotalRedemptions: Number(e.target.value) })} />
                      </div>
                      <div className="field">
                        <label>كود خصم اختياري (فارغ = تلقائي)</label>
                        <input className="input" value={wiz.promoCode} onChange={(e) => setWiz({ ...wiz, promoCode: e.target.value })} />
                      </div>
                    </div>
                  )}
                  {wizStep === 3 && (
                    <div className="grid-2">
                      <div className="field">
                        <label>الرمز البرمجي</label>
                        <input className="input" value={wiz.code} onChange={(e) => setWiz({ ...wiz, code: e.target.value })} />
                      </div>
                      <div className="field">
                        <label>اسم العرض بالعربية</label>
                        <input className="input" value={wiz.nameAr} onChange={(e) => setWiz({ ...wiz, nameAr: e.target.value })} />
                      </div>
                      <div className="field">
                        <label>بداية العرض</label>
                        <input type="datetime-local" className="input" value={wiz.startsAt} onChange={(e) => setWiz({ ...wiz, startsAt: e.target.value })} />
                      </div>
                      <div className="field">
                        <label>نهاية العرض</label>
                        <input type="datetime-local" className="input" value={wiz.endsAt} onChange={(e) => setWiz({ ...wiz, endsAt: e.target.value })} />
                      </div>
                    </div>
                  )}
                  {wizStep === 4 && (
                    <div className="alert alert-info">
                      <strong>معاينة قبل النشر:</strong> {wiz.nameAr} — السعر قبل العرض{' '}
                      <strong>{formatIqd(previewBase)}</strong> ← بعد العرض{' '}
                      <strong>{formatIqd(previewFinal)}</strong> (التوفير: {formatIqd(previewDiscount)})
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
                        <button className="btn btn-primary btn-sm" onClick={() => handleCreateOffer(true)}>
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
                      <h3 style={{ fontSize: 18, fontWeight: 800 }}>{o.nameAr}</h3>
                      <span className={`badge ${o.status === 'active' ? 'badge-petrol' : 'badge-navy'}`}>{o.status}</span>
                    </div>
                    <div style={{ fontSize: 13.5, color: 'var(--muted)', marginBottom: 12 }}>
                      {o.descriptionAr} • الخطة: <strong>{o.targetPlanCode}</strong>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {o.status !== 'active' && (
                        <button className="btn btn-primary btn-sm" onClick={() => handleOfferStatus(o, 'active')}>
                          تفعيل
                        </button>
                      )}
                      {o.status === 'active' && (
                        <button className="btn btn-danger btn-sm" onClick={() => handleOfferStatus(o, 'paused')}>
                          إيقاف
                        </button>
                      )}
                      <button className="btn btn-outline btn-sm" onClick={() => handleOfferStatus(o, 'archived')}>
                        أرشفة
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 5. FINANCE & SUPERQI + MULTI PAYMENT METHODS */}
          {tab === 'finance' && (
            <div style={{ display: 'grid', gap: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <h1 style={{ fontSize: 24, fontWeight: 800 }}>محفظة سوبركي والمطابقة المالية</h1>
                <button className="btn btn-navy btn-sm" onClick={() => handleExportCsv('finance')}>
                  تصدير CSV متوافق مع Excel
                </button>
              </div>

              <div className="card">
                <h2 style={{ fontSize: 18, fontWeight: 800, marginBottom: 12 }}>
                  وسائل التحصيل المفعّلة (سوبركي، زين كاش، FIB، ماستر...)
                </h2>
                <div style={{ display: 'grid', gap: 10, marginBottom: 16 }}>
                  {collectionMethods.map((m) => (
                    <div
                      key={m.id}
                      className="card-alt"
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 10,
                      }}
                    >
                      <div>
                        <strong>{m.labelAr}</strong>{' '}
                        <span className={`badge ${m.isEnabled ? 'badge-petrol' : 'badge-warning'}`}>
                          {m.isEnabled ? 'مفعّلة' : 'متوقفة'}
                        </span>
                        <div style={{ fontSize: 13.5, color: 'var(--muted)', marginTop: 4 }}>
                          رقم المحفظة: <strong style={{ fontFamily: 'monospace' }}>{m.accountIdentifier}</strong>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          className="btn btn-outline btn-sm"
                          onClick={async () => {
                            const nextNum = window.prompt('أدخل رقم المحفظة الجديد:', m.accountIdentifier || '');
                            if (nextNum === null || !nextNum.trim()) return;
                            await updateDoc(doc(db, 'collection_methods', m.id), {
                              accountIdentifier: nextNum.trim().slice(0, 60),
                              updatedAt: Timestamp.now(),
                            });
                            await appendOwnerAuditLog(user, 'collection_method.update_wallet', m.id, 'success', nextNum.trim());
                            setToast('تم تحديث رقم المحفظة بنجاح.');
                            await refreshAllOwnerData();
                          }}
                        >
                          تعديل الرقم
                        </button>
                        <button
                          className={`btn btn-sm ${m.isEnabled ? 'btn-danger' : 'btn-primary'}`}
                          onClick={async () => {
                            await updateDoc(doc(db, 'collection_methods', m.id), {
                              isEnabled: !m.isEnabled,
                              updatedAt: Timestamp.now(),
                            });
                            await appendOwnerAuditLog(user, 'collection_method.toggle', m.id, 'success', `-> ${!m.isEnabled}`);
                            await refreshAllOwnerData();
                          }}
                        >
                          {m.isEnabled ? 'إيقاف' : 'تفعيل'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <form onSubmit={handleAddPaymentMethod} className="card-alt" style={{ display: 'grid', gap: 10 }}>
                  <strong>+ إضافة وسيلة تحصيل إضافية (مثل زين كاش أو FIB أو فاست باي)</strong>
                  <div className="grid-3">
                    <input
                      className="input"
                      placeholder="رمز إنجليزي (مثل zaincash)"
                      value={newMethodCode}
                      onChange={(e) => setNewMethodCode(e.target.value)}
                      required
                    />
                    <input
                      className="input"
                      placeholder="الاسم (مثل محفظة زين كاش)"
                      value={newMethodLabel}
                      onChange={(e) => setNewMethodLabel(e.target.value)}
                      required
                    />
                    <input
                      className="input"
                      placeholder="رقم المحفظة / الحساب"
                      value={newMethodAccount}
                      onChange={(e) => setNewMethodAccount(e.target.value)}
                      required
                    />
                  </div>
                  <input
                    className="input"
                    placeholder="تعليمات التحويل للعميل (اختياري)"
                    value={newMethodInstr}
                    onChange={(e) => setNewMethodInstr(e.target.value)}
                  />
                  <div>
                    <button type="submit" className="btn btn-primary btn-sm">
                      إضافة وتفعيل الوسيلة
                    </button>
                  </div>
                </form>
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
                          <th>الخطة والمدة</th>
                          <th>المبلغ</th>
                          <th>مرجع التحويل</th>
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
                              <span className={`badge ${o.status === 'approved' ? 'badge-petrol' : 'badge-navy'}`}>
                                {o.status}
                              </span>
                            </td>
                            <td style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              {(o.status === 'awaiting_review' || o.status === 'pending_payment') && (
                                <>
                                  <button className="btn btn-primary btn-sm" onClick={() => handleApproveOrder(o)}>
                                    مطابقة واعتماد
                                  </button>
                                  <button className="btn btn-danger btn-sm" onClick={() => handleRejectOrder(o)}>
                                    رفض
                                  </button>
                                </>
                              )}
                              {o.status === 'approved' && (
                                <button className="btn btn-outline btn-sm" onClick={() => handleRefundOrder(o)}>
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
                <h2 style={{ fontSize: 18, fontWeight: 800, marginBottom: 12 }}>تسجيل مصروف تشغيلي</h2>
                <form onSubmit={handleAddOpex} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                  <div className="field" style={{ flex: 2, minWidth: 180, marginBottom: 0 }}>
                    <label>البيان</label>
                    <input className="input" placeholder="استضافة / نطاق / تسويق" value={opexTitle} onChange={(e) => setOpexTitle(e.target.value)} required />
                  </div>
                  <div className="field" style={{ flex: 1, minWidth: 120, marginBottom: 0 }}>
                    <label>المبلغ</label>
                    <input type="number" className="input" value={opexAmount} onChange={(e) => setOpexAmount(e.target.value)} required />
                  </div>
                  <div className="field" style={{ width: 110, marginBottom: 0 }}>
                    <label>العملة</label>
                    <select className="select" value={opexCurrency} onChange={(e) => setOpexCurrency(e.target.value as any)}>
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

          {/* 6. USERS POWER CONTROLS */}
          {tab === 'users' && (
            <div style={{ display: 'grid', gap: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <h1 style={{ fontSize: 24, fontWeight: 800 }}>إدارة المستخدمين المتقدمة</h1>
                <button className="btn btn-navy btn-sm" onClick={() => handleExportCsv('users')}>
                  تصدير قائمة المستخدمين CSV
                </button>
              </div>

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
                      <th>الحالة</th>
                      <th>البريد</th>
                      <th>الاسم</th>
                      <th>الخطة</th>
                      <th>الانتهاء</th>
                      <th>تعليق</th>
                      <th>إدارة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsers.map((u) => (
                      <tr key={u.id}>
                        <td>
                          {onlineUidSet.has(u.id) ? (
                            <span className="badge badge-live">
                              <span className="live-dot" /> لايف
                            </span>
                          ) : (
                            <span className="badge badge-navy">أوفلاين</span>
                          )}
                        </td>
                        <td>{u.email}</td>
                        <td>{u.displayName}</td>
                        <td>
                          <span className={`badge ${u.activeTier === 'plus' ? 'badge-petrol' : 'badge-navy'}`}>
                            {u.activeTier}
                          </span>
                        </td>
                        <td>{u.expiresAt?.toDate ? u.expiresAt.toDate().toLocaleDateString('ar-IQ') : '-'}</td>
                        <td>{u.cloudSuspended ? 'معلّق ⚠️' : 'نشط'}</td>
                        <td>
                          <button
                            className="btn btn-outline btn-sm"
                            onClick={() => {
                              setSelectedUser(u);
                              setOwnerNoteDraft(u.ownerNote || '');
                            }}
                          >
                            تحكم كامل
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {selectedUser && (
                <div className="card" style={{ borderColor: 'var(--petrol)', borderWidth: 2, display: 'grid', gap: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                    <h3 style={{ fontSize: 18, fontWeight: 800 }}>التحكم بالحساب: {selectedUser.email}</h3>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {selectedUser.activeTier === 'plus' && (
                        <button className="btn btn-danger btn-sm" onClick={() => handleRevokePlus(selectedUser)}>
                          إلغاء شكد بلس فوراً
                        </button>
                      )}
                      <button className="btn btn-outline btn-sm" onClick={() => handleToggleSuspend(selectedUser)}>
                        {selectedUser.cloudSuspended ? 'فك تعليق الحساب' : 'تعليق الحساب'}
                      </button>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                    <div className="field" style={{ width: 120, marginBottom: 0 }}>
                      <label>منح أيام بلس</label>
                      <input type="number" className="input" value={grantDays} onChange={(e) => setGrantDays(e.target.value)} />
                    </div>
                    <div className="field" style={{ flex: 1, minWidth: 200, marginBottom: 0 }}>
                      <label>سبب المنحة (إلزامي للتدقيق)</label>
                      <input className="input" value={grantReason} onChange={(e) => setGrantReason(e.target.value)} placeholder="هدية / تعويض / دفع مباشر" />
                    </div>
                    <button className="btn btn-primary" onClick={() => handleGrantDays(selectedUser)}>
                      تفعيل الأيام المجانية
                    </button>
                  </div>

                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                    <div className="field" style={{ flex: 1, minWidth: 220, marginBottom: 0 }}>
                      <label>ملاحظة المالك السرية (لا يراها المستخدم أبداً)</label>
                      <input
                        className="input"
                        value={ownerNoteDraft}
                        onChange={(e) => setOwnerNoteDraft(e.target.value)}
                        placeholder="مثال: عميل VIP — دفع عن طريق سوبركي"
                        maxLength={300}
                      />
                    </div>
                    <button className="btn btn-navy" onClick={() => handleSaveOwnerNote(selectedUser)}>
                      حفظ الملاحظة
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 7. GLOBAL BROADCAST, MAINTENANCE & THEMES */}
          {tab === 'broadcast' && (
            <div style={{ display: 'grid', gap: 20 }}>
              <h1 style={{ fontSize: 24, fontWeight: 800 }}>📣 الإعلانات الحية والثيمات ووضع الصيانة</h1>

              <form onSubmit={handleSaveBroadcast} className="card" style={{ display: 'grid', gap: 12 }}>
                <h2 style={{ fontSize: 18, fontWeight: 800 }}>شريط الإعلانات الحي أعلى الموقع</h2>
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 700 }}>
                  <input type="checkbox" checked={bcEnabled} onChange={(e) => setBcEnabled(e.target.checked)} style={{ width: 20, height: 20 }} />
                  تفعيل وإظهار الشريط الإعلاني لجميع الزوار الآن
                </label>
                <div className="grid-2">
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label>عنوان الإعلان</label>
                    <input className="input" value={bcTitle} onChange={(e) => setBcTitle(e.target.value)} maxLength={160} />
                  </div>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label>اللون / الطابع</label>
                    <select className="select" value={bcTone} onChange={(e) => setBcTone(e.target.value as any)}>
                      <option value="promo">ترويجي متدرّج (Promo)</option>
                      <option value="info">معلومة هادئة (Info)</option>
                      <option value="warning">تنبيه مهم (Warning)</option>
                    </select>
                  </div>
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>نص الإعلان</label>
                  <input className="input" value={bcBody} onChange={(e) => setBcBody(e.target.value)} maxLength={400} />
                </div>
                <div className="grid-2">
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label>نص الزر (اختياري)</label>
                    <input className="input" value={bcCtaLabel} onChange={(e) => setBcCtaLabel(e.target.value)} maxLength={60} />
                  </div>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label>الرابط الداخلي (مثل /plans أو /downloads)</label>
                    <input className="input" value={bcCtaHref} onChange={(e) => setBcCtaHref(e.target.value)} maxLength={120} />
                  </div>
                </div>
                <div>
                  <button type="submit" className="btn btn-primary">
                    حفظ ونشر الإعلان فوراً
                  </button>
                </div>
              </form>

              {cmsItems
                .filter((i) => i.key === 'cloud_maintenance_mode')
                .map((m) => (
                  <div key={m.key} className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                    <div>
                      <strong>وضع الصيانة السحابية:</strong> {m.valueEn === 'true' ? 'مفعّل الآن' : 'غير مفعّل (طبيعي)'}
                      <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                        عند التفعيل يبقى تطبيق الأندرويد على هواتف المستخدمين يعمل بدون إنترنت بشكل طبيعي.
                      </div>
                    </div>
                    <button className="btn btn-navy btn-sm" onClick={() => toggleMaintenance(m.valueEn)}>
                      {m.valueEn === 'true' ? 'إيقاف الصيانة' : 'تفعيل الصيانة السحابية'}
                    </button>
                  </div>
                ))}
            </div>
          )}

          {/* 8. SUPPORT, DELETION & AUDIT LOG */}
          {tab === 'ops' && (
            <div style={{ display: 'grid', gap: 20 }}>
              <h1 style={{ fontSize: 24, fontWeight: 800 }}>تذاكر الدعم وطلبات الحذف وسجل التدقيق</h1>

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
                      <th>الرسالة</th>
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
                        <td style={{ whiteSpace: 'normal', minWidth: 220 }}>{t.message}</td>
                        <td>
                          <span className={`badge ${t.status === 'resolved' ? 'badge-petrol' : 'badge-warning'}`}>
                            {t.status}
                          </span>
                        </td>
                        <td>
                          {t.status === 'open' && (
                            <button
                              className="btn btn-primary btn-sm"
                              onClick={async () => {
                                const reply = window.prompt('اكتب رد المالك على التذكرة:', 'تمت المعالجة، أهلاً بك في شكد!');
                                if (reply === null) return;
                                await updateDoc(doc(db, 'support_tickets', t.id), {
                                  status: 'resolved',
                                  adminReply: reply.trim().slice(0, 3000),
                                  updatedAt: Timestamp.now(),
                                });
                                await appendOwnerAuditLog(user, 'support.resolve', t.ticketNumber, 'success', reply.slice(0, 200));
                                setToast(`تم إغلاق التذكرة ${t.ticketNumber}.`);
                                await refreshAllOwnerData();
                              }}
                            >
                              رد وإغلاق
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
                    {auditLogs.slice(0, 35).map((l) => (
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

          {/* 9. SOLE OWNERSHIP LOCK */}
          {tab === 'security' && (
            <div style={{ display: 'grid', gap: 20 }}>
              <h1 style={{ fontSize: 24, fontWeight: 800 }}>🔒 قفل الملكية الحصرية والأمان</h1>
              <div className="card" style={{ borderColor: 'var(--petrol)', borderWidth: 2 }}>
                <h2 style={{ fontSize: 19, fontWeight: 800, marginBottom: 10 }}>
                  المالك الوحيد المعتمد في قواعد قاعدة البيانات (Firestore Rules — تقييم 5/5)
                </h2>
                <div className="alert alert-info">
                  البريد الحصري الوحيد: <strong style={{ fontFamily: 'monospace' }}>{SOLE_OWNER_EMAIL}</strong> (يشترط تحقق Google Email Verified)
                </div>
                <ul style={{ paddingRight: 20, display: 'grid', gap: 8, fontSize: 14.5 }}>
                  <li>رادار المتصلين لايف (`presence`) مخفي تماماً عن كل المستخدمين ولا يُسمح بسرده إلا لك وحدك.</li>
                  <li>تعديل أسعار الصرف، الإعلانات، الخطط، محفظة سوبركي، واعتماد الطلبات محصور بك وحدك فقط.</li>
                  <li>لا يوجد أي حساب إداري ثانٍ أو كلمة مرور مخزنة في الكود، وسجل التدقيق (`audit_logs`) غير قابل للتعديل أو الحذف.</li>
                </ul>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
