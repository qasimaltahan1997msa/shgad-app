export function formatIqd(minor: number | string, currency = 'IQD'): string {
  const num = typeof minor === 'string' ? Number(minor) : minor;
  if (!Number.isFinite(num)) return '0 د.ع';
  if (currency === 'USD') {
    return `$${(num / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `${Math.trunc(num).toLocaleString('en-US')} د.ع`;
}

export function getStoredToken(key: 'baqi_user_token' | 'baqi_admin_token'): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(key);
}

export function setStoredToken(key: 'baqi_user_token' | 'baqi_admin_token', token: string | null) {
  if (typeof window === 'undefined') return;
  if (token) window.localStorage.setItem(key, token);
  else window.localStorage.removeItem(key);
}

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit & { tokenKey?: 'baqi_user_token' | 'baqi_admin_token' } = {}
): Promise<T> {
  const { tokenKey, headers, ...rest } = options;
  const token = tokenKey ? getStoredToken(tokenKey) : null;
  const res = await fetch(path, {
    ...rest,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(headers || {}),
    },
  });
  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    const err = new Error(data.message || data.error || `HTTP ${res.status}`) as Error & {
      status?: number;
      code?: string;
    };
    err.status = res.status;
    err.code = data.error;
    throw err;
  }
  return data as T;
}
