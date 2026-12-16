import React, { useState, useEffect } from 'react';
import { Form, PaymentConfig } from '../../types';
import { Modal } from '../../generic-ui/components/Modal';
import { Button } from '../../generic-ui/components/Button';
import { parseThemeConfig } from '../../services/storage';
import { compressQrImage, validatePhotoUpload } from '../../utils/imageCompressor';
import {
  buildUpiPayUri,
  generateUpiQrDataUrl,
  isValidUpiId,
  sanitizeSafeHttpUrl,
} from '../../utils/paymentHelpers';
import {
  IndianRupee,
  QrCode,
  UploadCloud,
  X,
  ShieldCheck,
  ExternalLink,
  AlertCircle,
  Check,
  Sparkles,
} from 'lucide-react';

interface PaymentSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  form: Form;
  onSave: (updatedForm: Form) => void;
}

const DEFAULT_PAYMENT: PaymentConfig = {
  enabled: false,
  amount: 500,
  currency: 'INR',
  method: 'upi_qr',
  upiId: '',
  payeeName: '',
  qrCodeUrl: '',
  gatewayUrl: '',
  instructions: 'Complete the payment via Google Pay / UPI QR and enter your Transaction / UTR ID below to submit your registration.',
  requireTransactionId: true,
  requireScreenshot: false,
  preventDuplicateTxnId: true,
  enableAppDeepLink: false,
};

