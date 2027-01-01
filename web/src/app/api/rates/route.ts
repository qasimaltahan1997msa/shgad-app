import { NextResponse } from 'next/server';
import { getDefaultRatesPerUsd, WORLD_CURRENCIES } from '@/lib/currencies';

interface CachedRates {
  fetchedAt: number;
  provider: string;
  updatedAtUtc: string;
  rates: Record<string, number>;
  live: boolean;
}

let cache: CachedRates | null = null;
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const forceRefresh = searchParams.get('refresh') === '1';

  if (cache && !forceRefresh && Date.now() - cache.fetchedAt < CACHE_TTL_MS) {
    return NextResponse.json(cache, {
      headers: { 'Cache-Control': 'public, max-age=300' },
    });
  }

  const supportedCodes = new Set(WORLD_CURRENCIES.map((c) => c.code));
  const fallback = getDefaultRatesPerUsd();

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetch('https://open.er-api.com/v6/latest/USD', {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    clearTimeout(timer);

    if (res.ok) {
      const json = (await res.json()) as {
        result?: string;
        time_last_update_utc?: string;
        rates?: Record<string, number>;
      };
      if (json.result === 'success' && json.rates) {
        const filtered: Record<string, number> = { ...fallback };
        for (const code of supportedCodes) {
          const val = json.rates[code];
          if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
            filtered[code] = val;
          }
        }
        cache = {
          fetchedAt: Date.now(),
          provider: 'ExchangeRate-API (open.er-api.com — أسعار الصرف العالمية المعتمدة)',
          updatedAtUtc: json.time_last_update_utc || new Date().toISOString(),
          rates: filtered,
          live: true,
        };
        return NextResponse.json(cache);
      }
    }
  } catch {
    // Fallback gracefully to documented reference snapshot if external network is slow/blocked
  }

  const fallbackPayload: CachedRates = {
    fetchedAt: Date.now(),
    provider: 'الأسعار المرجعية الافتراضية (وضع الاحتياط المحلي)',
    updatedAtUtc: new Date().toISOString(),
    rates: fallback,
    live: false,
  };
  return NextResponse.json(fallbackPayload);
}
