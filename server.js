import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { pool } from './db.js';
import { sha256, randomToken, signState, safeEqual } from './security.js';

const required = ['DATABASE_URL','WEB_ORIGIN','API_BASE_URL','DISCORD_CLIENT_ID','DISCORD_CLIENT_SECRET','DISCORD_REDIRECT_URI','DISCORD_BOT_TOKEN','SESSION_SECRET','METRICS_INGEST_TOKEN'];
for (const key of required) if (!process.env[key]) throw new Error(`Missing environment variable: ${key}`);
if (process.env.SESSION_SECRET.length < 32) throw new Error('SESSION_SECRET must contain at least 32 characters.');

const app = express();
app.set('trust proxy', 1);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: process.env.WEB_ORIGIN, credentials: true, methods: ['GET','POST','OPTIONS'], allowedHeaders: ['Content-Type','X-Metrics-Token'] }));
app.use(express.json({ limit: '20kb' }));
app.use(cookieParser());
app.use(rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false }));

const configuredSameSite = String(process.env.COOKIE_SAME_SITE || 'lax').toLowerCase();
if (!['lax','strict','none'].includes(configuredSameSite)) throw new Error('COOKIE_SAME_SITE must be lax, strict, or none.');
const cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === 'production' || configuredSameSite === 'none', sameSite: configuredSameSite, path: '/' };
const sessionCookie = 'ddzppk_session';
const stateCookie = 'ddzppk_oauth_state';
const guildId = process.env.DISCORD_GUILD_ID || '772788544917209099';
const roleId = process.env.REQUIRED_MODERATOR_ROLE_ID || '1241810052386394233';

async function discordFetch(path, options = {}) {
  const response = await fetch(`https://discord.com/api/v10${path}`, {
    ...options, headers: { Authorization: `Bot ${process.env.DISCORD_BOT_TOKEN}`, ...(options.headers || {}) }
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Discord API returned ${response.status}`);
  return response.json();
}
async function loadSession(req) {
  const raw = req.cookies[sessionCookie];
  if (!raw) return null;
  const result = await pool.query(
    `SELECT id, discord_user_id, discord_username, created_at, expires_at, note_saved_at FROM moderator_sessions WHERE session_token_hash=$1 AND expires_at>NOW() AND revoked_at IS NULL`,
    [sha256(raw)]
  );
  if (!result.rowCount) return null;
  const s = result.rows[0];
  // Re-check role on authenticated requests so removed moderators lose access.
  const member = await discordFetch(`/guilds/${guildId}/members/${s.discord_user_id}`);
  if (!member || !member.roles?.includes(roleId)) {
    await pool.query('UPDATE moderator_sessions SET revoked_at=NOW() WHERE id=$1', [s.id]);
    return null;
  }
  return s;
}
function requireSameOrigin(req, res, next) {
  const origin = req.get('origin');
  if (origin !== process.env.WEB_ORIGIN) return res.status(403).json({ error: 'origin_not_allowed' });
  next();
}
app.get('/health', async (_req,res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true, service: 'DDZPPK TEAM moderator API' });
  } catch {
    res.status(503).json({ ok:false, error:'database_unavailable' });
  }
});

app.get('/auth/discord', (_req,res) => {
  const state = randomToken();
  res.cookie(stateCookie, `${state}.${signState(state)}`, { ...cookieOptions, maxAge: 10*60*1000 });
  const params = new URLSearchParams({
    client_id: process.env.DISCORD_CLIENT_ID,
    redirect_uri: process.env.DISCORD_REDIRECT_URI,
    response_type: 'code', scope: 'identify', state
  });
  res.redirect(`https://discord.com/oauth2/authorize?${params}`);
});

app.get('/auth/discord/callback', async (req,res) => {
  try {
    const [state, signature] = String(req.cookies[stateCookie] || '.').split('.');
    const suppliedState = String(req.query.state || '');
    if (!state || !signature || !safeEqual(state, suppliedState) || !safeEqual(signature, signState(state))) {
      return res.status(400).send('Nieprawidłowy stan logowania. Wróć do panelu i spróbuj ponownie.');
    }
    res.clearCookie(stateCookie, cookieOptions);
    if (!req.query.code) return res.status(400).send('Brak kodu autoryzacji Discord.');
    const tokenResponse = await fetch('https://discord.com/api/v10/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: process.env.DISCORD_CLIENT_ID,
        client_secret: process.env.DISCORD_CLIENT_SECRET,
        grant_type: 'authorization_code',
        code: String(req.query.code),
        redirect_uri: process.env.DISCORD_REDIRECT_URI
      })
    });
    if (!tokenResponse.ok) throw new Error('Discord OAuth token exchange failed');
    const oauth = await tokenResponse.json();
    const userResponse = await fetch('https://discord.com/api/v10/users/@me', { headers: { Authorization: `Bearer ${oauth.access_token}` } });
    if (!userResponse.ok) throw new Error('Discord user lookup failed');
    const user = await userResponse.json();
    const member = await discordFetch(`/guilds/${guildId}/members/${user.id}`);
    if (!member || !member.roles?.includes(roleId)) return res.status(403).send('Brak wymaganej roli moderatora na serwerze DDZPPK TEAM.');
    const rawSession = randomToken();
    const expires = new Date(Date.now() + 7*24*60*60*1000);
    await pool.query(
      `INSERT INTO moderator_sessions(session_token_hash,discord_user_id,discord_username,expires_at) VALUES($1,$2,$3,$4) RETURNING id`,
      [sha256(rawSession), user.id, user.global_name || user.username, expires]
    );
    res.cookie(sessionCookie, rawSession, { ...cookieOptions, maxAge: 7*24*60*60*1000 });
    res.redirect(`${process.env.WEB_ORIGIN}/moderator?login=success`);
  } catch (e) {
    console.error('OAuth callback error:', e.message);
    res.status(500).send('Nie udało się zalogować. Spróbuj ponownie później.');
  }
});

