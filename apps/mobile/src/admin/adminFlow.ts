// Admin sign-in steps (admin plan phase 4). Pure module, tested with Node.
//
// Password sign-in gives aal1; the panel needs aal2 (TOTP verified in this
// session), which the server checks too (private.is_admin). Being admin is
// decided only by the server, never by this code.

export type AdminStep = 'signedOut' | 'enroll' | 'verify' | 'ready';

export interface FactorInfo {
  id: string;
  factorType: string;
  status: string;
}

/** What the admin screen must ask next, from the session and its MFA state. */
export function nextAdminStep(hasSession: boolean, currentLevel: string | null, factors: FactorInfo[]): AdminStep {
  if (!hasSession) return 'signedOut';
  if (currentLevel === 'aal2') return 'ready';
  return verifiedTotp(factors) ? 'verify' : 'enroll';
}

export function verifiedTotp(factors: FactorInfo[]): FactorInfo | null {
  return factors.find((f) => f.factorType === 'totp' && f.status === 'verified') ?? null;
}

/** Half-done enrolments to remove before a new one (a new factor with the same name fails). */
export function staleTotp(factors: FactorInfo[]): FactorInfo[] {
  return factors.filter((f) => f.factorType === 'totp' && f.status !== 'verified');
}

/**
 * Longest an admin session is kept on the phone after signing in, refreshes
 * included. Product choice, not a Supabase setting: after this, sign in again.
 */
export const ADMIN_SESSION_MAX_MS = 12 * 60 * 60 * 1000;

export function isSessionTooOld(signedInAt: number | null, now: number): boolean {
  return signedInAt === null || !Number.isFinite(signedInAt) || now - signedInAt > ADMIN_SESSION_MAX_MS || signedInAt > now;
}

/** Six digits, spaces ignored (codes are often shown as "123 456"). */
export function normalizeTotpCode(raw: string): string | null {
  const code = raw.replace(/\s+/g, '');
  return /^\d{6}$/.test(code) ? code : null;
}

/** Secret in groups of four, easier to type into an authenticator app. */
export function groupSecret(secret: string): string {
  return secret.replace(/(.{4})/g, '$1 ').trim();
}
