import type { WorkerConfig } from '../config';
import { getJson, postForm } from '../http';
import { sleep } from '../timing';
import { dryRunResult, published, skipped } from './common';
import type { PublishContext, PublishResult, Publisher } from './types';

function instagramBase(config: WorkerConfig): string {
  return `https://graph.facebook.com/${config.credentials.instagram.graphVersion}/${config.credentials.instagram.userId}`;
}

async function waitForContainer(
  config: WorkerConfig,
  creationId: string
): Promise<void> {
  const token = config.credentials.instagram.accessToken;
  const deadline = Date.now() + config.instagramPollTimeoutMs;

  while (Date.now() < deadline) {
    const response = await getJson(
      `${instagramBase(config)}/${creationId}?fields=status_code,status&access_token=${encodeURIComponent(token)}`,
      {},
      config.requestTimeoutMs,
      'Instagram media status'
    );

    const status = String(response.data?.status_code || '');
    if (status === 'FINISHED') return;
    if (status === 'ERROR' || status === 'EXPIRED') {
      throw new Error(`Instagram container ${status}: ${response.data?.status || ''}`);
    }
    await sleep(config.instagramPollIntervalMs);
  }

  throw new Error('انتهت مهلة تجهيز فيديو Instagram');
}

export const instagramPublisher: Publisher = {
  key: 'instagram',
  label: 'Instagram Reels/Posts',

  publish: async (context: PublishContext, config: WorkerConfig): Promise<PublishResult> => {
    const credentials = config.credentials.instagram;
    if (config.dryRun) return dryRunResult(config, 'Instagram', context);
    if (!credentials.userId || !credentials.accessToken) {
      return skipped('إعدادات Instagram غير مكتملة (IG_USER_ID / IG_ACCESS_TOKEN)');
    }

    const fields: Record<string, string | boolean> = {
      caption: context.ad.text,
      access_token: credentials.accessToken,
    };

    let isVideo = false;
    if (context.ad.media.hasVideo) {
      fields.media_type = 'REELS';
      fields.video_url = context.ad.media.videoUrl;
      fields.share_to_feed = credentials.shareToFeed;
      isVideo = true;
    } else if (context.ad.media.imageUrl) {
      fields.image_url = context.ad.media.imageUrl;
    } else {
      return skipped('لا يوجد فيديو أو صورة صالحة للنشر على Instagram');
    }

    const container = await postForm(
      `${instagramBase(config)}/media`,
      fields,
      {},
      config.requestTimeoutMs,
      'Instagram media container'
    );

    const creationId = String(container.data?.id || '');
    if (!creationId) throw new Error('لم يُرجع Instagram معرّف حاوية الوسائط');

    if (isVideo) {
      await waitForContainer(config, creationId);
    }

    const result = await postForm(
      `${instagramBase(config)}/media_publish`,
      { creation_id: creationId, access_token: credentials.accessToken },
      {},
      config.requestTimeoutMs,
      'Instagram media publish'
    );

    const mediaId = String(result.data?.id || '');
    if (!mediaId) throw new Error('لم يُرجع Instagram معرّف المنشور');

    return published(
      mediaId,
      `تم نشر Instagram ${isVideo ? 'Reel' : 'صورة'}: ${mediaId}`
    );
  },
};
