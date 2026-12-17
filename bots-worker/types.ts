/**
 * Shared types for the independent Komondi social bots worker.
 * The worker is intentionally decoupled from the customer-facing storefront.
 */

export type PlatformKey = 'facebook' | 'instagram' | 'telegram' | 'whatsapp' | 'x' | 'tiktok';

export interface ActiveHours {
  /** Opening hour in 24h format (0-23). */
  start: number;
  /** Closing hour in 24h format (0-23). A range such as 22 -> 6 crosses midnight. */
  end: number;
}

/** The subset of a store product that the bots actually need. */
export interface StoreProduct {
  id: string;
  title: string;
  price: number;
  oldPrice?: number;
  image?: string;
  images?: string[];
  videoUrl?: string;
  videoUrls?: string[];
  description?: string;
  features?: string[];
  badge?: string;
  category?: string;
  sku?: string;
  productUrl?: string;
}

export interface AdMedia {
  imageUrl: string;
  videoUrl: string;
  hasVideo: boolean;
}

export interface AdContent {
  productId: string;
  productTitle: string;
  platform: PlatformKey;
  /** Main text/caption for the platform (except X, which uses xText). */
  text: string;
  caption: string;
  hashtags: string;
  link: string;
  xText: string;
  media: AdMedia;
  priceLabel: string;
  oldPriceLabel?: string;
  discountLabel?: string;
  shortDescription: string;
}
