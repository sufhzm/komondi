import fs from 'node:fs';
import path from 'node:path';
import { initializeApp } from 'firebase/app';
import type { FirebaseApp } from 'firebase/app';
import { collection, getDocs, getFirestore } from 'firebase/firestore';
import { PROJECT_ROOT, type WorkerConfig } from './config';
import type { StoreProduct } from './types';
import { errorMessage, log } from './logger';

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} — انتهت المهلة بعد ${ms}ms`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

function firstString(...values: unknown[]): string {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return '';
}

function toNumber(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string') {
    const parsed = Number.parseFloat(value.replace(/[^\d.,-]/g, '').replace(',', '.'));
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function stripHtml(value: string): string {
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

function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (typeof item === 'string') return stripHtml(item);
      if (item && typeof item === 'object') {
        return stripHtml(firstString((item as Record<string, unknown>).title, (item as Record<string, unknown>).text));
      }
      return '';
    })
    .filter(Boolean);
}

function uniqueStrings(values: unknown[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const text = typeof value === 'string' ? value.trim() : '';
    if (!text || seen.has(text)) continue;
    seen.add(text);
    result.push(text);
  }
  return result;
}

function normalizeProduct(raw: unknown): StoreProduct | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;

  const id = firstString(source.id, source.cjProductId, source.sku, source.cjProductSku);
  const title = stripHtml(firstString(source.title, source.name, source.productName));
  const price = toNumber(source.price ?? source.sellPrice ?? source.unitPrice ?? source.productPrice);
  if (!id || !title || !(price > 0)) return null;

  const images = uniqueStrings([
    ...stringArray(source.images),
    source.image,
    ...stringArray(source.gallery),
  ]);
  const videoUrls = uniqueStrings([
    ...stringArray(source.videoUrls),
    source.videoUrl,
    source.video,
  ]);
  const oldPriceRaw = toNumber(
    source.oldPrice ?? source.originalPrice ?? source.compareAtPrice ?? source.cjOriginalPrice
  );

  return {
    id,
    title,
    price,
    ...(oldPriceRaw > price ? { oldPrice: oldPriceRaw } : {}),
    ...(images[0] ? { image: images[0] } : {}),
    ...(images.length > 0 ? { images } : {}),
    ...(videoUrls[0] ? { videoUrl: videoUrls[0] } : {}),
    ...(videoUrls.length > 0 ? { videoUrls } : {}),
    description: stripHtml(firstString(source.description, source.subtitle, source.shortDescription)),
    features: stringArray(source.features),
    badge: firstString(source.badge) || undefined,
    category: firstString(source.category) || undefined,
    sku: firstString(source.sku, source.cjProductSku) || undefined,
    productUrl: firstString(source.productUrl) || undefined,
  };
}

function extractProducts(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== 'object') return [];
  const source = payload as Record<string, unknown>;
  if (Array.isArray(source.products)) return source.products;
  if (Array.isArray(source.data)) return source.data;
  const data = source.data as Record<string, unknown> | undefined;
  if (data && Array.isArray(data.list)) return data.list;
  if (Array.isArray(source.list)) return source.list;
  return [];
}

/**
 * Loads products from the store API first, then from a local JSON export, then
 * directly from the same Firestore project used by the storefront. This keeps
 * the bots independent: the storefront may be closed and the worker can still
 * read the cloud catalogue.
 */
export class ProductSource {
  private cache: { at: number; products: StoreProduct[] } | null = null;
  private inflight: Promise<StoreProduct[]> | null = null;
  private firebaseApp: FirebaseApp | null = null;

  constructor(private readonly config: WorkerConfig) {}

  async getProducts(force = false): Promise<StoreProduct[]> {
    const ttl = Math.max(0, this.config.productCacheSeconds) * 1000;
    if (!force && this.cache && Date.now() - this.cache.at < ttl) {
      return this.cache.products;
    }
    // Several bots may start at the same second: share one catalogue request.
    if (!force && this.inflight) return this.inflight;

    const load = this.loadProducts();
    this.inflight = load;
    try {
      return await load;
    } finally {
      if (this.inflight === load) this.inflight = null;
    }
  }

  private async loadProducts(): Promise<StoreProduct[]> {
    const attempts: Array<[string, () => Promise<StoreProduct[]>]> = [
      ['api', () => this.fromApi()],
      ['file', async () => this.fromFile()],
      ['firestore', () => this.fromFirestore()],
    ];

    let lastError: unknown = null;
    for (const [label, load] of attempts) {
      try {
        const products = await load();
        if (products.length > 0) {
          this.cache = { at: Date.now(), products };
          if (label === 'api') {
            log('products', `تم تحميل ${products.length} منتج من ${this.config.productsApiUrl}`);
          } else {
            log('products', `تم استخدام المصدر الاحتياطي "${label}" (${products.length} منتج)`, 'warn');
          }
          return products;
        }
        lastError = new Error(`المصدر ${label} أعاد قائمة فارغة`);
      } catch (error) {
        lastError = error;
        log('products', `المصدر ${label} غير متاح: ${errorMessage(error)}`, 'warn');
      }
    }

    throw new Error(`تعذر جلب المنتجات من جميع المصادر. آخر خطأ: ${errorMessage(lastError)}`);
  }

  private async fromApi(): Promise<StoreProduct[]> {
    const response = await fetch(this.config.productsApiUrl, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(this.config.requestTimeoutMs),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    return extractProducts(payload)
      .map(normalizeProduct)
      .filter((product): product is StoreProduct => Boolean(product));
  }

  private async fromFile(): Promise<StoreProduct[]> {
    const candidates = uniqueStrings([
      this.config.productsFile,
      path.resolve(PROJECT_ROOT, 'src/data/savedProducts.json'),
      path.resolve(PROJECT_ROOT, 'bots-worker/products.json'),
      path.resolve(PROJECT_ROOT, 'products.json'),
    ]);

    for (const filePath of candidates) {
      if (!fs.existsSync(filePath)) continue;
      try {
        const payload = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
        const products = extractProducts(payload)
          .map(normalizeProduct)
          .filter((product): product is StoreProduct => Boolean(product));
        if (products.length > 0) {
          log('products', `تم قراءة ${products.length} منتج من الملف المحلي: ${filePath}`);
          return products;
        }
      } catch (error) {
        log('products', `تعذر قراءة الملف ${filePath}: ${errorMessage(error)}`, 'warn');
      }
    }
    return [];
  }

  private async fromFirestore(): Promise<StoreProduct[]> {
    if (!fs.existsSync(this.config.firebaseConfigPath)) {
      throw new Error(`ملف إعدادات Firebase غير موجود: ${this.config.firebaseConfigPath}`);
    }

    const firebaseConfig = JSON.parse(fs.readFileSync(this.config.firebaseConfigPath, 'utf-8'));
    if (!firebaseConfig.projectId || !firebaseConfig.apiKey) {
      throw new Error('إعدادات Firebase ناقصة (projectId/apiKey)');
    }

    if (!this.firebaseApp) {
      this.firebaseApp = initializeApp(firebaseConfig, `komondi-bots-worker-${process.pid}`);
    }

    const db = getFirestore(this.firebaseApp, firebaseConfig.firestoreDatabaseId || '(default)');
    const snapshot = await withTimeout(
      getDocs(collection(db, 'products')),
      this.config.requestTimeoutMs,
      'Firestore products'
    );

    return snapshot.docs
      .map((docSnap) => {
        const data = docSnap.data();
        return normalizeProduct({ ...data, id: data?.id || docSnap.id });
      })
      .filter((product): product is StoreProduct => Boolean(product));
  }
}
