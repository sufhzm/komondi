/**
 * Prints the X (Twitter) OAuth 2.0 authorization URL with PKCE and stores the
 * code_verifier for bots-worker/oauthServer.ts.
 *
 * Usage:
 *   npx tsx bots-worker/xAuthUrl.ts
 *
 * Open the printed URL in a browser signed in to the store's X account. X will
 * redirect to X_REDIRECT_URI (public/x-callback.html), which forwards the code
 * to http://localhost:8300/x/callback and the token is saved in
 * bots-worker/x-token.json.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const HERE = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(HERE, '..', '.env'), quiet: true });

const clientId = (process.env.X_CLIENT_ID || '').trim();
const redirectUri = (process.env.X_REDIRECT_URI || '').trim();
const scopes = (process.env.X_SCOPES || 'tweet.read tweet.write users.read offline.access').trim();
const state = process.env.X_STATE || 'komondi';

if (!clientId || !redirectUri) {
  console.error('Missing X_CLIENT_ID / X_REDIRECT_URI in .env');
  process.exit(1);
}

const base64url = (buf: Buffer) =>
  buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const codeVerifier = base64url(crypto.randomBytes(32));
const codeChallenge = base64url(crypto.createHash('sha256').update(codeVerifier).digest());

fs.writeFileSync(
  path.join(HERE, 'x-pkce.json'),
  JSON.stringify({ code_verifier: codeVerifier, created_at: new Date().toISOString() }, null, 2)
);

const url = new URL('https://x.com/i/oauth2/authorize');
url.searchParams.set('response_type', 'code');
url.searchParams.set('client_id', clientId);
url.searchParams.set('redirect_uri', redirectUri);
url.searchParams.set('scope', scopes);
url.searchParams.set('state', state);
url.searchParams.set('code_challenge', codeChallenge);
url.searchParams.set('code_challenge_method', 'S256');

console.log('X authorization URL:');
console.log(url.toString());
console.log();
console.log(`Scopes: ${scopes}`);
console.log(`Redirect URI: ${redirectUri}`);
console.log('code_verifier saved to bots-worker/x-pkce.json');
