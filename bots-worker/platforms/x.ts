import { createHmac, randomBytes } from 'node:crypto';
import type { WorkerConfig, XCredentials } from '../config';
import { postJson } from '../http';
import { dryRunResult, published, skipped } from './common';
import type { PublishContext, PublishResult, Publisher } from './types';

function percentEncode(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

/** OAuth 1.0a user-context signature required by the X API v2 POST /2/tweets. */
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

export const xPublisher: Publisher = {
  key: 'x',
  label: 'X (Twitter)',

  publish: async (context: PublishContext, config: WorkerConfig): Promise<PublishResult> => {
    const credentials = config.credentials.x;
    if (config.dryRun) return dryRunResult(config, 'X', context);
    if (
      !credentials.apiKey ||
      !credentials.apiSecret ||
      !credentials.accessToken ||
      !credentials.accessTokenSecret
    ) {
      return skipped(
        'إعدادات X غير مكتملة (X_API_KEY / X_API_SECRET / X_ACCESS_TOKEN / X_ACCESS_TOKEN_SECRET)'
      );
    }

    const text = context.ad.xText;
    if (!text) throw new Error('نص منشور X فارغ');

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
