import { httpsCallable } from "firebase/functions";
import { functions } from "@/lib/firebase";

export type AvailabilityResource = {
  id: string;
  label: string;
  kind: "unit" | "capacity_group";
  availableCount: number;
};

export type ListingAvailability = {
  listingId: string;
  status: "available" | "unavailable" | "requires_host_confirmation";
  availableCount: number;
  resources: AvailabilityResource[];
  confirmedAt: string | null;
  propertyTimeZone: string | null;
  localToday?: string;
  checkedAt: string;
  blockedDates?: string[];
};

export type HostInventoryResource = Omit<AvailabilityResource, "availableCount"> & {
  hostId: string;
  listingId: string;
  capacity: number;
  active: boolean;
};

export type HostInventory = {
  listingId: string;
  propertyTimeZone: string;
  availabilityMode: "confirmed_inventory" | "requires_host_confirmation";
  confirmedAt: string | null;
  resources: HostInventoryResource[];
};

export type BookingInquiryInput = {
  bookingId: string;
  listingId: string;
  checkIn: string;
  checkOut: string;
  bookingType: "RV" | "LAND" | "RV_PROVIDED";
  listingType?: string;
  guestCount?: number;
  requestedInventoryResourceId?: string;
  petCount?: number;
  additionalVehicleCount?: number;
  note: string;
};

export async function createBookingInquiry(input: BookingInquiryInput): Promise<string> {
  const callable = httpsCallable<BookingInquiryInput, { bookingId: string; duplicate: boolean }>(
    functions,
    "createBookingInquiry",
  );
  return (await callable(input)).data.bookingId;
}

export async function fetchAvailability(
  listingIds: string[],
  checkIn: string,
  checkOut: string,
): Promise<ListingAvailability[]> {
  const callable = httpsCallable<
    { listingIds: string[]; checkIn: string; checkOut: string },
    { results: ListingAvailability[] }
  >(functions, "getAvailability");
  return (await callable({ listingIds, checkIn, checkOut })).data.results;
}

export async function fetchHostInventory(listingId: string): Promise<HostInventory> {
  const callable = httpsCallable<{ listingId: string }, HostInventory>(functions, "getHostInventory");
  return (await callable({ listingId })).data;
}

export async function configureHostInventory(input: {
  listingId: string;
  propertyTimeZone: string;
  confirmAccuracy: true;
  resources: Array<{
    resourceId: string;
    label: string;
    kind: "unit" | "capacity_group";
    capacity: number;
  }>;
}): Promise<HostInventory> {
  const callable = httpsCallable<typeof input, HostInventory>(functions, "configureListingInventory");
  return (await callable(input)).data;
}

export async function saveListingDayMeta(
  listingId: string,
  dates: string[],
  patch: {
    blocked?: boolean;
    blockReason?: string;
    note?: string;
    signal?: "none" | "high" | "maintenance" | "private" | "flex";
  },
): Promise<void> {
  const callable = httpsCallable<
    { listingId: string; dates: string[]; patch: typeof patch },
    { listingId: string; dates: string[] }
  >(functions, "setListingDayMeta");
  await callable({ listingId, dates, patch });
}
