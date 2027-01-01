// Supabase client for the admin panel only (admin plan phase 4).
//
// Created lazily the first time the "Amministrazione" screen opens, so ordinary
// users never start an auth client, timers or requests. The session lives in
// the encrypted SQLite database (key in the secure keystore), never in plain
// storage, and is dropped after ADMIN_SESSION_MAX_MS.
import { createClient, type SupabaseClient, type SupportedStorage } from '@supabase/supabase-js';
import { getDatabase } from '../db/database';
import { remoteFlagsConfig } from '../flags';
import { isSessionTooOld, nextAdminStep, staleTotp, verifiedTotp, type AdminStep, type FactorInfo } from './adminFlow';
import {
  parseAdminStats,
  parseFlagHistory,
  parseFlags,
  type AdminStats,
  type FlagChange,
  type FlagRow,
} from './panelData';

const SIGNED_IN_AT_KEY = 'foodlance-admin-signed-in-at';

const encryptedStorage: SupportedStorage = {
  async getItem(key) {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM auth_storage WHERE key = ?', key);
    return row?.value ?? null;
  },
  async setItem(key, value) {
    const db = await getDatabase();
    await db.runAsync('INSERT OR REPLACE INTO auth_storage (key, value) VALUES (?, ?)', key, value);
  },
  async removeItem(key) {
    const db = await getDatabase();
    await db.runAsync('DELETE FROM auth_storage WHERE key = ?', key);
  },
};

let client: SupabaseClient | null = null;

/** True when this build has a backend (URL and publishable key). */
export function adminAvailable(): boolean {
  return remoteFlagsConfig() !== null;
}

function adminClient(): SupabaseClient {
  if (client) return client;
  const config = remoteFlagsConfig();
  if (!config) throw new Error('backend not configured');
  client = createClient(config.url, config.publishableKey, {
    auth: {
      storage: encryptedStorage,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  });
  return client;
}

/** Refresh the token only while the admin screen is open. */
export function setAdminAutoRefresh(on: boolean): void {
  if (!client) return;
  void (on ? client.auth.startAutoRefresh() : client.auth.stopAutoRefresh());
}

/** Fast local check for the Settings row label: no network, no client. */
export async function hasStoredAdminSession(): Promise<boolean> {
  try {
    const raw = await encryptedStorage.getItem(SIGNED_IN_AT_KEY);
    return !isSessionTooOld(raw === null ? null : Number(raw), Date.now());
  } catch {
    return false;
  }
}

async function factors(c: SupabaseClient): Promise<FactorInfo[]> {
  const { data, error } = await c.auth.mfa.listFactors();
  if (error) throw error;
  return (data?.all ?? data?.totp ?? []).map((f) => ({ id: f.id, factorType: f.factor_type, status: f.status }));
}

/** Where the admin screen starts: drops a session older than the limit first. */
export async function currentAdminStep(): Promise<AdminStep> {
  const c = adminClient();
  const raw = await encryptedStorage.getItem(SIGNED_IN_AT_KEY);
  const { data } = await c.auth.getSession();
  if (!data.session) return 'signedOut';
  if (isSessionTooOld(raw === null ? null : Number(raw), Date.now())) {
    await signOutAdmin();
    return 'signedOut';
  }
  const aal = await c.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal.error) throw aal.error;
  return nextAdminStep(true, aal.data?.currentLevel ?? null, await factors(c));
}

export type SignInResult = { ok: true; step: AdminStep } | { ok: false; reason: 'credentials' | 'network' };

export async function signInAdmin(email: string, password: string): Promise<SignInResult> {
  const c = adminClient();
  try {
    const { error } = await c.auth.signInWithPassword({ email: email.trim(), password });
    // One neutral message for any refusal: it never tells whether the account exists.
    if (error) return { ok: false, reason: error.status && error.status < 500 ? 'credentials' : 'network' };
    await encryptedStorage.setItem(SIGNED_IN_AT_KEY, String(Date.now()));
    return { ok: true, step: await currentAdminStep() };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

export interface TotpEnrolment {
  factorId: string;
  /** Base32 secret for manual entry. Shown on screen only, never logged. */
  secret: string;
  /** otpauth:// link that opens an authenticator app on this phone. */
  uri: string;
}

export async function startTotpEnrolment(): Promise<TotpEnrolment> {
  const c = adminClient();
  for (const f of staleTotp(await factors(c))) {
    await c.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await c.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Foodlance', issuer: 'Foodlance' });
  if (error || !data) throw error ?? new Error('enroll failed');
  return { factorId: data.id, secret: data.totp.secret, uri: data.totp.uri };
}

/** Verifies a 6-digit code: completes an enrolment or raises the session to aal2. */
export async function verifyTotp(code: string, factorId?: string): Promise<boolean> {
  const c = adminClient();
  const id = factorId ?? verifiedTotp(await factors(c))?.id;
  if (!id) return false;
  const { error } = await c.auth.mfa.challengeAndVerify({ factorId: id, code });
  return !error;
}

/** Asked to the server (aal2 and listed in private.admins); false on any doubt. */
export async function isAdmin(): Promise<boolean> {
  const { data, error } = await adminClient().rpc('am_i_admin');
  return !error && data === true;
}

/** "Esci": ends the session on the server when reachable, and always on the phone. */
export async function signOutAdmin(): Promise<void> {
  const c = adminClient();
  const { error } = await c.auth.signOut();
  if (error) await c.auth.signOut({ scope: 'local' });
  await encryptedStorage.removeItem(SIGNED_IN_AT_KEY);
}

/** After "Cancella i miei dati": the database is gone, forget the in-memory client too. */
export function resetAdminClient(): void {
  if (client) void client.auth.stopAutoRefresh();
  client = null;
}

// ---------------------------------------------------------------------------
// Panel data (phase 5). Every call is also checked by the server: without aal2
// and a row in private.admins it fails, whatever this code does.
// ---------------------------------------------------------------------------

/** Id of the signed-in admin, only to tell "tu" from "un altro admin" in the history. */
export async function currentUserId(): Promise<string | null> {
  const { data } = await adminClient().auth.getSession();
  return data.session?.user.id ?? null;
}

export async function fetchAdminStats(days: number): Promise<AdminStats> {
  const { data, error } = await adminClient().rpc('admin_stats', { p_days: days });
  if (error) throw error;
  return parseAdminStats(data);
}

export async function fetchFlagRows(): Promise<FlagRow[]> {
  const { data, error } = await adminClient()
    .from('feature_flags')
    .select('key, enabled, description, updated_at, updated_by')
    .order('key');
  if (error) throw error;
  return parseFlags(data);
}

export async function fetchFlagHistory(limit = 20): Promise<FlagChange[]> {
  const { data, error } = await adminClient().rpc('admin_flag_history', { p_limit: limit });
  if (error) throw error;
  return parseFlagHistory(data);
}

/** Switches a flag; true only when the server confirms the new value. */
export async function setFlagEnabled(key: string, enabled: boolean): Promise<boolean> {
  const { data, error } = await adminClient()
    .from('feature_flags')
    .update({ enabled })
    .eq('key', key)
    .select('key, enabled');
  if (error) return false;
  const rows = parseFlags(data);
  return rows.length === 1 && rows[0]?.enabled === enabled;
}
