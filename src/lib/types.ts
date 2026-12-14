export type PlanStatus = "trial" | "active_pro" | "expired";
export type GarmentCategory = "tops" | "bottoms" | "one-pieces";
export type Aspect = "9:16" | "4:5" | "1:1";

export interface Profile {
  id: string;
  email: string | null;
  shop_name: string | null;
  phone: string | null;
  contact_phone: string | null;
  plan_status: PlanStatus;
  trial_starts_at: string;
  trial_expires_at: string;
  trial_granted: boolean;
  pro_expires_at: string | null;
  credits_remaining: number;
  created_at: string;
}

export type PaymentStatus = "pending" | "paid" | "rejected" | "failed";

export interface Payment {
  id: string;
  user_id: string;
  provider: "cashfree" | "upi_manual";
  order_id: string;
  amount_paise: number;
  utr: string | null;
  screenshot_path: string | null;
  status: PaymentStatus;
  reject_reason: string | null;
  reviewed_by: string | null;
  submitted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Generation {
  id: string;
  user_id: string;
  mode: "ai_tryon" | "studio";
  preset_id: string | null;
  output_path: string | null;
  thumb_path: string | null;
  sku_code: string | null;
  fabric: string | null;
  price: string | null;
  sizes: string[] | null;
  aspect: string | null;
  created_at: string;
}

export interface ModelPreset {
  id: string;
  label: string;
  category: "ethnic" | "western";
  file: string;
  /** true while the file is a stand-in silhouette (AI try-on disabled for it). */
  placeholder?: boolean;
}
