import { errorMessage } from './logger';

export interface HttpResponse {
  status: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: any;
  text: string;
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly body: string,
    message: string
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

interface RequestOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  label?: string;
}

/** fetch + timeout + JSON decoding + a readable error when a platform rejects us. */
export async function request(url: string, options: RequestOptions = {}): Promise<HttpResponse> {
  const label = options.label || `${options.method || 'GET'} ${url}`;
  const timeoutMs = options.timeoutMs && options.timeoutMs > 0 ? options.timeoutMs : 30000;

  let response: Response;
  try {
    response = await fetch(url, {
      method: options.method || 'GET',
      headers: options.headers,
      body: options.body,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw new Error(`${label} — فشل الاتصال: ${errorMessage(error)}`);
  }

  const text = await response.text();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let data: any = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!response.ok) {
    const detail =
      data && typeof data === 'object'
        ? JSON.stringify(data).slice(0, 500)
        : String(data || '').slice(0, 500);
    throw new HttpError(response.status, detail, `${label} — HTTP ${response.status}: ${detail}`);
  }

  return { status: response.status, data, text };
}

export async function postJson(
  url: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any,
  headers: Record<string, string> = {},
  timeoutMs = 30000,
  label = 'POST JSON'
): Promise<HttpResponse> {
  return request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
    body: JSON.stringify(body),
    timeoutMs,
    label,
  });
}

export async function postForm(
  url: string,
  fields: Record<string, string | number | boolean | undefined>,
  headers: Record<string, string> = {},
  timeoutMs = 30000,
  label = 'POST form'
): Promise<HttpResponse> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined || value === null) continue;
    params.set(key, String(value));
  }
  return request(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
      ...headers,
    },
    body: params.toString(),
    timeoutMs,
    label,
  });
}

export async function getJson(
  url: string,
  headers: Record<string, string> = {},
  timeoutMs = 30000,
  label = 'GET JSON'
): Promise<HttpResponse> {
  return request(url, {
    method: 'GET',
    headers: { Accept: 'application/json', ...headers },
    timeoutMs,
    label,
  });
}

/** PUT raw bytes (used by TikTok's chunked video upload). */
export async function putBinary(
  url: string,
  body: Uint8Array,
  headers: Record<string, string> = {},
  timeoutMs = 60000,
  label = 'PUT binary'
): Promise<HttpResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: 'PUT',
      headers,
      body: new Uint8Array(body),
      signal: controller.signal,
    });
    const text = await response.text();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let data: any = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }
    if (!response.ok) {
      throw new HttpError(
        response.status,
        text.slice(0, 500),
        `${label} — HTTP ${response.status}: ${text.slice(0, 500)}`
      );
    }
    return { status: response.status, data, text };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new Error(`${label} — فشل الاتصال: ${errorMessage(error)}`);
  } finally {
    clearTimeout(timer);
  }
}

/** POST a multipart/form-data body (used to upload media files). */
export async function postMultipart(
  url: string,
  form: FormData,
  headers: Record<string, string> = {},
  timeoutMs = 60000,
  label = 'POST multipart'
): Promise<HttpResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: form,
      signal: controller.signal,
    });
    const text = await response.text();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let data: any = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }
    if (!response.ok) {
      throw new HttpError(response.status, text.slice(0, 500), `${label} — HTTP ${response.status}: ${text.slice(0, 500)}`);
    }
    return { status: response.status, data, text };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new Error(`${label} — فشل الاتصال: ${errorMessage(error)}`);
  } finally {
    clearTimeout(timer);
  }
}
