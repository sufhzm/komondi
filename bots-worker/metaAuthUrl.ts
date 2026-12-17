/**
 * Prints the Meta (Facebook + Instagram) OAuth authorization URL.
 *
 * Usage:
 *   npx tsx bots-worker/metaAuthUrl.ts
 *
 * Requires META_APP_ID and META_APP_SECRET/redirect URI in .env (or the
 * FACEBOOK_* aliases). After approval Meta redirects to META_REDIRECT_URI
 * (public/meta-callback.html), which forwards the code to the local callback
 * server (bots-worker/oauthServer.ts). The server exchanges it for a long-lived
 * user token, picks the Facebook Page, resolves its linked Instagram Business
 * account, and saves everything in bots-worker/meta-token.json so the worker
 * picks up Facebook + Instagram automatically.
 */
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(HERE, '..', '.env'), quiet: true });

const version = (process.env.META_GRAPH_VERSION || 'v23.0').trim();
const appId = (process.env.META_APP_ID || process.env.FACEBOOK_APP_ID || '').trim();
const storeBaseUrl = (process.env.STORE_BASE_URL || 'http://localhost:3001')
  .trim()
  .replace(/\/+$/, '');
const redirectUri = (
  process.env.META_REDIRECT_URI || `${storeBaseUrl}/meta-callback.html`
).trim();
const scopes = (
  process.env.META_SCOPES ||
  'pages_show_list,pages_read_engagement,pages_manage_posts,instagram_basic,instagram_content_publish,business_management'
).trim();
const state = process.env.META_STATE || 'komondi';

if (!appId) {
  console.error('Missing META_APP_ID (or FACEBOOK_APP_ID) in .env');
  process.exit(1);
}

const url = new URL(`https://www.facebook.com/${version}/dialog/oauth`);
url.searchParams.set('client_id', appId);
url.searchParams.set('redirect_uri', redirectUri);
url.searchParams.set('state', state);
url.searchParams.set('scope', scopes);
url.searchParams.set('response_type', 'code');

console.log('Meta (Facebook + Instagram) authorization URL:');
console.log(url.toString());
console.log();
console.log(`Graph version : ${version}`);
console.log(`Scopes        : ${scopes}`);
console.log(`Redirect URI  : ${redirectUri}`);
console.log('Start the local callback server first: npm run bots:oauth');
