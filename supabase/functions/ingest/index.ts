// Edge Function "ingest": receives the opt-in usage statistics of the app and
// stores them through the service-role-only functions ingest_usage and
// forget_install (supabase/migrations/20261231120000_admin_panel.sql).
//
// Deploy without JWT verification, since the app has no user session:
//   supabase functions deploy ingest --no-verify-jwt
// The caller must still send a publishable key of the project in the `apikey`
// header. No request body, IP or header is ever logged; only the error kind.
//
// No dependencies: the database is called through the Data API with fetch.

import { MAX_BODY_BYTES, parseIngest } from './validate.ts';

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
};

function keyList(envName: string): string[] {
  const raw = Deno.env.get(envName);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? Object.values(parsed).filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const PUBLISHABLE_KEYS = new Set([...keyList('SUPABASE_PUBLISHABLE_KEYS'), Deno.env.get('SUPABASE_ANON_KEY') ?? ''].filter(Boolean));
const SECRET_KEY = keyList('SUPABASE_SECRET_KEYS')[0] ?? null;
const LEGACY_SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? null;

function reply(status: number, error?: string): Response {
  return error
    ? new Response(JSON.stringify({ error }), { status, headers: { 'Content-Type': 'application/json' } })
    : new Response(null, { status });
}

async function rpc(name: string, args: Record<string, unknown>): Promise<void> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (SECRET_KEY) {
    // New secret keys go only in `apikey` (they are not JWTs).
    headers.apikey = SECRET_KEY;
  } else if (LEGACY_SERVICE_KEY) {
    headers.apikey = LEGACY_SERVICE_KEY;
    headers.Authorization = `Bearer ${LEGACY_SERVICE_KEY}`;
  } else {
    throw new Error('missing secret key');
  }
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`rpc ${name} ${res.status}`);
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply(405, 'method');

  const apikey = req.headers.get('apikey') ?? '';
  if (!PUBLISHABLE_KEYS.has(apikey)) return reply(401, 'apikey');

  const length = Number(req.headers.get('content-length') ?? '0');
  if (length > MAX_BODY_BYTES) return reply(413, 'size');

  let body: unknown;
  try {
    const text = await req.text();
    if (text.length > MAX_BODY_BYTES) return reply(413, 'size');
    body = JSON.parse(text);
  } catch {
    return reply(400, 'json');
  }

  const parsed = parseIngest(body, new Date());
  if (!parsed.ok) return reply(400, parsed.error);

  try {
    const r = parsed.value;
    if (r.kind === 'forget') {
      await rpc('forget_install', { p_install_id: r.installId });
    } else {
      await rpc('ingest_usage', { p_install_id: r.installId, p_app: r.app, p_events: r.events });
    }
    return reply(204);
  } catch (e) {
    // Only the kind of failure: never the body, the install id or the key.
    console.error('[ingest] store failed', e instanceof Error ? e.message : 'unknown');
    return reply(500, 'store');
  }
});
