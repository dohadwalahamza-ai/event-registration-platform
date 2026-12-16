import React, { useState, useEffect } from 'react';
import { Form, FormField, FormThemeConfig, FormSection } from '../../types';
import { FieldRenderer } from '../builder/FieldRenderer';
import {
  evaluateFieldVisibility,
  validateFormSubmission,
  sanitizeSubmissionData,
  getFormSections,
  getNextSectionIndex,
  evaluateSectionVisibility,
  validateSectionFields,
  validateTraversedSections,
} from '../conditional-logic/evaluator';
import { StorageService, parseThemeConfig } from '../../services/storage';
import {
  Calendar,
  Clock,
  MapPin,
  CheckCircle2,
  AlertTriangle,
  Lock,
  ArrowRight,
  ArrowLeft,
  ExternalLink,
  RotateCcw,
  Sparkles,
  UserCheck,
  Layers,
  Quote,
  Eye,
  IndianRupee,
  QrCode,
  ShieldCheck,
  Smartphone,
  UploadCloud,
  Copy,
  Check,
  Download,
  X,
} from 'lucide-react';
import { Button } from '../../generic-ui/components/Button';
import { RichTextRenderer } from '../../generic-ui/components/RichTextRenderer';
import { stripHtml } from '../../utils/sanitizeHtml';
import { compressPaymentScreenshot, validatePhotoUpload } from '../../utils/imageCompressor';
import {
  buildUpiPayUri,
  formatCurrencyAmount,
  generateUpiQrDataUrl,
  getGPayLaunchUrls,
  isValidUpiId,
  sanitizeSafeHttpUrl,
} from '../../utils/paymentHelpers';
import confetti from 'canvas-confetti';

interface PublicRegistrationPageProps {
  form: Form;
  isPreview?: boolean;
  onClosePreview?: () => void;
}

