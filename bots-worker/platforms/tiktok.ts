import type { WorkerConfig } from '../config';
import { HttpError, postForm, postJson, putBinary } from '../http';
import { errorMessage, log } from '../logger';
import { saveTokenFile } from '../tokenStore';
import { truncateMultiline } from '../adBuilder';
import { sleep } from '../timing';
import type { StoreProduct } from '../types';
import { dryRunResult, published, skipped } from './common';
import type { PublishContext, PublishResult, Publisher } from './types';

const TIKTOK_API = 'https://open.tiktokapis.com/v2';
const TIKTOK_TOKEN_FILE = 'tiktok-token.json';

const MIN_CHUNK_BYTES = 5 * 1024 * 1024;
const DEFAULT_CHUNK_BYTES = 10 * 1024 * 1024;
const MAX_VIDEO_BYTES = 500 * 1024 * 1024;

function isPublicVideo(value: unknown): boolean {
  return typeof value === 'string' && /^https:\/\//i.test(value.trim());
}

/**
 * Resolves product media the same way adBuilder does: Firestore stores
 * relative `/media/...` paths that must be joined to the public store origin
 * before TikTok can download them.
 */
function resolvePublicVideo(value: unknown, storeBaseUrl: string): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return '';
  if (/^https:\/\//i.test(text)) return text;
  if (text.startsWith('//')) return `https:${text}`;
  if (text.startsWith('/')) {
    const base = String(storeBaseUrl || '').replace(/\/+$/, '');
    if (/^https:\/\//i.test(base)) return `${base}${text}`;
  }
  return '';
}

function getPublicVideo(product: StoreProduct, storeBaseUrl: string): string {
  const candidates = [...(product.videoUrls || []), product.videoUrl || ''];
  return candidates.map((value) => resolvePublicVideo(value, storeBaseUrl)).find(Boolean) || '';
}

function authHeaders(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

function assertBridgeSuccess(data: any, label: string): void {
  if (data && (data.error || data.ok === false || data.success === false)) {
    const detail = data.error || data.message || data;
    throw new Error(`${label}: ${JSON.stringify(detail).slice(0, 300)}`);
  }
}

/** TikTok returns HTTP 200 with `{ error: { code, message, log_id } }` on failure. */
function assertTikTokOk(data: any, label: string): void {
  const error = data?.error;
  if (error && typeof error === 'object' && error.code && error.code !== 'ok') {
    throw new Error(
      `${label}: ${error.code}${error.message ? ` — ${error.message}` : ''}${
        error.log_id ? ` (log_id: ${error.log_id})` : ''
      }`
    );
  }
}

/**
 * Exchanges the OAuth 2.0 refresh token for a fresh access token and persists
 * it so the next worker run can use it directly.
 */
async function refreshAccessToken(config: WorkerConfig): Promise<string> {
  const credentials = config.credentials.tiktok;
  if (!credentials.refreshToken) {
    throw new Error('TikTok: لا يوجد refresh_token. أعد الربط عبر npm run bots:auth:tiktok');
  }
  if (!credentials.clientKey || !credentials.clientSecret) {
    throw new Error(
      'TikTok: تجديد التوكن يتطلب TIKTOK_CLIENT_KEY و TIKTOK_CLIENT_SECRET في .env'
    );
  }

  const response = await postForm(
    `${TIKTOK_API}/oauth/token/`,
    {
      client_key: credentials.clientKey,
      client_secret: credentials.clientSecret,
      grant_type: 'refresh_token',
      refresh_token: credentials.refreshToken,
    },
    {},
    config.requestTimeoutMs,
    'TikTok token refresh'
  );
  const data = response.data || {};
  if (!data.access_token) {
    throw new Error(`TikTok token refresh: ${JSON.stringify(data).slice(0, 300)}`);
  }

  const refreshToken = String(data.refresh_token || credentials.refreshToken);
  const openId = String(data.open_id || credentials.openId);
  credentials.accessToken = String(data.access_token);
  credentials.refreshToken = refreshToken;
  credentials.openId = openId;

  try {
    saveTokenFile(TIKTOK_TOKEN_FILE, {
      ...data,
      refresh_token: refreshToken,
      open_id: openId,
    });
  } catch (error) {
    // The in-memory token is still usable for this run.
    log('tiktok', `تعذر حفظ التوكن المجدد: ${errorMessage(error)}`, 'warn');
  }

  log('tiktok', 'تم تجديد access_token الخاص بـ TikTok.', 'info');
  return credentials.accessToken;
}

async function queryCreatorInfo(config: WorkerConfig, token: string): Promise<any> {
  const response = await postJson(
    `${TIKTOK_API}/post/publish/creator_info/query/`,
    {},
    authHeaders(token),
    config.requestTimeoutMs,
    'TikTok creator info'
  );
  assertTikTokOk(response.data, 'TikTok creator info');
  return response.data?.data || {};
}

function pickPrivacyLevel(config: WorkerConfig, creator: any): string {
  const requested = config.credentials.tiktok.privacyLevel || 'PUBLIC_TO_EVERYONE';
  const options: string[] = Array.isArray(creator?.privacy_level_options)
    ? creator.privacy_level_options.map(String)
    : [];

  if (options.length === 0) return requested;
  if (options.includes(requested)) return requested;

  // Unaudited TikTok clients can only post privately (SELF_ONLY).
  if (options.includes('SELF_ONLY')) {
    log(
      'tiktok',
      `المستوى ${requested} غير متاح لهذا الحساب؛ سيتم النشر بـ SELF_ONLY (خاص). لإتاحة النشر العام يجب اعتماد تطبيق TikTok.`,
      'warn'
    );
    return 'SELF_ONLY';
  }
  return options[0];
}

async function downloadVideo(
  url: string,
  timeoutMs: number
): Promise<{ data: Buffer; contentType: string }> {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) {
    throw new Error(`تعذر تحميل فيديو TikTok: HTTP ${response.status}`);
  }
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > MAX_VIDEO_BYTES) {
    throw new Error(
      `حجم فيديو TikTok ${Math.round(declared / 1024 / 1024)}MB يتجاوز الحد ${Math.round(
        MAX_VIDEO_BYTES / 1024 / 1024
      )}MB`
    );
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.byteLength === 0) throw new Error('فيديو TikTok فارغ');
  if (buffer.byteLength > MAX_VIDEO_BYTES) {
    throw new Error(
      `حجم فيديو TikTok ${Math.round(buffer.byteLength / 1024 / 1024)}MB يتجاوز الحد`
    );
  }
  return {
    data: buffer,
    contentType: response.headers.get('content-type') || 'video/mp4',
  };
}

