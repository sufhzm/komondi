import type { WorkerConfig } from '../config';
import { postForm } from '../http';
import { errorMessage, log } from '../logger';
import { dryRunResult, published, skipped } from './common';
import type { PublishContext, PublishResult, Publisher } from './types';

function graphBase(config: WorkerConfig): string {
  return `https://graph.facebook.com/${config.credentials.facebook.graphVersion}/${config.credentials.facebook.pageId}`;
}

/**
 * Facebook Reels upload flow (start -> upload -> finish). If the account does
 * not support it, the caller falls back to a normal page video post.
 */
async function publishReel(config: WorkerConfig, context: PublishContext): Promise<string> {
  const base = graphBase(config);
  const token = config.credentials.facebook.accessToken;

  const start = await postForm(
    `${base}/video_reels`,
    { upload_phase: 'start', access_token: token },
    {},
    config.requestTimeoutMs,
    'Facebook Reels start'
  );

  const videoId = String(start.data?.video_id || '');
  const uploadUrl = String(start.data?.upload_url || '');
  if (!videoId || !uploadUrl) {
    throw new Error('لم يُرجع Facebook معرّف/رابط رفع الـ Reel');
  }

  await postForm(
    uploadUrl,
    { file_url: context.ad.media.videoUrl },
    { Authorization: `OAuth ${token}` },
    config.requestTimeoutMs,
    'Facebook Reels upload'
  );

  await postForm(
    `${base}/video_reels`,
    {
      upload_phase: 'finish',
      video_id: videoId,
      video_state: 'PUBLISHED',
      description: context.ad.text,
      access_token: token,
    },
    {},
    config.requestTimeoutMs,
    'Facebook Reels finish'
  );

  return videoId;
}

export const facebookPublisher: Publisher = {
  key: 'facebook',
  label: 'Facebook Page & Reels',

  publish: async (context: PublishContext, config: WorkerConfig): Promise<PublishResult> => {
    const credentials = config.credentials.facebook;
    if (config.dryRun) return dryRunResult(config, 'Facebook', context);
    if (!credentials.pageId || !credentials.accessToken) {
      return skipped('إعدادات Facebook غير مكتملة (FB_PAGE_ID / FB_PAGE_ACCESS_TOKEN)');
    }

    const base = graphBase(config);
    let postId = '';

    if (context.ad.media.hasVideo && credentials.publishReels) {
      try {
        postId = await publishReel(config, context);
      } catch (error) {
        log(
          'facebook',
          `تعذر نشر Reel، سيتم النشر كفيديو عادي: ${errorMessage(error)}`,
          'warn'
        );
      }
    }

    if (!postId) {
      if (context.ad.media.hasVideo) {
        const result = await postForm(
          `${base}/videos`,
          {
            file_url: context.ad.media.videoUrl,
            description: context.ad.text,
            published: 'true',
            access_token: credentials.accessToken,
          },
          {},
          config.requestTimeoutMs,
          'Facebook video post'
        );
        postId = String(result.data?.id || '');
      } else if (context.ad.media.imageUrl) {
        const result = await postForm(
          `${base}/photos`,
          {
            url: context.ad.media.imageUrl,
            message: context.ad.text,
            published: 'true',
            access_token: credentials.accessToken,
          },
          {},
          config.requestTimeoutMs,
          'Facebook photo post'
        );
        postId = String(result.data?.id || result.data?.post_id || '');
      } else {
        return skipped('لا يوجد فيديو أو صورة صالحة للنشر على Facebook');
      }
    }

    if (!postId) throw new Error('لم يُرجع Facebook معرّف المنشور');

    let details = `تم إنشاء منشور Facebook: ${postId}`;
    if (credentials.commentLink) {
      try {
        await postForm(
          `${base}/${postId}/comments`,
          {
            message: `🛒 اطلب الآن: ${context.ad.link}`,
            access_token: credentials.accessToken,
          },
          {},
          config.requestTimeoutMs,
          'Facebook first comment'
        );
        details += ' + أول تعليق بالرابط';
      } catch (error) {
        log(
          'facebook',
          `تم النشر لكن تعذر إضافة أول تعليق بالرابط: ${errorMessage(error)}`,
          'warn'
        );
        details += ' (تعذر إضافة التعليق الأول)';
      }
    }

    return published(postId, details);
  },
};
