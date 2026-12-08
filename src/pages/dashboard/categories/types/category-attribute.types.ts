// ----------------------------------------------------------------------

export interface CategoryAttributeValue {
  id?: number;
  /** `colors.id` for a color attribute. Not the attribute-value id. */
  color_id?: number | null;
  /** Copied from `colors.hex` when the value is linked. Display only. */
  hex?: string | null;
  /** List payloads may send a display string; create/edit uses `{ ar, en }`. */
  name:
    | {
        ar: string;
        en: string;
      }
    | string;
}

export interface CategoryAttributeData {
  id: number;
  /** Category the attribute was saved on. Any level in the tree, not only the root. */
  category_id?: number;
  /** Tree root for display. Do not use this to load or cache the attribute list. */
  root_category_id?: number;
  name: string | { ar?: string; en?: string };
  category: string;
  type: string;
  /** Values saved on this row. The list for a category also includes ancestors and descendants. */
  values?: CategoryAttributeValue[];
  is_active?: boolean;
}

export interface CategoryAttributeListResponse {
  status: boolean;
  message: string;
  data: {
    items: CategoryAttributeData[];
    pagination: {
      current_page: number;
      last_page: number;
      per_page: number;
      total: number;
    };
  };
}

export interface CategoryAttributeDetailData {
  id: number;
  /** Category the attribute was saved on. Any level in the tree, not only the root. */
  category_id?: number;
  /** Tree root for display. The attribute list is loaded by `category_id`, not this field. */
  root_category_id?: number;
  name: {
    ar: string;
    en: string;
  };
  category: string;
  type: string;
  values: CategoryAttributeValue[];
  is_active?: boolean;
}

export interface CategoryAttributeDetailResponse {
  status: boolean;
  message: string;
  data: CategoryAttributeDetailData;
}

export interface CategoryAttributeCreateUpdatePayload {
  category_id: number;
  name: {
    en: string;
    ar: string;
  };
  type: string;
  values?: Array<{
    /** Required on update for existing values so the backend keeps the same row/id. */
    id?: number;
    /** `colors.id`, not the value id. Omitted when the row has no shade; that does not clear an existing link. */
    color_id?: number;
    name: {
      en: string;
      ar: string;
    };
  }>;
}

// ----------------------------------------------------------------------
// Delete impact preview

export interface CategoryAttributeDeleteWarning {
  key: string;
  count: number;
  /** Already translated server-side per the request's language. */
  message: string;
}

export interface CategoryAttributeDeleteImpactData {
  type: string;
  id: number;
  name: { ar: string; en: string } | string;
  requires_confirmation: boolean;
  counts?: Partial<{
    attribute_values: number;
    product_variants: number;
    products: number;
    active_orders: number;
  }>;
  warnings?: CategoryAttributeDeleteWarning[];
}

export interface CategoryAttributeDeleteImpactResponse {
  status: boolean;
  message: string;
  data: CategoryAttributeDeleteImpactData;
}

export interface CategoryAttributeLinkedItem {
  variant_id: number;
  /** `{}`/`[]` when the variant has no translated name — fall back to the product name. */
  variant_name: { ar?: string; en?: string } | Record<string, never> | unknown[];
  sku: string | null;
  variant_image: string | null;
  product: {
    id: number;
    product_number: string;
    name: string;
    image: string | null;
    category: { id: number; name: string };
  };
  used_values: Array<{ id: number; name: string; hex?: string | null }>;
}

export interface CategoryAttributeLinkedItemsResponse {
  status: boolean;
  message: string;
  data: {
    items: CategoryAttributeLinkedItem[];
    pagination: {
      current_page: number;
      last_page: number;
      per_page: number;
      total: number;
    };
  };
}

