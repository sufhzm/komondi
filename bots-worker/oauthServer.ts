/**
 * Tiny OAuth callback server for TikTok (Login Kit).
 *
 * Usage:
 *   npx tsx bots-worker/oauthServer.ts
 *
 * Then open the authorization URL printed by tiktokAuthUrl.ts (or built by the
 * admin panel) in a browser. TikTok redirects back to <public>/callback, the
 * code is exchanged for an access token and saved locally for the bots worker.
 */
import express from 'express';
import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readTokenField, readTokenFile, saveTokenFile } from './tokenStore';

const HERE = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(HERE, '..', '.env'), quiet: true });
const TIKTOK_TOKEN_FILE = 'tiktok-token.json';
const X_TOKEN_FILE = 'x-token.json';
const META_TOKEN_FILE = 'meta-token.json';

function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character] || character)
  );
}

const PORT = Number(process.env.TIKTOK_OAUTH_PORT || 8300);
const CLIENT_KEY = (process.env.TIKTOK_CLIENT_KEY || '').trim();
const CLIENT_SECRET = (process.env.TIKTOK_CLIENT_SECRET || '').trim();
const REDIRECT_URI = (process.env.TIKTOK_REDIRECT_URI || '').trim();

const app = express();

function tiktokRedirectCandidates(): string[] {
  const candidates = [
    REDIRECT_URI,
    `http://localhost:${PORT}/callback`,
    `http://127.0.0.1:${PORT}/callback`,
  ].filter(Boolean);
  return [...new Set(candidates)];
}

function tiktokRedirectMismatchHint(redirectUri: string): string {
  return `TikTok redirected with a different redirect_uri than the one registered for this client_key, or the code was already used/expired. In developers.tiktok.com -> Login Kit, the Redirect URI must exactly match: ${redirectUri}`;
}

const handleTikTokCallback: express.RequestHandler = async (req, res) => {
  const query = req.query as Record<string, unknown>;
  const code = String(query.code || '').trim();
  const error = String(query.error || '').trim();
  const errorDescription = String(query.error_description || '').trim();
  const state = String(query.state || '').trim();

  if (error) {
    res
      .status(400)
      .send(
        `<h1>TikTok OAuth error</h1><p>${escapeHtml(error)}</p>${
          errorDescription ? `<p>${escapeHtml(errorDescription)}</p>` : ''
        }`
      );
    return;
  }
  if (!code) {
    res
      .status(400)
      .send(
        `<h1>TikTok OAuth</h1><p>Missing code: this is the callback endpoint, it only works when TikTok redirects here with <code>?code=...</code>.</p>` +
          `<p>Run <code>npm run bots:auth:tiktok</code>, open the printed authorization URL in the browser, and log in to TikTok. The redirect must be registered in developers.tiktok.com exactly as <code>${escapeHtml(
            REDIRECT_URI || '(TIKTOK_REDIRECT_URI not set)'
          )}</code>.</p>`
      );
    return;
  }
  if (!CLIENT_KEY || !CLIENT_SECRET) {
    res
      .status(500)
      .send(
        '<h1>TikTok OAuth</h1><p>Missing TIKTOK_CLIENT_KEY / TIKTOK_CLIENT_SECRET in .env.</p>'
      );
    return;
  }

  try {
    // The token exchange must use the exact redirect_uri sent to the authorize
    // endpoint. Try the configured value first, then the local callback forms,
    // so a mismatch in developers.tiktok.com does not dead-end the login.
    const attempts: Array<{ redirectUri: string; error: string }> = [];
    let data: Record<string, unknown> | null = null;
    let usedRedirectUri = '';

    for (const redirectUri of tiktokRedirectCandidates()) {
      const body = new URLSearchParams({
        client_key: CLIENT_KEY,
        client_secret: CLIENT_SECRET,
        code,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri,
      });
      const response = await fetch('https://open.tiktokapis.com/v2/oauth/token/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Cache-Control': 'no-cache' },
        body,
      });
      const parsed = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      if (parsed.access_token) {
        data = parsed;
        usedRedirectUri = redirectUri;
        break;
      }
      attempts.push({
        redirectUri,
        error: JSON.stringify(parsed.error || parsed).slice(0, 400),
      });
    }

    const ok = Boolean(data?.access_token);
    if (ok && data) {
      // Only persist a successful exchange; a failed refresh attempt must not
      // destroy an existing valid token file.
      saveTokenFile(TIKTOK_TOKEN_FILE, { ...data, state, redirect_uri: usedRedirectUri });
      console.log(`[tiktok-oauth] token saved (redirect_uri=${usedRedirectUri})`);
    } else {
      console.warn('[tiktok-oauth] token exchange failed:', JSON.stringify(attempts));
    }
    res
      .status(ok ? 200 : 502)
      .send(
        `<h1>TikTok OAuth ${ok ? 'OK' : 'failed'}</h1><pre>${escapeHtml(
          JSON.stringify(
            {
              ...(data || {}),
              access_token: data?.access_token ? 'saved' : undefined,
              refresh_token: data?.refresh_token ? 'saved' : undefined,
              redirect_uri: usedRedirectUri || undefined,
              attempts: ok ? undefined : attempts,
            },
            null,
            2
          )
        )}</pre><p>${
          ok
            ? 'Token saved to bots-worker/tiktok-token.json.'
            : `${escapeHtml(tiktokRedirectMismatchHint(REDIRECT_URI || '(not set)'))} Existing token file left untouched.`
        }</p>`
      );
  } catch (err: any) {
    res
      .status(500)
      .send(`<h1>TikTok OAuth failed</h1><p>${escapeHtml(err?.message || err)}</p>`);
  }
};

