import { getTokenPayload } from "pocketbase";

export const AUTH_REFRESH_INTERVAL_MS = 12 * 60 * 60 * 1000;
export const AUTH_EXPIRY_MARGIN_MS = 24 * 60 * 60 * 1000;
export const AUTH_CHECK_INTERVAL_MS = 15 * 60 * 1000;

export function getTokenExpiryMs(token: string | null): number | null {
  if (!token) return null;
  const exp = getTokenPayload(token).exp;
  return typeof exp === "number" && Number.isFinite(exp) ? exp * 1000 : null;
}

export interface AuthRefreshInput {
  token: string | null;
  authVerified: boolean;
  refreshedAt: number | null;
  now: number;
}

export function shouldRefreshAuth({
  token,
  authVerified,
  refreshedAt,
  now,
}: AuthRefreshInput): boolean {
  if (!authVerified) return true;
  if (!token) return false;

  const expiresAt = getTokenExpiryMs(token);
  if (expiresAt === null) return true;
  if (expiresAt - now <= AUTH_EXPIRY_MARGIN_MS) return true;

  return refreshedAt !== null && now - refreshedAt >= AUTH_REFRESH_INTERVAL_MS;
}
