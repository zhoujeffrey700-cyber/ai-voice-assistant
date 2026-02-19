/* eslint-disable @typescript-eslint/no-explicit-any */
// Server-side token store so background processes (SMS) can use Google OAuth
// Persisted across hot reloads via globalThis
// Supports automatic token refresh using the refresh token

const g = globalThis as typeof globalThis & {
  __tokenStore?: {
    accessToken: string | null;
    refreshToken: string | null;
    expiresAt: number | null; // epoch seconds
  };
};

if (!g.__tokenStore) {
  g.__tokenStore = { accessToken: null, refreshToken: null, expiresAt: null };
}

export function storeTokens(accessToken: string, refreshToken?: string, expiresAt?: number) {
  g.__tokenStore!.accessToken = accessToken;
  if (refreshToken) g.__tokenStore!.refreshToken = refreshToken;
  if (expiresAt) g.__tokenStore!.expiresAt = expiresAt;
}

/**
 * Get a valid Google access token, refreshing if needed.
 * Returns null if no tokens are stored at all.
 */
export async function getValidAccessToken(): Promise<string | null> {
  const store = g.__tokenStore!;

  // No tokens at all
  if (!store.accessToken && !store.refreshToken) {
    return null;
  }

  // Check if the token is still valid (with 5 min buffer)
  const now = Math.floor(Date.now() / 1000);
  if (store.accessToken && store.expiresAt && store.expiresAt > now + 300) {
    return store.accessToken;
  }

  // Token expired or about to expire — try to refresh
  if (store.refreshToken) {
    try {
      const refreshed = await refreshAccessToken(store.refreshToken);
      if (refreshed) {
        store.accessToken = refreshed.accessToken;
        store.expiresAt = refreshed.expiresAt;
        console.log("[TokenStore] Refreshed access token successfully");
        return store.accessToken;
      }
    } catch (err) {
      console.error("[TokenStore] Failed to refresh token:", err);
    }
  }

  // Return whatever we have (might be expired but worth trying)
  return store.accessToken;
}

async function refreshAccessToken(refreshToken: string): Promise<{ accessToken: string; expiresAt: number } | null> {
  const clientId = process.env.AUTH_GOOGLE_ID;
  const clientSecret = process.env.AUTH_GOOGLE_SECRET;

  if (!clientId || !clientSecret) {
    console.error("[TokenStore] Missing Google OAuth credentials for refresh");
    return null;
  }

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    console.error("[TokenStore] Token refresh failed:", res.status, text);
    return null;
  }

  const data = await res.json();
  return {
    accessToken: data.access_token,
    expiresAt: Math.floor(Date.now() / 1000) + (data.expires_in || 3600),
  };
}

// Keep the old export for backwards compat but mark deprecated
export function getStoredAccessToken(): string | null {
  return g.__tokenStore!.accessToken;
}

export function getStoredRefreshToken(): string | null {
  return g.__tokenStore!.refreshToken;
}