app.get(['/callback', '/tiktok/callback', '/tiktok-callback', '/tiktok-callback.html'], handleTikTokCallback);

app.get('/', (_req, res) => {
  res.send('<p>TikTok OAuth callback server is running. Waiting for /callback.</p>');
});

// X (Twitter) OAuth 2.0 callback with PKCE. The code_verifier is written by
// bots-worker/xAuthUrl.ts into x-pkce.json; the token is stored in x-token.json.
app.get('/x/callback', async (req, res) => {
  const code = String(req.query.code || '');
  const error = String(req.query.error || '');
  if (error) return res.status(400).send(`<h1>X OAuth error</h1><p>${error}</p>`);
  if (!code) return res.status(400).send('<h1>X OAuth</h1><p>Missing code.</p>');

  const clientId = (process.env.X_CLIENT_ID || '').trim();
  const clientSecret = (process.env.X_CLIENT_SECRET || '').trim();
  const redirectUri = (process.env.X_REDIRECT_URI || '').trim();
  const pkce = readTokenFile('x-pkce.json');
  const verifier = typeof pkce?.code_verifier === 'string' ? pkce.code_verifier : '';
  if (!clientId || !clientSecret || !redirectUri || !verifier) {
    return res
      .status(500)
      .send('<h1>X OAuth</h1><p>Missing X_CLIENT_ID / X_CLIENT_SECRET / X_REDIRECT_URI or x-pkce.json.</p>');
  }

  try {
    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const body = new URLSearchParams({
      code,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri,
      code_verifier: verifier,
    });
    const response = await fetch('https://api.x.com/2/oauth2/token', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
    });
    const data = (await response.json()) as Record<string, unknown>;
    const ok = Boolean(data.access_token);
    if (ok) {
      // Only persist a successful exchange; a failed code must not overwrite a
      // previously valid token file.
      saveTokenFile(X_TOKEN_FILE, data);
    }
    res
      .status(ok ? 200 : 502)
      .send(
        `<h1>X OAuth ${ok ? 'OK' : 'failed'}</h1><pre>${JSON.stringify(
          { ...data, access_token: data.access_token ? 'saved' : undefined, refresh_token: data.refresh_token ? 'saved' : undefined },
          null,
          2
        )}</pre><p>${ok ? 'Token saved to x-token.json.' : 'Existing token file left untouched.'}</p>`
      );
  } catch (err: any) {
    res.status(500).send(`<h1>X OAuth failed</h1><p>${err?.message || err}</p>`);
  }
});

