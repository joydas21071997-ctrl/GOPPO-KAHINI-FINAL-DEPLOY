import crypto from 'node:crypto';

export type CashfreeEnvironment = 'production' | 'sandbox';

export interface CashfreeCreateOrderParams {
  keyId: string;
  keySecret: string;
  cashfreeEnv: CashfreeEnvironment;
  orderId: string;
  amountInr: number;
  customerId: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  returnUrl?: string;
  notifyUrl?: string;
  orderNote?: string;
}

export interface CashfreeCreateOrderResult {
  cfOrderId: string;
  orderId: string;
  paymentSessionId: string;
  orderStatus: string;
}

export interface CashfreeOrderDetails {
  cf_order_id?: string | number;
  order_id?: string;
  order_amount?: number;
  order_currency?: string;
  order_status?: string;
  payment_session_id?: string;
}

export interface CashfreePaymentItem {
  cf_payment_id?: string | number;
  payment_status?: string;
  payment_amount?: number;
  payment_currency?: string;
  payment_group?: string;
  payment_time?: string;
}

const CASHFREE_API_VERSION = '2023-08-01';
const CASHFREE_TIMEOUT_MS = 12_000;

export function detectCashfreeEnvironment(
  keySecret: string,
  explicitEnv?: string,
  isProductionFallback = true,
): CashfreeEnvironment {
  const normEnv = (explicitEnv || '').trim().toLowerCase();
  if (normEnv === 'sandbox' || normEnv === 'test') return 'sandbox';
  if (normEnv === 'production' || normEnv === 'prod' || normEnv === 'live') return 'production';

  const secret = (keySecret || '').trim();
  if (secret.includes('_prod_')) return 'production';
  if (secret.includes('_test_') || secret.includes('sandbox')) return 'sandbox';

  return isProductionFallback ? 'production' : 'sandbox';
}

const ALLOWED_CASHFREE_HOSTS = new Set(['api.cashfree.com', 'sandbox.cashfree.com']);

export function getCashfreeBaseUrl(env: CashfreeEnvironment, explicitApiUrl?: string): string {
  const candidate = (explicitApiUrl || process.env.CASHFREE_API_URL || '').trim().replace(/\/+$/, '');
  if (candidate) {
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'https:' && ALLOWED_CASHFREE_HOSTS.has(parsed.hostname.toLowerCase())) {
        const cleanPath = parsed.pathname.replace(/\/+$/, '') || '/pg';
        return `${parsed.origin}${cleanPath}`;
      }
    } catch {
      // Fall back to canonical environment URL
    }
  }
  return env === 'sandbox' ? 'https://sandbox.cashfree.com/pg' : 'https://api.cashfree.com/pg';
}

function sanitizeCustomerId(raw: string): string {
  const clean = (raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/^_+/, '')
    .slice(0, 48);
  return clean || `cust_${crypto.randomBytes(4).toString('hex')}`;
}

/**
 * Normalize and validate an Indian mobile number.
 * Accepts 10 digits starting with 6-9, optionally prefixed with +91/91 or 0.
 * Returns the canonical 10-digit number, or null when invalid.
 */
export function normalizeIndianMobile(raw?: string | null): string | null {
  const digits = (raw || '').replace(/\D/g, '');
  let ten = digits;
  if (digits.length === 12 && digits.startsWith('91')) {
    ten = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    ten = digits.slice(1);
  }
  if (ten.length !== 10) return null;
  if (!/^[6-9]\d{9}$/.test(ten)) return null;
  return ten;
}

function sanitizeCustomerPhone(raw?: string): string {
  const phone = normalizeIndianMobile(raw);
  if (!phone) {
    throw new Error('A valid Indian mobile number is required for Cashfree checkout.');
  }
  return phone;
}

