import type { WorkerConfig } from '../config';
import { postJson } from '../http';
import type { StoreProduct } from '../types';
import { dryRunResult, published, skipped } from './common';
import type { PublishContext, PublishResult, Publisher } from './types';

function isPublicVideo(value: unknown): boolean {
  return typeof value === 'string' && /^https?:\/\//i.test(value.trim());
}

function getPublicVideo(product: StoreProduct): string {
  const candidates = [...(product.videoUrls || []), product.videoUrl || ''];
  return candidates.find(isPublicVideo) || '';
}

function assertBridgeSuccess(data: any, label: string): void {
  if (data && (data.error || data.ok === false || data.success === false)) {
    const detail = data.error || data.message || data;
    throw new Error(`${label}: ${JSON.stringify(detail).slice(0, 300)}`);
  }
}

export const tiktokPublisher: Publisher = {
  key: 'tiktok',
  label: 'TikTok',
  requiresVideo: true,

  // Only products with a public video URL can be sent to TikTok.
  filterProduct: (product: StoreProduct): boolean => Boolean(getPublicVideo(product)),

  publish: async (context: PublishContext, config: WorkerConfig): Promise<PublishResult> => {
    const credentials = config.credentials.tiktok;
    if (config.dryRun) return dryRunResult(config, 'TikTok', context);
    if (!context.ad.media.hasVideo) {
      return skipped('TikTok يتطلب رابط فيديو عام (HTTP/HTTPS)');
    }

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

    return skipped(
      'TikTok غير مربوط: أضف TIKTOK_WEBHOOK_URL أو TIKTOK_API_URL + TIKTOK_ACCESS_TOKEN'
    );
  },
};
