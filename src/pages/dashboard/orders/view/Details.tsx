import type { ReactNode } from 'react';
import type { OrderFormValues } from '@/columns/one/orders/one';

import { toast } from 'react-toastify';
import { useState, useEffect } from 'react';
import { Button } from '@/shared/ui/button';
import { useTranslation } from 'react-i18next';
import { Iconify } from '@/shared/components/iconify';
import { useParams, useNavigate } from 'react-router';
import { useForm, FormProvider } from 'react-hook-form';
import { formatMoneyLine } from '@/utils/format-currency';
import { _DriverApi } from '@/pages/dashboard/driver/api/driver.services';
import { joinOrderRoom, leaveOrderRoom, useOrderLocation } from '@/lib/socket';
import { RHFInfiniteSelect } from '@/shared/components/hook-form/rhf-infinite-select';
import { RejectOrderModal } from '@/pages/dashboard/orders/components/RejectOrderModal';
import { OrderLineItemCard } from '@/pages/dashboard/orders/components/OrderLineItemCard';
import { ScheduledDeliveryForm } from '@/pages/dashboard/orders/components/ScheduledDeliveryForm';
import {
  deliveryChoiceLabel,
  formatScheduledDeliveryAt,
} from '@/pages/dashboard/orders/utils/scheduled-delivery';
import {
  useAssignDriver,
  useFetchOrderById,
  useChangeItemStatus,
  useChangeOrderStatus,
} from '@/pages/dashboard/orders/hooks/order';
import {
  type OrderStatus,
  parseOrderStatus,
  orderStatusBlocksAssignDriver,
  getAllowedOrderStatusTransitions,
} from '@/pages/dashboard/orders/types/order.types';

import { CONFIG } from 'src/global-config';
import { Box, Typography } from 'src/shared/ui';

import OrderTrackingMap from '../components/OrderTrackingMap';

// ----------------------------------------------------------------------

const statusColors: Record<OrderStatus, string> = {
  pending: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  waiting_approval: 'bg-sky-500/15 text-sky-800 dark:text-sky-300',
  preparing: 'bg-blue-500/15 text-blue-800 dark:text-blue-300',
  out_delivery: 'bg-violet-500/15 text-violet-800 dark:text-violet-300',
  delivered: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300',
  cancelled: 'bg-muted text-muted-foreground',
  cancelled_by_admin: 'bg-rose-500/15 text-rose-800 dark:text-rose-300',
  rejected_by_delivery: 'bg-orange-500/15 text-orange-800 dark:text-orange-300',
  faild_deliver: 'bg-orange-500/15 text-orange-800 dark:text-orange-300',
  returned_by_user: 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-300',
};

const ORDER_STATUS_I18N: Record<OrderStatus, string> = {
  pending: 'statusPending',
  waiting_approval: 'statusWaitingApproval',
  preparing: 'statusPreparing',
  out_delivery: 'statusOutDelivery',
  delivered: 'statusDelivered',
  cancelled: 'statusCancelled',
  cancelled_by_admin: 'statusCancelledByAdmin',
  rejected_by_delivery: 'statusRejectedByDelivery',
  faild_deliver: 'statusFaildDeliver',
  returned_by_user: 'statusReturnedByUser',
};

const fieldClassName =
  'h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:cursor-not-allowed disabled:opacity-50';

/** Prefer API `status_label`; never map unknown keys to pending for display. */
function getOrderStatusLabel(
  statusRaw: string | undefined | null,
  t: (key: string) => string,
  statusLabel?: string | null
): string {
  if (statusLabel?.trim()) return statusLabel.trim();
  const parsed = parseOrderStatus(statusRaw);
  if (parsed) return t(ORDER_STATUS_I18N[parsed]);
  if (statusRaw != null && String(statusRaw).trim() !== '') {
    return String(statusRaw).replace(/_/g, ' ');
  }
  return t('statusPending');
}

