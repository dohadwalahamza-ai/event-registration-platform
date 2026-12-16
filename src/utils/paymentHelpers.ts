import QRCode from 'qrcode';
import { PaymentConfig } from '../types';

/**
 * Normalizes and validates an external HTTP(S) payment gateway URL.
 * Blocks javascript:, data:, vbscript:, and relative schemes to prevent XSS.
 */
export function sanitizeSafeHttpUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed.startsWith('http://') || trimmed.startsWith('https://') ? trimmed : `https://${trimmed}`);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Formats a currency amount cleanly (defaults to INR ₹).
 */
export function formatCurrencyAmount(amount: number, currency: string = 'INR'): string {
  const numeric = Number(amount) || 0;
  if (currency === 'INR') return `₹${numeric}`;
  if (currency === 'USD') return `$${numeric}`;
  if (currency === 'EUR') return `€${numeric}`;
  if (currency === 'AED') return `AED ${numeric}`;
  return `${currency} ${numeric}`;
}

/**
 * Validates basic UPI VPA syntax (e.g. name@okicici, 9876543210@ybl).
 */
export function isValidUpiId(upiId?: string | null): boolean {
  if (!upiId || typeof upiId !== 'string') return false;
  return /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9.-]{2,64}$/.test(upiId.trim());
}

/**
 * Builds standard NPCI UPI URI with pre-filled payee, amount, and transaction note.
 */
function encodeUpiParams(params: Record<string, string>): string {
  return Object.entries(params)
    .filter(([, value]) => value !== '')
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&');
}

export function buildUpiPayUri(params: {
  upiId: string;
  payeeName?: string;
  amount: number;
  currency?: string;
  note?: string;
  scheme?: 'upi' | 'gpay' | 'gpay_ios' | 'tez' | 'android_intent';
}): string {
  const cleanUpi = params.upiId.trim();
  const cleanName = (params.payeeName || 'Event Organizer').trim().slice(0, 60);
  const numericAmount = Math.max(0, Number(params.amount) || 0);
  const amountFixed = numericAmount.toFixed(2);
  const cleanNote = (params.note || 'Event Registration Fee').trim().slice(0, 80);

  const queryString = encodeUpiParams({
    pa: cleanUpi,
    pn: cleanName,
    am: amountFixed,
    cu: params.currency || 'INR',
    tn: cleanNote,
  });

  if (params.scheme === 'android_intent') {
    return `intent://pay?${queryString}#Intent;scheme=upi;package=com.google.android.apps.nbu.paisa.user;end`;
  }
  if (params.scheme === 'gpay_ios') {
    return `gpay://upi/pay?${queryString}`;
  }
  if (params.scheme === 'tez' || params.scheme === 'gpay') {
    return `tez://upi/pay?${queryString}`;
  }
  return `upi://pay?${queryString}`;
}

export interface GPayLaunchUrls {
  primaryUrl: string;
  fallbackUrl: string;
  genericUpiUrl: string;
  isMobile: boolean;
  isIos: boolean;
  isAndroid: boolean;
  isInAppBrowser: boolean;
}

export function getGPayLaunchUrls(params: {
  upiId: string;
  payeeName?: string;
  amount: number;
  currency?: string;
  note?: string;
}): GPayLaunchUrls {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isAndroid = /Android/i.test(ua);
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isMobile = isAndroid || isIos || /Mobile/i.test(ua);
  const isInAppBrowser = /FBAN|FBAV|Instagram|WhatsApp|Line\/|MicroMessenger|wv\)/i.test(ua);

  const genericUpiUrl = buildUpiPayUri({ ...params, scheme: 'upi' });
  const tezUrl = buildUpiPayUri({ ...params, scheme: 'tez' });
  const iosGpayUrl = buildUpiPayUri({ ...params, scheme: 'gpay_ios' });
  const androidIntentUrl = buildUpiPayUri({ ...params, scheme: 'android_intent' });

  if (isAndroid) {
    return {
      primaryUrl: androidIntentUrl,
      fallbackUrl: tezUrl,
      genericUpiUrl,
      isMobile,
      isIos,
      isAndroid,
      isInAppBrowser,
    };
  }

  if (isIos) {
    return {
      primaryUrl: iosGpayUrl,
      fallbackUrl: genericUpiUrl,
      genericUpiUrl,
      isMobile,
      isIos,
      isAndroid,
      isInAppBrowser,
    };
  }

  return {
    primaryUrl: genericUpiUrl,
    fallbackUrl: tezUrl,
    genericUpiUrl,
    isMobile,
    isIos,
    isAndroid,
    isInAppBrowser,
  };
}

/**
 * Generates a local data-URL QR image without sending payment data to any external server.
 */
export async function generateUpiQrDataUrl(upiUri: string): Promise<string> {
  return QRCode.toDataURL(upiUri, {
    width: 280,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}

/**
 * Checks whether a payment configuration has at least one valid collection mechanism.
 */
export function isPaymentConfigured(payment?: PaymentConfig): boolean {
  if (!payment?.enabled) return false;
  const hasUpi = Boolean(payment.upiId && isValidUpiId(payment.upiId));
  const hasQr = Boolean(payment.qrCodeUrl && (payment.qrCodeUrl.startsWith('data:image/') || sanitizeSafeHttpUrl(payment.qrCodeUrl)));
  const hasGateway = Boolean(sanitizeSafeHttpUrl(payment.gatewayUrl));
  return hasUpi || hasQr || hasGateway;
}
