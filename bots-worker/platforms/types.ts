import type { WorkerConfig } from '../config';
import type { AdContent, PlatformKey, StoreProduct } from '../types';

export interface PublishContext {
  product: StoreProduct;
  ad: AdContent;
}

export interface PublishResult {
  ok: boolean;
  skipped?: boolean;
  dryRun?: boolean;
  reason?: string;
  externalId?: string;
  details?: string;
}

export interface Publisher {
  key: PlatformKey;
  label: string;
  requiresVideo?: boolean;
  /** Optional product filter: e.g. TikTok only accepts products with a video. */
  filterProduct?: (product: StoreProduct, config: WorkerConfig) => boolean;
  publish: (context: PublishContext, config: WorkerConfig) => Promise<PublishResult>;
}