const formatDate = (dateStr: string | null | undefined) => {
  if (!dateStr) return '—';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return String(dateStr);
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

function displayText(value: unknown): string {
  if (value == null || value === false) return '';
  if (typeof value === 'string' || typeof value === 'number') {
    const text = String(value).trim();
    return text === '—' || text === '-' ? '' : text;
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if ('name' in record) return displayText(record.name);
    const ar = typeof record.ar === 'string' ? record.ar.trim() : '';
    const en = typeof record.en === 'string' ? record.en.trim() : '';
    return ar || en;
  }
  return '';
}

function resolveMediaUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  const base = CONFIG.serverUrl?.replace(/\/$/, '') ?? '';
  const p = path.startsWith('/') ? path : `/${path}`;
  return base ? `${base}${p}` : path;
}

const driverFetcher = (page: number, limit: number) =>
  _DriverApi.getListDrivers({ page, per_page: limit }).then((r) => ({
    data: {
      items: (r.data?.items ?? []).map((d: { id: number; name?: string; phone: string }) => ({
        id: d.id,
        label: d.name || d.phone,
      })),
      pagination: r.data?.pagination ?? {
        current_page: 1,
        last_page: 1,
        per_page: limit,
        total: 0,
      },
    },
  }));

function hasCharge(value: unknown): boolean {
  if (value == null || value === false) return false;
  const text = String(value).trim();
  if (!text || text === '—' || text === '-') return false;
  const numeric = Number(text.replace(/,/g, ''));
  if (Number.isFinite(numeric)) return numeric !== 0;
  return true;
}