export const PaymentSettingsModal: React.FC<PaymentSettingsModalProps> = ({
  isOpen,
  onClose,
  form,
  onSave,
}) => {
  const initialPayment = parseThemeConfig(form.theme_config).payment || DEFAULT_PAYMENT;

  const [enabled, setEnabled] = useState<boolean>(Boolean(initialPayment.enabled));
  const [amount, setAmount] = useState<string>(String(initialPayment.amount ?? 500));
  const [currency, setCurrency] = useState<string>(initialPayment.currency || 'INR');
  const [method, setMethod] = useState<'upi_qr' | 'gateway_link' | 'both'>(initialPayment.method || 'upi_qr');
  const [upiId, setUpiId] = useState<string>(initialPayment.upiId || '');
  const [payeeName, setPayeeName] = useState<string>(initialPayment.payeeName || form.title || '');
  const [qrCodeUrl, setQrCodeUrl] = useState<string>(initialPayment.qrCodeUrl || '');
  const [gatewayUrl, setGatewayUrl] = useState<string>(initialPayment.gatewayUrl || '');
  const [instructions, setInstructions] = useState<string>(
    initialPayment.instructions || DEFAULT_PAYMENT.instructions || ''
  );
  const [requireTransactionId, setRequireTransactionId] = useState<boolean>(
    initialPayment.requireTransactionId !== false
  );
  const [requireScreenshot, setRequireScreenshot] = useState<boolean>(
    Boolean(initialPayment.requireScreenshot)
  );
  const [preventDuplicateTxnId, setPreventDuplicateTxnId] = useState<boolean>(
    initialPayment.preventDuplicateTxnId !== false
  );
  const [enableAppDeepLink, setEnableAppDeepLink] = useState<boolean>(
    Boolean(initialPayment.enableAppDeepLink)
  );
  const [autoQrPreview, setAutoQrPreview] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const saved = parseThemeConfig(form.theme_config).payment || DEFAULT_PAYMENT;
    setEnabled(Boolean(saved.enabled));
    setAmount(String(saved.amount ?? 500));
    setCurrency(saved.currency || 'INR');
    setMethod(saved.method || 'upi_qr');
    setUpiId(saved.upiId || '');
    setPayeeName(saved.payeeName || form.title || '');
    setQrCodeUrl(saved.qrCodeUrl || '');
    setGatewayUrl(saved.gatewayUrl || '');
    setInstructions(saved.instructions || DEFAULT_PAYMENT.instructions || '');
    setRequireTransactionId(saved.requireTransactionId !== false);
    setRequireScreenshot(Boolean(saved.requireScreenshot));
    setPreventDuplicateTxnId(saved.preventDuplicateTxnId !== false);
    setEnableAppDeepLink(Boolean(saved.enableAppDeepLink));
    setErrorMsg(null);
  }, [isOpen, form]);

  // Generate live QR preview automatically when UPI ID is valid and no custom QR uploaded
  useEffect(() => {
    let active = true;
    if (upiId && isValidUpiId(upiId)) {
      const uri = buildUpiPayUri({
        upiId,
        payeeName: payeeName || form.title,
        amount: Number(amount) || 0,
        currency,
        note: form.title,
      });
      generateUpiQrDataUrl(uri)
        .then((url) => {
          if (active) setAutoQrPreview(url);
        })
        .catch(() => {
          if (active) setAutoQrPreview(null);
        });
    } else {
      setAutoQrPreview(null);
    }
    return () => {
      active = false;
    };
  }, [upiId, payeeName, amount, currency, form.title]);

  const handleQrUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    const validation = validatePhotoUpload(file);
    if (!validation.valid) {
      setErrorMsg(validation.error || 'Invalid QR image file.');
      e.target.value = '';
      return;
    }
    try {
      const compressed = await compressQrImage(file);
      setQrCodeUrl(compressed.dataUrl);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not process QR image.');
    } finally {
      e.target.value = '';
    }
  };

  const handleApply = () => {
    setErrorMsg(null);
    const numericAmount = Number(amount);

    if (enabled) {
      if (isNaN(numericAmount) || numericAmount <= 0) {
        setErrorMsg('Please enter a valid payment amount greater than 0.');
        return;
      }

      const needsUpi = method === 'upi_qr' || method === 'both';
      const needsGateway = method === 'gateway_link' || method === 'both';

      if (needsUpi) {
        const hasValidUpi = Boolean(upiId.trim() && isValidUpiId(upiId.trim()));
        const hasQr = Boolean(qrCodeUrl.trim());
        if (!hasValidUpi && !hasQr) {
          setErrorMsg('Please enter a valid Google Pay / UPI ID or upload a Payment QR Code image.');
          return;
        }
        if (upiId.trim() && !hasValidUpi) {
          setErrorMsg('Invalid UPI ID format. Example: yourname@okicici or 9876543210@ybl');
          return;
        }
      }

      if (needsGateway) {
        if (!sanitizeSafeHttpUrl(gatewayUrl)) {
          setErrorMsg('Please enter a valid https:// Payment Gateway Link URL.');
          return;
        }
      }

      if (!requireTransactionId && !requireScreenshot) {
        setErrorMsg('Please require at least a Transaction ID / UTR or Payment Screenshot so users cannot skip payment.');
        return;
      }
    }

    const parsedTheme = parseThemeConfig(form.theme_config);
    const nextPayment: PaymentConfig = {
      enabled,
      amount: Math.max(0, numericAmount || 0),
      currency: currency || 'INR',
      method,
      upiId: upiId.trim(),
      payeeName: payeeName.trim(),
      qrCodeUrl: qrCodeUrl.trim(),
      gatewayUrl: gatewayUrl.trim() ? sanitizeSafeHttpUrl(gatewayUrl) || '' : '',
      instructions: instructions.trim(),
      requireTransactionId,
      requireScreenshot,
      preventDuplicateTxnId,
      enableAppDeepLink,
    };

    onSave({
      ...form,
      theme_config: {
        ...parsedTheme,
        payment: nextPayment,
      },
      updated_at: new Date().toISOString(),
    });
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Event Payment & Google Pay Settings"
      description="Configure payment fee, Google Pay / UPI QR code, and verification rules before attendees submit."
      maxWidth="2xl"
      footer={
        <div className="flex justify-end gap-2 w-full">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleApply} leftIcon={<Check className="w-4 h-4" />}>
            Save Payment Settings
          </Button>
        </div>
      }
    >
      <div className="space-y-5 text-xs">
        {/* Master Enable Toggle */}
        <label
          className={`flex items-center justify-between p-4 rounded-2xl border-2 cursor-pointer transition-all ${
            enabled
              ? 'bg-emerald-50/70 border-emerald-500 shadow-xs'
              : 'bg-slate-50 border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-start gap-3">
            <div
              className={`p-2.5 rounded-xl shrink-0 ${
                enabled ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-600'
              }`}
            >
              <IndianRupee className="w-5 h-5" />
            </div>
            <div>
              <span className="text-sm font-bold text-slate-900 block">
                Require Payment Before Final Submission
              </span>
              <span className="text-[11px] text-slate-600 leading-relaxed block mt-0.5">
                When enabled, attendees complete the form, pay on the Payment Step, and must submit payment proof before registration finishes.
              </span>
            </div>
          </div>
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="w-5 h-5 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500 shrink-0 ml-3"
          />
        </label>

        {enabled && (
          <div className="space-y-5 animate-fade-in">
            {/* Fee Amount & Currency */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">
                  Registration Fee Amount (per event)
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-bold text-slate-500">
                    {currency === 'INR' ? '₹' : currency}
                  </span>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="e.g. 650"
                    className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Currency</label>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-800 focus:bg-white focus:outline-none"
                >
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                  <option value="AED">AED</option>
                  <option value="EUR">EUR (€)</option>
                </select>
              </div>
            </div>

            {/* Payment Method Choice */}
            <div>
              <label className="block font-bold text-slate-700 mb-1.5">
                How Will Attendees Pay?
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {[
                  {
                    id: 'upi_qr' as const,
                    title: 'Google Pay / UPI QR (0% Fee)',
                    desc: 'Auto QR Code + Save QR to Gallery + Copy UPI ID',
                    icon: QrCode,
                  },
                  {
                    id: 'gateway_link' as const,
                    title: 'Gateway Payment Link',
                    desc: 'Razorpay / Stripe / External checkout URL',
                    icon: ExternalLink,
                  },
                  {
                    id: 'both' as const,
                    title: 'Both (GPay QR + Link)',
                    desc: 'Show both QR/GPay and external gateway link',
                    icon: Sparkles,
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  const active = method === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setMethod(item.id)}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                        active
                          ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-500/20'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-bold text-slate-900">
                        <Icon className={`w-4 h-4 ${active ? 'text-indigo-600' : 'text-slate-500'}`} />
                        <span>{item.title}</span>
                      </div>
                      <p className="text-[10px] text-slate-500 mt-1 leading-snug">{item.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Google Pay / UPI & QR Config */}
            {(method === 'upi_qr' || method === 'both') && (
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
                <div className="flex items-center gap-2 text-slate-900 font-bold">
                  <QrCode className="w-4 h-4 text-indigo-600" />
                  <span>Google Pay / UPI & QR Configuration</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-700 font-semibold mb-1">
                      Google Pay / UPI ID
                    </label>
                    <input
                      type="text"
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder="e.g. khargharjamaat@okicici"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                    />
                    <p className="text-[10px] text-slate-500 mt-1">
                      Generates a scannable QR code with exact ₹{amount || 0} for 0% fee transfers via Google Pay / PhonePe / Paytm.
                    </p>
                  </div>

                  <div>
                    <label className="block text-slate-700 font-semibold mb-1">
                      Payee Display Name
                    </label>
                    <input
                      type="text"
                      value={payeeName}
                      onChange={(e) => setPayeeName(e.target.value)}
                      placeholder="e.g. Kharghar Jamaat KCL"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                    />
                  </div>
                </div>

                {/* Custom QR Upload + Live Preview */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 pt-2 border-t border-slate-200/80">
                  <div className="flex-1 space-y-2">
                    <label className="block text-slate-700 font-semibold">
                      Custom Payment QR Image (Optional)
                    </label>
                    <p className="text-[10px] text-slate-500">
                      Upload your Google Pay / PhonePe / Bank QR image (auto-compressed &le; 40 KB), or leave blank to auto-generate one from your UPI ID above.
                    </p>
                    <div className="flex items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 hover:border-indigo-400 rounded-xl cursor-pointer font-semibold text-indigo-700 shadow-2xs transition-colors">
                        <UploadCloud className="w-4 h-4" />
                        <span>{qrCodeUrl ? 'Replace QR Image' : 'Upload QR Image'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleQrUpload}
                          className="hidden"
                        />
                      </label>
                      {qrCodeUrl && (
                        <button
                          type="button"
                          onClick={() => setQrCodeUrl('')}
                          className="inline-flex items-center gap-1 px-2.5 py-2 text-rose-600 hover:bg-rose-50 rounded-xl font-semibold cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          Remove
                        </button>
                      )}
                    </div>
                  </div>

                  {(qrCodeUrl || autoQrPreview) && (
                    <div className="p-2 bg-white border border-slate-200 rounded-2xl text-center shadow-xs shrink-0">
                      <img
                        src={qrCodeUrl || autoQrPreview || ''}
                        alt="QR Preview"
                        className="w-24 h-24 object-contain rounded-lg"
                      />
                      <span className="block text-[9px] font-bold text-slate-500 mt-1">
                        {qrCodeUrl ? 'Uploaded QR' : 'Auto UPI QR'}
                      </span>
                    </div>
                  )}
                </div>

                {/* Optional Direct App Redirect Toggle (Merchant VPAs only) */}
                <label className="flex items-start justify-between gap-3 cursor-pointer p-3 bg-white rounded-xl border border-slate-200">
                  <div>
                    <span className="font-semibold text-slate-800 block">
                      Enable Direct &quot;Pay with Google Pay&quot; App Redirect Button (Merchant UPI IDs only)
                    </span>
                    <span className="text-[10px] text-slate-500 leading-relaxed block mt-0.5">
                      Keep OFF for personal UPI IDs (like @okicici, @oksbi) — banks block browser app links to personal IDs. Keeping this off shows the smooth QR + Save to Gallery + Copy UPI ID flow instead.
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={enableAppDeepLink}
                    onChange={(e) => setEnableAppDeepLink(e.target.checked)}
                    className="w-4 h-4 text-indigo-600 rounded mt-0.5 shrink-0"
                  />
                </label>
              </div>
            )}

            {/* Payment Gateway Link */}
            {(method === 'gateway_link' || method === 'both') && (
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <label className="block font-bold text-slate-800">
                  Payment Gateway Link (Razorpay / Stripe / Cashfree Page)
                </label>
                <input
                  type="url"
                  value={gatewayUrl}
                  onChange={(e) => setGatewayUrl(e.target.value)}
                  placeholder="https://rzp.io/l/your-event-link"
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                />
                <p className="text-[10px] text-slate-500">
                  Opens securely in a new tab so users can pay via GPay/Card/NetBanking and then submit their Transaction ID back here.
                </p>
              </div>
            )}

            {/* Verification & Security Controls */}
            <div className="p-4 rounded-2xl bg-indigo-50/50 border border-indigo-200/80 space-y-3">
              <div className="flex items-center gap-2 font-bold text-indigo-950">
                <ShieldCheck className="w-4 h-4 text-indigo-600" />
                <span>Payment Verification Gate (Security Rules)</span>
              </div>

              <label className="flex items-center justify-between cursor-pointer p-2.5 bg-white rounded-xl border border-indigo-100">
                <div>
                  <span className="font-semibold text-slate-800 block">
                    Require Transaction ID / UPI Ref (UTR)
                  </span>
                  <span className="text-[10px] text-slate-500">
                    Blocks submission until the attendee enters their UPI / Google Pay reference ID.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={requireTransactionId}
                  onChange={(e) => setRequireTransactionId(e.target.checked)}
                  className="w-4 h-4 text-indigo-600 rounded"
                />
              </label>

              {requireTransactionId && (
                <label className="flex items-center justify-between cursor-pointer p-2.5 bg-white rounded-xl border border-indigo-100">
                  <div>
                    <span className="font-semibold text-slate-800 block">
                      Block Duplicate Transaction / UTR IDs
                    </span>
                    <span className="text-[10px] text-slate-500">
                      Prevents reusing the same payment ID for multiple registrations (enforced on server).
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={preventDuplicateTxnId}
                    onChange={(e) => setPreventDuplicateTxnId(e.target.checked)}
                    className="w-4 h-4 text-indigo-600 rounded"
                  />
                </label>
              )}

              <label className="flex items-center justify-between cursor-pointer p-2.5 bg-white rounded-xl border border-indigo-100">
                <div>
                  <span className="font-semibold text-slate-800 block">
                    Require Payment Screenshot Upload
                  </span>
                  <span className="text-[10px] text-slate-500">
                    Requires screenshot proof (auto-compressed &le; 45 KB to save Vercel database space).
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={requireScreenshot}
                  onChange={(e) => setRequireScreenshot(e.target.checked)}
                  className="w-4 h-4 text-indigo-600 rounded"
                />
              </label>
            </div>

            {/* Instructions */}
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Instructions Shown on Payment Step
              </label>
              <textarea
                rows={2}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="Instructions for attendees..."
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:bg-white focus:outline-none"
              />
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>
    </Modal>
  );
};
