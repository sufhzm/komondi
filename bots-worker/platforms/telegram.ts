import { truncateMultiline } from '../adBuilder';
import { PROJECT_ROOT, type WorkerConfig } from '../config';
import fs from 'node:fs';
import path from 'node:path';
import { postJson, postMultipart } from '../http';
import { errorMessage, log } from '../logger';
import { dryRunResult, published, skipped } from './common';
import type { PublishContext, PublishResult, Publisher } from './types';

interface TelegramResponse {
  ok?: boolean;
  description?: string;
  result?: { message_id?: number };
}

/** Telegram bot upload limit for files sent through the Bot API. */
const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

function inlineMarkup(link: string) {
  return {
    inline_keyboard: [[{ text: '🛒 اطلب الآن', url: link }]],
  };
}

function mediaApi(config: WorkerConfig): string {
  return `https://api.telegram.org/bot${config.credentials.telegram.botToken}`;
}

function fileName(url: string, fallback: string): string {
  try {
    const name = new URL(url).pathname.split('/').pop() || '';
    return /\.(mp4|mov|jpg|jpeg|png|webp)$/i.test(name) ? name : fallback;
  } catch {
    return fallback;
  }
}

/** Downloads remote media so it can be uploaded to Telegram directly. */
async function downloadMedia(
  url: string,
  timeoutMs: number
): Promise<{ data: Blob; name: string } | null> {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw new Error(`HTTP ${response.status} عند تحميل الوسائط`);
  const length = Number(response.headers.get('content-length') || 0);
  if (length > MAX_UPLOAD_BYTES) {
    throw new Error(`حجم الوسائط ${Math.round(length / 1024 / 1024)}MB يتجاوز حد Telegram 50MB`);
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.byteLength > MAX_UPLOAD_BYTES) {
    throw new Error(`حجم الوسائط ${Math.round(buffer.byteLength / 1024 / 1024)}MB يتجاوز حد Telegram 50MB`);
  }
  const type = response.headers.get('content-type') || 'application/octet-stream';
  return { data: new Blob([buffer], { type }), name: fileName(url, 'media') };
}

/** Uploads a video/photo file with caption and the order button. */
async function sendMediaFile(
  config: WorkerConfig,
  context: PublishContext,
  kind: 'video' | 'photo'
): Promise<TelegramResponse> {
  const credentials = config.credentials.telegram;
  const url = kind === 'video' ? context.ad.media.videoUrl : context.ad.media.imageUrl;
  const media = await downloadMedia(url, config.requestTimeoutMs);
  if (!media) throw new Error('تعذر تحميل الوسائط');

  const form = new FormData();
  form.set('chat_id', credentials.chatId);
  form.set('caption', truncateMultiline(context.ad.text, 1000));
  form.set('reply_markup', JSON.stringify(inlineMarkup(context.ad.link)));
  form.set('disable_notification', String(credentials.disableNotification));
  if (kind === 'video') {
    form.set('supports_streaming', 'true');
    form.set('video', media.data, media.name.endsWith('.mp4') ? media.name : 'video.mp4');
  } else {
    form.set('photo', media.data, /\.(jpg|jpeg|png|webp)$/i.test(media.name) ? media.name : 'photo.jpg');
  }

  const response = await postMultipart(
    `${mediaApi(config)}/send${kind === 'video' ? 'Video' : 'Photo'}`,
    form,
    {},
    Math.max(config.requestTimeoutMs, 120000),
    `Telegram send${kind === 'video' ? 'Video' : 'Photo'} (upload)`
  );
  return response.data as TelegramResponse;
}

function assertTelegramOk(data: TelegramResponse, label: string): number | undefined {
  if (data?.ok === false) throw new Error(data.description || `رفض Telegram ${label}`);
  return data?.result?.message_id;
}

/** Local branded card used when the product has no working media URL. */
function cardPath(productId: string): string {
  return path.resolve(PROJECT_ROOT, 'assets', 'telegram-cards', `${productId}.png`);
}

/** Uploads a local PNG card as the post photo. */
async function sendLocalCard(
  config: WorkerConfig,
  context: PublishContext
): Promise<TelegramResponse | null> {
  const file = cardPath(context.product.id);
  if (!fs.existsSync(file)) return null;
  const credentials = config.credentials.telegram;
  const form = new FormData();
  form.set('chat_id', credentials.chatId);
  form.set('caption', truncateMultiline(context.ad.text, 1000));
  form.set('reply_markup', JSON.stringify(inlineMarkup(context.ad.link)));
  form.set('disable_notification', String(credentials.disableNotification));
  form.set('photo', new Blob([fs.readFileSync(file)], { type: 'image/png' }), 'card.png');
  const response = await postMultipart(
    `${mediaApi(config)}/sendPhoto`,
    form,
    {},
    Math.max(config.requestTimeoutMs, 60000),
    'Telegram sendPhoto (card)'
  );
  return response.data as TelegramResponse;
}

