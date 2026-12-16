import React, { useState } from 'react';
import { FormField } from '../../types';
import {
  UploadCloud,
  Camera,
  Star,
  Check,
  AlertCircle,
  FileText,
  X,
  ExternalLink,
  Info,
  Loader2,
  Maximize2,
} from 'lucide-react';
import { StorageService } from '../../services/storage';
import {
  MAX_PHOTO_SIZE_BYTES,
  validatePhotoUpload,
  compressImage,
  compressPhotoForIdentification,
} from '../../utils/imageCompressor';
import { DatePickerInput } from '../../generic-ui/components/DatePickerInput';

interface FieldRendererProps {
  field: FormField;
  value?: any;
  onChange?: (val: any) => void;
  error?: string;
  disabled?: boolean;
  accentColor?: string;
  formId?: string;
  optionCounts?: Record<string, number>;
}

const isOtherOption = (opt?: any): boolean => {
  if (!opt) return false;
  if (opt.is_other) return true;
  const clean = (opt.label || opt.value || '').trim().toLowerCase();
  return clean === 'other' || clean === 'other...' || clean === 'others' || clean.startsWith('other (');
};

export const FieldRenderer: React.FC<FieldRendererProps> = ({
  field,
  value,
  onChange,
  error,
  disabled = false,
  accentColor = '#4f46e5',
  formId,
  optionCounts,
}) => {
  const getRemainingSpots = (opt: any): number | null => {
    if (!opt?.capacity || opt.capacity <= 0) return null;
    const used = optionCounts?.[String(opt.value ?? opt.label ?? '')] ?? 0;
    return Math.max(0, opt.capacity - used);
  };

  // On live forms (!disabled), automatically remove options whose capacity is full
  const visibleOptions = (field.options || []).filter((opt) => {
    if (disabled) return true;
    const rem = getRemainingSpots(opt);
    return rem === null || rem > 0;
  });

  const formatTime12h = (hhmm: string) => {
    const [hStr, mStr] = (hhmm || '').split(':');
    if (!hStr || !mStr) return '';
    const h = Number(hStr);
    const suffix = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${String(h12).padStart(2, '0')}:${mStr} ${suffix}`;
  };

  const parseTime12hTo24h = (label: string): string => {
    const m = (label || '').trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
    if (!m) return '';
    let h = Number(m[1]);
    const min = m[2];
    const ap = m[3].toUpperCase();
    if (ap === 'PM' && h < 12) h += 12;
    if (ap === 'AM' && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${min}`;
  };
  const [photoPreview, setPhotoPreview] = useState<string | null>(
    typeof value === 'string' && (value.startsWith('http') || value.startsWith('data:image'))
      ? value
      : null
  );
  const [photoOptimizedInfo, setPhotoOptimizedInfo] = useState<{ sizeKB: number; savedPct: number } | null>(null);
  const [isProcessingPhoto, setIsProcessingPhoto] = useState(false);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, isPhoto = false) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadError(null);

    // Enforce 5 MB limit on original uncompressed file
    if (file.size > MAX_PHOTO_SIZE_BYTES) {
      const sizeMB = (file.size / (1024 * 1024)).toFixed(1);
      setUploadError(`File is too large (${sizeMB} MB). Maximum allowed size is 5 MB per file.`);
      e.target.value = '';
      return;
    }

    if (isPhoto) {
      const validation = validatePhotoUpload(file);
      if (!validation.valid) {
        setUploadError(validation.error || 'Invalid image file.');
        e.target.value = '';
        return;
      }

      setIsProcessingPhoto(true);
      try {
        // Ultra-compact photo optimization for user identification (saving 95%+ database storage)
        const compressed = await compressPhotoForIdentification(file);

        // Upload to storage service (or returns optimized dataUrl)
        const uploadResult = await StorageService.uploadPhoto(
          compressed.blob,
          formId || 'general',
          compressed.fileName
        );

        setPhotoPreview(uploadResult.url);
        setPhotoOptimizedInfo({
          sizeKB: Math.max(1, Math.round(compressed.compressedSize / 1024)),
          savedPct: Math.max(1, Math.round((1 - compressed.compressedSize / compressed.originalSize) * 100)),
        });
        onChange?.(uploadResult.url);
      } catch (err: any) {
        console.error('Photo optimization/upload failed:', err);
        setUploadError(err.message || 'Failed to process photo.');
      } finally {
        setIsProcessingPhoto(false);
        e.target.value = '';
      }
    } else {
      // Mock / Local store file name & size for generic files
      onChange?.({
        name: file.name,
        size: `${(file.size / (1024 * 1024)).toFixed(2)} MB`,
        type: file.type,
      });
      e.target.value = '';
    }
  };

  // Section Heading Layout Element
  if (field.field_type === 'section_heading') {
    return (
      <div className="pt-6 pb-2 border-b border-slate-200/90 first:pt-0">
        <div className="flex items-center gap-2.5">
          <div
            className="w-1.5 h-6 rounded-full shrink-0"
            style={{ backgroundColor: accentColor }}
          />
          <h3 className="text-xl font-bold text-slate-900 tracking-tight">
            {field.label}
          </h3>
        </div>
        {field.description && (
          <p className="text-sm text-slate-500 mt-1.5 pl-4 leading-relaxed">
            {field.description}
          </p>
        )}
      </div>
    );
  }

  // Informational Callout Box
  if (field.field_type === 'info_text') {
    return (
      <div className="p-4 rounded-2xl bg-indigo-50/60 border border-indigo-100 flex items-start gap-3 my-2">
        <Info className="w-5 h-5 text-indigo-600 mt-0.5 shrink-0" />
        <div className="text-sm text-indigo-950">
          <h4 className="font-semibold">{field.label}</h4>
          {field.description && (
            <p className="mt-1 text-xs text-indigo-800/90 leading-relaxed whitespace-pre-line">
              {field.description}
            </p>
          )}
        </div>
      </div>
    );
  }

  // Consent Agreement Checkbox
  if (field.field_type === 'consent_checkbox') {
    return (
      <div className="space-y-1.5 pt-2">
        <label className="flex items-start gap-3 cursor-pointer select-none group">
          <input
            type="checkbox"
            checked={Boolean(value)}
            disabled={disabled}
            onChange={(e) => onChange?.(e.target.checked)}
            className="mt-1 w-4 h-4 rounded text-indigo-600 border-slate-300 focus:ring-indigo-500"
          />
          <span className="text-sm text-slate-700 leading-snug group-hover:text-slate-900 font-medium">
            {field.label} {field.required && <span className="text-rose-500">*</span>}
          </span>
        </label>
        {field.description && (
          <p className="text-xs text-slate-400 pl-7">{field.description}</p>
        )}
        {error && <p className="text-xs text-rose-600 pl-7 font-medium">{error}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      {/* Label and help description */}
      <div className="flex items-baseline justify-between">
        <label className="block text-sm font-semibold text-slate-900 leading-snug">
          {field.label}
          {field.required && <span className="text-rose-500 ml-1 font-bold">*</span>}
        </label>
        {field.validation_rules?.maxLength && (
          <span className="text-[11px] text-slate-400">
            {typeof value === 'string' ? value.length : 0}/{field.validation_rules.maxLength}
          </span>
        )}
      </div>

      {field.description && (
        <p className="text-xs text-slate-500 leading-relaxed">{field.description}</p>
      )}

      {/* Field Input Components */}
      <div className="mt-1">
        {/* Short Text */}
        {field.field_type === 'short_text' && (
          <input
            type="text"
            value={value || ''}
            disabled={disabled}
            placeholder={field.placeholder || 'Your answer'}
            onChange={(e) => onChange?.(e.target.value)}
            className={`w-full px-4 py-2.5 text-sm bg-white border rounded-xl text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition-all ${
              error ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200'
            }`}
          />
        )}

        {/* Long Text */}
        {field.field_type === 'long_text' && (
          <textarea
            rows={4}
            value={value || ''}
            disabled={disabled}
            placeholder={field.placeholder || 'Type your message...'}
            onChange={(e) => onChange?.(e.target.value)}
            className={`w-full px-4 py-2.5 text-sm bg-white border rounded-xl text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition-all ${
              error ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200'
            }`}
          />
        )}

        {/* Email */}
        {field.field_type === 'email' && (
          <input
            type="email"
            value={value || ''}
            disabled={disabled}
            placeholder={field.placeholder || 'name@example.com'}
            onChange={(e) => onChange?.(e.target.value)}
            className={`w-full px-4 py-2.5 text-sm bg-white border rounded-xl text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition-all ${
              error ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200'
            }`}
          />
        )}

        {/* Phone */}
        {field.field_type === 'phone' && (
          <input
            type="tel"
            value={value || ''}
            disabled={disabled}
            placeholder={field.placeholder || '+91 98765 43210'}
            onChange={(e) => onChange?.(e.target.value)}
            className={`w-full px-4 py-2.5 text-sm bg-white border rounded-xl text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition-all ${
              error ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200'
            }`}
          />
        )}

        {/* Number */}
        {field.field_type === 'number' && (
          <input
            type="number"
            value={value !== undefined ? value : ''}
            disabled={disabled}
            min={field.validation_rules?.minValue}
            max={field.validation_rules?.maxValue}
            placeholder={field.placeholder || '0'}
            onChange={(e) => onChange?.(e.target.value === '' ? '' : Number(e.target.value))}
            className={`w-full px-4 py-2.5 text-sm bg-white border rounded-xl text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition-all ${
              error ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200'
            }`}
          />
        )}

        {/* Website URL */}
        {field.field_type === 'website_url' && (
          <input
            type="url"
            value={value || ''}
            disabled={disabled}
            placeholder={field.placeholder || 'https://example.com'}
            onChange={(e) => onChange?.(e.target.value)}
            className={`w-full px-4 py-2.5 text-sm bg-white border rounded-xl text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition-all ${
              error ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200'
            }`}
          />
        )}

        {/* Address */}
        {field.field_type === 'address' && (
          <textarea
            rows={2}
            value={value || ''}
            disabled={disabled}
            placeholder={field.placeholder || 'Apartment/Flat, Street, City, State, PIN code'}
            onChange={(e) => onChange?.(e.target.value)}
            className={`w-full px-4 py-2.5 text-sm bg-white border rounded-xl text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition-all ${
              error ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200'
            }`}
          />
        )}

        {/* Date Picker with Quick Year & Month Jump */}
        {field.field_type === 'date' && (
          <DatePickerInput
            value={typeof value === 'string' ? value : ''}
            disabled={disabled}
            error={error}
            accentColor={accentColor}
            placeholder={field.placeholder || 'YYYY-MM-DD'}
            onChange={(val) => onChange?.(val)}
          />
        )}

        {/* Time Picker */}
        {field.field_type === 'time' && (
          <input
            type="time"
            value={value || ''}
            disabled={disabled}
            onChange={(e) => onChange?.(e.target.value)}
            className={`w-full px-4 py-2.5 text-sm bg-white border rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition-all ${
              error ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200'
            }`}
          />
        )}

        {/* Time Range Picker / Capacity-Limited Time Slots */}
        {field.field_type === 'time_range' && (() => {
          const isCustomMode = field.configuration?.timeRangeMode === 'custom';
          if (isCustomMode) {
            const parts = typeof value === 'string' ? value.split(' - ') : [];
            const start24 = parts[0] ? parseTime12hTo24h(parts[0]) : '';
            const end24 = parts[1] ? parseTime12hTo24h(parts[1]) : '';

            const updateRange = (s24: string, e24: string) => {
              if (!s24 && !e24) {
                onChange?.('');
                return;
              }
              const sLabel = s24 ? formatTime12h(s24) : '';
              const eLabel = e24 ? formatTime12h(e24) : '';
              onChange?.(`${sLabel} - ${eLabel}`);
            };

            return (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">From Time</label>
                  <input
                    type="time"
                    value={start24}
                    disabled={disabled}
                    onChange={(e) => updateRange(e.target.value, end24)}
                    className={`w-full min-w-0 appearance-none px-3.5 sm:px-4 py-2.5 text-sm bg-white border rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition-all ${
                      error ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200'
                    }`}
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">To Time</label>
                  <input
                    type="time"
                    value={end24}
                    disabled={disabled}
                    onChange={(e) => updateRange(start24, e.target.value)}
                    className={`w-full min-w-0 appearance-none px-3.5 sm:px-4 py-2.5 text-sm bg-white border rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition-all ${
                      error ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200'
                    }`}
                  />
                </div>
              </div>
            );
          }

          if (!disabled && visibleOptions.length === 0) {
            return (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>All time slots have reached full capacity.</span>
              </div>
            );
          }

          return (
            <div className="space-y-2">
              <select
                value={value || ''}
                disabled={disabled}
                onChange={(e) => onChange?.(e.target.value)}
                className={`w-full px-4 py-2.5 text-sm bg-white border rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition-all ${
                  error ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200'
                }`}
              >
                <option value="">-- Choose a time slot --</option>
                {visibleOptions.map((opt) => {
                  const rem = getRemainingSpots(opt);
                  const capText =
                    disabled && opt.capacity
                      ? rem !== null && optionCounts
                        ? ` (${rem}/${opt.capacity} left)`
                        : ` (Max ${opt.capacity})`
                      : rem !== null
                      ? ` (${rem} ${rem === 1 ? 'spot' : 'spots'} left)`
                      : '';
                  return (
                    <option key={opt.id} value={opt.value}>
                      {opt.label}{capText}
                    </option>
                  );
                })}
              </select>
              {disabled && visibleOptions.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {visibleOptions.map((opt) => {
                    const rem = getRemainingSpots(opt);
                    return (
                      <span
                        key={opt.id}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[10px] font-semibold text-slate-700"
                      >
                        <span>{opt.label}</span>
                        {opt.capacity ? (
                          <span className={rem === 0 ? 'text-rose-600 font-bold' : 'text-indigo-700 font-bold'}>
                            · {rem !== null && optionCounts ? `${rem}/${opt.capacity} left` : `Max ${opt.capacity}`}
                          </span>
                        ) : null}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}

        {/* Datetime Picker */}
        {field.field_type === 'datetime' && (
          <input
            type="datetime-local"
            value={value || ''}
            disabled={disabled}
            onChange={(e) => onChange?.(e.target.value)}
            className={`w-full px-4 py-2.5 text-sm bg-white border rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition-all ${
              error ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200'
            }`}
          />
        )}

        {/* Radio options */}
        {field.field_type === 'radio' && (
          <div className="space-y-2">
            {!disabled && visibleOptions.length === 0 && (field.options || []).length > 0 && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900">
                All options for this question are currently full.
              </div>
            )}
            {visibleOptions.map((opt) => {
              const rem = getRemainingSpots(opt);
              const isOther = isOtherOption(opt);
              const isSelected = isOther
                ? Boolean(
                    value === opt.value ||
                    value === 'Other' ||
                    (typeof value === 'string' &&
                      (value.startsWith('Other: ') || (opt.value && value.startsWith(`${opt.value}: `))))
                  )
                : value === opt.value;

              const otherCustomText =
                isOther && typeof value === 'string'
                  ? value.startsWith('Other: ')
                    ? value.slice(7)
                    : opt.value && value.startsWith(`${opt.value}: `)
                    ? value.slice(opt.value.length + 2)
                    : ''
                  : '';

              return (
                <div
                  key={opt.id}
                  className={`rounded-xl border transition-all ${
                    isSelected
                      ? 'shadow-xs font-semibold'
                      : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                  }`}
                  style={
                    isSelected
                      ? {
                          borderColor: accentColor,
                          backgroundColor: `${accentColor}10`,
                          color: '#0f172a',
                        }
                      : undefined
                  }
                >
                  <label className="flex items-center gap-3 p-3 text-sm font-medium cursor-pointer select-none">
                    <input
                      type="radio"
                      name={field.field_key}
                      value={opt.value}
                      checked={isSelected}
                      disabled={disabled}
                      onChange={() => {
                        if (isOther) {
                          onChange?.(otherCustomText.trim() ? `Other: ${otherCustomText.trim()}` : 'Other');
                        } else {
                          onChange?.(opt.value);
                        }
                      }}
                      style={{ accentColor }}
                      className="w-4 h-4 border-slate-300"
                    />
                    <span className="flex-1">{opt.label}</span>
                    {(disabled && opt.capacity) ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                        Max {opt.capacity}
                      </span>
                    ) : rem !== null ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {rem} {rem === 1 ? 'left' : 'left'}
                      </span>
                    ) : null}
                  </label>

                  {/* Manual input box for Other option */}
                  {isOther && (isSelected || disabled) && (
                    <div className="px-3 pb-3 pt-0 animate-fade-in">
                      <div className="pl-7">
                        <input
                          type="text"
                          disabled={disabled}
                          placeholder="Please enter your answer..."
                          value={otherCustomText}
                          onChange={(e) => {
                            const text = e.target.value;
                            onChange?.(text.trim() ? `Other: ${text}` : 'Other');
                          }}
                          autoFocus={!disabled && isSelected && !otherCustomText}
                          className="w-full px-3 py-2 text-sm bg-white border border-indigo-200 rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-600 transition-all shadow-xs"
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Checkbox (Multi-select) */}
        {field.field_type === 'checkbox' && (
          <div className="space-y-2">
            {visibleOptions.map((opt) => {
              const rem = getRemainingSpots(opt);
              const currentList = Array.isArray(value) ? value : [];
              const isOther = isOtherOption(opt);

              const isChecked = isOther
                ? currentList.some(
                    (v: any) =>
                      typeof v === 'string' &&
                      (v === opt.value ||
                        v === 'Other' ||
                        v.startsWith('Other: ') ||
                        (opt.value && v.startsWith(`${opt.value}: `)))
                  )
                : currentList.includes(opt.value);

              const otherValItem = isOther
                ? currentList.find(
                    (v: any) =>
                      typeof v === 'string' &&
                      (v === opt.value ||
                        v === 'Other' ||
                        v.startsWith('Other: ') ||
                        (opt.value && v.startsWith(`${opt.value}: `)))
                  )
                : null;

              const otherCustomText =
                typeof otherValItem === 'string'
                  ? otherValItem.startsWith('Other: ')
                    ? otherValItem.slice(7)
                    : opt.value && otherValItem.startsWith(`${opt.value}: `)
                    ? otherValItem.slice(opt.value.length + 2)
                    : ''
                  : '';

              const removeOtherFromList = (list: any[]) =>
                list.filter(
                  (v: any) =>
                    !(
                      typeof v === 'string' &&
                      (v === opt.value ||
                        v === 'Other' ||
                        v.startsWith('Other: ') ||
                        (opt.value && v.startsWith(`${opt.value}: `)))
                    )
                );

              return (
                <div
                  key={opt.id}
                  className={`rounded-xl border transition-all ${
                    isChecked
                      ? 'shadow-xs font-semibold'
                      : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                  }`}
                  style={
                    isChecked
                      ? {
                          borderColor: accentColor,
                          backgroundColor: `${accentColor}10`,
                          color: '#0f172a',
                        }
                      : undefined
                  }
                >
                  <label className="flex items-center gap-3 p-3 text-sm font-medium cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      disabled={disabled}
                      onChange={(e) => {
                        if (e.target.checked) {
                          if (isOther) {
                            onChange?.([...removeOtherFromList(currentList), otherCustomText.trim() ? `Other: ${otherCustomText.trim()}` : 'Other']);
                          } else {
                            onChange?.([...currentList, opt.value]);
                          }
                        } else {
                          if (isOther) {
                            onChange?.(removeOtherFromList(currentList));
                          } else {
                            onChange?.(currentList.filter((v: any) => v !== opt.value));
                          }
                        }
                      }}
                      style={{ accentColor }}
                      className="w-4 h-4 rounded border-slate-300"
                    />
                    <span className="flex-1">{opt.label}</span>
                    {(disabled && opt.capacity) ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                        Max {opt.capacity}
                      </span>
                    ) : rem !== null ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {rem} left
                      </span>
                    ) : null}
                  </label>

                  {/* Manual input box for Other checkbox */}
                  {isOther && (isChecked || disabled) && (
                    <div className="px-3 pb-3 pt-0 animate-fade-in">
                      <div className="pl-7">
                        <input
                          type="text"
                          disabled={disabled}
                          placeholder="Please enter your answer..."
                          value={otherCustomText}
                          onChange={(e) => {
                            const text = e.target.value;
                            const newOtherVal = text.trim() ? `Other: ${text}` : 'Other';
                            onChange?.([...removeOtherFromList(currentList), newOtherVal]);
                          }}
                          autoFocus={!disabled && isChecked && !otherCustomText}
                          className="w-full px-3 py-2 text-sm bg-white border border-indigo-200 rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-600 transition-all shadow-xs"
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Dropdown */}
        {field.field_type === 'dropdown' && (() => {
          const otherOpt = visibleOptions.find((opt) => isOtherOption(opt));
          const isOtherSelected = Boolean(
            otherOpt &&
              (value === otherOpt.value ||
                value === 'Other' ||
                (typeof value === 'string' &&
                  (value.startsWith('Other: ') || (otherOpt.value && value.startsWith(`${otherOpt.value}: `)))))
          );

          const otherCustomText =
            isOtherSelected && typeof value === 'string'
              ? value.startsWith('Other: ')
                ? value.slice(7)
                : otherOpt?.value && value.startsWith(`${otherOpt.value}: `)
                ? value.slice(otherOpt.value.length + 2)
                : ''
              : '';

          const selectValue = isOtherSelected ? (otherOpt?.value || 'Other') : (value || '');

          return (
            <div className="space-y-2">
              {!disabled && visibleOptions.length === 0 && (field.options || []).length > 0 ? (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>All options / timing slots have reached full capacity.</span>
                </div>
              ) : (
                <select
                  value={selectValue}
                  disabled={disabled}
                  onChange={(e) => {
                    const selectedVal = e.target.value;
                    if (otherOpt && selectedVal === otherOpt.value) {
                      onChange?.(otherCustomText.trim() ? `Other: ${otherCustomText.trim()}` : 'Other');
                    } else {
                      onChange?.(selectedVal);
                    }
                  }}
                  className={`w-full px-4 py-2.5 text-sm bg-white border rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition-all ${
                    error ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200'
                  }`}
                >
                  <option value="">-- Choose an option --</option>
                  {visibleOptions.map((opt) => {
                    const rem = getRemainingSpots(opt);
                    const capText =
                      disabled && opt.capacity
                        ? ` (Max ${opt.capacity})`
                        : rem !== null
                        ? ` (${rem} left)`
                        : '';
                    return (
                      <option key={opt.id} value={opt.value}>
                        {opt.label}{capText}
                      </option>
                    );
                  })}
                </select>
              )}

              {/* Manual input box for Dropdown Other option */}
              {isOtherSelected && (
                <div className="pt-1 animate-fade-in">
                  <input
                    type="text"
                    disabled={disabled}
                    placeholder="Please enter your answer..."
                    value={otherCustomText}
                    onChange={(e) => {
                      const text = e.target.value;
                      onChange?.(text.trim() ? `Other: ${text}` : 'Other');
                    }}
                    autoFocus={!disabled && !otherCustomText}
                    className="w-full px-4 py-2.5 text-sm bg-white border border-indigo-200 rounded-xl text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-600 transition-all shadow-xs"
                  />
                </div>
              )}
            </div>
          );
        })()}

        {/* Yes / No Toggle buttons */}
        {field.field_type === 'yes_no' && (
          <div className="grid grid-cols-2 gap-3 max-w-sm">
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChange?.(true)}
              className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-semibold border transition-all cursor-pointer ${
                value === true
                  ? 'text-white shadow-sm'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
              style={value === true ? { backgroundColor: accentColor, borderColor: accentColor } : undefined}
            >
              <Check className="w-4 h-4" />
              Yes
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChange?.(false)}
              className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-semibold border transition-all ${
                value === false
                  ? 'bg-slate-800 text-white border-slate-800 shadow-sm'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <X className="w-4 h-4" />
              No
            </button>
          </div>
        )}

        {/* Photo Upload with live preview & compression state */}
        {field.field_type === 'photo_upload' && (
          <div className="space-y-3">
            {isProcessingPhoto ? (
              <div className="w-full flex flex-col items-center justify-center p-8 border-2 border-dashed border-indigo-300 bg-indigo-50/50 rounded-2xl animate-pulse">
                <Loader2 className="w-8 h-8 text-indigo-600 animate-spin mb-2" />
                <span className="text-xs font-bold text-indigo-900">
                  Compressing & Optimizing Photo...
                </span>
                <span className="text-[11px] text-indigo-600 mt-0.5">
                  Resizing and optimizing for mobile efficiency
                </span>
              </div>
            ) : photoPreview ? (
              <div className="flex flex-col items-start space-y-2">
                <div className="relative inline-block border-2 border-indigo-200 rounded-2xl p-1 bg-white shadow-xs group/preview">
                  <div
                    onClick={() => setIsLightboxOpen(true)}
                    className="relative cursor-pointer overflow-hidden rounded-xl"
                    title="Click to view full screen"
                  >
                    <img
                      src={photoPreview}
                      alt="Uploaded preview"
                      className="w-32 h-32 object-cover rounded-xl group-hover/preview:scale-105 transition-transform"
                    />
                    <div className="absolute inset-0 bg-slate-900/50 rounded-xl opacity-0 group-hover/preview:opacity-100 flex items-center justify-center text-white text-[11px] font-bold transition-opacity">
                      <Maximize2 className="w-4 h-4 mr-1" />
                      <span>Full View</span>
                    </div>
                  </div>
                  {!disabled && (
                    <button
                      type="button"
                      onClick={() => {
                        setPhotoPreview(null);
                        setPhotoOptimizedInfo(null);
                        setUploadError(null);
                        onChange?.(null);
                      }}
                      className="absolute -top-2 -right-2 p-1 bg-rose-600 text-white rounded-full shadow-md hover:bg-rose-700 z-10 cursor-pointer"
                      title="Remove image"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {photoOptimizedInfo && (
                  <div className="flex items-center gap-1.5 px-2.5 py-1 bg-emerald-50 text-emerald-800 text-[11px] font-semibold rounded-lg border border-emerald-200/80 animate-fade-in">
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>Optimized for ID: ~{photoOptimizedInfo.sizeKB} KB ({photoOptimizedInfo.savedPct}% smaller)</span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setIsLightboxOpen(true)}
                  className="text-xs text-indigo-600 hover:text-indigo-800 font-semibold flex items-center gap-1 cursor-pointer hover:underline"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>Click photo to view full screen</span>
                </button>
              </div>
            ) : (
              <div className="flex flex-col items-center">
                <label className="w-full flex flex-col items-center justify-center p-6 border-2 border-dashed border-slate-200 hover:border-indigo-400 bg-slate-50/70 hover:bg-slate-50 rounded-2xl cursor-pointer transition-all group">
                  <Camera className="w-8 h-8 text-slate-400 group-hover:text-indigo-600 mb-2 transition-colors" />
                  <span className="text-xs font-semibold text-slate-700 group-hover:text-indigo-600">
                    Click or drag photo here
                  </span>
                  <span className="text-[11px] text-slate-400 mt-0.5">
                    JPG, PNG or WebP · Auto-optimized for ID (~20 KB)
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={disabled || isProcessingPhoto}
                    onChange={(e) => handleFileUpload(e, true)}
                    className="hidden"
                  />
                </label>
                {!disabled && (
                  <button
                    type="button"
                    onClick={() => {
                      const sampleImg =
                        'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=300&q=80';
                      setPhotoPreview(sampleImg);
                      setUploadError(null);
                      onChange?.(sampleImg);
                    }}
                    className="mt-2 text-xs text-indigo-600 hover:text-indigo-800 font-medium hover:underline cursor-pointer"
                  >
                    + Or use sample player photo
                  </button>
                )}
              </div>
            )}

            {/* Clear error message if file exceeds 5MB or invalid */}
            {uploadError && (
              <div className="flex items-center gap-2 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold animate-shake">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>{uploadError}</span>
              </div>
            )}
          </div>
        )}

        {/* File Upload */}
        {field.field_type === 'file_upload' && (
          <div>
            {value && typeof value === 'object' ? (
              <div className="flex items-center justify-between p-3 bg-indigo-50 border border-indigo-200 rounded-xl text-xs">
                <div className="flex items-center gap-2 text-indigo-900 font-medium">
                  <FileText className="w-4 h-4 text-indigo-600" />
                  <span>{value.name}</span>
                  <span className="text-indigo-400 text-[11px]">({value.size})</span>
                </div>
                {!disabled && (
                  <button
                    type="button"
                    onClick={() => onChange?.(null)}
                    className="text-slate-400 hover:text-rose-600 p-1"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ) : (
              <label className="flex items-center justify-center gap-2 p-4 border border-dashed border-slate-300 hover:border-indigo-400 bg-white hover:bg-slate-50 rounded-xl cursor-pointer transition-all text-xs font-medium text-slate-700">
                <UploadCloud className="w-4 h-4 text-slate-400" />
                <span>Upload document or certificate</span>
                <input
                  type="file"
                  disabled={disabled}
                  onChange={(e) => handleFileUpload(e, false)}
                  className="hidden"
                />
              </label>
            )}
          </div>
        )}

        {/* Interactive Star Rating */}
        {field.field_type === 'rating' && (
          <div className="flex items-center gap-1.5 pt-1">
            {[1, 2, 3, 4, 5].map((starNum) => {
              const isFilled = (value || 0) >= starNum;
              return (
                <button
                  key={starNum}
                  type="button"
                  disabled={disabled}
                  onClick={() => onChange?.(starNum)}
                  className="p-1 rounded-lg hover:scale-110 transition-transform focus:outline-none"
                  aria-label={`${starNum} stars`}
                >
                  <Star
                    className={`w-7 h-7 ${
                      isFilled
                        ? 'text-amber-400 fill-amber-400'
                        : 'text-slate-200 hover:text-amber-300'
                    } transition-colors`}
                  />
                </button>
              );
            })}
            {value > 0 && (
              <span className="ml-2 text-xs font-semibold text-slate-600">
                {value} of 5 stars
              </span>
            )}
          </div>
        )}
      </div>

      {/* Validation error display */}
      {error && (
        <p className="flex items-center gap-1 text-xs text-rose-600 font-medium pt-1 animate-fade-in">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}

      {/* Full Screen Photo Lightbox for Form Uploader */}
      {isLightboxOpen && photoPreview && (
        <div
          className="fixed inset-0 z-[100] bg-black/90 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
          onClick={() => setIsLightboxOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="relative max-w-3xl w-full bg-slate-900 rounded-3xl overflow-hidden p-4 text-center border border-white/10 shadow-2xl flex flex-col items-center animate-scale-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-full flex items-center justify-between pb-3 px-2 border-b border-white/10 text-white text-xs">
              <span className="font-bold text-slate-200">Uploaded Photo Preview</span>
              <button
                type="button"
                onClick={() => setIsLightboxOpen(false)}
                className="p-1 rounded-full bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white transition-colors cursor-pointer"
                title="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="my-4 max-h-[75vh] w-full flex items-center justify-center overflow-hidden">
              <img
                src={photoPreview}
                alt="Full screen photo preview"
                className="max-h-[70vh] max-w-full w-auto object-contain rounded-2xl shadow-lg select-none"
              />
            </div>
            <div className="w-full flex justify-end pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setIsLightboxOpen(false)}
                className="px-4 py-2 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer"
              >
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
