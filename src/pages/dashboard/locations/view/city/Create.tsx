import { toast } from 'react-toastify';
import { useForm } from 'react-hook-form';
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { useParams, useNavigate } from 'react-router';
import { Iconify } from '@/shared/components/iconify';
import { formatTranslated } from '@/utils/format-translated';
import { useFetchCurrencies } from '@/pages/dashboard/currencies/hooks/currency';
import { _GovernorateApi } from '@/pages/dashboard/locations/api/governorate.services';
import {
  useCreateCity,
  useUpdateCity,
  useFetchCityById,
} from '@/pages/dashboard/locations/hooks/city';
import {
  CitySchema,
  type CityFormValues,
  toCityTaxWritePayload,
  resolveCityTaxFormValues,
} from '@/pages/dashboard/locations/validation/city.validation';

import { CONFIG } from 'src/global-config';
import { Box, Typography } from 'src/shared/ui';
import { RHFSelect } from 'src/shared/components/hook-form/rhf-select';
import { RHFTextField } from 'src/shared/components/hook-form/rhf-text-field';
import { CreateFormLayout } from 'src/shared/components/forms/create-form-layout';
import { RHFInfiniteSelect } from 'src/shared/components/hook-form/rhf-infinite-select';

// ----------------------------------------------------------------------

const governorateFetcher = (page: number, limit: number) =>
  _GovernorateApi.getListGovernorates({ page, per_page: limit }).then((r) => ({
    data: {
      items: r.data.items.map((gov) => ({ id: gov.id, label: formatTranslated(gov.name) })),
      pagination: r.data.pagination,
    },
  }));

/** Western, Arabic-Indic, and Persian digits. An empty field is 0 (no tax). */
function parseTaxInput(value: unknown): number {
  const normalized = String(value ?? '')
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[,٬]/g, '')
    .replace(/%/g, '')
    .trim();
  if (!normalized) return 0;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Dashboard `exchange_rate` is units of that currency per 1 USD. */
function localToUsd(local: number, rate: number): number {
  const safeRate = rate > 0 ? rate : 1;
  return Math.round((local / safeRate) * 1e6) / 1e6;
}

function usdToLocal(usd: number, rate: number): number {
  const safeRate = rate > 0 ? rate : 1;
  return Math.round(usd * safeRate * 100) / 100;
}