async function sendMessage(
  config: WorkerConfig,
  context: PublishContext
): Promise<PublishResult> {
  const credentials = config.credentials.telegram;
  const response = await postJson(
    `${mediaApi(config)}/sendMessage`,
    {
      chat_id: credentials.chatId,
      text: truncateMultiline(context.ad.text, 4000),
      reply_markup: inlineMarkup(context.ad.link),
      disable_web_page_preview: true,
      disable_notification: credentials.disableNotification,
    },
    {},
    config.requestTimeoutMs,
    'Telegram sendMessage'
  );

  const messageId = assertTelegramOk(response.data as TelegramResponse, 'الرسالة');
  return published(
    messageId ? String(messageId) : undefined,
    'تم إرسال الإعلان إلى قناة Telegram (رسالة نصية)'
  );
}

export const telegramPublisher: Publisher = {
  key: 'telegram',
  label: 'Telegram Channel',

  publish: async (context: PublishContext, config: WorkerConfig): Promise<PublishResult> => {
    const credentials = config.credentials.telegram;
    if (config.dryRun) return dryRunResult(config, 'Telegram', context);
    if (!credentials.botToken || !credentials.chatId) {
      return skipped('إعدادات Telegram غير مكتملة (TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID)');
    }

    const api = mediaApi(config);
    const caption = truncateMultiline(context.ad.text, 1000);

    // 1) Try letting Telegram fetch the media URL itself (cheapest).
    try {
      if (context.ad.media.hasVideo) {
        const response = await postJson(
          `${api}/sendVideo`,
          {
            chat_id: credentials.chatId,
            video: context.ad.media.videoUrl,
            caption,
            reply_markup: inlineMarkup(context.ad.link),
            supports_streaming: true,
            disable_notification: credentials.disableNotification,
          },
          {},
          config.requestTimeoutMs,
          'Telegram sendVideo'
        );
        const messageId = assertTelegramOk(response.data as TelegramResponse, 'الفيديو');
        return published(
          messageId ? String(messageId) : undefined,
          'تم نشر الفيديو على قناة Telegram مع زر الطلب'
        );
      }

      if (context.ad.media.imageUrl) {
        const response = await postJson(
          `${api}/sendPhoto`,
          {
            chat_id: credentials.chatId,
            photo: context.ad.media.imageUrl,
            caption,
            reply_markup: inlineMarkup(context.ad.link),
            disable_notification: credentials.disableNotification,
          },
          {},
          config.requestTimeoutMs,
          'Telegram sendPhoto'
        );
        const messageId = assertTelegramOk(response.data as TelegramResponse, 'الصورة');
        return published(
          messageId ? String(messageId) : undefined,
          'تم نشر الصورة على قناة Telegram مع زر الطلب'
        );
      }
    } catch (error) {
      log(
        'telegram',
        `فشل إرسال الوسائط بالرابط، سيتم رفع الملف مباشرة: ${errorMessage(error)}`,
        'warn'
      );
    }

    // 2) Upload the media file directly (Telegram servers cannot always fetch
    //    the product CDN URLs).
    try {
      if (context.ad.media.hasVideo || context.ad.media.imageUrl) {
        const kind = context.ad.media.hasVideo ? 'video' : 'photo';
        const data = await sendMediaFile(config, context, kind);
        const messageId = assertTelegramOk(data, kind === 'video' ? 'الفيديو' : 'الصورة');
        return published(
          messageId ? String(messageId) : undefined,
          `تم نشر ${kind === 'video' ? 'الفيديو' : 'الصورة'} على قناة Telegram (رفع مباشر) مع زر الطلب`
        );
      }
    } catch (error) {
      log('telegram', `تعذر رفع الوسائط، سيتم إرسال نص فقط: ${errorMessage(error)}`, 'warn');
    }

    // 3) Branded local card (products whose CDN media is gone).
    try {
      const card = await sendLocalCard(config, context);
      if (card) {
        const messageId = assertTelegramOk(card, 'بطاقة المنتج');
        return published(
          messageId ? String(messageId) : undefined,
          'تم نشر بطاقة المنتج على قناة Telegram مع زر الطلب'
        );
      }
    } catch (error) {
      log('telegram', `تعذر إرسال بطاقة المنتج: ${errorMessage(error)}`, 'warn');
    }

    // 4) Last resort: text message.
    return await sendMessage(config, context);
  },
};
