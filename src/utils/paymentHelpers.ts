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
export function buildUpiPayUri(params: {
  upiId: string;
  payeeName?: string;
  amount: number;
  currency?: string;
  note?: string;
  scheme?: 'upi' | 'gpay';
}): string {
  const cleanUpi = params.upiId.trim();
  const cleanName = (params.payeeName || 'Event Organizer').trim().slice(0, 60);
  const amountFixed = Math.max(0, Number(params.amount) || 0).toFixed(2);
  const cleanNote = (params.note || 'Event Registration Fee').trim().slice(0, 80);

  const query = new URLSearchParams({
    pa: cleanUpi,
    pn: cleanName,
    am: amountFixed,
    cu: params.currency || 'INR',
    tn: cleanNote,
  });

  if (params.scheme === 'gpay') {
    return `tez://upi/pay?${query.toString()}`;
  }
  return `upi://pay?${query.toString()}`;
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
