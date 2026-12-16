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

const HERE = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(HERE, '..', '.env'), quiet: true });
const TOKEN_FILE = path.join(HERE, 'tiktok-token.json');

const PORT = Number(process.env.TIKTOK_OAUTH_PORT || 8300);
const CLIENT_KEY = (process.env.TIKTOK_CLIENT_KEY || '').trim();
const CLIENT_SECRET = (process.env.TIKTOK_CLIENT_SECRET || '').trim();
const REDIRECT_URI = (process.env.TIKTOK_REDIRECT_URI || '').trim();

const app = express();

app.get('/callback', async (req, res) => {
  const code = String(req.query.code || '');
  const error = String(req.query.error || '');
  const state = String(req.query.state || '');

  if (error) {
    res.status(400).send(`<h1>TikTok OAuth error</h1><p>${error}</p>`);
    return;
  }
  if (!code) {
    res.status(400).send('<h1>TikTok OAuth</h1><p>Missing code.</p>');
    return;
  }
  if (!CLIENT_KEY || !CLIENT_SECRET || !REDIRECT_URI) {
    res
      .status(500)
      .send('<h1>TikTok OAuth</h1><p>Missing TIKTOK_CLIENT_KEY / TIKTOK_CLIENT_SECRET / TIKTOK_REDIRECT_URI.</p>');
    return;
  }

  try {
    const body = new URLSearchParams({
      client_key: CLIENT_KEY,
      client_secret: CLIENT_SECRET,
      code,
      grant_type: 'authorization_code',
      redirect_uri: REDIRECT_URI,
    });
    const response = await fetch('https://open.tiktokapis.com/v2/oauth/token/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Cache-Control': 'no-cache' },
      body,
    });
    const data = (await response.json()) as Record<string, unknown>;
    fs.writeFileSync(
      TOKEN_FILE,
      JSON.stringify({ ...data, savedAt: new Date().toISOString(), state }, null, 2)
    );
    const ok = Boolean(data.access_token);
    res
      .status(ok ? 200 : 502)
      .send(
        `<h1>TikTok OAuth ${ok ? 'OK' : 'failed'}</h1><pre>${JSON.stringify(
          { ...data, access_token: data.access_token ? 'saved' : undefined },
          null,
          2
        )}</pre><p>Token saved to ${TOKEN_FILE}.</p>`
      );
  } catch (err: any) {
    res.status(500).send(`<h1>TikTok OAuth failed</h1><p>${err?.message || err}</p>`);
  }
});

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
  const pkcePath = path.join(HERE, 'x-pkce.json');
  let verifier = '';
  try {
    verifier = String(JSON.parse(fs.readFileSync(pkcePath, 'utf-8')).code_verifier || '');
  } catch {
    verifier = '';
  }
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
    if (data.access_token) {
      fs.writeFileSync(
        path.join(HERE, 'x-token.json'),
        JSON.stringify({ ...data, savedAt: new Date().toISOString() }, null, 2)
      );
    }
    const ok = Boolean(data.access_token);
    res
      .status(ok ? 200 : 502)
      .send(
        `<h1>X OAuth ${ok ? 'OK' : 'failed'}</h1><pre>${JSON.stringify(
          { ...data, access_token: data.access_token ? 'saved' : undefined, refresh_token: data.refresh_token ? 'saved' : undefined },
          null,
          2
        )}</pre>`
      );
  } catch (err: any) {
    res.status(500).send(`<h1>X OAuth failed</h1><p>${err?.message || err}</p>`);
  }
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
  console.log(`TikTok OAuth callback server: http://localhost:${PORT}/callback`);
  console.log(`Redirect URI expected: ${REDIRECT_URI || '(not set)'}`);
});
