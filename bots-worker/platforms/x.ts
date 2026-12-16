import { createHmac, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PROJECT_ROOT, type WorkerConfig, type XCredentials } from '../config';
import { HttpError, postForm, postJson } from '../http';
import { dryRunResult, published, skipped } from './common';
import type { PublishContext, PublishResult, Publisher } from './types';

function percentEncode(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

/** OAuth 1.0a user-context signature (legacy apps only, kept for compatibility). */
function buildOAuthHeader(method: string, url: string, credentials: XCredentials): string {
  const oauthParams: Record<string, string> = {
    oauth_consumer_key: credentials.apiKey,
    oauth_nonce: randomBytes(16).toString('hex'),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: Math.floor(Date.now() / 1000).toString(),
    oauth_token: credentials.accessToken,
    oauth_version: '1.0',
  };

  const normalizedParams = Object.keys(oauthParams)
    .sort()
    .map((key) => `${percentEncode(key)}=${percentEncode(oauthParams[key])}`)
    .join('&');

  const signatureBase = [
    method.toUpperCase(),
    percentEncode(url),
    percentEncode(normalizedParams),
  ].join('&');

  const signingKey = `${percentEncode(credentials.apiSecret)}&${percentEncode(
    credentials.accessTokenSecret
  )}`;

  oauthParams.oauth_signature = createHmac('sha1', signingKey)
    .update(signatureBase)
    .digest('base64');

  return `OAuth ${Object.keys(oauthParams)
    .sort()
    .map((key) => `${percentEncode(key)}="${percentEncode(oauthParams[key])}"`)
    .join(', ')}`;
}

const X_TOKEN_FILE = path.resolve(PROJECT_ROOT, 'bots-worker', 'x-token.json');

/**
 * Refreshes the OAuth 2.0 user token (X apps created after 2026-12-01 only
 * support OAuth 2.0) and persists it for the next runs.
 */
async function refreshOAuth2Token(credentials: XCredentials, timeoutMs: number): Promise<string> {
  if (!credentials.clientId || !credentials.oauth2RefreshToken) {
    throw new Error('X OAuth 2.0 token expiré et impossible à rafraîchir (X_CLIENT_ID / refresh_token manquant)');
  }
  const basic = Buffer.from(`${credentials.clientId}:${credentials.clientSecret}`).toString('base64');
  const response = await postForm(
    'https://api.x.com/2/oauth2/token',
    {
      grant_type: 'refresh_token',
      refresh_token: credentials.oauth2RefreshToken,
      client_id: credentials.clientId,
    },
    { Authorization: `Basic ${basic}` },
    timeoutMs,
    'X token refresh'
  );
  const accessToken = String(response.data?.access_token || '');
  const refreshToken = String(response.data?.refresh_token || credentials.oauth2RefreshToken);
  if (!accessToken) throw new Error(`X refresh: ${JSON.stringify(response.data).slice(0, 300)}`);

  credentials.oauth2AccessToken = accessToken;
  credentials.oauth2RefreshToken = refreshToken;
  try {
    fs.writeFileSync(
      X_TOKEN_FILE,
      JSON.stringify({ ...response.data, savedAt: new Date().toISOString() }, null, 2)
    );
  } catch {
    // Saving is best effort; the in-memory token is still usable.
  }
  return accessToken;
}

async function postTweet(
  text: string,
  bearer: string,
  config: WorkerConfig,
  label: string
): Promise<string> {
  const response = await postJson(
    config.credentials.x.apiUrl,
    { text },
    { Authorization: `Bearer ${bearer}` },
    config.requestTimeoutMs,
    label
  );
  const tweetId = response.data?.data?.id;
  if (!tweetId) {
    throw new Error(`X API: ${JSON.stringify(response.data).slice(0, 300)}`);
  }
  return String(tweetId);
}

export const xPublisher: Publisher = {
  key: 'x',
  label: 'X (Twitter)',

  publish: async (context: PublishContext, config: WorkerConfig): Promise<PublishResult> => {
    const credentials = config.credentials.x;
    if (config.dryRun) return dryRunResult(config, 'X', context);

    const text = context.ad.xText;
    if (!text) throw new Error('نص منشور X فارغ');

    if (credentials.oauth2AccessToken || credentials.oauth2RefreshToken) {
      let bearer = credentials.oauth2AccessToken;
      if (!bearer) bearer = await refreshOAuth2Token(credentials, config.requestTimeoutMs);
      try {
        const tweetId = await postTweet(text, bearer, config, 'X tweet');
        return published(tweetId, `تم النشر على X: ${tweetId}`);
      } catch (error) {
        if (!(error instanceof HttpError) || error.status !== 401) throw error;
        const refreshed = await refreshOAuth2Token(credentials, config.requestTimeoutMs);
        const tweetId = await postTweet(text, refreshed, config, 'X tweet (retry)');
        return published(tweetId, `تم النشر على X: ${tweetId}`);
      }
    }

    if (
      !credentials.apiKey ||
      !credentials.apiSecret ||
      !credentials.accessToken ||
      !credentials.accessTokenSecret
    ) {
      return skipped(
        'إعدادات X غير مكتملة (OAuth 2.0: X_CLIENT_ID + ملف x-token.json، أو OAuth 1.0a: X_API_KEY / X_API_SECRET / X_ACCESS_TOKEN / X_ACCESS_TOKEN_SECRET)'
      );
    }

    const authorization = buildOAuthHeader('POST', credentials.apiUrl, credentials);
    const response = await postJson(
      credentials.apiUrl,
      { text },
      { Authorization: authorization },
      config.requestTimeoutMs,
      'X tweet'
    );

    const tweetId = response.data?.data?.id;
    if (!tweetId) {
      throw new Error(`X API: ${JSON.stringify(response.data).slice(0, 300)}`);
    }

    return published(String(tweetId), `تم النشر على X: ${tweetId}`);
  },
};