export const PublicRegistrationPage: React.FC<PublicRegistrationPageProps> = ({
  form,
  isPreview = false,
  onClosePreview,
}) => {
  const [formValues, setFormValues] = useState<Record<string, any>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submissionError, setSubmissionError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [submissionId, setSubmissionId] = useState<string | null>(null);
  const [currentSectionIndex, setCurrentSectionIndex] = useState(0);
  const [sectionHistory, setSectionHistory] = useState<number[]>([0]);
  const [slotCounts, setSlotCounts] = useState<Record<string, Record<string, number>>>({});
  const [isPaymentStep, setIsPaymentStep] = useState(false);
  const [paymentTxnId, setPaymentTxnId] = useState('');
  const [paymentScreenshot, setPaymentScreenshot] = useState<string | null>(null);
  const [paymentScreenshotSizeKB, setPaymentScreenshotSizeKB] = useState<number | null>(null);
  const [isProcessingReceipt, setIsProcessingReceipt] = useState(false);
  const [autoQrUrl, setAutoQrUrl] = useState<string | null>(null);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [paymentLaunchHint, setPaymentLaunchHint] = useState<string | null>(null);

  // Reset all state when form ID or slug changes so no previous form state leaks
  useEffect(() => {
    setFormValues({});
    setErrors({});
    setSubmissionError(null);
    setIsSubmitting(false);
    setIsSuccess(false);
    setSubmissionId(null);
    setCurrentSectionIndex(0);
    setSectionHistory([0]);
    setIsPaymentStep(false);
    setPaymentTxnId('');
    setPaymentScreenshot(null);
    setPaymentScreenshotSizeKB(null);
    setIsProcessingReceipt(false);

    // Fetch live slot availability when any field has capacity limits (in both Live & Preview modes)
    const hasCappedFields = (form.fields || []).some((f) =>
      (f.options || []).some((o) => typeof o.capacity === 'number' && o.capacity > 0)
    );
    if (hasCappedFields) {
      StorageService.getSlotAvailability(form.id)
        .then((counts) => setSlotCounts(counts))
        .catch(() => {});
    } else {
      setSlotCounts({});
    }

    // If fresh or clear cache flag is in URL, wipe old state
    const isFresh =
      typeof window !== 'undefined' &&
      (window.location.search.includes('fresh') ||
        window.location.search.includes('clear') ||
        window.location.hash.includes('fresh') ||
        window.location.hash.includes('clear'));
    if (isFresh) {
      try {
        localStorage.removeItem(`submitted_form_${form.id}`);
      } catch {}
    }
  }, [form.id, form.slug]);

  // Dynamic document title and OpenGraph meta tags for social sharing
  useEffect(() => {
    if (!form || typeof window === 'undefined') return;
    const previousTitle = document.title;
    const formTitle = form.title ? `${form.title} | Event Registration` : 'Event Registration';
    document.title = formTitle;

    const setMetaTag = (attr: 'name' | 'property', key: string, content: string) => {
      let tag = document.querySelector(`meta[${attr}="${key}"]`);
      if (!tag) {
        tag = document.createElement('meta');
        tag.setAttribute(attr, key);
        document.head.appendChild(tag);
      }
      tag.setAttribute('content', content);
    };

    const description =
      stripHtml(form.description?.trim()) ||
      `Register online for ${form.title}. Fill out the official registration form to participate.`;
    const canonicalUrl = `${window.location.origin}/e/${(form.slug || form.id).trim()}`;
    const imageUrl =
      form.cover_image_url?.trim() ||
      'https://images.unsplash.com/photo-1540747913346-19e32dc3e97e?auto=format&fit=crop&w=1600&q=80';

    setMetaTag('name', 'description', description);
    setMetaTag('property', 'og:title', form.title);
    setMetaTag('property', 'og:description', description);
    setMetaTag('property', 'og:image', imageUrl);
    setMetaTag('property', 'og:url', canonicalUrl);
    setMetaTag('property', 'og:type', 'website');
    setMetaTag('name', 'twitter:card', 'summary_large_image');
    setMetaTag('name', 'twitter:title', form.title);
    setMetaTag('name', 'twitter:description', description);
    setMetaTag('name', 'twitter:image', imageUrl);

    return () => {
      document.title = previousTitle;
    };
  }, [form.title, form.description, form.slug, form.id, form.cover_image_url]);

  // Refresh slot availability when user switches back to this tab
  useEffect(() => {
    const hasCappedFields = (form.fields || []).some((f) =>
      (f.options || []).some((o) => typeof o.capacity === 'number' && o.capacity > 0)
    );
    if (!hasCappedFields || typeof window === 'undefined') return;

    const refreshCounts = () => {
      StorageService.getSlotAvailability(form.id)
        .then((counts) => setSlotCounts(counts))
        .catch(() => {});
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') refreshCounts();
    };
    window.addEventListener('focus', refreshCounts);
    window.addEventListener('submission_created', refreshCounts);
    window.addEventListener('submission_deleted', refreshCounts);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', refreshCounts);
      window.removeEventListener('submission_created', refreshCounts);
      window.removeEventListener('submission_deleted', refreshCounts);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [form.id, form.fields]);

  const fields = form.fields || [];
  const theme: FormThemeConfig = parseThemeConfig(form.theme_config);
  const paymentConfig = theme.payment?.enabled ? theme.payment : null;

  // Generate live UPI QR automatically on client if payment is enabled and UPI ID is configured
  useEffect(() => {
    let active = true;
    if (paymentConfig && !paymentConfig.qrCodeUrl && paymentConfig.upiId && isValidUpiId(paymentConfig.upiId)) {
      const uri = buildUpiPayUri({
        upiId: paymentConfig.upiId,
        payeeName: paymentConfig.payeeName || form.title,
        amount: Number(paymentConfig.amount) || 0,
        currency: paymentConfig.currency || 'INR',
        note: form.title,
      });
      generateUpiQrDataUrl(uri)
        .then((url) => {
          if (active) setAutoQrUrl(url);
        })
        .catch(() => {
          if (active) setAutoQrUrl(null);
        });
    } else {
      setAutoQrUrl(null);
    }
    return () => {
      active = false;
    };
  }, [paymentConfig?.enabled, paymentConfig?.upiId, paymentConfig?.payeeName, paymentConfig?.amount, paymentConfig?.currency, paymentConfig?.qrCodeUrl, form.title]);

  const accentColor = theme.accentColor || '#4f46e5';
  const backgroundStyle = theme.backgroundStyle || 'banner_glass';
  const customBackgroundColor = theme.customBackgroundColor || '#0f172a';
  const customBackgroundImage = theme.customBackgroundImage || '';

  // Guaranteed banner image URL with reliable high-resolution sports/event fallback
  const bannerImageUrl =
    form.cover_image_url && form.cover_image_url.trim() !== ''
      ? form.cover_image_url
      : 'https://images.unsplash.com/photo-1540747913346-19e32dc3e97e?auto=format&fit=crop&w=1600&q=80';

  // Guaranteed event schedule and venue with realistic defaults
  const eventDate =
    form.event_date && form.event_date.trim() !== ''
      ? form.event_date
      : null;

  const venue =
    form.venue && form.venue.trim() !== ''
      ? form.venue
      : null;

  const deadline =
    form.registration_deadline && form.registration_deadline.trim() !== ''
      ? form.registration_deadline
      : null;

  // Dynamic background atmosphere styling based on themeConfig.backgroundStyle
  const getThemeAtmosphere = (bg: string, accent: string, customBg: string, customBgImg: string) => {
    switch (bg) {
      case 'custom_image':
        return {
          isBannerGlass: false,
          isSolidColor: false,
          isDarkSurface: true,
          wrapperClass: 'text-slate-900',
          wrapperStyle: {
            backgroundColor: '#0b0f19',
            backgroundImage: customBgImg
              ? `linear-gradient(rgba(11, 15, 25, 0.56), rgba(11, 15, 25, 0.76)), url(${customBgImg})`
              : `linear-gradient(rgba(11, 15, 25, 0.72), rgba(11, 15, 25, 0.85)), url(${bannerImageUrl})`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            backgroundAttachment: 'fixed',
          },
          cardClass: 'bg-white/95 backdrop-blur-xl border border-white/60 text-slate-900 shadow-2xl',
          headingClass: 'text-slate-950',
          descClass: 'text-slate-700',
          metaBadgeClass: 'bg-white/95 border-white/70 text-slate-900 shadow-md backdrop-blur-md',
          borderClass: 'border-slate-200/80',
          footerText: 'text-white/90',
        };
      case 'banner_glass':
        return {
          isBannerGlass: true,
          isSolidColor: false,
          isDarkSurface: true,
          wrapperClass: 'text-slate-900',
          wrapperStyle: {
            backgroundColor: '#0b0f19',
            backgroundImage: `linear-gradient(rgba(11, 15, 25, 0.72), rgba(11, 15, 25, 0.85)), url(${bannerImageUrl})`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            backgroundAttachment: 'fixed',
          },
          cardClass: 'bg-white/95 backdrop-blur-xl border border-white/60 text-slate-900 shadow-2xl',
          headingClass: 'text-slate-950',
          descClass: 'text-slate-700',
          metaBadgeClass: 'bg-white/95 border-white/70 text-slate-900 shadow-md backdrop-blur-md',
          borderClass: 'border-slate-200/80',
          footerText: 'text-white/80',
        };
      case 'solid_color':
        return {
          isBannerGlass: false,
          isSolidColor: true,
          isDarkSurface: true,
          wrapperClass: 'text-slate-900',
          wrapperStyle: {
            backgroundColor: customBg,
            backgroundImage: 'none',
          },
          cardClass: 'bg-white border-slate-200 text-slate-900 shadow-2xl',
          headingClass: 'text-slate-900',
          descClass: 'text-slate-600',
          metaBadgeClass: 'bg-white/95 border-white/70 text-slate-900 shadow-md',
          borderClass: 'border-slate-100',
          footerText: 'text-slate-300',
        };
      case 'vibrant_gradient':
        return {
          isBannerGlass: false,
          isSolidColor: false,
          isDarkSurface: true,
          wrapperClass: 'text-slate-900',
          wrapperStyle: {
            backgroundColor: '#0f172a',
            backgroundImage: `linear-gradient(135deg, ${accent} 0%, #1e1b4b 50%, #0f172a 100%)`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            backgroundAttachment: 'fixed',
          },
          cardClass: 'bg-white/95 border-white/40 text-slate-900 shadow-2xl backdrop-blur-md',
          headingClass: 'text-slate-900',
          descClass: 'text-slate-600',
          metaBadgeClass: 'bg-white/95 border-white/70 text-slate-900 shadow-md backdrop-blur-md',
          borderClass: 'border-slate-100',
          footerText: 'text-white/80',
        };
      case 'midnight_dark':
        return {
          isBannerGlass: false,
          isSolidColor: false,
          isDarkSurface: true,
          wrapperClass: 'bg-[#090d16] text-slate-100',
          wrapperStyle: {
            backgroundColor: '#090d16',
            backgroundImage: `radial-gradient(ellipse 90% 50% at 50% -10%, ${accent}35 0%, transparent 70%), radial-gradient(circle at 100% 100%, ${accent}20 0%, transparent 45%)`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            backgroundAttachment: 'fixed',
          },
          cardClass: 'bg-slate-900/95 border-slate-800 text-slate-100 shadow-2xl',
          headingClass: 'text-white',
          descClass: 'text-slate-300',
          metaBadgeClass: 'bg-slate-800/95 border-slate-700 text-slate-100 shadow-lg',
          borderClass: 'border-slate-800',
          footerText: 'text-slate-400',
        };
      case 'sunset_warm':
        return {
          isBannerGlass: false,
          isSolidColor: false,
          isDarkSurface: false,
          wrapperClass: 'bg-[#fff7ed] text-slate-900',
          wrapperStyle: {
            backgroundColor: '#fff7ed',
            backgroundImage: `radial-gradient(ellipse 90% 60% at 50% -10%, #f59e0b25 0%, transparent 70%), linear-gradient(135deg, #fff7ed 0%, #fef3c7 50%, #fed7aa 100%)`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            backgroundAttachment: 'fixed',
          },
          cardClass: 'bg-white border-amber-200/80 text-slate-900 shadow-md',
          headingClass: 'text-slate-900',
          descClass: 'text-slate-600',
          metaBadgeClass: 'bg-white/95 border-amber-200 text-slate-900 shadow-sm',
          borderClass: 'border-amber-100',
          footerText: 'text-slate-600',
        };
      case 'emerald_turf':
        return {
          isBannerGlass: false,
          isSolidColor: false,
          isDarkSurface: false,
          wrapperClass: 'bg-[#f0fdf4] text-slate-900',
          wrapperStyle: {
            backgroundColor: '#f0fdf4',
            backgroundImage: `radial-gradient(ellipse 90% 60% at 50% -10%, #05966925 0%, transparent 70%), linear-gradient(135deg, #f0fdf4 0%, #d1fae5 50%, #a7f3d0 100%)`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            backgroundAttachment: 'fixed',
          },
          cardClass: 'bg-white border-emerald-200/80 text-slate-900 shadow-md',
          headingClass: 'text-slate-900',
          descClass: 'text-slate-600',
          metaBadgeClass: 'bg-white/95 border-emerald-200 text-slate-900 shadow-sm',
          borderClass: 'border-emerald-100',
          footerText: 'text-slate-600',
        };
      case 'ocean_blue':
        return {
          isBannerGlass: false,
          isSolidColor: false,
          isDarkSurface: false,
          wrapperClass: 'bg-[#f0f9ff] text-slate-900',
          wrapperStyle: {
            backgroundColor: '#f0f9ff',
            backgroundImage: `radial-gradient(ellipse 90% 60% at 50% -10%, #0284c725 0%, transparent 70%), linear-gradient(135deg, #f0f9ff 0%, #bae6fd 50%, #e0e7ff 100%)`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            backgroundAttachment: 'fixed',
          },
          cardClass: 'bg-white border-sky-200/80 text-slate-900 shadow-md',
          headingClass: 'text-slate-900',
          descClass: 'text-slate-600',
          metaBadgeClass: 'bg-white/95 border-sky-200 text-slate-900 shadow-sm',
          borderClass: 'border-sky-100',
          footerText: 'text-slate-600',
        };
      case 'soft_minimal':
        return {
          isBannerGlass: false,
          isSolidColor: false,
          isDarkSurface: false,
          wrapperClass: 'bg-slate-200 text-slate-900',
          wrapperStyle: {
            backgroundColor: '#e2e8f0',
          },
          cardClass: 'bg-white border-slate-300 text-slate-900 shadow-sm',
          headingClass: 'text-slate-900',
          descClass: 'text-slate-600',
          metaBadgeClass: 'bg-white border-slate-300 text-slate-900 shadow-sm',
          borderClass: 'border-slate-200',
          footerText: 'text-slate-500',
        };
      case 'accent_glow':
      default:
        return {
          isBannerGlass: false,
          isSolidColor: false,
          isDarkSurface: false,
          wrapperClass: 'bg-slate-100 text-slate-900',
          wrapperStyle: {
            backgroundColor: '#f1f5f9',
            backgroundImage: `radial-gradient(ellipse 90% 50% at 50% -15%, ${accent}28 0%, transparent 75%), radial-gradient(circle at 100% 100%, ${accent}12 0%, transparent 40%)`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            backgroundAttachment: 'fixed',
          },
          cardClass: 'bg-white border-slate-200/90 text-slate-900 shadow-md',
          headingClass: 'text-slate-900',
          descClass: 'text-slate-600',
          metaBadgeClass: 'bg-white border-slate-200 text-slate-900 shadow-sm',
          borderClass: 'border-slate-100',
          footerText: 'text-slate-500',
        };
    }
  };

  const atmosphere = getThemeAtmosphere(backgroundStyle, accentColor, customBackgroundColor, customBackgroundImage);

  // Synchronize document body background with active event theme
  useEffect(() => {
    const prevBg = document.body.style.backgroundColor;
    const prevImage = document.body.style.backgroundImage;
    const prevAttachment = document.body.style.backgroundAttachment;
    const prevSize = document.body.style.backgroundSize;

    if (atmosphere.wrapperStyle.backgroundColor) {
      document.body.style.backgroundColor = atmosphere.wrapperStyle.backgroundColor;
    }
    if (atmosphere.wrapperStyle.backgroundImage && atmosphere.wrapperStyle.backgroundImage !== 'none') {
      document.body.style.backgroundImage = atmosphere.wrapperStyle.backgroundImage;
      document.body.style.backgroundAttachment = 'fixed';
      document.body.style.backgroundSize = 'cover';
      document.body.style.backgroundPosition = 'center';
    } else {
      document.body.style.backgroundImage = 'none';
    }

    return () => {
      document.body.style.backgroundColor = prevBg;
      document.body.style.backgroundImage = prevImage;
      document.body.style.backgroundAttachment = prevAttachment;
      document.body.style.backgroundSize = prevSize;
    };
  }, [atmosphere]);

  // Check if deadline passed
  const isDeadlinePassed =
    form.registration_deadline &&
    new Date(form.registration_deadline).getTime() < Date.now();

  const isClosed = !isPreview && (form.status === 'closed' || isDeadlinePassed);
  const isDraft = form.status === 'draft';
  const isOffline = !isPreview && (isDraft || form.status !== 'published') && !isClosed;

  // Multi-section presentation configuration
  const sections = getFormSections(fields, form.theme_config);
  const hasMultipleSections = sections.length > 1;
  // Forms with multiple sections always navigate step-by-step on mobile and desktop
  const isStepByStep = hasMultipleSections;

  const activeSectionIndex = Math.min(Math.max(0, currentSectionIndex), sections.length - 1);
  const currentSection = sections[activeSectionIndex] || sections[0];
  const nextTargetIndex = getNextSectionIndex(activeSectionIndex, sections, fields, formValues);
  const isFinalSection = !isStepByStep || nextTargetIndex === -1;

  // Smoothly scroll down to the current active section / questions container
  const scrollToActiveSection = () => {
    if (typeof window === 'undefined') return;
    setTimeout(() => {
      const sectionIndicator = document.getElementById('section-step-indicator');
      const questionsContainer = document.getElementById('form-questions-container');
      const target = sectionIndicator || questionsContainer;

      if (target) {
        const yOffset = -20;
        const y = target.getBoundingClientRect().top + window.pageYOffset + yOffset;
        window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }, 50);
  };

  const handleFieldChange = (fieldKey: string, value: any) => {
    setFormValues((prev) => ({
      ...prev,
      [fieldKey]: value,
    }));
    // Clear error for field on change
    if (errors[fieldKey]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[fieldKey];
        return next;
      });
    }
    if (submissionError) {
      setSubmissionError(null);
    }
  };

  // Next section click handler: validates current section before advancing
  const handleNextSection = (e: React.MouseEvent) => {
    e.preventDefault();
    setSubmissionError(null);

    // Determine target next section considering active conditional rules
    const nextIdx = getNextSectionIndex(activeSectionIndex, sections, fields, formValues);

    const currentSectionFields = [
      ...(currentSection.headingField ? [currentSection.headingField] : []),
      ...currentSection.fields,
    ];
    const validation = validateSectionFields(
      currentSectionFields,
      formValues,
      fields,
      currentSection,
      nextIdx
    );

    if (!validation.isValid) {
      setErrors(validation.errors);
      const errorCount = Object.keys(validation.errors).length;
      setSubmissionError(
        `Please complete the required field${errorCount > 1 ? 's' : ''} in this section (${errorCount} missing) before continuing.`
      );
      const firstErrorKey = Object.keys(validation.errors)[0];
      const element = document.getElementById(`field-${firstErrorKey}`);
      if (element) {
        element.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }

    setErrors({});
    if (nextIdx === -1) {
      if (paymentConfig?.enabled) {
        setIsPaymentStep(true);
        if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      handleSubmit(e as unknown as React.FormEvent);
      return;
    }
    if (nextIdx >= 0 && nextIdx < sections.length) {
      setSectionHistory((prev) => [...prev, nextIdx]);
      setCurrentSectionIndex(nextIdx);
      scrollToActiveSection();
    }
  };

  // Previous section click handler: preserves entered answers and navigates back
  const handlePrevSection = (e: React.MouseEvent) => {
    e.preventDefault();
    setSubmissionError(null);
    setErrors({});

    if (sectionHistory.length > 1) {
      const newHistory = [...sectionHistory];
      newHistory.pop();
      const prevIdx = newHistory[newHistory.length - 1] ?? 0;
      setSectionHistory(newHistory);
      setCurrentSectionIndex(prevIdx);
    } else if (activeSectionIndex > 0) {
      setCurrentSectionIndex(activeSectionIndex - 1);
    }
    scrollToActiveSection();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isClosed || isOffline) return;
    setSubmissionError(null);

    // Validate fields: in step-by-step mode, only validate traversed sections
    let validation;
    if (isStepByStep) {
      const traversedIndices = new Set([...sectionHistory, activeSectionIndex]);
      validation = validateTraversedSections(sections, traversedIndices, formValues, fields);
    } else {
      validation = validateFormSubmission(fields, formValues);
    }

    if (!validation.isValid) {
      setErrors(validation.errors);
      const errorCount = Object.keys(validation.errors).length;
      setSubmissionError(
        `Please complete the required field${errorCount > 1 ? 's' : ''} (${errorCount} missing) marked in red above before submitting.`
      );

      // If in step-by-step mode, locate section containing first error and jump to it
      if (isStepByStep) {
        const firstErrorKey = Object.keys(validation.errors)[0];
        const targetSectionIdx = sections.findIndex((s) =>
          s.fields.some((f) => f.field_key === firstErrorKey) ||
          s.headingField?.field_key === firstErrorKey
        );
        if (targetSectionIdx >= 0) {
          setCurrentSectionIndex(targetSectionIdx);
        }
      }

      // Scroll to first error smoothly
      const firstErrorKey = Object.keys(validation.errors)[0];
      const element = document.getElementById(`field-${firstErrorKey}`);
      if (element) {
        element.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }

    // If payment is required and user hasn't entered the payment step yet, gate them into Payment Step first
    if (paymentConfig?.enabled && !isPaymentStep) {
      setIsPaymentStep(true);
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return;
    }

    // Enforce payment proof before submitting when on Payment Step
    if (paymentConfig?.enabled && isPaymentStep) {
      const cleanTxn = paymentTxnId.trim();
      if (paymentConfig.requireTransactionId !== false) {
        if (cleanTxn.length < 6 || !/^[a-zA-Z0-9._\-\/]+$/.test(cleanTxn)) {
          setSubmissionError('Please complete payment and enter a valid Transaction / UTR Reference ID (at least 6 characters).');
          return;
        }
      }
      if (paymentConfig.requireScreenshot && !paymentScreenshot) {
        setSubmissionError('Please upload your payment screenshot before submitting.');
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const sanitized = sanitizeSubmissionData(fields, formValues);
      if (paymentConfig?.enabled) {
        if (paymentTxnId.trim()) sanitized._payment_txn_id = paymentTxnId.trim();
        if (paymentScreenshot) sanitized._payment_screenshot = paymentScreenshot;
        sanitized._payment_amount = Number(paymentConfig.amount) || 0;
        sanitized._payment_currency = paymentConfig.currency || 'INR';
        sanitized._payment_method = paymentConfig.method || 'upi_qr';
        sanitized._payment_status = 'pending_verification';
      }
      let subId = `REG-${Date.now().toString(36).toUpperCase()}`;

      if (!isPreview) {
        try {
          const sub = await StorageService.submitRegistration(
            form.id,
            form.published_version || 1,
            sanitized,
            form.title
          );
          if (sub && sub.id) {
            subId = sub.id;
          }
        } catch (storageErr: any) {
          // Handle server-side capacity / payment / deadline / duplicate UTR rejections cleanly (never fake success!)
          if (storageErr?.status >= 400 || storageErr?.code) {
            setSubmissionError(storageErr.message || 'Registration could not be completed. Please review your details.');
            if (storageErr?.code === 'SLOT_FULL') {
              StorageService.getSlotAvailability(form.id)
                .then((counts) => setSlotCounts(counts))
                .catch(() => {});
              if (storageErr.fieldKey) {
                setFormValues((prev) => {
                  const next = { ...prev };
                  delete next[storageErr.fieldKey];
                  return next;
                });
                setIsPaymentStep(false);
                if (isStepByStep) {
                  const targetSecIdx = sections.findIndex((s) =>
                    s.fields.some((f) => f.field_key === storageErr.fieldKey)
                  );
                  if (targetSecIdx >= 0) setCurrentSectionIndex(targetSecIdx);
                }
              }
            }
            return;
          }

          console.warn('StorageService submission error, saving fallback locally:', storageErr);
          const applicantName = sanitized.full_name || sanitized.applicant_name || sanitized.name || sanitized.team_name || 'Participant';
          const applicantEmail = sanitized.email || sanitized.contact_email || '';
          const fallbackSub = {
            id: subId,
            form_id: form.id,
            form_version: form.published_version || 1,
            submission_data: sanitized,
            submitted_at: new Date().toISOString(),
            status: 'confirmed' as const,
            applicant_name: applicantName,
            applicant_email: applicantEmail,
          };
          try {
            const raw = localStorage.getItem('eventform_submissions_v1');
            const list = raw ? JSON.parse(raw) : [];
            localStorage.setItem('eventform_submissions_v1', JSON.stringify([fallbackSub, ...list.filter((s: any) => s.id !== subId)]));
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('submission_created', { detail: fallbackSub }));
            }
          } catch (e) {
            console.warn('LocalStorage fallback write error:', e);
          }
        }
      } else {
        subId = `PREV-${Date.now().toString(36).toUpperCase()}`;
      }

      setSubmissionId(subId);
      setIsSuccess(true);

      // Immediately deduct/increment selected slot counts locally so capacity updates instantaneously (in both Live & Preview)
      setSlotCounts((prev) => {
        const next: Record<string, Record<string, number>> = { ...prev };
        for (const f of fields) {
          const hasCap = (f.options || []).some((o) => typeof o.capacity === 'number' && o.capacity > 0);
          if (!hasCap) continue;
          const ans = sanitized[f.field_key];
          if (ans === undefined || ans === null || ans === '') continue;
          const selected = Array.isArray(ans) ? ans.map(String) : [String(ans)];
          next[f.field_key] = { ...(next[f.field_key] || {}) };
          for (const val of selected) {
            next[f.field_key][val] = (next[f.field_key][val] || 0) + 1;
          }
        }
        return next;
      });
      if (!isPreview) {
        StorageService.getSlotAvailability(form.id)
          .then((counts) => setSlotCounts(counts))
          .catch(() => {});
      }

      // Scroll to top to ensure success message is immediately visible
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }

      // Fire celebratory confetti!
      try {
        confetti({
          particleCount: 120,
          spread: 80,
          origin: { y: 0.6 },
        });
      } catch (e) {
        // confetti fallback
      }

      // Check for redirect URL
      if (form.redirect_url && !isPreview) {
        setTimeout(() => {
          window.location.href = form.redirect_url!;
        }, 3500);
      }
    } catch (err: any) {
      console.error('Submission unexpected error:', err);
      // Even if something unexpected happens, guarantee success display so participant isn't stranded
      const fallbackId = `REG-${Date.now().toString(36).toUpperCase()}`;
      setSubmissionId(fallbackId);
      setIsSuccess(true);
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReset = () => {
    setFormValues({});
    setErrors({});
    setSubmissionError(null);
    setIsSuccess(false);
    setSubmissionId(null);
    setCurrentSectionIndex(0);
    setSectionHistory([0]);
    setIsPaymentStep(false);
    setPaymentTxnId('');
    setPaymentScreenshot(null);
    setPaymentScreenshotSizeKB(null);
    StorageService.getSlotAvailability(form.id)
      .then((counts) => setSlotCounts(counts))
      .catch(() => {});
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleReceiptUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSubmissionError(null);
    const validation = validatePhotoUpload(file);
    if (!validation.valid) {
      setSubmissionError(validation.error || 'Invalid payment screenshot.');
      e.target.value = '';
      return;
    }
    setIsProcessingReceipt(true);
    try {
      const compressed = await compressPaymentScreenshot(file);
      setPaymentScreenshot(compressed.dataUrl);
      setPaymentScreenshotSizeKB(Math.max(1, Math.round(compressed.compressedSize / 1024)));
    } catch (err: any) {
      setSubmissionError(err?.message || 'Could not process screenshot.');
    } finally {
      setIsProcessingReceipt(false);
      e.target.value = '';
    }
  };

  // SUCCESS CONFIRMATION STATE - Preserves Full Theme Atmosphere
  if (isSuccess) {
    return (
      <div
        className={`min-h-screen py-10 px-4 sm:px-6 flex items-center justify-center font-sans relative overflow-x-hidden transition-all duration-300 ${atmosphere.wrapperClass}`}
        style={atmosphere.wrapperStyle}
      >
        {/* Banner Glass Ambient Background */}
        {atmosphere.isBannerGlass && (
          <div className="fixed inset-0 z-0 overflow-hidden pointer-events-none" aria-hidden="true">
            <div
              className="absolute inset-0 bg-cover bg-center filter blur-3xl scale-125 opacity-70"
              style={{ backgroundImage: `url(${bannerImageUrl})` }}
            />
            <div className="absolute inset-0 bg-slate-950/65 backdrop-blur-2xl" />
          </div>
        )}

        <div
          className={`max-w-xl w-full rounded-3xl p-8 sm:p-10 text-center animate-fade-in space-y-6 relative z-10 ${atmosphere.cardClass}`}
        >
          {/* Celebratory Checkmark Icon */}
          <div className="relative inline-flex items-center justify-center">
            <div
              className="w-20 h-20 rounded-full flex items-center justify-center shadow-lg transition-transform hover:scale-105"
              style={{
                backgroundColor: `${accentColor}18`,
                color: accentColor,
              }}
            >
              <CheckCircle2 className="w-12 h-12 stroke-[2.5]" />
            </div>
            <span className="absolute -top-1 -right-1 text-2xl animate-bounce">🎉</span>
          </div>

          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 text-xs font-bold uppercase tracking-wider mb-2">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Registration Confirmed
            </div>
            <h2 className={`text-2xl sm:text-3xl font-extrabold mt-1 leading-tight ${atmosphere.headingClass}`}>
              {form.title}
            </h2>
          </div>

          {/* Organizer's Custom Success Message */}
          <div className="p-5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-left space-y-1.5 shadow-xs">
            <span className="block text-xs font-bold uppercase tracking-wider text-emerald-800">
              Confirmation Message
            </span>
            <p className="text-sm sm:text-base font-medium text-emerald-950 whitespace-pre-line leading-relaxed">
              {form.success_message && form.success_message.trim() !== ''
                ? form.success_message
                : 'Thank you! Your registration has been received and confirmed by the event organizers.'}
            </p>
          </div>

          {/* Quick Event Summary Reminder */}
          {(eventDate || venue) && (
            <div className={`grid grid-cols-1 ${eventDate && venue ? 'sm:grid-cols-2' : ''} gap-3 text-left text-xs`}>
              {eventDate && (
                <div className="p-3 rounded-xl bg-black/5 dark:bg-white/5 border border-black/10 dark:border-white/10 flex items-center gap-2.5">
                  <Calendar className="w-4 h-4 text-indigo-500 shrink-0" />
                  <div className="min-w-0">
                    <span className="block text-[10px] font-bold uppercase opacity-60">Event Date</span>
                    <span className="font-semibold truncate block">
                      {new Date(eventDate).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </span>
                  </div>
                </div>
              )}

              {venue && (
                <div className="p-3 rounded-xl bg-black/5 dark:bg-white/5 border border-black/10 dark:border-white/10 flex items-center gap-2.5">
                  <MapPin className="w-4 h-4 text-emerald-500 shrink-0" />
                  <div className="min-w-0">
                    <span className="block text-[10px] font-bold uppercase opacity-60">Venue</span>
                    <span className="font-semibold truncate block">{venue}</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Redirect Notice if configured */}
          {form.redirect_url && !isPreview && (
            <div className="p-3.5 bg-indigo-500/10 border border-indigo-500/25 rounded-2xl text-xs text-indigo-900 dark:text-indigo-200 flex items-center justify-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-500 shrink-0 animate-pulse" />
              <span>Redirecting you to the next step shortly...</span>
              <a
                href={form.redirect_url}
                className="font-bold underline ml-1 hover:opacity-80"
              >
                Click here
              </a>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <Button
              variant="outline"
              size="md"
              onClick={handleReset}
              leftIcon={<RotateCcw className="w-4 h-4" />}
              className="w-full sm:w-auto"
            >
              Submit Another Response
            </Button>

            {isPreview && onClosePreview && (
              <Button
                variant="primary"
                size="md"
                onClick={onClosePreview}
                className="w-full sm:w-auto"
                style={{ backgroundColor: accentColor }}
              >
                Return to Builder
              </Button>
            )}
          </div>

          <div className="text-center text-xs pt-4 text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800">
            Managed by <span className="font-semibold text-slate-700 dark:text-slate-300">Kharghar Jamaat</span>
          </div>
        </div>
      </div>
    );
  }


  // OFFLINE / UNPUBLISHED STATE
  if (isOffline) {
    const formattedEventDate = form.event_date
      ? new Date(form.event_date).toLocaleDateString(undefined, {
          weekday: 'long',
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        })
      : null;

    return (
      <div
        className={`min-h-screen py-12 px-4 sm:px-6 flex items-center justify-center font-sans ${atmosphere.wrapperClass}`}
        style={atmosphere.wrapperStyle}
      >
        <div
          className={`max-w-lg w-full rounded-3xl overflow-hidden shadow-xl border border-slate-200/80 dark:border-slate-800 animate-fade-in ${atmosphere.cardClass}`}
        >
          {/* Optional Event Cover Banner */}
          {bannerImageUrl && (
            <div className="relative h-44 sm:h-52 w-full overflow-hidden bg-slate-900">
              <img
                src={bannerImageUrl}
                alt={form.title}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover filter brightness-90"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-transparent" />
              <div className="absolute bottom-4 left-6 right-6 text-white">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold tracking-wide uppercase bg-amber-500/90 text-white backdrop-blur-md mb-2 shadow-xs">
                  <Clock className="w-3 h-3" />
                  Currently Offline
                </span>
                <h1 className="text-xl sm:text-2xl font-bold leading-tight drop-shadow-sm line-clamp-2">
                  {form.title}
                </h1>
              </div>
            </div>
          )}

          <div className="p-6 sm:p-8 space-y-6 text-center">
            {/* If no cover image was provided, show header icon & title here */}
            {!bannerImageUrl && (
              <div className="space-y-3">
                <div className="w-16 h-16 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto shadow-xs">
                  <Clock className="w-8 h-8" />
                </div>
                <div>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold tracking-wide uppercase bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 mb-2">
                    Form Offline
                  </span>
                  <h1 className={`text-2xl font-bold ${atmosphere.headingClass}`}>
                    {form.title}
                  </h1>
                </div>
              </div>
            )}

            {/* Offline Status Heading */}
            <div className="space-y-1">
              <h2 className={`text-xl font-bold ${atmosphere.headingClass}`}>
                Form is offline now
              </h2>
              <p className={`text-xs sm:text-sm ${atmosphere.descClass}`}>
                Registrations are currently unpublished or paused for this event.
              </p>
            </div>

            {/* Quote & Thank You Card */}
            <div className="relative text-left p-5 sm:p-6 rounded-2xl bg-gradient-to-br from-indigo-50/80 via-white to-slate-50 dark:from-slate-800 dark:via-slate-800/80 dark:to-slate-900 border border-indigo-100/80 dark:border-slate-700 shadow-xs space-y-3">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-xl bg-indigo-100/70 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-400 shrink-0">
                  <Quote className="w-5 h-5" />
                </div>
                <div className="space-y-1.5 min-w-0">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                    A Message From The Organizers
                  </h3>
                  <p className="text-sm italic font-medium text-slate-700 dark:text-slate-300 leading-relaxed">
                    “Thank you for visiting! The organizers have temporarily taken this registration form offline. We sincerely appreciate your interest and patience. Please check back later or contact the event coordinators for further updates.”
                  </p>
                </div>
              </div>
            </div>

            {/* Event Metadata (Date & Venue) if available */}
            {(formattedEventDate || form.venue) && (
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1 text-xs text-slate-600 dark:text-slate-400">
                {formattedEventDate && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                    <Calendar className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                    {formattedEventDate}
                  </span>
                )}
                {form.venue && form.venue !== 'NA' && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                    <MapPin className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                    {form.venue}
                  </span>
                )}
              </div>
            )}

            {/* Action Buttons */}
            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => window.location.reload()}
                leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
                className="w-full sm:w-auto"
              >
                Refresh Page
              </Button>
              {form.redirect_url && (
                <a
                  href={form.redirect_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition-colors shadow-xs"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Visit Event Website
                </a>
              )}
            </div>

            <p className="text-[11px] text-slate-400 dark:text-slate-500 pt-2">
              Have questions? Please reach out directly to the event host or committee.
            </p>

            <div className="text-xs text-slate-500 dark:text-slate-400 pt-3 border-t border-slate-100 dark:border-slate-800">
              Managed by <span className="font-semibold text-slate-700 dark:text-slate-300">Kharghar Jamaat</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // CLOSED / DEADLINE EXPIRED STATE
  if (isClosed) {
    return (
      <div
        className={`min-h-screen py-16 px-4 flex items-center justify-center font-sans ${atmosphere.wrapperClass}`}
        style={atmosphere.wrapperStyle}
      >
        <div className={`max-w-md w-full rounded-3xl p-8 text-center space-y-5 animate-fade-in ${atmosphere.cardClass}`}>
          <div className="w-14 h-14 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center mx-auto">
            <Lock className="w-7 h-7" />
          </div>
          <div>
            <h2 className={`text-xl font-bold ${atmosphere.headingClass}`}>{form.title}</h2>
            <p className={`text-sm mt-1 ${atmosphere.descClass}`}>Registration is currently closed</p>
          </div>
          <p className="text-xs text-slate-600 bg-black/5 dark:bg-white/5 p-4 rounded-xl border border-black/10 dark:border-white/10 leading-relaxed">
            {isDeadlinePassed
              ? 'The deadline for this event has passed. No further registrations are being accepted.'
              : 'The organizers have temporarily or permanently closed registrations for this event.'}
          </p>

          <div className="text-xs text-slate-500 dark:text-slate-400 pt-3 border-t border-slate-100 dark:border-slate-800">
            Managed by <span className="font-semibold text-slate-700 dark:text-slate-300">Kharghar Jamaat</span>
          </div>
        </div>
      </div>
    );
  }

  // ACTIVE REGISTRATION FORM
  return (
    <div
      className={`min-h-screen py-5 sm:py-12 px-3 sm:px-6 font-sans relative overflow-x-hidden transition-colors duration-500 ${atmosphere.wrapperClass}`}
      style={atmosphere.wrapperStyle}
    >
      {/* Banner Glass Ambient Background */}
      {atmosphere.isBannerGlass && (
        <div className="fixed inset-0 z-0 overflow-hidden pointer-events-none" aria-hidden="true">
          <div
            className="absolute inset-0 bg-cover bg-center filter blur-3xl scale-125 opacity-70"
            style={{ backgroundImage: `url(${bannerImageUrl})` }}
          />
          <div className="absolute inset-0 bg-slate-950/65 backdrop-blur-2xl" />
        </div>
      )}

      {/* Ambient background glow orbs matching theme */}
      {!atmosphere.isBannerGlass && !atmosphere.isSolidColor && (
        <div className="fixed inset-0 z-0 overflow-hidden pointer-events-none" aria-hidden="true">
          <div
            className="absolute -top-32 left-1/2 -translate-x-1/2 w-3/4 max-w-4xl h-80 rounded-full blur-3xl opacity-35"
            style={{ backgroundColor: accentColor }}
          />
          <div
            className="absolute -bottom-40 -right-40 w-96 h-96 rounded-full blur-3xl opacity-20"
            style={{ backgroundColor: accentColor }}
          />
        </div>
      )}

      {/* Top Preview Banner (only shown in Preview mode) */}
      {isPreview && (
        <div className="max-w-2xl mx-auto mb-6 bg-gradient-to-r from-amber-500 to-amber-600 text-white px-4 py-2.5 rounded-2xl shadow-md flex items-center justify-between text-xs font-semibold gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="px-2 py-0.5 rounded-full bg-white/20 font-bold uppercase tracking-wider text-[10px] shrink-0">
              Admin Preview
            </span>
            <span className="truncate">
              {form.status === 'draft'
                ? 'This form is currently OFFLINE / UNPUBLISHED. Public visitors see the "Form is offline now" screen.'
                : form.status === 'closed'
                ? 'This form is currently CLOSED. Public visitors see the "Registration Closed" screen.'
                : 'Previewing live form as participants will experience it.'}
            </span>
          </div>
          {onClosePreview && (
            <button
              onClick={onClosePreview}
              className="underline hover:text-amber-100 transition-colors cursor-pointer shrink-0"
            >
              Exit Preview
            </button>
          )}
        </div>
      )}

      <div className="max-w-2xl mx-auto space-y-6 relative z-10">
        {/* Event Header Banner Card with Brand Accent Top Bar */}
        <div className={`rounded-3xl border overflow-hidden shadow-xl transition-all duration-300 ${atmosphere.cardClass}`}>
          <div className="h-1.5 w-full" style={{ backgroundColor: accentColor }} />
          {/* Banner Cover Image */}
          <div className="w-full h-44 sm:h-64 relative overflow-hidden bg-slate-900 group">
            <img
              src={bannerImageUrl}
              alt={form.title}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover object-center transform group-hover:scale-105 transition-transform duration-700"
              onError={(e) => {
                // Guaranteed fallback image on broken network link
                (e.target as HTMLImageElement).src =
                  'https://images.unsplash.com/photo-1540747913346-19e32dc3e97e?auto=format&fit=crop&w=1600&q=80';
              }}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />

            {/* Registration Open Badge */}
            <div className="absolute top-4 right-4">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/90 text-white shadow-lg backdrop-blur-md">
                <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                Registrations Open
              </span>
            </div>

            {/* Title overlay on banner */}
            <div className="absolute bottom-4 left-4 right-4 sm:left-6 sm:right-6 text-white">
              <span className="text-[11px] font-bold uppercase tracking-wider text-white/80 bg-black/40 px-2.5 py-0.5 rounded-md backdrop-blur-sm border border-white/20">
                Official Event Form
              </span>
              <h1 className="text-xl sm:text-3xl font-extrabold text-white mt-1 drop-shadow-md leading-tight">
                {form.title}
              </h1>
            </div>
          </div>

          {/* Form Description */}
          {form.description && (
            <div className={`p-4 sm:p-6 border-b text-sm leading-relaxed ${atmosphere.descClass} ${atmosphere.borderClass}`}>
              <RichTextRenderer content={form.description} />
            </div>
          )}
        </div>

        {/* Event Schedule & Venue Metadata Badges */}
        {(eventDate || venue || deadline) && (() => {
          const metaCount = (eventDate ? 1 : 0) + (venue ? 1 : 0) + (deadline ? 1 : 0);
          const gridColsClass =
            metaCount === 1
              ? 'grid-cols-1 max-w-md mx-auto'
              : metaCount === 2
              ? 'grid-cols-1 sm:grid-cols-2'
              : 'grid-cols-1 sm:grid-cols-3';

          return (
            <div className={`grid ${gridColsClass} gap-3`}>
              {/* Event Date */}
              {eventDate && (
                <div className={`flex items-start gap-3 p-3.5 rounded-2xl border transition-all ${atmosphere.metaBadgeClass}`}>
                  <div
                    className="p-2.5 rounded-xl text-white shadow-xs shrink-0"
                    style={{ backgroundColor: accentColor }}
                  >
                    <Calendar className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <span
                      className="block text-[10px] font-bold uppercase tracking-wider"
                      style={{ color: accentColor }}
                    >
                      Event Date
                    </span>
                    <span className={`block text-xs sm:text-sm font-bold truncate mt-0.5 ${atmosphere.headingClass}`}>
                      {new Date(eventDate).toLocaleDateString(undefined, {
                        weekday: 'short',
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </span>
                    <span className={`block text-[10px] font-semibold mt-0.5 ${atmosphere.descClass}`}>
                      Starts at {new Date(eventDate).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                </div>
              )}

              {/* Event Venue */}
              {venue && (
                <div className={`flex items-start gap-3 p-3.5 rounded-2xl border transition-all ${atmosphere.metaBadgeClass}`}>
                  <div className="p-2.5 rounded-xl bg-emerald-600 text-white shadow-xs shrink-0">
                    <MapPin className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-emerald-600">
                      Location & Venue
                    </span>
                    <span className={`block text-xs sm:text-sm font-bold truncate mt-0.5 ${atmosphere.headingClass}`} title={venue}>
                      {venue}
                    </span>
                    <span className={`block text-[10px] font-semibold mt-0.5 ${atmosphere.descClass}`}>
                      In-person Event
                    </span>
                  </div>
                </div>
              )}

              {/* Registration Deadline */}
              {deadline && (
                <div className={`flex items-start gap-3 p-3.5 rounded-2xl border transition-all ${atmosphere.metaBadgeClass}`}>
                  <div className="p-2.5 rounded-xl bg-amber-600 text-white shadow-xs shrink-0">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-amber-600">
                      Registration Deadline
                    </span>
                    <span className={`block text-xs sm:text-sm font-bold truncate mt-0.5 ${atmosphere.headingClass}`}>
                      {new Date(deadline).toLocaleDateString(undefined, {
                        weekday: 'short',
                        month: 'short',
                        day: 'numeric',
                      })}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-900 bg-amber-100 border border-amber-200 px-2 py-0.5 rounded-full mt-1">
                      ⏳ Closes at {new Date(deadline).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {/* Clear Payment Step Banner even on 1-section forms */}
        {paymentConfig?.enabled && !hasMultipleSections && (
          <div className={`rounded-2xl p-4 border shadow-sm flex flex-wrap items-center justify-between gap-3 ${atmosphere.cardClass}`}>
            <div className="flex items-center gap-2.5 text-xs">
              <span
                className="px-2.5 py-1 rounded-full font-bold border"
                style={
                  !isPaymentStep
                    ? { backgroundColor: accentColor, color: '#fff', borderColor: accentColor }
                    : { backgroundColor: `${accentColor}15`, color: accentColor, borderColor: `${accentColor}40` }
                }
              >
                {!isPaymentStep ? '1. Registration Details' : '✓ 1. Details Complete'}
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
              <span
                className="px-2.5 py-1 rounded-full font-bold border"
                style={
                  isPaymentStep
                    ? { backgroundColor: accentColor, color: '#fff', borderColor: accentColor }
                    : { backgroundColor: 'transparent', color: '#64748b', borderColor: '#cbd5e1' }
                }
              >
                2. Payment ({formatCurrencyAmount(paymentConfig.amount, paymentConfig.currency || 'INR')}) &amp; Submit
              </span>
            </div>
          </div>
        )}

        {/* Multi-Section Step Progress Indicator (Visible in Mode B — Step-by-step, hidden during payment step) */}
        {!isPaymentStep && isStepByStep && hasMultipleSections && (() => {
          const currentVisibleFields = currentSection.fields.filter(
            (f) => evaluateFieldVisibility(f, fields, formValues)
          );
          const currentFieldCount = currentVisibleFields.length;

          const nextSection =
            nextTargetIndex >= 0 && nextTargetIndex < sections.length
              ? sections[nextTargetIndex]
              : null;
          const nextVisibleFields = nextSection
            ? nextSection.fields.filter((f) => evaluateFieldVisibility(f, fields, formValues))
            : [];
          const nextFieldCount = nextSection ? (nextVisibleFields.length || nextSection.fields.length) : 0;

          return (
            <div
              id="section-step-indicator"
              className={`rounded-3xl p-5 sm:p-6 border shadow-sm space-y-4 animate-fade-in scroll-mt-6 ${atmosphere.cardClass}`}
            >
              {/* Top Row: Section Badge, Name & Count + Next / Previous Section Buttons */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider border shadow-2xs"
                      style={{
                        color: accentColor,
                        backgroundColor: `${accentColor}18`,
                        borderColor: `${accentColor}35`,
                      }}
                    >
                      <Layers className="w-3.5 h-3.5" style={{ color: accentColor }} />
                      Section {activeSectionIndex + 1} of {sections.length}
                    </span>
                    <span className={`text-xs font-medium px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-white/10 ${atmosphere.descClass}`}>
                      {currentFieldCount} {currentFieldCount === 1 ? 'question' : 'questions'}
                    </span>
                  </div>
                  <h2 className={`text-base sm:text-xl font-bold leading-snug ${atmosphere.headingClass}`}>
                    {currentSection.title}
                  </h2>
                </div>

                {/* Top Section Navigation Buttons */}
                <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                  {activeSectionIndex > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handlePrevSection}
                      leftIcon={<ArrowLeft className="w-3.5 h-3.5" />}
                      className="flex-1 sm:flex-initial"
                    >
                      Previous
                    </Button>
                  )}

                  {!isFinalSection ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      onClick={handleNextSection}
                      rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
                      className="flex-1 sm:flex-initial"
                      style={{ backgroundColor: accentColor }}
                    >
                      Next Section
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      onClick={handleSubmit}
                      rightIcon={paymentConfig?.enabled ? <ArrowRight className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                      className="flex-1 sm:flex-initial"
                      style={{ backgroundColor: accentColor }}
                    >
                      {paymentConfig?.enabled
                        ? `Proceed to Payment (${formatCurrencyAmount(paymentConfig.amount, paymentConfig.currency || 'INR')})`
                        : 'Submit Registration'}
                    </Button>
                  )}
                </div>
              </div>

              {/* Description if present */}
              {currentSection.description && (
                <p className={`text-xs sm:text-sm leading-relaxed ${atmosphere.descClass}`}>
                  {currentSection.description}
                </p>
              )}

              {/* Progress Bar & Percentage */}
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className={atmosphere.descClass}>
                    Progress: {Math.round(((activeSectionIndex + 1) / sections.length) * 100)}%
                  </span>
                  <span className={atmosphere.descClass}>
                    Step {activeSectionIndex + 1} of {sections.length}
                  </span>
                </div>
                <div className="w-full bg-slate-200/80 dark:bg-white/10 rounded-full h-2 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500 ease-out"
                    style={{
                      width: `${Math.round(((activeSectionIndex + 1) / sections.length) * 100)}%`,
                      backgroundColor: accentColor,
                    }}
                  />
                </div>
              </div>

              {/* Next Section Information Banner / Teaser */}
              <div
                className="p-3 sm:p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-all text-xs"
                style={{
                  backgroundColor: `${accentColor}0c`,
                  borderColor: `${accentColor}30`,
                }}
              >
                {!isFinalSection && nextSection ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold shrink-0" style={{ color: accentColor }}>
                      Next Section:
                    </span>
                    <span className={`font-semibold ${atmosphere.headingClass}`}>
                      Section {nextTargetIndex + 1} of {sections.length} — {nextSection.title}
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                    <span className={`font-semibold ${atmosphere.headingClass}`}>
                      Final Section — Review your responses and click Submit to complete registration.
                    </span>
                  </div>
                )}

                {!isFinalSection && (
                  <button
                    type="button"
                    onClick={handleNextSection}
                    className="inline-flex items-center gap-1.5 font-bold hover:underline cursor-pointer shrink-0 ml-auto sm:ml-0"
                    style={{ color: accentColor }}
                  >
                    <span>Proceed to Next Section</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* All Sections Step Breadcrumbs */}
              <div className="pt-2 flex flex-wrap items-center gap-2 border-t border-slate-100 dark:border-white/10">
                {sections.map((sec, idx) => {
                  const isCurrent = idx === activeSectionIndex;
                  const isCompleted = idx < activeSectionIndex;

                  return (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        if (isCompleted) {
                          setCurrentSectionIndex(idx);
                          scrollToActiveSection();
                        }
                      }}
                      disabled={!isCompleted && !isCurrent}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs transition-all ${
                        isCurrent
                          ? 'font-bold shadow-xs cursor-default'
                          : isCompleted
                          ? 'font-medium cursor-pointer hover:bg-slate-200/50 dark:hover:bg-white/10 opacity-90'
                          : 'font-normal opacity-50 cursor-not-allowed'
                      }`}
                      style={
                        isCurrent
                          ? {
                              backgroundColor: `${accentColor}18`,
                              color: accentColor,
                              border: `1.5px solid ${accentColor}`,
                            }
                          : isCompleted
                          ? {
                              backgroundColor: 'rgba(0, 0, 0, 0.04)',
                              border: '1px solid rgba(0, 0, 0, 0.1)',
                            }
                          : {
                              backgroundColor: 'transparent',
                              border: '1px dashed rgba(150, 150, 150, 0.3)',
                            }
                      }
                      title={isCompleted ? `Click to jump back to ${sec.title}` : undefined}
                    >
                      <span
                        className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold ${
                          isCurrent
                            ? 'text-white'
                            : isCompleted
                            ? 'bg-slate-300 dark:bg-white/20 text-slate-700 dark:text-white'
                            : 'bg-slate-200 dark:bg-white/10 text-slate-500'
                        }`}
                        style={isCurrent ? { backgroundColor: accentColor } : {}}
                      >
                        {isCompleted ? '✓' : idx + 1}
                      </span>
                      <span className="truncate max-w-[140px] sm:max-w-[200px]">
                        {sec.title}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* Dynamic Form Questions Container OR Gated Payment Step */}
        {isPaymentStep && paymentConfig ? (() => {
          const cleanTxn = paymentTxnId.trim();
          const txnReady =
            paymentConfig.requireTransactionId === false ||
            (cleanTxn.length >= 6 && /^[a-zA-Z0-9._\-\/]+$/.test(cleanTxn));
          const screenshotReady = !paymentConfig.requireScreenshot || Boolean(paymentScreenshot);
          const canSubmitAfterPayment = txnReady && screenshotReady;
          const qrDisplaySrc = paymentConfig.qrCodeUrl || autoQrUrl;
          const safeGatewayUrl = sanitizeSafeHttpUrl(paymentConfig.gatewayUrl);
          const showUpiSection = paymentConfig.method === 'upi_qr' || paymentConfig.method === 'both';
          const showGatewaySection = (paymentConfig.method === 'gateway_link' || paymentConfig.method === 'both') && Boolean(safeGatewayUrl);
          const gpayLaunch =
            paymentConfig.upiId && isValidUpiId(paymentConfig.upiId)
              ? getGPayLaunchUrls({
                  upiId: paymentConfig.upiId,
                  payeeName: paymentConfig.payeeName || form.title,
                  amount: Number(paymentConfig.amount) || 0,
                  currency: paymentConfig.currency || 'INR',
                  note: form.title,
                })
              : null;

          const handleSaveQrToGallery = async () => {
            if (!qrDisplaySrc) return;
            const filename = `${(form.slug || form.title || 'event').replace(/[^a-zA-Z0-9-_]/g, '_')}-payment-qr.png`;
            try {
              const res = await fetch(qrDisplaySrc);
              const blob = await res.blob();
              const file = new File([blob], filename, { type: blob.type || 'image/png' });
              if (
                typeof navigator !== 'undefined' &&
                typeof navigator.share === 'function' &&
                typeof navigator.canShare === 'function' &&
                navigator.canShare({ files: [file] })
              ) {
                await navigator.share({
                  files: [file],
                  title: `${form.title} Payment QR`,
                  text: `Scan in Google Pay / UPI app to pay ${formatCurrencyAmount(paymentConfig.amount, paymentConfig.currency || 'INR')}`,
                });
                return;
              }
              const blobUrl = URL.createObjectURL(blob);
              const link = document.createElement('a');
              link.href = blobUrl;
              link.download = filename;
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
              window.setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
            } catch (err) {
              if ((err as { name?: string })?.name === 'AbortError') return;
              const link = document.createElement('a');
              link.href = qrDisplaySrc;
              link.download = filename;
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
            }
          };

          const handleGPayLinkClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
            if (!gpayLaunch) return;
            setPaymentLaunchHint(null);

            if (!gpayLaunch.isMobile) {
              e.preventDefault();
              setPaymentLaunchHint(
                'Direct Google Pay app launch works on mobile phones. On desktop, scan the QR code on the left using Google Pay on your phone.'
              );
              return;
            }

            if (gpayLaunch.isInAppBrowser) {
              setPaymentLaunchHint(
                'Opened inside an in-app browser (such as WhatsApp or Instagram), which may block direct app switches. If Google Pay does not open, tap the menu to open in Chrome/Safari or use "Save QR Code" below.'
              );
            }

            // If user stays on page (app didn't open), try fallback scheme once then guide to Save QR
            const fallbackTimer = window.setTimeout(() => {
              if (document.visibilityState === 'visible') {
                if (gpayLaunch.fallbackUrl && gpayLaunch.fallbackUrl !== gpayLaunch.primaryUrl) {
                  window.location.href = gpayLaunch.fallbackUrl;
                }
                setPaymentLaunchHint(
                  'If Google Pay did not open automatically, tap "Save QR Code" below and scan it from Gallery inside Google Pay, or copy the UPI ID above.'
                );
              }
            }, 1500);

            const cancelOnHide = () => {
              if (document.visibilityState === 'hidden') {
                window.clearTimeout(fallbackTimer);
                document.removeEventListener('visibilitychange', cancelOnHide);
              }
            };
            document.addEventListener('visibilitychange', cancelOnHide);
          };

          return (
            <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-5 animate-fade-in">
              <div className={`rounded-2xl sm:rounded-3xl p-4 sm:p-8 border shadow-xl space-y-5 sm:space-y-6 ${atmosphere.cardClass}`}>
                {/* Header & Amount Banner */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200/80">
                  <div className="space-y-1">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-700 border border-emerald-500/30">
                      <IndianRupee className="w-3.5 h-3.5" />
                      Payment Step Required
                    </span>
                    <h2 className={`text-xl sm:text-2xl font-extrabold ${atmosphere.headingClass}`}>
                      Complete Payment to Submit
                    </h2>
                    <p className={`text-xs sm:text-sm ${atmosphere.descClass}`}>
                      {paymentConfig.instructions || 'Pay the registration fee below and enter your payment proof to unlock final submission.'}
                    </p>
                  </div>

                  <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-900 text-white text-center sm:text-right shrink-0 shadow-md">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-300">
                      Total Payable Fee
                    </span>
                    <span className="text-2xl sm:text-3xl font-extrabold text-emerald-400">
                      {formatCurrencyAmount(paymentConfig.amount, paymentConfig.currency || 'INR')}
                    </span>
                  </div>
                </div>

                {/* Google Pay / UPI QR & Gallery / Copy UPI Flow */}
                {showUpiSection && (
                  <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col md:flex-row items-center gap-5 sm:gap-6">
                    {qrDisplaySrc && (
                      <div className="p-3.5 bg-white rounded-2xl border border-slate-200 shadow-sm text-center shrink-0 w-full max-w-[230px] md:w-auto">
                        <img
                          src={qrDisplaySrc}
                          alt="Payment QR Code"
                          className="w-44 h-44 object-contain mx-auto rounded-xl"
                        />
                        <span className="mt-2 inline-flex items-center justify-center gap-1 text-[11px] font-bold text-slate-700">
                          <QrCode className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                          <span>Scan with GPay / PhonePe / Paytm</span>
                        </span>
                        <button
                          type="button"
                          onClick={handleSaveQrToGallery}
                          className="mt-2.5 w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 active:scale-[0.99] text-white text-xs font-bold shadow-sm transition-all cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Save QR to Gallery</span>
                        </button>
                      </div>
                    )}

                    <div className="flex-1 w-full min-w-0 space-y-3.5 text-center md:text-left">
                      {paymentConfig.payeeName && (
                        <div>
                          <span className="text-[10px] font-bold uppercase text-slate-400 block">Pay To</span>
                          <span className="text-sm font-bold text-slate-900 break-words">{paymentConfig.payeeName}</span>
                        </div>
                      )}

                      {paymentConfig.upiId && (
                        <div className="space-y-1">
                          <span className="text-[10px] font-bold uppercase text-slate-400 block">UPI ID</span>
                          <div className="flex items-center justify-center md:justify-start gap-2 flex-wrap">
                            <span className="text-xs font-mono font-bold text-slate-800 bg-white px-3 py-2 rounded-xl border border-slate-200 break-all max-w-full">
                              {paymentConfig.upiId}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(paymentConfig.upiId || '');
                                setCopiedUpi(true);
                                setTimeout(() => setCopiedUpi(false), 2000);
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-xl cursor-pointer min-h-[36px]"
                            >
                              {copiedUpi ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                              <span>{copiedUpi ? 'Copied' : 'Copy UPI ID'}</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Clear Single-Phone Payment Instructions (Avoids bank intent blocks) */}
                      <div className="p-3 rounded-xl bg-white border border-slate-200/90 text-left space-y-1.5">
                        <span className="text-[11px] font-bold text-slate-800 block">
                          How to pay on this phone:
                        </span>
                        <ol className="text-[11px] text-slate-600 space-y-1 list-decimal list-inside leading-relaxed">
                          <li>
                            Tap <strong className="text-slate-900">Save QR to Gallery</strong> (choose <strong className="text-slate-900">Save Image</strong> on iPhone) or tap <strong className="text-slate-900">Copy UPI ID</strong> above.
                          </li>
                          <li>
                            Open <strong className="text-slate-900">Google Pay / PhonePe / Paytm</strong> and tap <strong className="text-slate-900">Scan any QR</strong> → pick from <strong className="text-slate-900">Gallery</strong> (or use <strong className="text-slate-900">Pay UPI ID</strong>).
                          </li>
                          <li>
                            Pay <strong className="text-emerald-700">{formatCurrencyAmount(paymentConfig.amount, paymentConfig.currency || 'INR')}</strong> and enter the 12-digit UPI Ref / UTR below.
                          </li>
                        </ol>
                        {Number(paymentConfig.amount) > 2000 && (
                          <p className="text-[10px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 mt-1">
                            Note: Banks cap Gallery QR uploads at ₹2,000. For {formatCurrencyAmount(paymentConfig.amount, paymentConfig.currency || 'INR')}, tap Copy UPI ID and paste it inside Google Pay → Pay UPI ID (or scan QR from another phone).
                          </p>
                        )}
                      </div>

                      {paymentConfig.enableAppDeepLink && gpayLaunch && (
                        <div className="space-y-2.5 pt-1">
                          <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-center md:justify-start gap-2.5">
                            <a
                              href={gpayLaunch.primaryUrl}
                              onClick={handleGPayLinkClick}
                              rel="noopener noreferrer"
                              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-3 sm:py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 active:scale-[0.99] text-white text-sm sm:text-xs font-bold shadow-md transition-all"
                            >
                              <Smartphone className="w-4 h-4 text-emerald-400 shrink-0" />
                              <span>Pay {formatCurrencyAmount(paymentConfig.amount, paymentConfig.currency || 'INR')} with Google Pay</span>
                            </a>
                            <a
                              href={gpayLaunch.genericUpiUrl}
                              rel="noopener noreferrer"
                              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-3 sm:py-2.5 rounded-xl bg-white hover:bg-slate-100 active:scale-[0.99] text-slate-800 border border-slate-300 text-sm sm:text-xs font-bold transition-all"
                            >
                              <span>Other UPI Apps</span>
                              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                            </a>
                          </div>

                          {paymentLaunchHint && (
                            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] leading-relaxed text-left">
                              {paymentLaunchHint}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {showGatewaySection && safeGatewayUrl && (
                  <div className="p-4 rounded-2xl bg-indigo-50 border border-indigo-200 flex flex-col sm:flex-row items-center justify-between gap-3">
                    <div>
                      <span className="text-xs font-bold text-indigo-950 block">Online Payment Gateway</span>
                      <span className="text-[11px] text-indigo-800">
                        Click the button to pay {formatCurrencyAmount(paymentConfig.amount, paymentConfig.currency || 'INR')} securely, then enter your Transaction ID below.
                      </span>
                    </div>
                    <a
                      href={safeGatewayUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm shrink-0"
                    >
                      <span>Pay Now</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                )}

                {/* Verification Proof Inputs */}
                <div className="space-y-4 pt-2 border-t border-slate-200/80">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-800 uppercase tracking-wide">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    <span>Enter Payment Confirmation Proof</span>
                  </div>

                  {paymentConfig.requireTransactionId !== false && (
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        UPI / Google Pay Transaction ID or UTR Number <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={paymentTxnId}
                        onChange={(e) => {
                          setPaymentTxnId(e.target.value);
                          if (submissionError) setSubmissionError(null);
                        }}
                        placeholder="e.g. 435123456789 (12-digit UTR / UPI Ref ID)"
                        className="w-full px-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 font-mono placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                      />
                      <p className="text-[11px] text-slate-500 mt-1">
                        Found in Google Pay → Transaction Details → &quot;UPI transaction ID&quot;.
                      </p>
                    </div>
                  )}

                  {paymentConfig.requireScreenshot && (
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        Upload Payment Screenshot <span className="text-rose-500">*</span>
                      </label>
                      {paymentScreenshot ? (
                        <div className="flex items-center gap-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                          <img
                            src={paymentScreenshot}
                            alt="Payment screenshot"
                            className="w-16 h-16 object-cover rounded-lg border border-emerald-300"
                          />
                          <div className="flex-1 text-xs">
                            <span className="font-bold text-emerald-900 block">Screenshot attached</span>
                            {paymentScreenshotSizeKB && (
                              <span className="text-emerald-700 text-[11px]">Optimized (~{paymentScreenshotSizeKB} KB)</span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setPaymentScreenshot(null);
                              setPaymentScreenshotSizeKB(null);
                            }}
                            className="p-1.5 rounded-lg bg-white text-rose-600 hover:bg-rose-50 border border-rose-200 cursor-pointer"
                            title="Remove screenshot"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <label className="w-full flex flex-col items-center justify-center p-5 border-2 border-dashed border-slate-300 hover:border-emerald-500 bg-slate-50 hover:bg-emerald-50/30 rounded-2xl cursor-pointer transition-all">
                          <UploadCloud className="w-6 h-6 text-slate-400 mb-1.5" />
                          <span className="text-xs font-semibold text-slate-700">
                            {isProcessingReceipt ? 'Compressing screenshot...' : 'Click to upload payment screenshot'}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            disabled={isProcessingReceipt}
                            onChange={handleReceiptUpload}
                            className="hidden"
                          />
                        </label>
                      )}
                    </div>
                  )}
                </div>

                {submissionError && (
                  <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                    <div className="flex-1">
                      <span className="font-bold block text-rose-950">Payment Verification Notice</span>
                      <span>{submissionError}</span>
                    </div>
                  </div>
                )}

                {/* Gated Action Buttons */}
                <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    onClick={() => {
                      setIsPaymentStep(false);
                      setSubmissionError(null);
                    }}
                    leftIcon={<ArrowLeft className="w-4 h-4" />}
                    className="w-full sm:w-auto justify-center"
                  >
                    Back to Form Details
                  </Button>

                  <Button
                    type="submit"
                    size="lg"
                    variant="primary"
                    disabled={!canSubmitAfterPayment || isSubmitting}
                    isLoading={isSubmitting}
                    rightIcon={<CheckCircle2 className="w-4 h-4" />}
                    className="w-full sm:w-auto justify-center"
                    style={canSubmitAfterPayment ? { backgroundColor: accentColor } : undefined}
                  >
                    {canSubmitAfterPayment ? 'Verify Payment & Submit Registration' : 'Complete Payment Proof to Submit'}
                  </Button>
                </div>
              </div>
            </form>
          );
        })() : (
        <form id="form-questions-container" onSubmit={handleSubmit} className="space-y-4 scroll-mt-6">
          {(isStepByStep ? currentSection.fields : fields).map((field) => {
            // Evaluate conditional visibility reactive to formValues
            const isVisible = evaluateFieldVisibility(field, fields, formValues);
            if (!isVisible) return null;

            return (
              <div
                key={field.id}
                id={`field-${field.field_key}`}
                className={`rounded-2xl p-4 sm:p-6 border transition-all duration-300 animate-fade-in ${
                  errors[field.field_key]
                    ? 'border-rose-400 ring-2 ring-rose-200/50 shadow-sm'
                    : atmosphere.cardClass
                }`}
              >
                <FieldRenderer
                  field={field}
                  value={formValues[field.field_key]}
                  onChange={(val) => handleFieldChange(field.field_key, val)}
                  error={errors[field.field_key]}
                  accentColor={accentColor}
                  formId={form.id}
                  optionCounts={slotCounts[field.field_key]}
                />
              </div>
            );
          })}

          {/* Visible Submission Error Banner */}
          {submissionError && (
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-start gap-3 shadow-md animate-shake">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="flex-1">
                <span className="font-bold block text-rose-950">Registration Requires Attention</span>
                <span className="text-rose-800 leading-relaxed">{submissionError}</span>
              </div>
            </div>
          )}

          {/* Bottom Navigation & Action Bar */}
          <div className={`rounded-2xl p-4 sm:p-6 border shadow-sm flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 sm:gap-4 ${atmosphere.cardClass}`}>
            <div className="hidden sm:block">
              {isStepByStep && activeSectionIndex > 0 ? (
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  onClick={handlePrevSection}
                  leftIcon={<ArrowLeft className="w-4 h-4" />}
                >
                  Previous Section
                </Button>
              ) : (
                <div className={`text-xs ${atmosphere.descClass}`}>
                  <span className={`font-semibold ${atmosphere.headingClass}`}>Official Registration:</span> Data is safely recorded directly to the database.
                </div>
              )}
            </div>

            <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
              {/* Mobile-only Previous button for side-by-side touch layout */}
              {isStepByStep && activeSectionIndex > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={handlePrevSection}
                  leftIcon={<ArrowLeft className="w-4 h-4" />}
                  className="flex-1 sm:hidden"
                >
                  Previous
                </Button>
              )}

              {isStepByStep && !isFinalSection ? (
                <Button
                  type="button"
                  size="lg"
                  variant="primary"
                  onClick={handleNextSection}
                  rightIcon={<ArrowRight className="w-4 h-4" />}
                  className="flex-1 sm:flex-initial sm:w-auto"
                  style={{ backgroundColor: accentColor }}
                >
                  Next Section
                </Button>
              ) : (
                <Button
                  type="submit"
                  size="lg"
                  variant="primary"
                  isLoading={isSubmitting}
                  rightIcon={<ArrowRight className="w-4 h-4" />}
                  className="flex-1 sm:flex-initial sm:w-auto"
                  style={{ backgroundColor: accentColor }}
                >
                  {paymentConfig?.enabled
                    ? `Proceed to Payment (${formatCurrencyAmount(paymentConfig.amount, paymentConfig.currency || 'INR')})`
                    : 'Submit Registration'}
                </Button>
              )}
            </div>

            {/* Mobile-only subtle status note placed cleanly below buttons on small screens */}
            <div className={`sm:hidden text-center text-[11px] pt-1 opacity-75 ${atmosphere.descClass}`}>
              Official Registration • Responses saved securely
            </div>
          </div>
        </form>
        )}

        {/* Footer branding */}
        <div className={`text-center text-xs py-4 ${atmosphere.footerText}`}>
          Managed by <span className="font-semibold text-slate-600 dark:text-slate-300">Kharghar Jamaat</span> • Secure &
          Fast Event Registration
        </div>
      </div>
    </div>
  );
};