async function uploadVideoChunks(
  uploadUrl: string,
  data: Buffer,
  chunkSize: number,
  config: WorkerConfig
): Promise<void> {
  const total = data.byteLength;
  const totalChunks = Math.max(1, Math.ceil(total / chunkSize));
  for (let index = 0; index < totalChunks; index += 1) {
    const start = index * chunkSize;
    const end = Math.min(start + chunkSize, total);
    const chunk = data.subarray(start, end);
    const response = await putBinary(
      uploadUrl,
      chunk,
      {
        'Content-Type': 'video/mp4',
        'Content-Length': String(chunk.byteLength),
        'Content-Range': `bytes ${start}-${end - 1}/${total}`,
      },
      Math.max(config.requestTimeoutMs, 120000),
      `TikTok upload chunk ${index + 1}/${totalChunks}`
    );
    if (response.data && typeof response.data === 'object') {
      assertTikTokOk(response.data, `TikTok upload chunk ${index + 1}/${totalChunks}`);
    }
  }
}

interface InitResult {
  publishId: string;
  source: 'PULL_FROM_URL' | 'FILE_UPLOAD';
}

/**
 * Initializes a publish. Tries PULL_FROM_URL first (TikTok downloads the public
 * video itself), then falls back to a direct FILE_UPLOAD of the video bytes.
 */
