/**
 * Prints the TikTok Login Kit authorization URL for the Komondi Bots app.
 *
 * Usage:
 *   npm run bots:auth:tiktok            (uses TIKTOK_REDIRECT_URI from .env)
 *   npm run bots:auth:tiktok -- --local (uses http://localhost:8300/callback)
 *
 * Open the printed URL in a browser where the store's TikTok account is
 * signed in. TikTok redirects to the redirect_uri; when it is the Vercel page
 * (public/tiktok-callback.html) that page forwards ?code=... to the local
 * callback server (bots-worker/oauthServer.ts, started with `npm run bots:oauth`),
 * which exchanges the code and stores the token in bots-worker/tiktok-token.json.
 *
 * IMPORTANT: the exact redirect_uri printed below must be registered in
 * developers.tiktok.com -> your app -> Login Kit -> Redirect URI.
 */
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(HERE, '..', '.env'), quiet: true });

const clientKey = (process.env.TIKTOK_CLIENT_KEY || '').trim();
const port = Number(process.env.TIKTOK_OAUTH_PORT || 8300);
const useLocalCallback = process.argv.includes('--local');
const redirectUri = (
  useLocalCallback ? `http://localhost:${port}/callback` : process.env.TIKTOK_REDIRECT_URI || ''
).trim();
// video.publish enables direct posts. If your app only approved video.upload,
// set TIKTOK_SCOPES="user.info.basic,video.upload" to upload to the inbox.
const scopes = (process.env.TIKTOK_SCOPES || 'user.info.basic,video.publish').trim();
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
console.log(`Client key   : ${clientKey}`);
console.log(`Scopes       : ${scopes}`);
console.log(`Redirect URI : ${redirectUri}`);
console.log(`Callback form: ${useLocalCallback ? 'localhost direct' : 'Vercel callback page -> http://localhost:' + port + '/callback'}`);
console.log();
console.log('Before opening the URL:');
console.log(`  1. Register this exact Redirect URI in developers.tiktok.com -> Login Kit: ${redirectUri}`);
console.log(`  2. Start the local callback server in another terminal: npm run bots:oauth`);
console.log(`  3. Open the URL above, approve with the TikTok account, then check http://localhost:${port}/status`);
