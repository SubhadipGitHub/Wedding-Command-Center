// How a vendor category is named and drawn.
//
// Shared because the same seven categories are labelled in the vendors table,
// the vendor form, and the Overview's payments breakdown — which now lives in
// its own component, so the map had to leave app/page.tsx to reach it.

import type { ComponentType } from "react";
import { Building2, Camera, Hotel as HotelIcon, Landmark, Palette, Receipt, Truck, Utensils } from "lucide-react";

export const VENDOR_CATEGORY_LABELS: Record<string, string> = {
  accommodation: "Accommodation",
  food: "Catering",
  venue: "Wedding hall / venue",
  photography: "Photography",
  decor: "Decor",
  transport: "Transport",
  other: "Other",
  // Not a vendor category: the Overview's row for expenses not tied to a
  // vendor (migration 20261014).
  misc: "Miscellaneous expenses",
};

// One icon per vendor category, so a row reads at a glance without parsing
// the label.
export const VENDOR_CATEGORY_ICONS: Record<string, ComponentType<{ size?: number; color?: string }>> = {
  accommodation: HotelIcon,
  food: Utensils,
  venue: Landmark,
  photography: Camera,
  decor: Palette,
  transport: Truck,
  other: Building2,
  misc: Receipt,
};
