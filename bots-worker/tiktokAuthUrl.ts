/**
 * Prints the TikTok Login Kit authorization URL for the Komondi Bots app.
 *
 * Usage:
 *   npx tsx bots-worker/tiktokAuthUrl.ts
 *
 * Open the printed URL in a browser where the store's TikTok account is
 * signed in. TikTok redirects to TIKTOK_REDIRECT_URI; the callback page
 * forwards the code to bots-worker/oauthServer.ts which stores the token in
 * bots-worker/tiktok-token.json.
 */
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(HERE, '..', '.env'), quiet: true });

const clientKey = (process.env.TIKTOK_CLIENT_KEY || '').trim();
const redirectUri = (process.env.TIKTOK_REDIRECT_URI || '').trim();
const scopes = (process.env.TIKTOK_SCOPES || 'user.info.basic,video.upload').trim();
const state = process.env.TIKTOK_STATE || 'komondi';

if (!clientKey || !redirectUri) {
  console.error('Missing TIKTOK_CLIENT_KEY / TIKTOK_REDIRECT_URI in .env');
  process.exit(1);
}

const url = new URL('https://www.tiktok.com/v2/auth/authorize/');
url.searchParams.set('client_key', clientKey);
url.searchParams.set('scope', scopes);
url.searchParams.set('response_type', 'code');
url.searchParams.set('redirect_uri', redirectUri);
url.searchParams.set('state', state);

console.log('TikTok authorization URL:');
console.log(url.toString());
console.log();
console.log(`Scopes: ${scopes}`);
console.log(`Redirect URI: ${redirectUri}`);
