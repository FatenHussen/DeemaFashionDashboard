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

function isValidShopMobile(value: string) {
  const { e164Prefix, digits } = normalizePhoneDigits(value);
  if (!digits.length) return false;
  if (e164Prefix) {
    return digits.length >= 7 && digits.length <= 15 && digits[0] !== '0';
  }
  return digits.length >= 7 && digits.length <= 15 && /^\d+$/.test(digits);
}

// ----------------------------------------------------------------------

const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp'];
const MAX_FILE_SIZE = 2 * 1024 * 1024; // 2MB

const bilingualSchema = (arMsg: string, enMsg: string) =>
  zod.object({
    ar: zod.string().min(1, { message: arMsg }),
    en: zod.string().min(1, { message: enMsg }),
  });

const optionalBilingualSchema = () =>
  zod.object({
    ar: zod.string().optional().default(''),
    en: zod.string().optional().default(''),
  });

const DayScheduleSchema = zod.object({
  open: zod.string().optional(),
  close: zod.string().optional(),
  closed: zod.coerce.boolean().optional(),
});

const WorkingHoursSchema = zod.object({
  monday: DayScheduleSchema.optional(),
  tuesday: DayScheduleSchema.optional(),
  wednesday: DayScheduleSchema.optional(),
  thursday: DayScheduleSchema.optional(),
  friday: DayScheduleSchema.optional(),
  saturday: DayScheduleSchema.optional(),
  sunday: DayScheduleSchema.optional(),
});

export const ShopSchema = zod.object({
  vendor_id: zod.preprocess((value) => {
    if (value === '' || value === null || value === undefined) return undefined;
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return undefined;
    return n;
  }, zod.number().int().positive().optional()),
  owner_name: zod.string().optional().default(''),
  owner_phone: zod
    .string()
    .optional()
    .default('')
    .refine((v) => !v?.trim() || isValidShopMobile(v), { message: t('shop.invalidMobileFormat') }),
  commercial_register: zod.string().optional().default(''),
  contract_date: zod
    .string()
    .optional()
    .default('')
    .refine((v) => {
      const trimmed = (v ?? '').trim();
      return trimmed === '' || /^\d{4}-\d{2}-\d{2}$/.test(trimmed);
    }, { message: t('shop.contractDateInvalid') }),
  contract_number: zod.string().optional().default(''),
  contract_duration_months: zod
    .string()
    .optional()
    .default('')
    .refine((v) => {
      const trimmed = (v ?? '').trim();
      if (!trimmed) return true;
      return /^\d+$/.test(trimmed) && Number(trimmed) >= 1;
    }, { message: t('shop.contractDurationMin') }),
  logo: zod
    .instanceof(File)
    .nullable()
    .optional()
    .refine((file) => {
      if (file === null || file === undefined) return true;
      return file.size <= MAX_FILE_SIZE;
    }, t('shop.logoMaxSize'))
    .refine((file) => {
      if (file === null || file === undefined) return true;
      return ACCEPTED_IMAGE_TYPES.includes(file.type);
    }, t('shop.logoFormat')),
  name: optionalBilingualSchema(),
  description: bilingualSchema(t('shop.descriptionArRequired'), t('shop.descriptionEnRequired')),
  address: optionalBilingualSchema(),
  lat: zod.preprocess(
    (v) =>
      v === '' || v === null || v === undefined || Number.isNaN(Number(v)) ? undefined : v,
    zod.coerce.number().optional()
  ),
  lng: zod.preprocess(
    (v) =>
      v === '' || v === null || v === undefined || Number.isNaN(Number(v)) ? undefined : v,
    zod.coerce.number().optional()
  ),
  phone: zod.string().default(''),
  mobile: zod
    .string()
    .default('')
    .refine((v) => !v?.trim() || isValidShopMobile(v), { message: t('shop.invalidMobileFormat') }),
  email: zod
    .string()
    .default('')
    .refine(
      (v) => v.trim() === '' || zod.string().email().safeParse(v).success,
      { message: t('shop.emailInvalid') }
    ),
  working_hours: WorkingHoursSchema,
  is_active: zod.boolean(),
  area_id: zod.coerce.number().min(0),
  service_ids: zod.array(zod.object({ id: zod.number() })).default([]),
  badges: zod.array(zod.number()).default([]),
  /** UI only; API receives `is_restaurant` (true when restaurant). */
  shop_type: zod.enum(['restaurant', 'service_provider', 'store']),
  payment_methods: zod.array(zod.enum(['cash', 'online'])).default([]),
  pricing_tier: zod.enum(['cheap', 'medium', 'expensive']),
  is_recommended: zod.boolean(),
  category_ids: zod.array(zod.coerce.number().min(1)).default([]),
  /** Platform Deema Fashion shop. Limits are edited from delivery settings. */
  is_default: zod.boolean().default(false),
  min_order_amount: zod.string().default(''),
  delivery_min_hours: zod.string().default(''),
  delivery_max_hours: zod.string().default(''),
}).superRefine((data, ctx) => {
  if (data.is_default || data.shop_type === 'service_provider') return;

  const minOrder = parseOptionalNonNegative(data.min_order_amount);
  const minHours = parseOptionalNonNegative(data.delivery_min_hours);
  const maxHours = parseOptionalNonNegative(data.delivery_max_hours);

  if (!minOrder.ok) {
    ctx.addIssue({ code: 'custom', path: ['min_order_amount'], message: t('shop.minOrderAmountMin') });
  }
  if (!minHours.ok) {
    ctx.addIssue({ code: 'custom', path: ['delivery_min_hours'], message: t('shop.deliveryHoursMin') });
  }
  if (!maxHours.ok) {
    ctx.addIssue({ code: 'custom', path: ['delivery_max_hours'], message: t('shop.deliveryHoursMin') });
  }
  if (
    minHours.ok &&
    maxHours.ok &&
    minHours.value != null &&
    maxHours.value != null &&
    maxHours.value < minHours.value
  ) {
    ctx.addIssue({
      code: 'custom',
      path: ['delivery_max_hours'],
      message: t('shop.deliveryMaxBeforeMin'),
    });
  }
});

function parseOptionalNonNegative(
  raw: string | undefined
): { ok: true; value: number | null } | { ok: false; value: null } {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return { ok: true, value: null };
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0) return { ok: false, value: null };
  return { ok: true, value: n };
}

export type ShopFormValues = zod.infer<typeof ShopSchema>;
