import type { PlatformKey } from '../types';
import { facebookPublisher } from './facebook';
import { instagramPublisher } from './instagram';
import { telegramPublisher } from './telegram';
import { tiktokPublisher } from './tiktok';
import type { Publisher } from './types';
import { whatsappPublisher } from './whatsapp';
import { xPublisher } from './x';

/** Exactly one independent bot per platform (1 bot = 1 platform). */
export const PUBLISHERS: Record<PlatformKey, Publisher> = {
  facebook: facebookPublisher,
  instagram: instagramPublisher,
  telegram: telegramPublisher,
  whatsapp: whatsappPublisher,
  x: xPublisher,
  tiktok: tiktokPublisher,
};
