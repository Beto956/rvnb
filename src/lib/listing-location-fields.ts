import { approximatePublicCoordinates } from "./location-privacy";
import type { DocumentData, DocumentReference, WriteBatch } from "firebase/firestore";

export type GeocodeResult =
  | {
      ok: true;
      address?: string;
      formattedAddress?: string;
      geocodeAddress?: string;
      lat: number;
      lng: number;
      placeId?: string;
    }
  | {
      ok: false;
      status?: string;
      error_message?: string;
      address?: string;
    };

export type ManualLocationInput = {
  manualLocationEnabled: boolean;
  manualLat: number | null;
  manualLng: number | null;
};

export type ResolvedLocation = Extract<GeocodeResult, { ok: true }>;

export function setPrivateListingDocument(
  batch: WriteBatch,
  reference: DocumentReference,
  data: DocumentData,
): void {
  batch.set(reference, data, { merge: true });
}

export function buildLocationFields(
  values: ManualLocationInput,
  geo: GeocodeResult | null,
): ResolvedLocation | null {
  if (values.manualLocationEnabled && values.manualLat !== null && values.manualLng !== null) {
    return {
      ok: true,
      lat: values.manualLat,
      lng: values.manualLng,
      geocodeAddress: "MANUAL_PIN",
      placeId: "",
    };
  }
  if (geo && geo.ok === true) {
    return {
      ok: true,
      lat: geo.lat,
      lng: geo.lng,
      placeId: geo.placeId ?? "",
      geocodeAddress: (geo.geocodeAddress ?? geo.formattedAddress ?? geo.address ?? "").toString(),
    };
  }
  return null;
}

export function buildPublicLocationFields(
  location: ResolvedLocation,
): { lat: number; lng: number; locationPrecision: "coarse" } | null {
  const coordinates = approximatePublicCoordinates(location.lat, location.lng);
  return coordinates ? { ...coordinates, locationPrecision: "coarse" } : null;
}

export function buildPrivateLocationFields(location: ResolvedLocation): {
  exactLat: number;
  exactLng: number;
  geocodeAddress: string;
  placeId: string;
} {
  return {
    exactLat: location.lat,
    exactLng: location.lng,
    geocodeAddress: location.geocodeAddress ?? location.formattedAddress ?? location.address ?? "",
    placeId: location.placeId ?? "",
  };
}

export async function resolveLocationFields(
  values: ManualLocationInput,
  city: string,
  state: string,
  geocode: (city: string, state: string) => Promise<GeocodeResult | null>,
): Promise<{ location: ResolvedLocation | null; geocode: GeocodeResult | null }> {
  if (values.manualLocationEnabled) {
    return { location: buildLocationFields(values, null), geocode: null };
  }
  if (!city || !state) return { location: null, geocode: null };
  const result = await geocode(city, state);
  return { location: buildLocationFields(values, result), geocode: result };
}

export function restoreManualLocation(
  listing: Record<string, unknown>,
  privateData: Record<string, unknown>,
): ManualLocationInput {
  const marker = typeof privateData.geocodeAddress === "string" && privateData.geocodeAddress
    ? privateData.geocodeAddress
    : typeof listing.geocodeAddress === "string" ? listing.geocodeAddress : "";
  const privateCoordinates = typeof privateData.exactLat === "number"
    && Number.isFinite(privateData.exactLat)
    && typeof privateData.exactLng === "number"
    && Number.isFinite(privateData.exactLng)
    ? { lat: privateData.exactLat, lng: privateData.exactLng }
    : null;
  const publicCoordinates = typeof listing.lat === "number" && Number.isFinite(listing.lat)
    && typeof listing.lng === "number" && Number.isFinite(listing.lng)
    ? { lat: listing.lat, lng: listing.lng }
    : null;
  const coordinates = privateCoordinates ?? publicCoordinates;
  const enabled = marker === "MANUAL_PIN" && coordinates !== null
    && coordinates.lat >= -90 && coordinates.lat <= 90
    && coordinates.lng >= -180 && coordinates.lng <= 180;
  return {
    manualLocationEnabled: enabled,
    manualLat: enabled ? coordinates.lat : null,
    manualLng: enabled ? coordinates.lng : null,
  };
}