async function initPublish(
  config: WorkerConfig,
  token: string,
  context: PublishContext,
  endpoint: string,
  postInfo?: Record<string, unknown>
): Promise<InitResult> {
  const credentials = config.credentials.tiktok;

  if (credentials.pullFromUrl && isPublicVideo(context.ad.media.videoUrl)) {
    try {
      const response = await postJson(
        `${TIKTOK_API}${endpoint}`,
        {
          ...(postInfo ? { post_info: postInfo } : {}),
          source_info: {
            source: 'PULL_FROM_URL',
            video_url: context.ad.media.videoUrl,
          },
        },
        authHeaders(token),
        config.requestTimeoutMs,
        'TikTok publish init (PULL_FROM_URL)'
      );
      assertTikTokOk(response.data, 'TikTok publish init (PULL_FROM_URL)');
      const publishId = String(response.data?.data?.publish_id || '');
      if (!publishId) throw new Error('لم يُرجع TikTok معرّف النشر (publish_id)');
      return { publishId, source: 'PULL_FROM_URL' };
    } catch (error) {
      if (error instanceof HttpError && error.status === 401) throw error;
      // Account/privacy errors are not fixed by switching upload method.
      if (isUnauditedPrivacyError(error)) throw error;
      log(
        'tiktok',
        `تعذر PULL_FROM_URL (${errorMessage(error)})، سيتم رفع الفيديو مباشرة.`,
        'warn'
      );
    }
  }

  const video = await downloadVideo(context.ad.media.videoUrl, Math.max(config.requestTimeoutMs, 120000));
  const videoSize = video.data.byteLength;
  // TikTok requires chunk_size between 5MB and 64MB, and it must not exceed
  // the video size; videos under 5MB are uploaded as one full-file chunk.
  const chunkSize =
    videoSize < MIN_CHUNK_BYTES ? videoSize : Math.min(DEFAULT_CHUNK_BYTES, videoSize);
  const totalChunkCount = Math.max(1, Math.ceil(videoSize / chunkSize));

  const response = await postJson(
    `${TIKTOK_API}${endpoint}`,
    {
      ...(postInfo ? { post_info: postInfo } : {}),
      source_info: {
        source: 'FILE_UPLOAD',
        video_size: videoSize,
        chunk_size: chunkSize,
        total_chunk_count: totalChunkCount,
      },
    },
    { ...authHeaders(token), 'Content-Type': 'application/json' },
    config.requestTimeoutMs,
    'TikTok publish init (FILE_UPLOAD)'
  );
  assertTikTokOk(response.data, 'TikTok publish init (FILE_UPLOAD)');

  const publishId = String(response.data?.data?.publish_id || '');
  const uploadUrl = String(response.data?.data?.upload_url || '');
  if (!publishId || !uploadUrl) {
    throw new Error('لم يُرجع TikTok بيانات النشر/الرفع المطلوبة');
  }

  await uploadVideoChunks(uploadUrl, video.data, chunkSize, config);
  return { publishId, source: 'FILE_UPLOAD' };
}

async function waitForPublish(
  config: WorkerConfig,
  token: string,
  publishId: string
): Promise<string> {
  const credentials = config.credentials.tiktok;
  const deadline = Date.now() + credentials.pollTimeoutMs;
  let lastStatus = '';

  while (Date.now() < deadline) {
    const response = await postJson(
      `${TIKTOK_API}/post/publish/status/fetch/`,
      { publish_id: publishId },
      authHeaders(token),
      config.requestTimeoutMs,
      'TikTok publish status'
    );
    assertTikTokOk(response.data, 'TikTok publish status');

    const data = response.data?.data || {};
    lastStatus = String(data.status || '');
    if (lastStatus === 'PUBLISH_COMPLETE' || lastStatus === 'SEND_TO_USER_INBOX') {
      return lastStatus;
    }
    if (lastStatus === 'FAILED') {
      throw new Error(`TikTok فشل نشر الفيديو: ${data.fail_reason || 'FAILED'}`);
    }
    await sleep(credentials.pollIntervalMs);
  }

  throw new Error(
    `انتهت مهلة متابعة نشر TikTok (آخر حالة: ${lastStatus || 'unknown'})`
  );
}