function Fields({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-x-4 gap-y-3">{children}</div>;
}

function Field({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="break-words text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 whitespace-pre-wrap break-words text-sm font-medium leading-relaxed text-foreground">
        {value}
      </div>
    </div>
  );
}

function StatusBadge({ status, label }: { status: OrderStatus; label: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-1 text-xs font-semibold ${statusColors[status] ?? 'bg-muted text-muted-foreground'}`}
    >
      {label}
    </span>
  );
}

function MoneyLine({
  label,
  value,
  emphasize,
}: {
  label: string;
  value: string;
  emphasize?: boolean;
}) {
  return (
    <div
      className={`flex items-start justify-between gap-4 py-2 ${emphasize ? 'mt-1 border-t border-border pt-3' : ''}`}
    >
      <span
        className={`min-w-0 flex-1 break-words leading-relaxed ${
          emphasize ? 'text-sm font-semibold text-foreground' : 'text-sm text-muted-foreground'
        }`}
      >
        {label}
      </span>
      <span
        className={`shrink-0 text-end tabular-nums ${emphasize ? 'text-lg font-semibold text-foreground' : 'text-sm font-medium text-foreground'}`}
      >
        {value}
      </span>
    </div>
  );
}

// ----------------------------------------------------------------------

export default function DetailsPage() {
  const { t, i18n } = useTranslation('table');
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { data: orderResponse, isLoading, isError } = useFetchOrderById(id!);
  const changeStatusMutation = useChangeOrderStatus();
  const assignDriverMutation = useAssignDriver();
  const changeItemStatusMutation = useChangeItemStatus();

  const assignDriverForm = useForm<{ driver_id: number }>({
    defaultValues: { driver_id: 0 },
  });

  const { watch: watchDriverId, reset: resetDriverForm } = assignDriverForm;
  const selectedDriverId = watchDriverId('driver_id');
  const order = orderResponse?.data;

  const [statusDraft, setStatusDraft] = useState<OrderStatus>('pending');
  const [rejectModalOpen, setRejectModalOpen] = useState(false);

  useEffect(() => {
    if (!order) return;
    const parsed = parseOrderStatus(order.status);
    if (parsed) setStatusDraft(parsed);
  }, [order?.id, order?.status]);

  const isTrackable = order ? parseOrderStatus(order.status) === 'out_delivery' : false;
  const liveLocation = useOrderLocation(isTrackable ? (order?.id ?? null) : null);

  useEffect(() => {
    if (!isTrackable || !order?.id) return undefined;
    joinOrderRoom(order.id);
    return () => leaveOrderRoom(order.id);
  }, [isTrackable, order?.id]);

  useEffect(() => {
    if (!order) return;
    resetDriverForm({ driver_id: order.driver?.id ?? 0 });
  }, [order?.id, order?.driver?.id, resetDriverForm]);

  if (isLoading) {
    return (
      <Box className="flex min-h-[320px] items-center justify-center">
        <Box className="flex flex-col items-center gap-3">
          <Iconify icon="solar:refresh-bold" className="h-6 w-6 animate-spin text-primary" />
          <Typography variant="body2" className="text-muted-foreground">
            {t('orders.loadingOrderDetails')}
          </Typography>
        </Box>
      </Box>
    );
  }

  if (isError || !order) {
    return (
      <Box className="flex min-h-[320px] items-center justify-center">
        <Box className="w-full max-w-md rounded-xl border border-border bg-card p-6">
          <Typography variant="h6" className="text-foreground">
            {t('orders.orderNotFound')}
          </Typography>
          <Typography variant="body2" className="mb-4 mt-1 text-muted-foreground">
            {t('orders.failedToLoadOrderDetails')}
          </Typography>
          <Button variant="outlined" onClick={() => navigate('/orders')}>
            {t('orders.backToOrders')}
          </Button>
        </Box>
      </Box>
    );
  }

  const parsedOrderStatus = parseOrderStatus(order.status);
  const normalizedOrderStatus = parsedOrderStatus ?? 'pending';
  const canAssignDriver =
    parsedOrderStatus != null && !orderStatusBlocksAssignDriver(parsedOrderStatus);
  const allowedNextStatuses =
    parsedOrderStatus != null ? getAllowedOrderStatusTransitions(parsedOrderStatus) : [];
  const statusSelectOptions: OrderStatus[] =
    parsedOrderStatus != null
      ? [parsedOrderStatus, ...allowedNextStatuses.filter((s) => s !== parsedOrderStatus)]
      : [];
  const statusLabel = getOrderStatusLabel(order.status, t, order.status_label);
  const choiceLabel = deliveryChoiceLabel(order, {
    asap: t('orders.deliveryChoiceAsap'),
    scheduled: t('orders.deliveryChoiceScheduled'),
  });
  const scheduledLabel = formatScheduledDeliveryAt(order.scheduled_delivery_at);
  const totalLabel = formatMoneyLine(order.total_formatted, order.total);
  const driverPhoto = resolveMediaUrl(order.driver?.image);

  const handleChangeStatus = async (status: OrderStatus) => {
    if (!parsedOrderStatus) return;
    const previous = parsedOrderStatus;
    try {
      await changeStatusMutation.mutateAsync({
        id: order.id,
        data: { status },
        queryId: id,
      });
      toast.success(t('statusChangedSuccess'));
    } catch {
      setStatusDraft(previous);
    }
  };

  const handleApplyOrderStatus = () => {
    if (!parsedOrderStatus) return;
    if (statusDraft === parsedOrderStatus) {
      toast.info(t('orders.sameOrderStatus'));
      return;
    }
    if (!allowedNextStatuses.includes(statusDraft)) {
      setStatusDraft(parsedOrderStatus);
      return;
    }
    if (statusDraft === 'cancelled_by_admin') {
      setRejectModalOpen(true);
      return;
    }
    void handleChangeStatus(statusDraft);
  };

  const handleAssignDriver = async (data: { driver_id: number }) => {
    if (!canAssignDriver) return;
    const driverId = data.driver_id;
    if (!driverId || driverId === 0) return;

    try {
      await assignDriverMutation.mutateAsync({
        id: order.id,
        data: { driver_id: Number(driverId) },
        queryId: id,
      });
      toast.success(t('form.driverAssignedSuccess'));
      resetDriverForm({ driver_id: 0 });
    } catch {
      return;
    }
  };

  const handleChangeItemStatus = async (itemId: number, status: OrderStatus) => {
    try {
      await changeItemStatusMutation.mutateAsync({
        itemId,
        data: { status },
        orderId: order.id,
        queryId: id,
      });
      toast.success(t('form.itemStatusUpdated'));
    } catch {
      return;
    }
  };

  const address = order.user_address;
  const mapHref =
    address?.lat != null && address?.lng != null
      ? `https://www.google.com/maps?q=${address.lat},${address.lng}`
      : null;
  const addressComma = i18n.language?.startsWith('ar') ? '، ' : ', ';
  const addressPlace = address
    ? [
        displayText(address.area),
        displayText(address.street_name),
        displayText(address.building_number)
          ? `${t('orders.buildingNumber')} ${displayText(address.building_number)}`
          : '',
        displayText(address.floor_apartment)
          ? `${t('orders.floorApartment')} ${displayText(address.floor_apartment)}`
          : '',
        displayText(address.nearest_landmark),
      ]
        .filter(Boolean)
        .join(addressComma)
    : '';
  const addressLabel = address ? displayText(address.label) : '';
  const assignedBy = displayText(order.assigned_by);
  const timelineRows = [
    { label: t('orders.pendingAt'), at: order.timestamps?.pending_at },
    { label: t('orders.preparingAt'), at: order.timestamps?.preparing_at },
    { label: t('orders.outForDeliveryAt'), at: order.timestamps?.out_delivery_at },
    { label: t('orders.deliveredAt'), at: order.timestamps?.delivered_at },
    { label: t('orders.returnedByUserAt'), at: order.timestamps?.returned_by_user_at },
  ].filter((row) => Boolean(row.at));

  const copyOrderCode = () => {
    void navigator.clipboard.writeText(order.order_code).then(
      () => toast.success(t('orders.orderCodeCopied')),
      () => undefined
    );
  };

  return (
    <>
      <title>{t('form.orderDetailsDocumentTitle', { appName: CONFIG.appName })}</title>

      <RejectOrderModal
        open={rejectModalOpen}
        onClose={() => {
          setRejectModalOpen(false);
          setStatusDraft(normalizedOrderStatus);
        }}
        order={order as unknown as OrderFormValues}
        t={t}
        queryId={id}
      />

      <Box className="w-full px-4 pb-10 pt-2 sm:px-6 lg:px-8">
        <header className="border-b border-border pb-6">
          <Button
            variant="text"
            color="inherit"
            onClick={() => navigate('/orders')}
            className="-ms-2 mb-3 text-muted-foreground"
          >
            <Iconify icon="solar:arrow-left-bold" width={18} className="me-1.5 rtl:rotate-180" />
            {t('orders.backToOrders')}
          </Button>

          <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="break-words text-2xl font-semibold tracking-tight text-foreground">
                  {order.order_code}
                </h1>
                <button
                  type="button"
                  onClick={copyOrderCode}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  aria-label={t('orders.copyOrderCode')}
                >
                  <Iconify icon="solar:copy-bold" width={16} />
                </button>
                <StatusBadge status={normalizedOrderStatus} label={statusLabel} />
              </div>
              <p className="mt-1.5 text-sm text-muted-foreground">{formatDate(order.created_at)}</p>
            </div>

            <div className="sm:text-end">
              <div className="text-xs text-muted-foreground">{t('orders.total')}</div>
              <div className="text-2xl font-semibold tabular-nums tracking-tight text-foreground">
                {totalLabel}
              </div>
              <div
                className={`mt-0.5 text-sm font-medium ${
                  order.is_paid
                    ? 'text-emerald-700 dark:text-emerald-300'
                    : 'text-muted-foreground'
                }`}
              >
                {order.is_paid ? t('orders.isPaid') : t('orders.unpaid')}
              </div>
            </div>
          </div>

          <dl className="mt-5 flex flex-wrap gap-x-10 gap-y-4">
            <Field
              label={t('orders.cartType')}
              value={<span className="capitalize">{order.cart_type}</span>}
            />
            <Field label={t('orders.deliveryChoice')} value={choiceLabel} />
            <Field label={t('orders.totalQuantity')} value={order.total_quantity} />
            {assignedBy ? <Field label={t('orders.assignedBy')} value={assignedBy} /> : null}
          </dl>

          {order.rejection_reason ? (
            <p className="mt-5 border-s-2 border-rose-400 ps-3 text-sm leading-relaxed text-foreground">
              <span className="font-medium text-rose-700 dark:text-rose-300">
                {t('rejectionReason')}:{' '}
              </span>
              {order.rejection_reason}
            </p>
          ) : null}
        </header>

        <div className="mt-6 grid items-start gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="order-2 min-w-0 space-y-8 lg:order-1">
            {isTrackable && address?.lat != null && address?.lng != null ? (
              <section>
                <h2 className="text-base font-semibold text-foreground">
                  {t('orders.liveTracking')}
                </h2>
                <div className="mt-3">
                  <OrderTrackingMap
                    destinationLat={Number(address.lat)}
                    destinationLng={Number(address.lng)}
                    destinationLabel={address.label}
                    driverLocation={liveLocation}
                    driverName={order.driver?.name}
                    height="420px"
                  />
                </div>
              </section>
            ) : null}

            <section>
              <div className="mb-1 flex items-baseline justify-between gap-3">
                <h2 className="text-base font-semibold text-foreground">{t('orders.orderItems')}</h2>
                {order.items?.length ? (
                  <span className="text-sm text-muted-foreground">
                    {t('orders.itemsCountBadge', { count: order.items.length })}
                  </span>
                ) : null}
              </div>

              {!order.items?.length ? (
                <p className="py-8 text-sm text-muted-foreground">{t('orders.noOrderItems')}</p>
              ) : (
                order.items.map((item) => (
                  <OrderLineItemCard
                    key={item.id}
                    item={item}
                    t={t}
                    statusTone={statusColors}
                    getStatusLabel={(s) => getOrderStatusLabel(s, t, undefined)}
                    onItemStatusChange={handleChangeItemStatus}
                    itemStatusPending={changeItemStatusMutation.isPending}
                  />
                ))
              )}

              <div className="mt-2 max-w-sm border-t border-border pt-3">
                <h2 className="mb-1 text-sm font-semibold text-foreground">{t('orders.pricing')}</h2>
                <MoneyLine
                  label={t('orders.subtotal')}
                  value={formatMoneyLine(order.subtotal_formatted, order.subtotal)}
                />
                <MoneyLine
                  label={t('orders.deliveryPrice')}
                  value={formatMoneyLine(order.delivery_price_formatted, order.delivery_price)}
                />
                {order.total_with_delivery != null &&
                Number(order.total_with_delivery) !== Number(order.total) ? (
                  <MoneyLine
                    label={t('orders.totalWithDelivery')}
                    value={formatMoneyLine(order.total_formatted, order.total_with_delivery)}
                  />
                ) : null}
                {hasCharge(order.basket_discount) ? (
                  <MoneyLine
                    label={t('orders.basketDiscount')}
                    value={formatMoneyLine(order.basket_discount_formatted, order.basket_discount)}
                  />
                ) : null}
                {hasCharge(order.coupon_discount) ? (
                  <MoneyLine
                    label={t('orders.couponDiscount')}
                    value={String(order.coupon_discount)}
                  />
                ) : null}
                {hasCharge(order.coupon_discount_from_points) ? (
                  <MoneyLine
                    label={t('orders.couponDiscountFromPoints')}
                    value={String(order.coupon_discount_from_points)}
                  />
                ) : null}
                {hasCharge(order.free_delivery_from_points) ? (
                  <MoneyLine
                    label={t('orders.freeDeliveryFromPoints')}
                    value={String(order.free_delivery_from_points)}
                  />
                ) : null}
                <MoneyLine label={t('orders.total')} value={totalLabel} emphasize />
              </div>
            </section>
          </div>

          <aside className="order-1 divide-y divide-border lg:sticky lg:top-4 lg:order-2">
            <section className="pb-5">
              <h2 className="text-sm font-semibold text-foreground">
                {t('orders.changeOrderStatus')}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {allowedNextStatuses.length === 0
                  ? t('orders.finalStatusNoChanges')
                  : t('orders.changeOrderStatusHint')}
              </p>
              <div className="mt-3 space-y-3">
                <select
                  value={statusDraft}
                  onChange={(e) => setStatusDraft(e.target.value as OrderStatus)}
                  disabled={
                    changeStatusMutation.isPending ||
                    !parsedOrderStatus ||
                    allowedNextStatuses.length === 0
                  }
                  aria-label={t('orders.selectOrderStatus')}
                  className={fieldClassName}
                >
                  {statusSelectOptions.map((s) => (
                    <option key={s} value={s}>
                      {getOrderStatusLabel(s, t)}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  variant="contained"
                  fullWidth
                  onClick={handleApplyOrderStatus}
                  disabled={
                    changeStatusMutation.isPending ||
                    !parsedOrderStatus ||
                    statusDraft === parsedOrderStatus ||
                    allowedNextStatuses.length === 0
                  }
                >
                  {changeStatusMutation.isPending
                    ? t('orders.updatingStatus')
                    : t('orders.applyOrderStatus')}
                </Button>
              </div>
            </section>

            <section className="py-5">
              <h2 className="text-sm font-semibold text-foreground">{t('orders.assignDriver')}</h2>
              {order.driver ? (
                <div className="mt-3 flex items-center gap-3">
                  {driverPhoto ? (
                    <img
                      src={driverPhoto}
                      alt=""
                      className="h-10 w-10 rounded-full object-cover"
                    />
                  ) : (
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-sm font-semibold">
                      {(order.driver.name || '?').slice(0, 1)}
                    </span>
                  )}
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-foreground">
                      {order.driver.name}
                    </div>
                    {order.driver.phone ? (
                      <a
                        href={`tel:${order.driver.phone}`}
                        dir="ltr"
                        className="text-sm text-muted-foreground hover:underline"
                      >
                        {order.driver.phone}
                      </a>
                    ) : null}
                  </div>
                </div>
              ) : null}
              {!canAssignDriver ? (
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {t('orders.assignDriverDisabledDeliveredOrOut')}
                </p>
              ) : null}
              <FormProvider {...assignDriverForm}>
                <form
                  onSubmit={assignDriverForm.handleSubmit(handleAssignDriver)}
                  className="mt-3 space-y-3"
                >
                  <RHFInfiniteSelect
                    name="driver_id"
                    queryKey={['order', 'assign-driver', id]}
                    fetcher={driverFetcher}
                    placeholder={t('form.selectDriver')}
                    initialLabel={order.driver?.name}
                    pageSize={10}
                    disabled={!canAssignDriver}
                  />
                  <Button
                    type="submit"
                    variant="contained"
                    fullWidth
                    disabled={
                      !canAssignDriver ||
                      !selectedDriverId ||
                      selectedDriverId === 0 ||
                      assignDriverMutation.isPending
                    }
                  >
                    {t('orders.assign')}
                  </Button>
                </form>
              </FormProvider>
              {order.driver ? (
                <div className="mt-4">
                  <Fields>
                    <Field
                      label={t('orders.status')}
                      value={<span className="capitalize">{order.driver.status}</span>}
                    />
                    <Field label={t('orders.averageRating')} value={order.driver.average_rating} />
                    <Field label={t('orders.totalOrders')} value={order.driver.total_orders} />
                    <Field
                      label={t('orders.completedOrders')}
                      value={order.driver.completed_orders}
                    />
                    <Field label={t('orders.totalEarnings')} value={order.driver.total_earnings} />
                    <Field label={t('orders.ratePerOrder')} value={order.driver.rate_per_order} />
                  </Fields>
                </div>
              ) : null}
            </section>

            <section className="py-5">
              <h2 className="text-sm font-semibold text-foreground">
                {t('orders.scheduledDelivery')}
              </h2>
              <div className="mt-3">
                {order.driver ? (
                  <ScheduledDeliveryForm
                    orderId={order.id}
                    queryId={id}
                    status={order.status}
                    scheduledDeliveryAt={order.scheduled_delivery_at}
                  />
                ) : (
                  <div className="space-y-1">
                    {scheduledLabel ? (
                      <p className="text-sm font-medium tabular-nums text-foreground">
                        {scheduledLabel}
                      </p>
                    ) : null}
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      {t('orders.asapScheduleOnAssign')}
                    </p>
                  </div>
                )}
              </div>
            </section>

            <section className="py-5">
              <h2 className="text-sm font-semibold text-foreground">{t('orders.customer')}</h2>
              <p className="mt-3 text-sm font-semibold text-foreground">
                {order.user?.name || '—'}
              </p>
              {order.user?.phone ? (
                <a
                  href={`tel:${order.user.phone}`}
                  dir="ltr"
                  className="mt-1 inline-block text-sm font-medium text-foreground hover:underline"
                >
                  {order.user.phone}
                </a>
              ) : null}
              {order.user?.email ? (
                <a
                  href={`mailto:${order.user.email}`}
                  className="mt-0.5 block break-all text-sm text-foreground hover:underline"
                >
                  {order.user.email}
                </a>
              ) : null}
              {order.user?.created_at ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  {t('orders.memberSince')} {formatDate(order.user.created_at)}
                </p>
              ) : null}
              {order.user?.affiliate?.is_affiliate ? (
                <p className="mt-1 text-sm text-muted-foreground">
                  {t('orders.affiliateId')} {order.user.affiliate.affiliate_id}
                </p>
              ) : null}
            </section>

            {address ? (
              <section className="py-5">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-sm font-semibold text-foreground">
                    {t('orders.deliveryAddress')}
                  </h2>
                  {mapHref ? (
                    <a
                      href={mapHref}
                      target="_blank"
                      rel="noreferrer"
                      className="shrink-0 text-sm font-medium text-primary hover:underline"
                    >
                      {t('orders.openInMaps')}
                    </a>
                  ) : null}
                </div>
                {addressLabel ? (
                  <p className="mt-3 text-sm font-semibold text-foreground">{addressLabel}</p>
                ) : null}
                {addressPlace ? (
                  <p className="mt-1 text-sm leading-relaxed text-foreground">{addressPlace}</p>
                ) : null}
                {address.contact_phone ? (
                  <a
                    href={`tel:${address.contact_phone}`}
                    dir="ltr"
                    className="mt-1 inline-block text-sm font-medium text-foreground hover:underline"
                  >
                    {address.contact_phone}
                  </a>
                ) : null}
                {!addressLabel && !addressPlace && !address.contact_phone ? (
                  <p className="mt-3 text-sm text-muted-foreground">—</p>
                ) : null}
              </section>
            ) : null}

            {timelineRows.length > 0 ? (
              <section className="py-5">
                <h2 className="text-sm font-semibold text-foreground">
                  {t('orders.statusTimeline')}
                </h2>
                <dl className="mt-3 space-y-3">
                  {timelineRows.map((row) => (
                    <div key={row.label}>
                      <dt className="text-xs text-muted-foreground">{row.label}</dt>
                      <dd className="mt-0.5 text-sm font-medium text-foreground">
                        {formatDate(row.at)}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ) : null}

            {order.affiliate ? (
              <section className="py-5">
                <h2 className="text-sm font-semibold text-foreground">{t('orders.affiliate')}</h2>
                <div className="mt-3">
                  <Fields>
                    <Field label={t('orders.rate')} value={order.affiliate.affiliate_rate} />
                    <Field label={t('orders.source')} value={order.affiliate.affiliate_source} />
                    <Field
                      label={t('orders.commission')}
                      value={order.affiliate.affiliate_commission}
                    />
                    {order.affiliate.affiliate_commission_type ? (
                      <Field
                        label={t('orders.affiliateCommissionType')}
                        value={order.affiliate.affiliate_commission_type}
                      />
                    ) : null}
                    {order.affiliate.affiliate_fixed_commission != null &&
                    order.affiliate.affiliate_fixed_commission !== '' ? (
                      <Field
                        label={t('orders.affiliateFixedCommission')}
                        value={String(order.affiliate.affiliate_fixed_commission)}
                      />
                    ) : null}
                    {order.affiliate.affiliate_commission_amount != null ? (
                      <Field
                        label={t('orders.affiliateCommissionAmount')}
                        value={order.affiliate.affiliate_commission_amount}
                      />
                    ) : null}
                  </Fields>
                </div>
              </section>
            ) : null}
          </aside>
        </div>
      </Box>
    </>
  );
}
