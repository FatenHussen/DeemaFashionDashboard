import { z as zod } from 'zod';

import i18n from 'src/lib/i18n';

const t = (key: string) => i18n.t(key, { ns: 'validation' });

function normalizePhoneDigits(value: string) {
  const trimmed = value.trim();
  if (trimmed.startsWith('+')) {
    return { e164Prefix: true, digits: trimmed.slice(1).replace(/\D/g, '') };
  }
  return { e164Prefix: false, digits: trimmed.replace(/\D/g, '') };
}

function isValidOwnerPhone(value: string) {
  const { e164Prefix, digits } = normalizePhoneDigits(value);
  if (!digits.length) return false;
  // E.164: country code must not start with 0; 7–15 digits after +
  if (e164Prefix) {
    return digits.length >= 7 && digits.length <= 15 && digits[0] !== '0';
  }
  // Local / national: allow leading 0 (e.g. 09xxxxxxxx), 7–15 digits total
  return digits.length >= 7 && digits.length <= 15 && /^\d+$/.test(digits);
}

// ----------------------------------------------------------------------

export const VendorSchema = zod.object({
  name: zod.object({
    ar: zod.string().optional().default(''),
    en: zod.string().optional().default(''),
  }),
  owner_name: zod.string().optional().default(''),
  owner_phone: zod
    .string()
    .optional()
    .default('')
    .refine((val) => !val?.trim() || isValidOwnerPhone(val), {
      message: t('vendor.invalidPhoneFormat'),
    }),
  commercial_register: zod.string().optional().default(''),
  contract_date: zod.string().optional().default(''),
  contract_number: zod.string().optional().default(''),
  contract_duration_months: zod.preprocess((value) => {
    if (value === '' || value === null || value === undefined) return undefined;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : value;
  }, zod.number().min(1, { message: t('vendor.contractDurationMin') }).optional()),
  is_active: zod.boolean(),
});

export type VendorFormValues = zod.infer<typeof VendorSchema>;
