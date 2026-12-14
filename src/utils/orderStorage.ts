import { Order, Product } from '../types';

const STORAGE_KEY = 'komondi_orders_v1';
const WEBHOOK_KEY = 'komondi_sheets_webhook_v1';
const LEGACY_STORAGE_KEY = 'oryx_orders_v1';
const PREVIOUS_DEFAULT_WEBHOOK_URL = 'https://script.google.com/macros/s/AKfycbxOApBFluDinG5d-QgdM-6raMqcHT5o8rWzD-Rnep6b8P-irli9-OlcVEpokRLMuO7q4Q/exec';
const DEFAULT_WEBHOOK_URL = 'https://script.google.com/macros/s/AKfycbyERYuaD4X_a5hOqZHZUv0quGeVjSdmgzECKgFoPS8EijVdlbO6C9nMDrI3Ga_bM8HaXA/exec';

export function getSavedOrders(): Order[] {
  try {
    const storedData = localStorage.getItem(STORAGE_KEY);
    const legacyData = storedData ? null : localStorage.getItem(LEGACY_STORAGE_KEY);
    const data = storedData || legacyData;
    if (!data) return [];

    const parsed: unknown = JSON.parse(data);
    if (!Array.isArray(parsed)) return [];

    const orders = parsed as Order[];
    const realOrders = orders.filter(order => !(
      order.id === 'ORD-9842' &&
      order.fullName === 'محمد الشمري' &&
      order.phone === '0501234567'
    ));

    if (legacyData) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(realOrders));
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    } else if (realOrders.length !== orders.length) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(realOrders));
    }
    return realOrders;
  } catch {
    return [];
  }
}

export function getProductSku(product: Product): string {
  return product.sku?.trim() || product.cjProductSku?.trim() || product.specs?.['كود SKU']?.trim() || '';
}

export function createProductSnapshot(product: Product) {
  const productSku = getProductSku(product);
  return {
    title: product.title,
    ...(productSku ? { productSku } : {}),
    ...(product.cjProductId ? { sourceProductId: product.cjProductId } : {}),
    ...(product.productUrl ? { productUrl: product.productUrl } : {}),
    image: product.image,
    description: product.description,
    features: [...product.features],
    ...(product.specs ? { specs: { ...product.specs } } : {})
  };
}

export function saveOrder(newOrder: Omit<Order, 'id' | 'createdAt' | 'status'>): Order {
  const orders = getSavedOrders();
  const order: Order = {
    ...newOrder,
    id: `ORD-${Math.floor(1000 + Math.random() * 9000)}`,
    createdAt: new Date().toISOString(),
    status: 'جديد'
  };

  const updated = [order, ...orders];
  localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));

  // Try to submit to Google Sheets Webhook if configured
  const webhookUrl = getSheetsWebhookUrl();
  if (webhookUrl) {
    fetch(webhookUrl, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(order)
    }).catch(err => console.error('Google Sheets Webhook error:', err));
  }

  return order;
}

export function updateOrderStatus(orderId: string, status: Order['status']): Order[] {
  const orders = getSavedOrders();
  const updated = orders.map(o => o.id === orderId ? { ...o, status } : o);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  return updated;
}

export function deleteOrder(orderId: string): Order[] {
  const orders = getSavedOrders();
  const updated = orders.filter(o => o.id !== orderId);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  return updated;
}

export function getSheetsWebhookUrl(): string {
  const savedUrl = localStorage.getItem(WEBHOOK_KEY);
  if (savedUrl === PREVIOUS_DEFAULT_WEBHOOK_URL) {
    localStorage.setItem(WEBHOOK_KEY, DEFAULT_WEBHOOK_URL);
    return DEFAULT_WEBHOOK_URL;
  }
  return savedUrl || DEFAULT_WEBHOOK_URL;
}

export function saveSheetsWebhookUrl(url: string): void {
  localStorage.setItem(WEBHOOK_KEY, url);
}