export default function CreatePage() {
  const { t } = useTranslation('table');
  const { id } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const isEditMode = !!id;

  // Hooks for fetching and mutations
  const { data: cityData, isLoading: isLoadingCity, isError: isCityError } = useFetchCityById(id || '');
  const createCityMutation = useCreateCity();
  const updateCityMutation = useUpdateCity();

  const defaultValues: CityFormValues = {
    name: {
      en: '',
      ar: '',
    },
    governorate_id: 0,
    tax_type: 'percent',
    tax_value: 0,
  };

  const methods = useForm<CityFormValues>({
    resolver: zodResolver(CitySchema),
    defaultValues,
  });

  const { handleSubmit, reset, watch, setValue } = methods;
  const watchedTaxType = watch('tax_type');
  const taxValue = watch('tax_value');
  const [formReady, setFormReady] = useState(!isEditMode);
  const [sypDraft, setSypDraft] = useState<string | null>(null);
  const { data: currencyResponse } = useFetchCurrencies(1, 100);
  const sypCurrency = (currencyResponse?.data?.items ?? []).find(
    (currency) => currency.is_active !== false && String(currency.code).toUpperCase() === 'SYP'
  );
  const sypRate = Number(sypCurrency?.exchange_rate);
  const invoiceUsd = parseTaxInput(taxValue);
  const sypFromInvoice = sypRate > 0 && invoiceUsd > 0 ? usdToLocal(invoiceUsd, sypRate) : 0;

  // Fill the form once. A later refetch must not replace a tax value the admin already typed.
  useEffect(() => {
    if (!isEditMode || formReady) return;
    if (isCityError) {
      setFormReady(true);
      return;
    }
    if (!cityData || isLoadingCity) return;
    const tax = resolveCityTaxFormValues(cityData);
    reset({
      name: cityData.name,
      governorate_id: cityData.governorate?.id || 0,
      tax_type: tax.tax_type,
      tax_value: parseTaxInput(tax.tax_value),
    });
    setSypDraft(null);
    setFormReady(true);
  }, [cityData, formReady, isCityError, isEditMode, isLoadingCity, reset]);

  const isSubmitting = createCityMutation.isPending || updateCityMutation.isPending;
  const errorMessage =
    createCityMutation.error?.message || updateCityMutation.error?.message || null;

  const onSubmit = async (data: CityFormValues) => {
    try {
      const taxPayload = toCityTaxWritePayload(data);
      const payload = {
        name: {
          en: data.name.en,
          ar: data.name.ar,
        },
        governorate_id: data.governorate_id,
        ...taxPayload,
      };

      if (isEditMode && id) {
        await updateCityMutation.mutateAsync({ id, data: payload });
        toast.success(t('form.cityUpdatedSuccess'));
        navigate('/locations/city');
      } else {
        await createCityMutation.mutateAsync(payload);
        toast.success(t('form.cityCreatedSuccess'));
        navigate('/locations/city');
      }
    } catch (error: any) {
      console.error('Error saving city:', error);
    }
  };

  const handleCancel = () => {
    navigate('/locations/city');
  };

  const infoText = isEditMode ? t('form.cityFormInfoEdit') : t('form.cityFormInfoCreate');
  const taxTypeOptions = [
    { value: 'percent', label: t('form.cityTaxTypePercent') },
    { value: 'fixed', label: t('form.cityTaxTypeFixed') },
  ];

  return (
    <>
      <title>
        {isEditMode
          ? t('form.cityEditDocumentTitle', { appName: CONFIG.appName })
          : t('form.cityCreateDocumentTitle', { appName: CONFIG.appName })}
      </title>

      <CreateFormLayout
        methods={methods}
        onSubmit={handleSubmit(onSubmit)}
        onCancel={handleCancel}
        isSubmitting={isSubmitting}
        errorMessage={errorMessage}
        title={isEditMode ? t('form.editCity') : t('form.createCity')}
        description={isEditMode ? t('form.editCityDesc') : t('form.createCityDesc')}
        isEditMode={isEditMode}
        isLoading={isEditMode && !formReady}
        loadingText={t('form.loadingCity')}
        infoText={infoText}
        submitLabel={isEditMode ? t('form.updateCity') : t('form.createCitySubmit')}
        submittingLabel={isEditMode ? t('form.updatingCity') : t('form.creatingCity')}
      >
        {/* ── Section: Names ── */}
        <Box className="rounded-2xl border border-border/50 bg-card/50 shadow-sm">
          <Box className="flex items-center gap-3 px-6 py-4 border-b border-border/40 bg-gradient-to-r from-primary/[0.06] via-primary/[0.02] to-transparent">
            <Box className="h-8 w-8 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
              <Iconify icon="solar:city-bold" className="text-primary" width={15} />
            </Box>
            <Typography variant="subtitle2" className="font-semibold text-foreground">
              {t('form.nameEn')} / {t('form.nameAr')}
            </Typography>
          </Box>
          <Box className="p-6 grid grid-cols-1 md:grid-cols-2 gap-5">
            <Box className="group">
              <Typography variant="subtitle2" className="mb-2 font-semibold text-foreground flex items-center gap-1.5">
                <Iconify icon="solar:flag-bold" className="text-primary" width={16} />
                {t('form.nameEn')}
              </Typography>
              <RHFTextField name="name.en" placeholder={t('form.cityNameEn')} helperText={t('form.cityNameEnHelper')} />
            </Box>
            <Box className="group">
              <Typography variant="subtitle2" className="mb-2 font-semibold text-foreground flex items-center gap-1.5">
                <Iconify icon="solar:flag-bold" className="text-primary" width={16} />
                {t('form.nameAr')}
              </Typography>
              <RHFTextField name="name.ar" placeholder={t('form.cityNameAr')} helperText={t('form.cityNameArHelper')} dir="rtl" />
            </Box>
          </Box>
        </Box>

        {/* ── Section: Configuration ── */}
        <Box className="rounded-2xl border border-border/50 bg-card/50 shadow-sm">
          <Box className="flex items-center gap-3 px-6 py-4 border-b border-border/40 bg-gradient-to-r from-violet-500/[0.06] via-violet-500/[0.02] to-transparent">
            <Box className="h-8 w-8 rounded-xl bg-violet-500/10 border border-violet-500/20 flex items-center justify-center shrink-0">
              <Iconify icon="solar:map-point-bold" className="text-violet-500" width={15} />
            </Box>
            <Typography variant="subtitle2" className="font-semibold text-foreground">
              {t('columns.governorate')}
            </Typography>
          </Box>
          <Box className="p-6">
            <Box className="group">
              <Typography variant="subtitle2" className="mb-2 font-semibold text-foreground flex items-center gap-1.5">
                <Iconify icon="solar:map-point-bold" className="text-violet-500" width={16} />
                {t('columns.governorate')}
              </Typography>
              <RHFInfiniteSelect
                name="governorate_id"
                queryKey={['governorates', 'infinite', 'city-form']}
                fetcher={governorateFetcher}
                placeholder={t('form.selectGovernorate')}
                helperText={t('form.cityGovernorateHelper')}
                initialLabel={cityData?.governorate?.name}
              />
            </Box>
          </Box>
        </Box>

        {/* ── Section: Tax ── */}
        <Box className="rounded-2xl border border-border/50 bg-card/50 shadow-sm">
          <Box className="flex items-center gap-3 px-6 py-4 border-b border-border/40 bg-gradient-to-r from-amber-500/[0.06] via-amber-500/[0.02] to-transparent">
            <Box className="h-8 w-8 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0">
              <Iconify icon="solar:bill-list-bold" className="text-amber-500" width={15} />
            </Box>
            <Typography variant="subtitle2" className="font-semibold text-foreground">
              {t('form.cityTaxSection')}
            </Typography>
          </Box>
          <Box className="p-6 grid grid-cols-1 md:grid-cols-2 gap-5">
            <Box className="group">
              <Typography variant="subtitle2" className="mb-2 font-semibold text-foreground">
                {t('form.cityTaxType')}
              </Typography>
              <RHFSelect
                name="tax_type"
                options={taxTypeOptions}
                placeholder={t('form.cityTaxType')}
                helperText={t('form.cityTaxTypeHelper')}
              />
            </Box>
            <Box className="group">
              <Typography variant="subtitle2" className="mb-2 font-semibold text-foreground">
                {t('form.cityTaxValue')}
              </Typography>
              <RHFTextField
                name="tax_value"
                type="text"
                inputMode="decimal"
                placeholder={watchedTaxType === 'fixed' ? '0' : '0'}
                helperText={
                  watchedTaxType === 'fixed'
                    ? t('form.cityTaxValueFixedHelper')
                    : t('form.cityTaxValuePercentHelper')
                }
                endAdornment={
                  watchedTaxType === 'fixed' ? (
                    <span className="text-sm font-medium">USD</span>
                  ) : (
                    <span className="text-sm font-medium">%</span>
                  )
                }
              />
            </Box>
            {watchedTaxType === 'fixed' && sypRate > 0 ? (
              <Box className="group md:col-span-2">
                <Typography variant="subtitle2" className="mb-2 font-semibold text-foreground flex items-center gap-1.5">
                  <Iconify icon="solar:wad-of-money-bold" className="text-amber-500" width={16} />
                  {t('form.cityTaxValueSyp')}
                  {sypCurrency?.symbol ? (
                    <span className="text-sm font-medium text-muted-foreground">({sypCurrency.symbol})</span>
                  ) : null}
                </Typography>
                <input
                  value={sypDraft ?? (sypFromInvoice > 0 ? String(sypFromInvoice) : '')}
                  onChange={(event) => {
                    const raw = event.target.value;
                    setSypDraft(raw);
                    const local = parseTaxInput(raw);
                    setValue('tax_value', raw.trim() === '' ? 0 : localToUsd(local, sypRate), {
                      shouldDirty: true,
                      shouldValidate: true,
                    });
                  }}
                  onBlur={() => setSypDraft(null)}
                  inputMode="decimal"
                  placeholder="0"
                  className="h-10 w-full rounded-xl border border-border/70 bg-background/30 px-3.5 text-sm outline-none focus:border-primary focus:ring-4 focus:ring-primary/25"
                />
                <Typography variant="caption" className="mt-1.5 block text-muted-foreground">
                  {t('form.cityTaxValueSypHelper', { rate: sypRate })}
                  {invoiceUsd > 0
                    ? ` ${t('form.cityTaxValueExchangePreview', {
                        syp: sypDraft != null && sypDraft.trim() !== '' ? sypDraft : sypFromInvoice,
                        usd: invoiceUsd,
                      })}`
                    : ''}
                </Typography>
              </Box>
            ) : null}
          </Box>
        </Box>
      </CreateFormLayout>
    </>
  );
}
