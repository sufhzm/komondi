import type { WorkerConfig } from '../config';
import { postJson } from '../http';
import { errorMessage, log } from '../logger';
import { truncateMultiline } from '../adBuilder';
import { dryRunResult, published, skipped } from './common';
import type { PublishContext, PublishResult, Publisher } from './types';

const CAPTION_LIMIT = 1024;
const TEXT_LIMIT = 4096;

function graphMessagesUrl(config: WorkerConfig, phoneNumberId: string): string {
  const version = config.credentials.facebook.graphVersion || 'v23.0';
  return `https://graph.facebook.com/${version}/${phoneNumberId}/messages`;
}

function mediaKind(
  url: string,
  kind: 'image' | 'video'
): 'image' | 'video' | null {
  if (!/^https?:\/\//i.test(url)) return null;
  const path = url.split('?')[0].toLowerCase();
  if (kind === 'video') {
    return /\.(mp4|mov|3gp)(\?|$)/i.test(path) ? 'video' : null;
  }
  return /\.(jpe?g|png)(\?|$)/i.test(path) ? 'image' : null;
}

function assertBridgeSuccess(data: any, label: string): void {
  if (data && (data.error || data.ok === false || data.success === false)) {
    const detail = data.error || data.message || data;
    throw new Error(`${label}: ${JSON.stringify(detail).slice(0, 300)}`);
  }
}

/**
 * Webhook bridge for a WhatsApp Channel (official Meta APIs do not expose
 * channel posting). A local/remote bridge receives this JSON payload and posts
 * it to the channel.
 */
async function publishViaWebhook(
  context: PublishContext,
  config: WorkerConfig
): Promise<PublishResult> {
  const credentials = config.credentials.whatsapp;
  const headers = credentials.webhookToken
    ? { Authorization: `Bearer ${credentials.webhookToken}` }
    : {};
  const response = await postJson(
    credentials.webhookUrl,
    {
      source: 'komondi-bots-worker',
      platform: 'whatsapp',
      createdAt: new Date().toISOString(),
      product: {
        id: context.product.id,
        title: context.product.title,
        price: context.product.price,
        oldPrice: context.product.oldPrice,
        sku: context.product.sku,
        category: context.product.category,
      },
      text: context.ad.text,
      caption: truncateMultiline(context.ad.text, CAPTION_LIMIT),
      link: context.ad.link,
      imageUrl: context.ad.media.imageUrl,
      videoUrl: context.ad.media.videoUrl,
      hasVideo: context.ad.media.hasVideo,
      recipients: credentials.recipients,
    },
    headers,
    config.requestTimeoutMs,
    'WhatsApp webhook'
  );
  assertBridgeSuccess(response.data, 'WhatsApp webhook');
  return published(
    String(response.data?.id || response.data?.messageId || 'webhook'),
    'تم إرسال إعلان WhatsApp إلى جسر القناة (Webhook)'
  );
}

function buildMessageBody(
  context: PublishContext,
  config: WorkerConfig,
  to: string
): Record<string, unknown> {
  const credentials = config.credentials.whatsapp;
  const base = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
  };

  if (credentials.templateName) {
    // Approved template expected to accept 3 body parameters:
    // {{1}} product title, {{2}} price, {{3}} product link.
    const priceLine = context.ad.discountLabel
      ? `${context.ad.priceLabel} (خصم ${context.ad.discountLabel})`
      : context.ad.priceLabel;
    return {
      ...base,
      type: 'template',
      template: {
        name: credentials.templateName,
        language: { code: credentials.templateLang || 'ar' },
        components: [
          {
            type: 'body',
            parameters: [
              { type: 'text', text: context.ad.productTitle },
              { type: 'text', text: priceLine },
              { type: 'text', text: context.ad.link },
            ],
          },
        ],
      },
    };
  }

  const caption = truncateMultiline(context.ad.text, CAPTION_LIMIT);
  const videoKind = context.ad.media.hasVideo
    ? mediaKind(context.ad.media.videoUrl, 'video')
    : null;
  if (videoKind) {
    return {
      ...base,
      type: 'video',
      video: { link: context.ad.media.videoUrl, caption },
    };
  }

  const imageKind = context.ad.media.imageUrl
    ? mediaKind(context.ad.media.imageUrl, 'image')
    : null;
  if (imageKind) {
    return {
      ...base,
      type: 'image',
      image: { link: context.ad.media.imageUrl, caption },
    };
  }

  // Fallback to a text message with a link preview (also used for WebP images
  // that WhatsApp Cloud API does not accept as direct image links).
  return {
    ...base,
    type: 'text',
    text: {
      preview_url: true,
      body: truncateMultiline(context.ad.text, TEXT_LIMIT),
    },
  };
}

