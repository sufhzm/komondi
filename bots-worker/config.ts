import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readTokenField } from './tokenStore';
import type { ActiveHours, PlatformKey } from './types';

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** Repository root (D:\KOMONDI). */
export const PROJECT_ROOT = path.resolve(HERE, '..');

// Load the store's .env first, then allow bots-worker/.env to override it.
dotenv.config({ path: path.resolve(PROJECT_ROOT, '.env'), quiet: true });
dotenv.config({ path: path.resolve(HERE, '.env'), override: true, quiet: true });

const CLI_ARGS = new Set(process.argv.slice(2));

export const CLI = {
  once: CLI_ARGS.has('--once'),
  help: CLI_ARGS.has('--help') || CLI_ARGS.has('-h'),
  /** --dry-run forces simulation, --live forces real publishing, otherwise DRY_RUN env is used. */
  dryRun: CLI_ARGS.has('--dry-run') ? true : CLI_ARGS.has('--live') ? false : undefined,
};

export const PLATFORM_KEYS: PlatformKey[] = [
  'facebook',
  'instagram',
  'telegram',
  'whatsapp',
  'x',
  'tiktok',
];

export const PLATFORM_LABELS: Record<PlatformKey, string> = {
  facebook: 'Facebook Page & Reels',
  instagram: 'Instagram Reels/Posts',
  telegram: 'Telegram Channel',
  whatsapp: 'WhatsApp Channel / Business',
  x: 'X (Twitter)',
  tiktok: 'TikTok',
};

export interface BotSettings {
  key: PlatformKey;
  label: string;
  enabled: boolean;
  minMinutes: number;
  maxMinutes: number;
  activeHours: ActiveHours;
  recentProductLimit: number;
}

export interface FacebookCredentials {
  pageId: string;
  accessToken: string;
  graphVersion: string;
  publishReels: boolean;
  commentLink: boolean;
}

export interface InstagramCredentials {
  userId: string;
  accessToken: string;
  graphVersion: string;
  shareToFeed: boolean;
}

export interface TelegramCredentials {
  botToken: string;
  chatId: string;
  disableNotification: boolean;
}

export interface XCredentials {
  apiKey: string;
  apiSecret: string;
  accessToken: string;
  accessTokenSecret: string;
  apiUrl: string;
  /** OAuth 2.0 user-context credentials (required for apps created after 2026-12-01). */
  oauth2AccessToken: string;
  oauth2RefreshToken: string;
  clientId: string;
  clientSecret: string;
}

export interface TikTokCredentials {
  accessToken: string;
  refreshToken: string;
  openId: string;
  clientKey: string;
  clientSecret: string;
  webhookUrl: string;
  apiUrl: string;
  /** PUBLIC_TO_EVERYONE, MUTUAL_FOLLOW_FRIENDS, FOLLOWER_OF_CREATOR or SELF_ONLY. */
  privacyLevel: string;
  /** PULL_FROM_URL first (fast), then FILE_UPLOAD as a fallback. */
  pullFromUrl: boolean;
  /** With the video.upload scope, upload to the creator's inbox instead of failing. */
  inboxFallback: boolean;
  pollIntervalMs: number;
  pollTimeoutMs: number;
}

export interface WhatsAppCredentials {
  accessToken: string;
  phoneNumberId: string;
  recipients: string[];
  templateName: string;
  templateLang: string;
  webhookUrl: string;
  webhookToken: string;
}

export interface PlatformCredentials {
  facebook: FacebookCredentials;
  instagram: InstagramCredentials;
  telegram: TelegramCredentials;
  whatsapp: WhatsAppCredentials;
  x: XCredentials;
  tiktok: TikTokCredentials;
}

export interface WorkerConfig {
  dryRun: boolean;
  once: boolean;
  timeZone: string;
  brandName: string;
  currency: string;
  hashtags: string[];
  storeBaseUrl: string;
  productsApiUrl: string;
  productUrlTemplate: string;
  stateFile: string;
  settingsFile: string;
  workerPidFile: string;
  workerLogFile: string;
  productsFile: string;
  firebaseConfigPath: string;
  productCacheSeconds: number;
  requestTimeoutMs: number;
  instagramPollIntervalMs: number;
  instagramPollTimeoutMs: number;
  initialJitterMaxSeconds: number;
  logAdText: boolean;
  /** BOTS_PLATFORMS filter, empty means all platforms are allowed. */
  allowedPlatforms: PlatformKey[];
  bots: Record<PlatformKey, BotSettings>;
  credentials: PlatformCredentials;
}