// Meta (Facebook Page + linked Instagram Business account) OAuth 2.0 callback.
// The authorization URL is printed by bots-worker/metaAuthUrl.ts and the code
// is forwarded by public/meta-callback.html.
app.get('/meta/callback', async (req, res) => {
  const code = String(req.query.code || '');
  const error = String(req.query.error || '');
  const errorDescription = String(req.query.error_description || '');
  if (error) {
    return res
      .status(400)
      .send(`<h1>Meta OAuth error</h1><p>${escapeHtml(error)}</p><p>${escapeHtml(errorDescription)}</p>`);
  }
  if (!code) return res.status(400).send('<h1>Meta OAuth</h1><p>Missing code.</p>');

  const appId = (process.env.META_APP_ID || process.env.FACEBOOK_APP_ID || '').trim();
  const appSecret = (process.env.META_APP_SECRET || process.env.FACEBOOK_APP_SECRET || '').trim();
  const version = (process.env.META_GRAPH_VERSION || 'v23.0').trim();
  const storeBaseUrl = (process.env.STORE_BASE_URL || 'http://localhost:3001')
    .trim()
    .replace(/\/+$/, '');
  const redirectUri = (
    process.env.META_REDIRECT_URI || `${storeBaseUrl}/meta-callback.html`
  ).trim();

  if (!appId || !appSecret || !redirectUri) {
    return res
      .status(500)
      .send('<h1>Meta OAuth</h1><p>Missing META_APP_ID / META_APP_SECRET / META_REDIRECT_URI.</p>');
  }

  const readGraph = async (url: URL): Promise<Record<string, any>> => {
    const response = await fetch(url);
    const data = (await response.json()) as Record<string, any>;
    if (!response.ok || data?.error) {
      throw new Error(
        `Meta Graph: ${data?.error?.message || `HTTP ${response.status}`}${
          data?.error?.code ? ` (code ${data.error.code})` : ''
        }`
      );
    }
    return data;
  };

  try {
    const tokenUrl = new URL(`https://graph.facebook.com/${version}/oauth/access_token`);
    tokenUrl.searchParams.set('client_id', appId);
    tokenUrl.searchParams.set('redirect_uri', redirectUri);
    tokenUrl.searchParams.set('client_secret', appSecret);
    tokenUrl.searchParams.set('code', code);
    const shortTokenData = await readGraph(tokenUrl);
    const shortToken = String(shortTokenData.access_token || '');
    if (!shortToken) throw new Error('لم يُرجع Meta رمز وصول');

    const longUrl = new URL(`https://graph.facebook.com/${version}/oauth/access_token`);
    longUrl.searchParams.set('grant_type', 'fb_exchange_token');
    longUrl.searchParams.set('client_id', appId);
    longUrl.searchParams.set('client_secret', appSecret);
    longUrl.searchParams.set('fb_exchange_token', shortToken);
    const longTokenData = await readGraph(longUrl);
    const userAccessToken = String(longTokenData.access_token || shortToken);

    const pagesUrl = new URL(`https://graph.facebook.com/${version}/me/accounts`);
    pagesUrl.searchParams.set('fields', 'id,name,access_token');
    pagesUrl.searchParams.set('access_token', userAccessToken);
    const pagesData = await readGraph(pagesUrl);
    const pages = Array.isArray(pagesData.data) ? pagesData.data : [];
    const preferredPageId = (process.env.META_PAGE_ID || process.env.FB_PAGE_ID || '').trim();
    const page =
      (preferredPageId && pages.find((item: any) => String(item.id) === preferredPageId)) ||
      pages.find((item: any) => Boolean(item.access_token));
    if (!page || !page.access_token) {
      throw new Error('لم يتم العثور على صفحة Facebook بصلاحية إدارة المنشورات');
    }

    const pageUrl = new URL(`https://graph.facebook.com/${version}/${page.id}`);
    pageUrl.searchParams.set('fields', 'id,name,instagram_business_account{id,username}');
    pageUrl.searchParams.set('access_token', String(page.access_token));
    const pageInfo = await readGraph(pageUrl);
    const instagram = pageInfo.instagram_business_account || {};

    const saved = {
      pageId: String(page.id),
      pageName: String(page.name || pageInfo.name || ''),
      pageAccessToken: String(page.access_token),
      instagramUserId: instagram.id ? String(instagram.id) : '',
      instagramUsername: instagram.username ? String(instagram.username) : '',
      instagramAccessToken: instagram.id ? String(page.access_token) : '',
      userAccessToken,
      graphVersion: version,
    };
    saveTokenFile(META_TOKEN_FILE, saved);

    res.status(200).send(
      `<h1>Meta OAuth OK</h1><pre>${escapeHtml(
        JSON.stringify(
          {
            pageId: saved.pageId,
            pageName: saved.pageName,
            pageAccessToken: 'saved',
            instagramUserId: saved.instagramUserId || '(not linked)',
            instagramUsername: saved.instagramUsername || '(not linked)',
            instagramAccessToken: saved.instagramAccessToken ? 'saved' : '(not linked)',
          },
          null,
          2
        )
      )}</pre><p>Saved to bots-worker/meta-token.json.</p>`
    );
  } catch (err: any) {
    res
      .status(502)
      .send(`<h1>Meta OAuth failed</h1><p>${escapeHtml(err?.message || err)}</p><p>Existing token file left untouched.</p>`);
  }
});