export async function createCashfreeOrder(
  params: CashfreeCreateOrderParams,
): Promise<CashfreeCreateOrderResult> {
  const baseUrl = getCashfreeBaseUrl(params.cashfreeEnv);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CASHFREE_TIMEOUT_MS);

  const orderMeta: Record<string, string> = {};
  if (params.returnUrl && (params.cashfreeEnv === 'sandbox' || params.returnUrl.startsWith('https://'))) {
    orderMeta.return_url = params.returnUrl;
  }
  if (params.notifyUrl && params.notifyUrl.startsWith('https://')) {
    orderMeta.notify_url = params.notifyUrl;
  }

  const bodyPayload: Record<string, unknown> = {
    order_id: params.orderId,
    order_amount: Number(params.amountInr.toFixed(2)),
    order_currency: 'INR',
    customer_details: {
      customer_id: sanitizeCustomerId(params.customerId),
      ...(params.customerName ? { customer_name: params.customerName.trim().slice(0, 100) } : {}),
      ...(params.customerEmail ? { customer_email: params.customerEmail.trim().slice(0, 150) } : {}),
      customer_phone: sanitizeCustomerPhone(params.customerPhone),
    },
    ...(Object.keys(orderMeta).length > 0 ? { order_meta: orderMeta } : {}),
    ...(params.orderNote ? { order_note: params.orderNote.trim().slice(0, 200) } : {}),
  };

  try {
    const res = await fetch(`${baseUrl}/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-version': CASHFREE_API_VERSION,
        'x-client-id': params.keyId,
        'x-client-secret': params.keySecret,
      },
      body: JSON.stringify(bodyPayload),
      signal: controller.signal,
    });

    const data = (await res.json().catch(() => ({}))) as CashfreeOrderDetails & {
      message?: string;
      code?: string;
    };

    if (!res.ok || !data.payment_session_id) {
      const reason = data.message || data.code || `Cashfree API HTTP ${res.status}`;
      throw new Error(reason);
    }

    return {
      cfOrderId: String(data.cf_order_id || params.orderId),
      orderId: String(data.order_id || params.orderId),
      paymentSessionId: data.payment_session_id,
      orderStatus: String(data.order_status || 'ACTIVE'),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchCashfreeOrderStatus(params: {
  keyId: string;
  keySecret: string;
  cashfreeEnv: CashfreeEnvironment;
  orderId: string;
}): Promise<CashfreeOrderDetails> {
  const baseUrl = getCashfreeBaseUrl(params.cashfreeEnv);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CASHFREE_TIMEOUT_MS);

  try {
    const res = await fetch(`${baseUrl}/orders/${encodeURIComponent(params.orderId)}`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'x-api-version': CASHFREE_API_VERSION,
        'x-client-id': params.keyId,
        'x-client-secret': params.keySecret,
      },
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => ({}))) as CashfreeOrderDetails & {
      message?: string;
    };
    if (!res.ok) {
      throw new Error(data.message || `Cashfree status check failed (${res.status})`);
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchCashfreeOrderPayments(params: {
  keyId: string;
  keySecret: string;
  cashfreeEnv: CashfreeEnvironment;
  orderId: string;
}): Promise<CashfreePaymentItem[]> {
  const baseUrl = getCashfreeBaseUrl(params.cashfreeEnv);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CASHFREE_TIMEOUT_MS);

  try {
    const res = await fetch(`${baseUrl}/orders/${encodeURIComponent(params.orderId)}/payments`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'x-api-version': CASHFREE_API_VERSION,
        'x-client-id': params.keyId,
        'x-client-secret': params.keySecret,
      },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const data = await res.json().catch(() => []);
    return Array.isArray(data) ? (data as CashfreePaymentItem[]) : [];
  } finally {
    clearTimeout(timer);
  }
}

export function verifyCashfreeWebhookSignature(params: {
  rawBody: Buffer | string;
  signatureHeader: string;
  timestampHeader: string;
  secret: string;
}): boolean {
  const { rawBody, signatureHeader, timestampHeader, secret } = params;
  if (!rawBody || !signatureHeader || !timestampHeader || !secret) return false;
  const rawStr = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : rawBody;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${timestampHeader}${rawStr}`)
    .digest('base64');

  const a = Buffer.from(signatureHeader.trim(), 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
