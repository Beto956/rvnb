// src/lib/listings/normalize.ts

export type Hookups = "Full" | "Partial" | "None";
export type PricingType = "Night" | "Weekly" | "Monthly";

export type UiListing = {
  id: string;
  title: string;
  city: string;
  state: string;
  price: number;
  pricingType: PricingType;
  maxLengthFt: number;
  hookups: Hookups;

  amenityTags?: string[];
  environmentTags?: string[];

  amenities?: {
    power30?: boolean;
    power50?: boolean;
    water?: boolean;
    sewer?: boolean;
    dump?: boolean;
    laundry?: boolean;
    washFold?: boolean;
  };
};

function safeHookups(v: unknown): Hookups {
  return v === "Full" || v === "Partial" || v === "None" ? v : "None";
}

function safePricingType(v: unknown): PricingType {
  return v === "Night" || v === "Weekly" || v === "Monthly" ? v : "Night";
}

export function normalizeListing(
  id: string,
  data: Record<string, unknown> | null | undefined
): UiListing {
  const d: Record<string, unknown> = data ?? {};

  const title = String(d.title ?? d.name ?? "Untitled");
  const city = String(d.city ?? "");
  const state = String(d.state ?? "");

  const price =
    typeof d.price === "number"
      ? d.price
      : typeof d.pricePerNight === "number"
      ? d.pricePerNight
      : 0;

  const pricingType = safePricingType(d.pricingType ?? "Night");

  const maxLengthFt =
    typeof d.maxLengthFt === "number"
      ? d.maxLengthFt
      : 0;

  const hookups = safeHookups(d.hookups);

  return {
    id,
    title,
    city,
    state,
    price,
    pricingType,
    maxLengthFt,
    hookups,
    amenityTags: Array.isArray(d.amenityTags) ? (d.amenityTags as string[]) : undefined,
    environmentTags: Array.isArray(d.environmentTags) ? (d.environmentTags as string[]) : undefined,
    amenities:
      d.amenities && typeof d.amenities === "object"
        ? (d.amenities as UiListing["amenities"])
        : undefined,
  };
}