function isScopeOrPrivacyError(error: unknown): boolean {
  const message = errorMessage(error).toLowerCase();
  return [
    'scope',
    'unauthorized',
    'permission',
    'unaudited',
    'privacy',
    'not_authorized',
    'access_token',
    'user_info',
  ].some((needle) => message.includes(needle));
}

/** TikTok blocks unaudited apps from posting publicly: retry as SELF_ONLY. */
function isUnauditedPrivacyError(error: unknown): boolean {
  const message = errorMessage(error);
  return (
    /unaudited_client_can_only_post_to_private_accounts/i.test(message) ||
    /unaudited/i.test(message)
  );
}

async function publishInbox(
  config: WorkerConfig,
  token: string,
  context: PublishContext
): Promise<PublishResult> {
  const { publishId } = await initPublish(
    config,
    token,
    context,
    '/post/publish/inbox/video/init/'
  );
  const status = await waitForPublish(config, token, publishId);
  return published(
    publishId,
    `تم رفع الفيديو إلى صندوق TikTok (الحالة: ${status}). أكمل النشر من تطبيق TikTok.`
  );
}

async function publishWithToken(
  config: WorkerConfig,
  token: string,
  context: PublishContext
): Promise<PublishResult> {
  const credentials = config.credentials.tiktok;

  const publishOnce = async (forceSelfOnly: boolean): Promise<PublishResult> => {
    const creator = await queryCreatorInfo(config, token);
    const privacyLevel = forceSelfOnly ? 'SELF_ONLY' : pickPrivacyLevel(config, creator);

    const postInfo = {
      title: truncateMultiline(context.ad.text, 2200),
      privacy_level: privacyLevel,
      disable_comment: Boolean(creator?.comment_disabled),
      disable_duet: Boolean(creator?.duet_disabled),
      disable_stitch: Boolean(creator?.stitch_disabled),
    };

    const { publishId, source } = await initPublish(
      config,
      token,
      context,
      '/post/publish/video/init/',
      postInfo
    );
    const status = await waitForPublish(config, token, publishId);
    return published(
      publishId,
      `تم نشر فيديو TikTok (${source === 'PULL_FROM_URL' ? 'رابط عام' : 'رفع مباشر'}) بمستوى ${
        privacyLevel === 'SELF_ONLY' ? 'خاص' : 'عام'
      }: ${status}`
    );
  };

  try {
    try {
      return await publishOnce(false);
    } catch (error) {
      if (!isUnauditedPrivacyError(error)) throw error;
      log(
        'tiktok',
        'تطبيق TikTok مازال غير مراجَع (Unaudited): إعادة المحاولة بمستوى الخصوصية SELF_ONLY (خاص).',
        'warn'
      );
      return await publishOnce(true);
    }
  } catch (error) {
    // An unaudited app can only post to a private TikTok account: an inbox
    // draft would also need the video.upload scope and is not a real post.
    if (isUnauditedPrivacyError(error)) throw error;
    if (!credentials.inboxFallback || !isScopeOrPrivacyError(error)) throw error;
    log(
      'tiktok',
      `النشر المباشر غير متاح (${errorMessage(error)})، سيتم الرفع إلى صندوق TikTok بدلاً منه.`,
      'warn'
    );
    return publishInbox(config, token, context);
  }
}

