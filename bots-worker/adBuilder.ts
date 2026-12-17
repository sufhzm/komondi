import type { WorkerConfig } from './config';
import type { AdContent, AdMedia, PlatformKey, StoreProduct } from './types';

const X_LIMIT = 280;
const X_URL_WEIGHT = 23;

function cleanText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function truncateText(value: unknown, maxLength: number): string {
  const text = cleanText(value);
  if (maxLength <= 0) return '';
  const characters = Array.from(text);
  if (characters.length <= maxLength) return text;
  return `${characters.slice(0, Math.max(0, maxLength - 1)).join('').trimEnd()}…`;
}

/** Truncation that preserves the line breaks of a full multi-line caption. */
export function truncateMultiline(value: unknown, maxLength: number): string {
  const text = typeof value === 'string' ? value.replace(/\r\n/g, '\n').trim() : '';
  if (maxLength <= 0) return '';
  const characters = Array.from(text);
  if (characters.length <= maxLength) return text;
  return `${characters.slice(0, Math.max(0, maxLength - 1)).join('').trimEnd()}…`;
}

function formatNumber(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  if (Number.isInteger(rounded)) return String(rounded);
  return rounded.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

export function formatPrice(value: number, currency: string): string {
  return `${formatNumber(value)} ${currency}`;
}

function discountPercent(price: number, oldPrice?: number): number | undefined {
  if (!oldPrice || oldPrice <= price) return undefined;
  const percent = Math.round((1 - price / oldPrice) * 100);
  return percent > 0 && percent < 100 ? percent : undefined;
}

function publicUrl(value: unknown, baseUrl: string): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return '';
  if (/^https?:\/\//i.test(text)) return text;
  if (text.startsWith('//')) return `https:${text}`;
  if (text.startsWith('/')) return `${baseUrl}${text}`;
  // blob:, data:, file: and relative paths without a leading slash cannot be
  // fetched by Facebook/Instagram/Telegram/TikTok servers.
  return '';
}

function pickMedia(product: StoreProduct, config: WorkerConfig): AdMedia {
  const videoCandidates = [...(product.videoUrls || []), product.videoUrl || ''];
  const imageCandidates = [product.image || '', ...(product.images || [])];
  const videoUrl =
    videoCandidates.map((value) => publicUrl(value, config.storeBaseUrl)).find(Boolean) || '';
  const imageUrl =
    imageCandidates.map((value) => publicUrl(value, config.storeBaseUrl)).find(Boolean) || '';

  return { videoUrl, imageUrl, hasVideo: Boolean(videoUrl) };
}

export function buildProductLink(product: StoreProduct, config: WorkerConfig): string {
  const template = config.productUrlTemplate || `${config.storeBaseUrl}/?product={id}`;
  return template
    .replace(/\{id\}/g, encodeURIComponent(product.id))
    .replace(/\{slug\}/g, encodeURIComponent(product.id));
}

function buildBenefit(product: StoreProduct, maxLength: number): string {
  const feature = (product.features || []).map(cleanText).find(Boolean);
  const description = cleanText(product.description);
  const source =
    feature ||
    description ||
    'منتج مختار بعناية بجودة عالية وفائدة عملية للاستخدام اليومي.';
  return truncateText(source, maxLength);
}

function normalizeHashtag(value: unknown): string {
  const text = cleanText(value)
    .replace(/\s+/g, '_')
    .replace(/[^\p{L}\p{N}_]/gu, '');
  return text ? `#${text}` : '';
}

function buildHashtags(product: StoreProduct, config: WorkerConfig): string {
  const tags = [
    ...config.hashtags.map(normalizeHashtag),
    normalizeHashtag(product.category),
  ].filter(Boolean);
  return Array.from(new Set(tags)).slice(0, 8).join(' ');
}

function xLength(value: string): number {
  const urlPattern = /https?:\/\/\S+/gi;
  let total = 0;
  let lastIndex = 0;
  for (const match of value.matchAll(urlPattern)) {
    const index = match.index ?? 0;
    total += weightedLength(value.slice(lastIndex, index)) + X_URL_WEIGHT;
    lastIndex = index + match[0].length;
  }
  return total + weightedLength(value.slice(lastIndex));
}

/** Conservative X weighted length: emoji/CJK count as 2, everything else as 1. */
function weightedLength(value: string): number {
  let total = 0;
  for (const character of value) {
    const codePoint = character.codePointAt(0) || 0;
    const doubleWeighted =
      codePoint >= 0x1f000 ||
      (codePoint >= 0x2e80 && codePoint <= 0x9fff) ||
      (codePoint >= 0xac00 && codePoint <= 0xd7af);
    total += doubleWeighted ? 2 : 1;
  }
  return total;
}

function buildXText(
  title: string,
  priceLine: string,
  benefit: string,
  link: string
): string {
  const footer = `✅ الدفع عند الاستلام\n🛒 ${link}`;
  let fallback = '';

  for (let maxTitle = Math.max(12, Array.from(title).length); maxTitle >= 12; maxTitle -= 6) {
    const header = `🔥 ${truncateText(title, maxTitle)}`;
    const fixed = `${header}\n${priceLine}\n\n`;
    const available = X_LIMIT - xLength(fixed) - xLength(footer) - 1;
    const body = available > 0 ? truncateText(benefit, available) : '';
    const text = body ? `${fixed}${body}\n\n${footer}` : `${header}\n${priceLine}\n\n${footer}`;
    fallback = text;
    if (xLength(text) <= X_LIMIT) return text;
  }

  return truncateText(fallback, X_LIMIT);
}

export function buildAdContent(
  product: StoreProduct,
  platform: PlatformKey,
  config: WorkerConfig
): AdContent {
  const title = cleanText(product.title);
  const priceLabel = formatPrice(product.price, config.currency);
  const oldPriceLabel =
    product.oldPrice && product.oldPrice > product.price
      ? formatPrice(product.oldPrice, config.currency)
      : undefined;
  const discount = discountPercent(product.price, product.oldPrice);
  const discountLabel = discount ? `${discount}%` : undefined;
  const link = buildProductLink(product, config);
  const media = pickMedia(product, config);
  const hashtags = buildHashtags(product, config);
  const benefit = buildBenefit(product, platform === 'x' ? 90 : 200);
  const shortDescription = buildBenefit(product, 160);

  const lines = [`🔥 ${title}`, '', `💰 الثمن: ${priceLabel}`];
  if (oldPriceLabel && discountLabel) {
    lines.push(`❌ الثمن القديم: ${oldPriceLabel}  ←  خصم ${discountLabel}`);
  }
  lines.push('', `✅ ${benefit}`, '', '🚚 الدفع عند الاستلام (COD) والتوصيل لجميع مدن المغرب', '');

  if (platform === 'facebook') {
    lines.push('🛒 اطلب الآن — رابط المنتج في أول تعليق 👇');
  } else if (platform === 'instagram') {
    lines.push('🛒 اطلب الآن — الرابط في البايو (Bio) أو راسلنا في DM');
    lines.push(`🔗 ${link}`);
    lines.push('', hashtags);
  } else if (platform === 'telegram') {
    lines.push(`🛒 اطلب الآن: ${link}`);
  } else if (platform === 'whatsapp') {
    lines.push(`🛒 اطلب الآن: ${link}`);
    lines.push('', hashtags);
  } else if (platform === 'tiktok') {
    lines.push('🛒 اطلب الآن — الرابط في البايو');
    lines.push(`🔗 ${link}`);
    lines.push('', hashtags);
  } else {
    lines.push(`🛒 اطلب الآن: ${link}`);
  }

  const maxLength =
    platform === 'instagram' || platform === 'tiktok'
      ? 2200
      : platform === 'whatsapp'
        ? 1024
        : 5000;
  const text = truncateMultiline(lines.join('\n'), maxLength);
  const priceLine = `💰 ${priceLabel}${discountLabel ? ` (خصم ${discountLabel})` : ''}`;
  const xText = buildXText(title, priceLine, benefit, link);

  return {
    productId: product.id,
    productTitle: title,
    platform,
    text,
    caption: text,
    hashtags,
    link,
    xText,
    media,
    priceLabel,
    oldPriceLabel,
    discountLabel,
    shortDescription,
  };
}