function str(name: string, fallback = ''): string {
  const value = process.env[name];
  if (value === undefined) return fallback;
  const trimmed = value.trim();
  return trimmed === '' ? fallback : trimmed;
}

function bool(name: string, fallback: boolean): boolean {
  const value = process.env[name];
  if (value === undefined || value.trim() === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'enabled', 'oui'].includes(value.trim().toLowerCase());
}

function int(name: string, fallback: number, min: number, max: number): number {
  const value = process.env[name];
  if (value === undefined || value.trim() === '') return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function list(name: string, fallback: string[]): string[] {
  const value = process.env[name];
  if (value === undefined || value.trim() === '') return fallback;
  return value
    .split(/[,\s]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function resolveFromRoot(value: string): string {
  return path.isAbsolute(value) ? value : path.resolve(PROJECT_ROOT, value);
}

function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/, '');
}

/**
 * Reads the access/refresh token saved by bots-worker/oauthServer.ts after the
 * TikTok Login Kit authorization, so the worker can publish without extra env
 * vars. The open_id is stored in the same file by the callback server.
 */
function readTikTokTokenFile(field: string, expiryField = 'expires_in'): string {
  return readTokenField('tiktok-token.json', field, expiryField);
}

function readCredentials(): PlatformCredentials {
  const graphVersion = str('META_GRAPH_VERSION', 'v23.0');

  return {
    facebook: {
      pageId: str('FB_PAGE_ID', readTokenField('meta-token.json', 'pageId', '')),
      accessToken: str(
        'FB_PAGE_ACCESS_TOKEN',
        readTokenField('meta-token.json', 'pageAccessToken', '')
      ),
      graphVersion,
      publishReels: bool('FB_PUBLISH_REELS', true),
      commentLink: bool('FB_COMMENT_LINK', true),
    },
    instagram: {
      userId: str('IG_USER_ID', readTokenField('meta-token.json', 'instagramUserId', '')),
      accessToken: str(
        'IG_ACCESS_TOKEN',
        readTokenField('meta-token.json', 'instagramAccessToken', '')
      ),
      graphVersion,
      shareToFeed: bool('IG_SHARE_TO_FEED', true),
    },
    telegram: {
      botToken: str('TELEGRAM_BOT_TOKEN', str('TG_BOT_TOKEN')),
      chatId: str('TELEGRAM_CHAT_ID', str('TG_CHAT_ID')),
      disableNotification: bool('TELEGRAM_DISABLE_NOTIFICATION', false),
    },
    whatsapp: {
      accessToken: str('WHATSAPP_ACCESS_TOKEN', str('WA_ACCESS_TOKEN')),
      phoneNumberId: str('WHATSAPP_PHONE_NUMBER_ID', str('WA_PHONE_NUMBER_ID')),
      recipients: list('WHATSAPP_TO', list('WA_TO', [])),
      templateName: str('WHATSAPP_TEMPLATE_NAME', str('WA_TEMPLATE_NAME')),
      templateLang: str('WHATSAPP_TEMPLATE_LANG', str('WA_TEMPLATE_LANG', 'ar')),
      webhookUrl: str('WHATSAPP_WEBHOOK_URL', str('WA_WEBHOOK_URL')),
      webhookToken: str('WHATSAPP_WEBHOOK_TOKEN', str('WA_WEBHOOK_TOKEN')),
    },
    x: {
      apiKey: str('X_API_KEY', str('TWITTER_API_KEY')),
      apiSecret: str('X_API_SECRET', str('TWITTER_API_SECRET')),
      accessToken: str('X_ACCESS_TOKEN', str('TWITTER_ACCESS_TOKEN')),
      accessTokenSecret: str('X_ACCESS_TOKEN_SECRET', str('TWITTER_ACCESS_TOKEN_SECRET')),
      apiUrl: str('X_API_URL', 'https://api.x.com/2/tweets'),
      oauth2AccessToken: str('X_OAUTH2_ACCESS_TOKEN', readTokenField('x-token.json', 'access_token')),
      oauth2RefreshToken: str('X_OAUTH2_REFRESH_TOKEN', readTokenField('x-token.json', 'refresh_token', '')),
      clientId: str('X_CLIENT_ID'),
      clientSecret: str('X_CLIENT_SECRET'),
    },
    tiktok: {
      accessToken: str('TIKTOK_ACCESS_TOKEN', readTikTokTokenFile('access_token')),
      refreshToken: str(
        'TIKTOK_REFRESH_TOKEN',
        readTikTokTokenFile('refresh_token', 'refresh_expires_in')
      ),
      openId: str('TIKTOK_OPEN_ID', readTikTokTokenFile('open_id', '')),
      clientKey: str('TIKTOK_CLIENT_KEY'),
      clientSecret: str('TIKTOK_CLIENT_SECRET'),
      webhookUrl: str('TIKTOK_WEBHOOK_URL'),
      apiUrl: str('TIKTOK_API_URL'),
      privacyLevel: str('TIKTOK_PRIVACY_LEVEL', 'PUBLIC_TO_EVERYONE'),
      pullFromUrl: bool('TIKTOK_PULL_FROM_URL', true),
      inboxFallback: bool('TIKTOK_INBOX_FALLBACK', true),
      pollIntervalMs: int('TIKTOK_POLL_INTERVAL_MS', 5000, 1000, 60000),
      pollTimeoutMs: int('TIKTOK_POLL_TIMEOUT_MS', 180000, 30000, 600000),
    },
  };
}

export function platformHasCredentials(key: PlatformKey, credentials: PlatformCredentials): boolean {
  switch (key) {
    case 'facebook':
      return Boolean(credentials.facebook.pageId && credentials.facebook.accessToken);
    case 'instagram':
      return Boolean(credentials.instagram.userId && credentials.instagram.accessToken);
    case 'telegram':
      return Boolean(credentials.telegram.botToken && credentials.telegram.chatId);
    case 'whatsapp':
      return Boolean(
        credentials.whatsapp.webhookUrl ||
          (credentials.whatsapp.accessToken &&
            credentials.whatsapp.phoneNumberId &&
            credentials.whatsapp.recipients.length > 0)
      );
    case 'x':
      return Boolean(
        credentials.x.oauth2AccessToken ||
          credentials.x.oauth2RefreshToken ||
          (credentials.x.apiKey &&
            credentials.x.apiSecret &&
            credentials.x.accessToken &&
            credentials.x.accessTokenSecret)
      );
    case 'tiktok':
      return Boolean(
        credentials.tiktok.accessToken ||
          credentials.tiktok.refreshToken ||
          credentials.tiktok.webhookUrl ||
          credentials.tiktok.apiUrl
      );
    default:
      return false;
  }
}

const DEFAULT_BOTS: Record<PlatformKey, { min: number; max: number; start: number; end: number }> = {
  facebook: { min: 60, max: 180, start: 9, end: 23 },
  instagram: { min: 90, max: 240, start: 9, end: 23 },
  telegram: { min: 45, max: 120, start: 8, end: 23 },
  whatsapp: { min: 60, max: 180, start: 9, end: 23 },
  x: { min: 60, max: 180, start: 9, end: 23 },
  tiktok: { min: 120, max: 300, start: 10, end: 22 },
};

const ENV_PREFIXES: Record<PlatformKey, string> = {
  facebook: 'FB',
  instagram: 'IG',
  telegram: 'TG',
  whatsapp: 'WA',
  x: 'X',
  tiktok: 'TIKTOK',
};

function buildBotSettings(
  key: PlatformKey,
  credentials: PlatformCredentials,
  dryRun: boolean,
  platformFilter: string[]
): BotSettings {
  const prefix = ENV_PREFIXES[key];
  const defaults = DEFAULT_BOTS[key];
  const explicitEnabled = process.env[`${prefix}_ENABLED`];
  const hasCredentials = platformHasCredentials(key, credentials);

  let enabled = dryRun || hasCredentials;
  if (explicitEnabled !== undefined && explicitEnabled.trim() !== '') {
    enabled = bool(`${prefix}_ENABLED`, enabled);
  }
  if (platformFilter.length > 0 && !platformFilter.includes(key)) {
    enabled = false;
  }

  const defaultMin = int('BOTS_DEFAULT_MIN_MINUTES', defaults.min, 1, 10080);
  const defaultMax = int('BOTS_DEFAULT_MAX_MINUTES', defaults.max, 1, 10080);
  const minMinutes = int(`${prefix}_MIN_MINUTES`, defaultMin, 1, 10080);
  const maxMinutes = Math.max(minMinutes, int(`${prefix}_MAX_MINUTES`, defaultMax, 1, 10080));

  return {
    key,
    label: PLATFORM_LABELS[key],
    enabled,
    minMinutes,
    maxMinutes,
    activeHours: {
      start: int(
        `${prefix}_ACTIVE_START`,
        int('BOTS_DEFAULT_ACTIVE_START', defaults.start, 0, 23),
        0,
        23
      ),
      end: int(`${prefix}_ACTIVE_END`, int('BOTS_DEFAULT_ACTIVE_END', defaults.end, 0, 23), 0, 23),
    },
    recentProductLimit: int(`${prefix}_RECENT_LIMIT`, 5, 1, 50),
  };
}

export function loadConfig(): WorkerConfig {
  const dryRun = CLI.dryRun ?? bool('DRY_RUN', true);

  const rawBaseUrl = str('STORE_BASE_URL', str('APP_URL', 'http://localhost:3001'));
  const storeBaseUrl = trimTrailingSlash(
    /^https?:\/\//i.test(rawBaseUrl) ? rawBaseUrl : 'http://localhost:3001'
  );

  const credentials = readCredentials();
  const platformFilter = list('BOTS_PLATFORMS', []).map((item) => item.toLowerCase());

  const bots = Object.fromEntries(
    PLATFORM_KEYS.map((key) => [key, buildBotSettings(key, credentials, dryRun, platformFilter)])
  ) as Record<PlatformKey, BotSettings>;

  const hashtags = list('BOTS_HASHTAGS', [
    '#المغرب',
    '#الدفع_عند_الاستلام',
    '#تسوق_اونلاين',
    '#عروض',
    '#Komondi',
  ]).map((tag) => (tag.startsWith('#') ? tag : `#${tag}`));

  const timeZone = str('BOTS_TIMEZONE', 'Africa/Casablanca');

  return {
    dryRun,
    once: CLI.once,
    timeZone,
    brandName: str('STORE_BRAND_NAME', 'Komondi'),
    currency: str('STORE_CURRENCY', 'درهم'),
    hashtags,
    storeBaseUrl,
    productsApiUrl: str('PRODUCTS_API_URL', `${storeBaseUrl}/api/products`),
    productUrlTemplate: str('PRODUCT_URL_TEMPLATE', `${storeBaseUrl}/?product={id}`),
    stateFile: resolveFromRoot(str('BOTS_STATE_FILE', 'bots-worker/state.json')),
    settingsFile: resolveFromRoot(str('BOTS_SETTINGS_FILE', 'bots-worker/settings.json')),
    workerPidFile: resolveFromRoot(str('BOTS_PID_FILE', 'bots-worker/worker.pid')),
    workerLogFile: resolveFromRoot(str('BOTS_LOG_FILE', 'bots-worker/worker.log')),
    productsFile: resolveFromRoot(str('BOTS_PRODUCTS_FILE', 'src/data/savedProducts.json')),
    firebaseConfigPath: resolveFromRoot(str('BOTS_FIREBASE_CONFIG', 'firebase-applet-config.json')),
    productCacheSeconds: int('BOTS_PRODUCT_CACHE_SECONDS', 60, 0, 3600),
    requestTimeoutMs: int('BOTS_REQUEST_TIMEOUT_MS', 30000, 5000, 120000),
    instagramPollIntervalMs: int('IG_POLL_INTERVAL_MS', 5000, 1000, 60000),
    instagramPollTimeoutMs: int('IG_POLL_TIMEOUT_MS', 180000, 30000, 600000),
    initialJitterMaxSeconds: int('BOTS_INITIAL_JITTER_SECONDS', 180, 0, 3600),
    logAdText: bool('BOTS_LOG_AD_TEXT', true),
    allowedPlatforms:
      platformFilter.length > 0
        ? PLATFORM_KEYS.filter((key) => platformFilter.includes(key))
        : [...PLATFORM_KEYS],
    bots,
    credentials,
  };
}