app.get('/api/me', async (req,res) => {
  try {
    const s = await loadSession(req);
    if (!s) { res.clearCookie(sessionCookie, cookieOptions); return res.status(401).json({ authenticated:false }); }
    res.json({ authenticated:true, user:{ id:s.discord_user_id, username:s.discord_username }, sessionStartedAt:s.created_at, needsSessionNote:!s.note_saved_at });
  } catch (e) { console.error(e.message); res.status(503).json({ error:'discord_verification_unavailable' }); }
});
app.post('/api/logout', requireSameOrigin, async (req,res) => {
  try {
    const raw = req.cookies[sessionCookie];
    if (raw) await pool.query('UPDATE moderator_sessions SET revoked_at=NOW() WHERE session_token_hash=$1', [sha256(raw)]);
    res.clearCookie(sessionCookie, cookieOptions);
    res.json({ ok:true });
  } catch (e) {
    console.error('Logout error:', e.message);
    res.status(503).json({ error:'logout_unavailable' });
  }
});
app.get('/api/notes', async (req,res) => {
  try {
    const s = await loadSession(req); if (!s) return res.status(401).json({ error:'unauthorized' });
    if (!s.note_saved_at) return res.status(428).json({ error:'session_note_required' });
    const result = await pool.query('SELECT id,discord_username,note,created_at FROM moderator_notes ORDER BY created_at DESC LIMIT 100');
    res.json({ notes:result.rows });
  } catch (e) { console.error(e.message); res.status(503).json({ error:'notes_unavailable' }); }
});
app.post('/api/notes', requireSameOrigin, async (req,res) => {
  try {
    const s = await loadSession(req); if (!s) return res.status(401).json({ error:'unauthorized' });
    const note = String(req.body?.note || '').trim();
    if (!note || note.length > 5000) return res.status(400).json({ error:'note_must_be_1_to_5000_chars' });
    const client = await pool.connect();
    let result;
    try {
      await client.query('BEGIN');
      result = await client.query(
        `INSERT INTO moderator_notes(session_id,discord_user_id,discord_username,note) VALUES($1,$2,$3,$4) RETURNING id,created_at`,
        [s.id,s.discord_user_id,s.discord_username,note]
      );
      await client.query('UPDATE moderator_sessions SET note_saved_at=NOW() WHERE id=$1', [s.id]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    res.status(201).json({ saved:true, note:result.rows[0] });
  } catch (e) { console.error(e.message); res.status(503).json({ error:'note_save_failed' }); }
});
app.get('/api/metrics/latest', async (req,res) => {
  try {
    const s = await loadSession(req); if (!s) return res.status(401).json({ error:'unauthorized' });
    if (!s.note_saved_at) return res.status(428).json({ error:'session_note_required' });
    const result = await pool.query('SELECT cpu_percent,memory_percent,memory_used_mb,memory_total_mb,host_name,created_at FROM host_metrics ORDER BY created_at DESC LIMIT 1');
    res.json({ metrics:result.rows[0] || null });
  } catch (e) { console.error(e.message); res.status(503).json({ error:'metrics_unavailable' }); }
});
app.post('/api/metrics', async (req,res) => {
  if (!safeEqual(req.get('x-metrics-token') || '', process.env.METRICS_INGEST_TOKEN)) return res.status(401).json({ error:'invalid_agent_token' });
  const { cpuPercent, memoryPercent, memoryUsedMb, memoryTotalMb, hostName } = req.body || {};
  if (![cpuPercent,memoryPercent].every(v => Number.isFinite(Number(v)) && Number(v)>=0 && Number(v)<=100)) return res.status(400).json({ error:'invalid_metrics' });
  try {
    await pool.query(
      `INSERT INTO host_metrics(cpu_percent,memory_percent,memory_used_mb,memory_total_mb,host_name) VALUES($1,$2,$3,$4,$5)`,
      [Number(cpuPercent),Number(memoryPercent),Number(memoryUsedMb)||null,Number(memoryTotalMb)||null,String(hostName||'host').slice(0,120)]
    );
    res.status(202).json({ accepted:true });
  } catch (e) {
    console.error('Metrics ingest error:', e.message);
    res.status(503).json({ error:'metrics_ingest_unavailable' });
  }
});

const port = Number(process.env.PORT || 3001);
app.listen(port, () => console.log(`DDZPPK API listening on ${port}`));
