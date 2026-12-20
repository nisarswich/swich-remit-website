/* Swich Remit — website waitlist API (Vercel serverless function)
 *
 *   GET  /api/waitlist  -> { count }                 live registration count
 *   POST /api/waitlist  -> { ok, count, position }   adds a sign-up to the `waitlist` table
 *
 * Writes to the same Supabase `waitlist` table as the waitlist app, with source = 'web'
 * and email_verified = false (email verification will be added later).
 * Env vars (Vercel > Project > Settings > Environment Variables):
 *   SUPABASE_URL         https://jndknpngwnfjixwsjmjy.supabase.co
 *   SUPABASE_SECRET_KEY  the project's secret key, sb_secret_… (server only, never in the browser)
 *                        (a legacy service_role key in SUPABASE_SERVICE_ROLE_KEY also works)
 */
const W = require('../assets/waitlist-config.js');

const URL_ = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const TABLE = 'waitlist';

// Best-effort limit per IP (per server instance): 5 sign-ups per 10 minutes
const hits = new Map();
function limited(ip) {
  const now = Date.now(), win = 10 * 60 * 1000;
  const list = (hits.get(ip) || []).filter(t => now - t < win);
  list.push(now); hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > 5;
}

// New Supabase secret keys (sb_secret_…) go in the `apikey` header only.
// Legacy service_role keys (JWTs) also need `Authorization: Bearer`.
const AUTH = KEY.startsWith('sb_') ? {} : { Authorization: `Bearer ${KEY}` };
function sb(path, opts = {}) {
  return fetch(`${URL_}/rest/v1/${path}`, {
    ...opts,
    headers: { apikey: KEY, ...AUTH, 'Content-Type': 'application/json', ...(opts.headers || {}) }
  });
}
async function countRows(filter = '') {
  const r = await sb(`${TABLE}?select=id${filter}`, { method: 'HEAD', headers: { Prefer: 'count=exact', Range: '0-0' } });
  if (!r.ok && r.status !== 206) throw new Error('count failed: ' + r.status);
  const total = Number(String(r.headers.get('content-range') || '').split('/')[1]);
  return Number.isFinite(total) ? total : 0;
}
function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}
async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch (_) { return null; } }
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > 20000) return null; chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch (_) { return null; }
}

module.exports = async function handler(req, res) {
  if (!URL_ || !KEY) return send(res, 503, { error: 'The waitlist is not connected yet. Please try again later.' });

  if (req.method === 'GET') {
    try { return send(res, 200, { count: W.BASE_COUNT + await countRows() }); }
    catch (e) { console.error(e); return send(res, 502, { error: 'Could not load the count.' }); }
  }
  if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return send(res, 405, { error: 'Method not allowed' }); }

  const body = await readBody(req);
  if (!body) return send(res, 400, { error: 'Invalid request.' });

  // Honeypot: real people never fill this hidden field
  if (body.website) return send(res, 200, { ok: true, count: null, position: null });

  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || (req.socket && req.socket.remoteAddress) || 'unknown';
  if (limited(ip)) return send(res, 429, { error: 'Too many attempts. Please wait a few minutes and try again.' });

  const { missing, row } = W.check(body);
  if (missing.length) return send(res, 422, { error: 'Please complete all required fields.', missing });

  try {
    // Already on the list (from the website or the app)?
    const dup = await sb(`${TABLE}?select=id&email=eq.${encodeURIComponent(row.email)}&limit=1`);
    if (dup.ok && (await dup.json()).length) {
      return send(res, 409, { error: 'This email is already on the waitlist.', already: true, count: W.BASE_COUNT + await countRows() });
    }
    const ins = await sb(TABLE, {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ ...row, source: 'web', email_verified: false })
    });
    if (!ins.ok) {
      const err = await ins.json().catch(() => ({}));
      if (err.code === '23505') return send(res, 409, { error: 'This email is already on the waitlist.', already: true });
      console.error('insert failed', ins.status, err);
      return send(res, 502, { error: 'We could not save your details. Please try again.' });
    }
    const [saved] = await ins.json();
    const [total, ahead] = await Promise.all([countRows(), countRows(`&id=lte.${saved.id}`)]);
    return send(res, 201, { ok: true, count: W.BASE_COUNT + total, position: W.BASE_COUNT + ahead });
  } catch (e) {
    console.error(e);
    return send(res, 502, { error: 'We could not save your details. Please try again.' });
  }
};