async function publishWithTikTokApi(
  config: WorkerConfig,
  context: PublishContext
): Promise<PublishResult> {
  const credentials = config.credentials.tiktok;
  let token = credentials.accessToken;
  if (!token) token = await refreshAccessToken(config);

  try {
    return await publishWithToken(config, token, context);
  } catch (error) {
    const message = errorMessage(error);
    // A missing scope is not an expired token: do not refresh and retry.
    if (/scope_not_authorized|scope_permission_missed/i.test(message)) throw error;
    const tokenExpired =
      error instanceof HttpError
        ? error.status === 401
        : /access_token|invalid_token|expired|unauthorized/i.test(message);
    if (!tokenExpired || !credentials.refreshToken) throw error;
    log('tiktok', 'انتهت صلاحية توكن TikTok، جاري تجديده وإعادة المحاولة.', 'warn');
    token = await refreshAccessToken(config);
    return publishWithToken(config, token, context);
  }
}

export const tiktokPublisher: Publisher = {
  key: 'tiktok',
  label: 'TikTok',
  requiresVideo: true,

  // Only products with a public HTTPS video URL can be sent to TikTok
  // (relative `/media/...` paths are resolved against STORE_BASE_URL).
  filterProduct: (product: StoreProduct, config: WorkerConfig): boolean =>
    Boolean(getPublicVideo(product, config.storeBaseUrl)),

  publish: async (context: PublishContext, config: WorkerConfig): Promise<PublishResult> => {
    const credentials = config.credentials.tiktok;
    if (config.dryRun) return dryRunResult(config, 'TikTok', context);
    if (!context.ad.media.hasVideo) {
      return skipped('TikTok يتطلب رابط فيديو عام (HTTPS)');
    }

    // 1) Optional webhook / bridge endpoint when explicitly configured.
    if (credentials.webhookUrl || credentials.apiUrl) {
      const payload = {
        source: 'komondi-bots-worker',
        platform: 'tiktok',
        createdAt: new Date().toISOString(),
        product: {
          id: context.product.id,
          title: context.product.title,
          price: context.product.price,
          oldPrice: context.product.oldPrice,
          sku: context.product.sku,
          category: context.product.category,
        },
        caption: context.ad.text,
        videoUrl: context.ad.media.videoUrl,
        imageUrl: context.ad.media.imageUrl,
        link: context.ad.link,
        text: context.ad.text,
      };

      if (credentials.webhookUrl) {
        const response = await postJson(
          credentials.webhookUrl,
          payload,
          {},
          config.requestTimeoutMs,
          'TikTok webhook'
        );
        assertBridgeSuccess(response.data, 'TikTok webhook');
        return published(
          String(response.data?.id || response.data?.publishId || 'webhook'),
          'تم إرسال فيديو TikTok إلى الـ Webhook القابل للضبط'
        );
      }

      if (credentials.apiUrl && credentials.accessToken) {
        const response = await postJson(
          credentials.apiUrl,
          payload,
          { Authorization: `Bearer ${credentials.accessToken}` },
          config.requestTimeoutMs,
          'TikTok API bridge'
        );
        assertBridgeSuccess(response.data, 'TikTok API');
        return published(
          String(response.data?.id || response.data?.publishId || 'api'),
          'تم إرسال فيديو TikTok إلى الـ API القابل للضبط'
        );
      }

      if (credentials.apiUrl) {
        return skipped('TikTok API bridge يتطلب TIKTOK_ACCESS_TOKEN');
      }
    }

    // 2) Direct TikTok Content Posting API (OAuth 2.0 Login Kit token).
    if (credentials.accessToken || credentials.refreshToken) {
      return publishWithTikTokApi(config, context);
    }

    return skipped(
      'TikTok غير مربوط: صرّح الحساب عبر npm run bots:auth:tiktok (Login Kit) أو أضف TIKTOK_WEBHOOK_URL'
    );
  },
};