/** Connection status for the OAuth tokens (never returns secrets). */
app.get('/status', (_req, res) => {
  const tiktok = readTokenFile(TIKTOK_TOKEN_FILE);
  const x = readTokenFile(X_TOKEN_FILE);
  const meta = readTokenFile(META_TOKEN_FILE);
  const waToken = Boolean(
    (process.env.WHATSAPP_ACCESS_TOKEN || process.env.WA_ACCESS_TOKEN || '').trim()
  );
  const waPhone = Boolean(
    (process.env.WHATSAPP_PHONE_NUMBER_ID || process.env.WA_PHONE_NUMBER_ID || '').trim()
  );
  const waRecipients = (
    process.env.WHATSAPP_TO ||
    process.env.WA_TO ||
    ''
  ).trim();
  res.json({
    ok: true,
    tiktok: {
      connected: Boolean(readTokenField(TIKTOK_TOKEN_FILE, 'access_token')),
      refreshAvailable: Boolean(
        readTokenField(TIKTOK_TOKEN_FILE, 'refresh_token', 'refresh_expires_in')
      ),
      openId: typeof tiktok?.open_id === 'string' ? tiktok.open_id : null,
      savedAt: typeof tiktok?.savedAt === 'string' ? tiktok.savedAt : null,
      error: typeof tiktok?.error === 'string' ? tiktok.error : null,
    },
    x: {
      connected: Boolean(readTokenField(X_TOKEN_FILE, 'access_token')),
      refreshAvailable: Boolean(readTokenField(X_TOKEN_FILE, 'refresh_token', '')),
      savedAt: typeof x?.savedAt === 'string' ? x.savedAt : null,
      error: typeof x?.error === 'string' ? x.error : null,
    },
    meta: {
      facebookConnected: Boolean(
        readTokenField(META_TOKEN_FILE, 'pageId', '') &&
          readTokenField(META_TOKEN_FILE, 'pageAccessToken', '')
      ),
      instagramConnected: Boolean(
        readTokenField(META_TOKEN_FILE, 'instagramUserId', '') &&
          readTokenField(META_TOKEN_FILE, 'instagramAccessToken', '')
      ),
      pageName: typeof meta?.pageName === 'string' ? meta.pageName : null,
      instagramUsername:
        typeof meta?.instagramUsername === 'string' ? meta.instagramUsername : null,
      savedAt: typeof meta?.savedAt === 'string' ? meta.savedAt : null,
    },
    whatsapp: {
      webhookConfigured: Boolean(
        (process.env.WHATSAPP_WEBHOOK_URL || process.env.WA_WEBHOOK_URL || '').trim()
      ),
      cloudApiConfigured: Boolean(waToken && waPhone && waRecipients),
    },
  });
});

// Any other path that receives ?code= or ?error= from TikTok is treated as the
// TikTok callback too (some apps register http://localhost:8300/ or a custom
// callback path). X and Meta have their own routes above.
app.use((req, res, next) => {
  if (req.method !== 'GET') return next();
  const p = req.path.toLowerCase();
  if (p === '/status' || p.startsWith('/x/') || p.startsWith('/meta/')) return next();
  if (/\.txt$/i.test(p)) return next();
  const hasTikTokParams =
    typeof req.query.code === 'string' || typeof req.query.error === 'string';
  if (!hasTikTokParams) return next();
  return handleTikTokCallback(req, res, next);
});

// Serves domain/site verification files (e.g. tiktokXXXX.txt) for the
// public tunnel URL, so developers.tiktok.com can verify the HTTPS origin.
app.get('/:file', (req, res, next) => {
  const name = path.basename(String(req.params.file || ''));
  if (!/\.txt$/i.test(name)) return next();
  const filePath = path.join(HERE, name);
  if (!fs.existsSync(filePath)) return res.status(404).send('not found');
  res.type('text/plain').send(fs.readFileSync(filePath, 'utf-8'));
});

app.listen(PORT, () => {
  console.log(`OAuth callback server listening on http://localhost:${PORT}`);
  console.log(`  TikTok callback : http://localhost:${PORT}/callback  (also /tiktok/callback and any path with ?code=)`);
  console.log(`  X callback      : http://localhost:${PORT}/x/callback`);
  console.log(`  Meta callback   : http://localhost:${PORT}/meta/callback`);
  console.log(`  Token status    : http://localhost:${PORT}/status`);
  console.log(`TikTok redirect URI expected: ${REDIRECT_URI || '(not set)'}`);
  console.log('TikTok token exchange will try these redirect_uri values in order:');
  for (const candidate of tiktokRedirectCandidates()) console.log(`  - ${candidate}`);
});
