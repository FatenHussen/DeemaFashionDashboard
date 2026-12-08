import type {
  ShopData,
  ShopListResponse,
  ShopCreateUpdatePayload,
  ShopDeliveryLimitsPayload,
} from '../types/shop.types';

import { apiRoutes, axiosInstance } from '@/api';

/** Builds FormData for create and update - logo included when user selects a new file */
const buildFormDataPayload = (data: ShopCreateUpdatePayload): FormData => {
  const formData = new FormData();
  if (typeof data.vendor_id === 'number' && Number.isFinite(data.vendor_id) && data.vendor_id > 0) {
    formData.append('vendor_id', String(data.vendor_id));
  }
  appendOptionalText(formData, 'owner_name', data.owner_name);
  appendOptionalText(formData, 'owner_phone', data.owner_phone);
  appendOptionalText(formData, 'commercial_register', data.commercial_register);
  appendOptionalText(formData, 'contract_date', data.contract_date);
  appendOptionalText(formData, 'contract_number', data.contract_number);
  appendContractDuration(formData, data.contract_duration_months);
  formData.append('name[ar]', data.name.ar);
  formData.append('name[en]', data.name.en);
  formData.append('description[ar]', data.description.ar);
  formData.append('description[en]', data.description.en);
  formData.append('address[ar]', data.address.ar);
  formData.append('address[en]', data.address.en);
  formData.append(
    'lat',
    data.lat != null && !Number.isNaN(Number(data.lat)) ? String(data.lat) : ''
  );
  formData.append(
    'lng',
    data.lng != null && !Number.isNaN(Number(data.lng)) ? String(data.lng) : ''
  );
  formData.append('phone', data.phone);
  formData.append('mobile', data.mobile);
  formData.append('email', data.email);
  formData.append('is_active', data.is_active ? '1' : '0');
  formData.append('area_id', data.area_id > 0 ? String(data.area_id) : '');
  data.service_ids.forEach((s, i) => formData.append(`service_ids[${i}][id]`, String(s.id)));
  Object.entries(data.working_hours || {}).forEach(([day, schedule]) => {
    if (schedule && typeof schedule === 'object') {
      if (schedule.closed) formData.append(`working_hours[${day}][closed]`, '1');
      if (schedule.open) formData.append(`working_hours[${day}][open]`, schedule.open);
      if (schedule.close) formData.append(`working_hours[${day}][close]`, schedule.close);
    }
  });
  // Only send logo when the user picked a new file. Omit on update so the API keeps the existing image.
  if (data.logo instanceof File) {
    formData.append('logo', data.logo);
  }
  if (data.badges && data.badges.length > 0) {
    data.badges.forEach((badgeId) => {
      formData.append('badges[]', String(badgeId));
    });
  }
  formData.append('is_restaurant', data.is_restaurant ? '1' : '0');
  (data.payment_methods ?? []).forEach((m) => {
    formData.append('payment_methods[]', m);
  });
  if (data.pricing_tier) {
    formData.append('pricing_tier', data.pricing_tier);
  }
  formData.append('is_recommended', data.is_recommended ? '1' : '0');
  (data.category_ids ?? []).forEach((cid) => {
    formData.append('category_ids[]', String(cid));
  });
  appendOptionalShopNumber(formData, 'min_order_amount', data.min_order_amount);
  appendOptionalShopNumber(formData, 'delivery_min_hours', data.delivery_min_hours);
  appendOptionalShopNumber(formData, 'delivery_max_hours', data.delivery_max_hours);
  return formData;
};

/** `undefined` omits the field. An empty string is stored as null by the API. */
function appendOptionalText(
  formData: FormData,
  key: 'owner_name' | 'owner_phone' | 'commercial_register' | 'contract_date' | 'contract_number',
  value: string | null | undefined
) {
  if (value === undefined) return;
  formData.append(key, value == null ? '' : value);
}

/** `undefined` omits the field. `null` sends an empty value so the API stores null. */
function appendContractDuration(formData: FormData, value: number | null | undefined) {
  if (value === undefined) return;
  formData.append('contract_duration_months', value == null ? '' : String(value));
}

/** `undefined` omits the field. `null` sends an empty value so the API can clear it. */
function appendOptionalShopNumber(
  formData: FormData,
  key: 'min_order_amount' | 'delivery_min_hours' | 'delivery_max_hours',
  value: number | null | undefined
) {
  if (value === undefined) return;
  formData.append(key, value == null ? '' : String(value));
}

export const _ShopApi = {
  getListShop: async (params?: {
    page?: number;
    per_page?: number;
    vendor_id?: number;
    shop_status?: string;
    /** Admin / user listing: filter by shop classification */
    shop_type?: string;
    search?: string;
    category_id?: number;
    is_restaurant?: 0 | 1 | boolean;
  }): Promise<ShopListResponse> => {
    const queryParams: Record<string, string | number> = {};
    if (params?.page != null) queryParams.page = params.page;
    if (params?.per_page != null) queryParams.per_page = params.per_page;
    if (params?.vendor_id != null) queryParams.vendor_id = params.vendor_id;
    if (params?.shop_status) queryParams.shop_status = params.shop_status;
    if (params?.shop_type) queryParams.shop_type = params.shop_type;
    if (params?.search) queryParams.search = params.search;
    if (params?.category_id != null) queryParams.category_id = params.category_id;
    if (params?.is_restaurant === true || params?.is_restaurant === 1) {
      queryParams.is_restaurant = '1';
    } else if (params?.is_restaurant === false || params?.is_restaurant === 0) {
      queryParams.is_restaurant = '0';
    }
    const response = await axiosInstance.get<ShopListResponse>(apiRoutes.shop.list, {
      params: queryParams,
    });
    return response.data;
  },
  createShop: async (data: ShopCreateUpdatePayload): Promise<any> => {
    const formData = buildFormDataPayload(data);
    const response = await axiosInstance.post(apiRoutes.shop.create, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  },
  updateShop: async (id: number | string, data: ShopCreateUpdatePayload): Promise<any> => {
    const formData = buildFormDataPayload(data);
    formData.append('_method', 'PUT');
    const response = await axiosInstance.post(apiRoutes.shop.update(id), formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  },
  /** JSON body with only the three cart-limit fields. Unsent keys are left unchanged. */
  updateShopDeliveryLimits: async (
    id: number | string,
    data: ShopDeliveryLimitsPayload
  ): Promise<unknown> => {
    const response = await axiosInstance.put(apiRoutes.shop.update(id), data);
    return response.data;
  },
  deleteShop: async (id: number | string): Promise<any> => {
    const response = await axiosInstance.delete(apiRoutes.shop.delete(id));
    return response.data;
  },
  getShopById: async (id: number | string): Promise<{ status: boolean; data: ShopData }> => {
    const response = await axiosInstance.get(apiRoutes.shop.details(id));
    return response.data;
  },
};
