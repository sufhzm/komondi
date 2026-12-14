import type { WorkerConfig } from '../config';
import type { PublishContext, PublishResult } from './types';

export function skipped(reason: string): PublishResult {
  return { ok: false, skipped: true, reason };
}

export function failed(reason: string): PublishResult {
  return { ok: false, skipped: false, reason };
}

export function published(externalId?: string, details?: string): PublishResult {
  return { ok: true, externalId, details };
}

export function dryRunResult(
  config: WorkerConfig,
  platform: string,
  context: PublishContext
): PublishResult {
  const mediaLabel = context.ad.media.hasVideo
    ? 'فيديو'
    : context.ad.media.imageUrl
      ? 'صورة'
      : 'بدون وسائط';
  return {
    ok: true,
    dryRun: true,
    externalId: `dry-run:${platform.toLowerCase()}`,
    details: `DRY_RUN — لم يُرسل أي طلب إلى ${platform}. الوسائط: ${mediaLabel}`,
  };
}

export function hasPublicVideo(context: PublishContext): boolean {
  return Boolean(context.ad.media.videoUrl);
}

export function hasPublicImage(context: PublishContext): boolean {
  return Boolean(context.ad.media.imageUrl);
}
