'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, onSnapshot, serverTimestamp, setDoc, Timestamp } from 'firebase/firestore';
import {
  auth,
  db,
  ensureUserProfileDocs,
  getStandaloneBrowserUrl,
  handleFirestoreError,
  isSoleOwnerUser,
  OperationType,
  signInWithGooglePopup,
  signOutFromFirebase,
} from '@/lib/firebase';
import { getDefaultRatesPerUsd } from '@/lib/currencies';
import { SHGAD_THEMES, THEME_STORAGE_KEY, type ShgadThemeId } from '@/lib/themes';

export interface UserProfileDoc {
  uid: string;
  displayName: string;
  photoURL: string;
  role: 'user' | 'owner';
  activeTier: 'free' | 'plus';
  expiresAt?: Timestamp | null;
  cloudSuspended: boolean;
}

export interface BroadcastDoc {
  enabled: boolean;
  titleAr: string;
  bodyAr: string;
  ctaLabelAr: string;
  ctaHref: string;
  tone: 'info' | 'promo' | 'warning';
}

interface FirebaseContextValue {
  user: User | null;
  profile: UserProfileDoc | null;
  loading: boolean;
  isOwner: boolean;
  authError: string | null;
  showPopupFallback: boolean;
  theme: ShgadThemeId;
  setTheme: (next: ShgadThemeId) => void;
  broadcast: BroadcastDoc | null;
  baseCurrency: string;
  setBaseCurrency: (code: string) => void;
  ratesPerUsd: Record<string, number>;
  customOverrides: Record<string, number>;
  setCustomOverride: (code: string, ratePerUsd: number | null) => void;
  ratesProvider: string;
  ratesUpdatedAt: string;
  ratesLive: boolean;
  refreshLiveRates: (force?: boolean) => Promise<void>;
  signInWithGoogle: () => Promise<User | null>;
  signOutUser: () => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue>({
  user: null,
  profile: null,
  loading: true,
  isOwner: false,
  authError: null,
  showPopupFallback: false,
  theme: 'petrol',
  setTheme: () => {},
  broadcast: null,
  baseCurrency: 'IQD',
  setBaseCurrency: () => {},
  ratesPerUsd: getDefaultRatesPerUsd(),
  customOverrides: { IQD: 1500 },
  setCustomOverride: () => {},
  ratesProvider: 'ExchangeRate-API',
  ratesUpdatedAt: '',
  ratesLive: false,
  refreshLiveRates: async () => {},
  signInWithGoogle: async () => null,
  signOutUser: async () => {},
});

export function FirebaseProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '/';
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfileDoc | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showPopupFallback, setShowPopupFallback] = useState(false);

  const [theme, setThemeState] = useState<ShgadThemeId>('petrol');
  const [broadcast, setBroadcast] = useState<BroadcastDoc | null>(null);

  const [baseCurrency, setBaseCurrencyState] = useState<string>('IQD');
  const [ratesPerUsd, setRatesPerUsd] = useState<Record<string, number>>(getDefaultRatesPerUsd);
  const [customOverrides, setCustomOverrides] = useState<Record<string, number>>({ IQD: 1500 });
  const [ratesProvider, setRatesProvider] = useState<string>('جاري جلب أسعار الصرف المعتمدة...');
  const [ratesUpdatedAt, setRatesUpdatedAt] = useState<string>('');
  const [ratesLive, setRatesLive] = useState<boolean>(false);

  // Restore persisted theme & local currency preferences
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY) as ShgadThemeId | null;
    if (savedTheme && SHGAD_THEMES.some((t) => t.id === savedTheme)) {
      setThemeState(savedTheme);
      document.documentElement.setAttribute('data-theme', savedTheme);
    } else {
      document.documentElement.setAttribute('data-theme', 'petrol');
    }
    const savedBase = window.localStorage.getItem('shgad_base_currency');
    if (savedBase) setBaseCurrencyState(savedBase);
    const savedOverrides = window.localStorage.getItem('shgad_rate_overrides');
    if (savedOverrides) {
      try {
        const parsed = JSON.parse(savedOverrides);
        if (parsed && typeof parsed === 'object') setCustomOverrides(parsed);
      } catch {}
    }
  }, []);

  function setTheme(next: ShgadThemeId) {
    setThemeState(next);
    if (typeof window !== 'undefined') {
      document.documentElement.setAttribute('data-theme', next);
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    }
  }

  function setBaseCurrency(code: string) {
    setBaseCurrencyState(code);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('shgad_base_currency', code);
    }
  }

  function setCustomOverride(code: string, ratePerUsd: number | null) {
    setCustomOverrides((prev) => {
      const next = { ...prev };
      if (ratePerUsd === null || !Number.isFinite(ratePerUsd) || ratePerUsd <= 0) {
        delete next[code];
      } else {
        next[code] = ratePerUsd;
      }
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('shgad_rate_overrides', JSON.stringify(next));
      }
      return next;
    });
  }

  async function refreshLiveRates(force = false) {
    try {
      const res = await fetch(force ? '/api/rates?refresh=1' : '/api/rates');
      if (!res.ok) return;
      const data = await res.json();
      if (data?.rates) {
        setRatesPerUsd(data.rates);
        setRatesProvider(data.provider || 'ExchangeRate-API');
        setRatesUpdatedAt(data.updatedAtUtc || '');
        setRatesLive(Boolean(data.live));
      }
    } catch {}
  }

  useEffect(() => {
    refreshLiveRates(false);
  }, []);

  // Auth + Profile + Broadcast + Owner Exchange Rates listener
  useEffect(() => {
    if (typeof window !== 'undefined' && window.self !== window.top) {
      setShowPopupFallback(true);
    }

    let unsubProfile: (() => void) | null = null;
    let unsubBroadcast: (() => void) | null = null;
    let unsubGlobalRates: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (nextUser) => {
      unsubProfile?.();
      unsubBroadcast?.();
      unsubGlobalRates?.();
      unsubProfile = null;
      unsubBroadcast = null;
      unsubGlobalRates = null;
      setUser(nextUser);

      if (!nextUser) {
        setProfile(null);
        setBroadcast(null);
        setLoading(false);
        return;
      }

      try {
        await ensureUserProfileDocs(nextUser);
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        if (msg.includes('the client is offline')) {
          console.error('Firestore appears offline. Verify firebase-applet-config.json.');
        }
      }

      unsubProfile = onSnapshot(
        doc(db, 'users', nextUser.uid),
        (snap) => {
          if (snap.exists()) {
            setProfile(snap.data() as UserProfileDoc);
          }
          setLoading(false);
        },
        (err) => {
          setLoading(false);
          handleFirestoreError(err, OperationType.GET, `users/${nextUser.uid}`);
        }
      );

      unsubBroadcast = onSnapshot(
        doc(db, 'broadcasts', 'active'),
        (snap) => {
          if (snap.exists()) {
            setBroadcast(snap.data() as BroadcastDoc);
          } else {
            setBroadcast(null);
          }
        },
        () => {}
      );

      unsubGlobalRates = onSnapshot(
        doc(db, 'exchange_rates', 'global'),
        (snap) => {
          if (!snap.exists()) return;
          const d = snap.data();
          try {
            if (d.ratesJson) {
              const parsed = JSON.parse(d.ratesJson);
              if (parsed && typeof parsed === 'object') setRatesPerUsd((p) => ({ ...p, ...parsed }));
            }
            if (d.useMarketIqdOverride && Number(d.iraqiMarketUsdToIqd) > 0) {
              setCustomOverrides((prev) => ({ ...prev, IQD: Number(d.iraqiMarketUsdToIqd) }));
            }
          } catch {}
        },
        () => {}
      );
    });

    return () => {
      unsubProfile?.();
      unsubBroadcast?.();
      unsubGlobalRates?.();
      unsubAuth();
    };
  }, []);

  // Real-time Online Presence Heartbeat (allows sole owner to see who is live right now!)
  useEffect(() => {
    if (!user || !user.email || !user.emailVerified) return;

    const deviceType =
      typeof window !== 'undefined' && window.innerWidth < 768 ? 'mobile' : 'desktop';

    const sendHeartbeat = (online: boolean) => {
      setDoc(doc(db, 'presence', user.uid), {
        uid: user.uid,
        email: user.email!.slice(0, 320),
        displayName: (user.displayName || user.email!.split('@')[0] || 'مستخدم').slice(0, 120),
        currentPath: (pathname.startsWith('/') ? pathname : '/').slice(0, 120),
        deviceType,
        isOnline: online,
        lastSeenAt: serverTimestamp(),
      }).catch(() => {});
    };

    sendHeartbeat(true);
    const interval = setInterval(() => sendHeartbeat(true), 35_000);
    const onHide = () => sendHeartbeat(false);
    window.addEventListener('pagehide', onHide);

    return () => {
      clearInterval(interval);
      window.removeEventListener('pagehide', onHide);
    };
  }, [user, pathname]);

  async function signInWithGoogle(): Promise<User | null> {
    setAuthError(null);
    try {
      return await signInWithGooglePopup();
    } catch (e: unknown) {
      const code = (e as { code?: string })?.code || '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/unauthorized-domain'
      ) {
        setShowPopupFallback(true);
      }
      setAuthError(
        code === 'auth/unauthorized-domain'
          ? 'النطاق قيد التفعيل لدى Google Auth (ينشط خلال دقيقة واحدة، جرّب إعادة تحميل الصفحة).'
          : 'تعذّر فتح نافذة تسجيل الدخول بـ Google. تأكد من السماح بالنوافذ المنبثقة أو افتح الموقع في المتصفح مباشرة.'
      );
      return null;
    }
  }

  async function signOutUser(): Promise<void> {
    if (user && user.email && user.emailVerified) {
      await setDoc(doc(db, 'presence', user.uid), {
        uid: user.uid,
        email: user.email.slice(0, 320),
        displayName: (user.displayName || user.email.split('@')[0] || 'مستخدم').slice(0, 120),
        currentPath: (pathname.startsWith('/') ? pathname : '/').slice(0, 120),
        deviceType: typeof window !== 'undefined' && window.innerWidth < 768 ? 'mobile' : 'desktop',
        isOnline: false,
        lastSeenAt: serverTimestamp(),
      }).catch(() => {});
    }
    setAuthError(null);
    await signOutFromFirebase();
  }

  return (
    <FirebaseContext.Provider
      value={{
        user,
        profile,
        loading,
        isOwner: isSoleOwnerUser(user),
        authError,
        showPopupFallback,
        theme,
        setTheme,
        broadcast,
        baseCurrency,
        setBaseCurrency,
        ratesPerUsd,
        customOverrides,
        setCustomOverride,
        ratesProvider,
        ratesUpdatedAt,
        ratesLive,
        refreshLiveRates,
        signInWithGoogle,
        signOutUser,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFirebaseAuth() {
  return useContext(FirebaseContext);
}

export function GoogleSignInCard({
  title,
  subtitle,
  buttonLabel = 'تسجيل الدخول بحساب Google',
}: {
  title: string;
  subtitle: string;
  buttonLabel?: string;
}) {
  const { signInWithGoogle, authError, showPopupFallback } = useFirebaseAuth();
  const [busy, setBusy] = useState(false);

  return (
    <div className="card" style={{ maxWidth: 480 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
        <img src="/images/baqi-logo.svg" alt="شكد" width={42} height={42} />
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 800 }}>{title}</h2>
          <div style={{ fontSize: 13.5, color: 'var(--muted)' }}>{subtitle}</div>
        </div>
      </div>

      {authError && <div className="alert alert-error">{authError}</div>}

      <button
        type="button"
        className="btn btn-primary"
        style={{ width: '100%' }}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await signInWithGoogle();
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? 'جارٍ فتح نافذة Google...' : buttonLabel}
      </button>

      {showPopupFallback && (
        <div style={{ marginTop: 12, textAlign: 'center', fontSize: 13.5 }}>
          <a
            href={getStandaloneBrowserUrl()}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'var(--petrol)', fontWeight: 800 }}
          >
            افتح في المتصفح مباشرة لتسجيل الدخول (Open in Browser to Sign In) ↗
          </a>
        </div>
      )}
    </div>
  );
}
