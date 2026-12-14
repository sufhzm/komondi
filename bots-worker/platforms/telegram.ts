import { truncateMultiline } from '../adBuilder';
import type { WorkerConfig } from '../config';
import { postJson } from '../http';
import { errorMessage, log } from '../logger';
import { dryRunResult, published, skipped } from './common';
import type { PublishContext, PublishResult, Publisher } from './types';

interface TelegramResponse {
  ok?: boolean;
  description?: string;
  result?: { message_id?: number };
}

function inlineMarkup(link: string) {
  return {
    inline_keyboard: [[{ text: '🛒 اطلب الآن', url: link }]],
  };
}

async function sendMessage(
  config: WorkerConfig,
  context: PublishContext
): Promise<PublishResult> {
  const credentials = config.credentials.telegram;
  const api = `https://api.telegram.org/bot${credentials.botToken}`;
  const response = await postJson(
    `${api}/sendMessage`,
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

  const data = response.data as TelegramResponse;
  if (data?.ok === false) throw new Error(data.description || 'رفض Telegram الرسالة');
  const messageId = data?.result?.message_id;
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

    const api = `https://api.telegram.org/bot${credentials.botToken}`;
    const caption = truncateMultiline(context.ad.text, 1000);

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
        const data = response.data as TelegramResponse;
        if (data?.ok === false) throw new Error(data.description || 'رفض Telegram الفيديو');
        const messageId = data?.result?.message_id;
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
        const data = response.data as TelegramResponse;
        if (data?.ok === false) throw new Error(data.description || 'رفض Telegram الصورة');
        const messageId = data?.result?.message_id;
        return published(
          messageId ? String(messageId) : undefined,
          'تم نشر الصورة على قناة Telegram مع زر الطلب'
        );
      }

      return await sendMessage(config, context);
    } catch (error) {
      log(
        'telegram',
        `فشل إرسال الوسائط، سيتم إرسال رسالة نصية بدلاً منها: ${errorMessage(error)}`,
        'warn'
      );
      return await sendMessage(config, context);
    }
  },
};