async function publishViaCloudApi(
  context: PublishContext,
  config: WorkerConfig
): Promise<PublishResult> {
  const credentials = config.credentials.whatsapp;
  const recipients = Array.from(new Set(credentials.recipients.map((value) => value.trim())))
    .filter(Boolean)
    .map((value) => value.replace(/^whatsapp:/i, '').replace(/[\s-]/g, ''));

  if (recipients.length === 0) {
    return skipped('WhatsApp Cloud API يتطلب رقم مستلم واحداً على الأقل في WA_TO');
  }

  const url = graphMessagesUrl(config, credentials.phoneNumberId);
  const sent: string[] = [];
  const failures: string[] = [];

  for (const to of recipients) {
    try {
      const response = await postJson(
        url,
        buildMessageBody(context, config, to),
        { Authorization: `Bearer ${credentials.accessToken}` },
        config.requestTimeoutMs,
        `WhatsApp Cloud API (${to})`
      );
      const messageId = String(response.data?.messages?.[0]?.id || '');
      if (!messageId) {
        throw new Error(`استجابة غير متوقعة: ${JSON.stringify(response.data).slice(0, 200)}`);
      }
      sent.push(messageId);
    } catch (error) {
      const message = errorMessage(error);
      failures.push(`${to}: ${message}`);
      log('whatsapp', `تعذر الإرسال إلى ${to}: ${message}`, 'warn');
    }
  }

  if (sent.length === 0) {
    throw new Error(`تعذر إرسال WhatsApp إلى جميع الأرقام — ${failures[0] || 'خطأ غير معروف'}`);
  }

  const templateNote = credentials.templateName
    ? ` (قالب: ${credentials.templateName})`
    : '';
  const failureNote = failures.length > 0 ? ` — فشل ${failures.length} رقم` : '';
  return published(
    sent[0],
    `تم إرسال إعلان WhatsApp إلى ${sent.length}/${recipients.length} رقم${templateNote}${failureNote}`
  );
}

export const whatsappPublisher: Publisher = {
  key: 'whatsapp',
  label: 'WhatsApp Channel / Business',

  publish: async (context: PublishContext, config: WorkerConfig): Promise<PublishResult> => {
    const credentials = config.credentials.whatsapp;
    if (config.dryRun) return dryRunResult(config, 'WhatsApp', context);

    // 1) Webhook bridge takes precedence: it can target a real WhatsApp Channel.
    if (credentials.webhookUrl) {
      return publishViaWebhook(context, config);
    }

    // 2) Official WhatsApp Cloud API (messages to phone numbers / broadcast list).
    if (
      credentials.accessToken &&
      credentials.phoneNumberId &&
      credentials.recipients.length > 0
    ) {
      return publishViaCloudApi(context, config);
    }

    return skipped(
      'WhatsApp غير مربوط: أضف WA_WEBHOOK_URL لقناة واتساب (جسر) أو WA_ACCESS_TOKEN + WA_PHONE_NUMBER_ID + WA_TO لـ WhatsApp Cloud API'
    );
  },
};
