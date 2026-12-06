"use client";

import React, { useEffect, useRef, useState } from "react";
import type { PhotoFields } from "@/lib/listing-photos";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/lib/auth-context";
import { listingFieldEdits, listingType, readAccommodation } from "@/lib/listing-types";
import { normalizeStayAmenities } from "@/lib/stay-amenities";
import { normalizePricingDetails } from "@/lib/pricing-estimate";
import { normalizeRvCompatibility } from "@/lib/rv-compatibility";
import { updateListing, type ListingPrivateFields } from "@/lib/listing-write-client";

import HostGuard from "../../../../components/HostGuard";
import HostListingForm, {
  AmenityField,
  AmenityTouches,
  GeocodeResult,
  Hookups,
  ListingFormValues,
  PricingType,
  backLink,
  buildListingFields,
  geocodeCityState,
  restoreManualLocation,
  resolveLocationFields,
  hero,
  heroSub,
  heroTitle,
  validateListingForm,
  wrap,
} from "../../../../components/HostListingForm";

type LoadState =
  | { kind: "loading" }
  | { kind: "not-found" }
  | { kind: "not-authorized" }
  | { kind: "error"; message: string }
  | {
      kind: "ready";
      values: ListingFormValues;
      photos: PhotoFields;
      hadAutoCoords: boolean;
      /** Listing had any stored lat/lng (auto-geocoded or manual pin) when loaded. */
      hadCoords: boolean;
      /** Exact coordinates remain host-private; fall back to legacy public coordinates for migration. */
      exactLocation: Extract<GeocodeResult, { ok: true }> | null;
      /** Raw amenity strings as stored, so untouched legacy values are written back unchanged. */
      rawAmenities: RawAmenities;
      /** Stored amenity values that did not map to any checkbox (shown to the host). */
      legacyHints: Partial<Record<AmenityField, string>>;
      /** Sensitive legacy field still exists on the publicly readable listing document. */
      hasPublicLegacyAccessInstructions: boolean;
      isDemoRecord: boolean;
      writeRevision: number;
    };

type RawAmenities = { power: string; water: string; sewer: string; laundry: string };

type ListingDoc = Record<string, unknown>;

function readString(v: unknown): string {
  return typeof v === "string" ? v : "";
}

function readNumber(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** Case/whitespace-insensitive comparison for city/state "did the location change" checks. */
function sameLocationText(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * Mirrors the power filter in src/app/search/page.tsx: the stored value is upper-cased and
 * matched by substring ("30A" or "30" / "50A" or "50"), so legacy values like "30/50 amp"
 * prefill the same way search treats them.
 */
/** Trimmed, case-insensitive match against known stored values. */
function isOneOf(value: string, ...options: string[]): boolean {
  const v = value.trim().toLowerCase();
  return options.some((o) => o.toLowerCase() === v);
}

/** Stored amenity strings that don't map to any checkbox state (so the host can see them). */
function unrecognizedAmenities(raw: RawAmenities): Partial<Record<AmenityField, string>> {
  const hints: Partial<Record<AmenityField, string>> = {};
  if (
    raw.power &&
    !isOneOf(raw.power, "None") &&
    !powerIncludes(raw.power, "30") &&
    !powerIncludes(raw.power, "50")
  ) {
    hints.power = raw.power;
  }
  if (raw.water && !isOneOf(raw.water, "Yes", "None")) hints.water = raw.water;
  if (raw.sewer && !isOneOf(raw.sewer, "Yes", "Dump station", "None")) hints.sewer = raw.sewer;
  if (raw.laundry && !isOneOf(raw.laundry, "Washer/Dryer", "Wash & Fold", "Both", "None")) {
    hints.laundry = raw.laundry;
  }
  return hints;
}

function powerIncludes(power: string, amps: "30" | "50"): boolean {
  const p = (power || "").toUpperCase();
  return p.includes(`${amps}A`) || p.includes(amps);
}

function safeHookups(v: unknown): Hookups {
  return v === "Full" || v === "Partial" || v === "None" ? v : "None";
}

function safePricingType(v: unknown): PricingType {
  return v === "Night" || v === "Weekly" || v === "Monthly" ? v : "Night";
}

/** Reverse of buildListingFields: maps a stored listing doc back into form values. */
function listingToFormValues(data: ListingDoc, privateData: ListingDoc = {}): ListingFormValues {
  const legacyAmenities =
    data.amenities && typeof data.amenities === "object"
      ? (data.amenities as Record<string, unknown>)
      : {};

  const power = readString(data.power);
  const water = readString(data.water);
  const sewer = readString(data.sewer);
  const laundry = readString(data.laundry);

  const manualLocation = restoreManualLocation(data, privateData);

  return {
    listingType: listingType(data.listingType) ?? "",
    accommodation: readAccommodation(data.accommodation),
    stayAmenities: normalizeStayAmenities(data),
    title: readString(data.title),
    city: readString(data.city),
    stateCode: readString(data.state).trim().toUpperCase(),
    price: readNumber(data.price) ?? readNumber(data.pricePerNight) ?? 0,
    pricingType: safePricingType(data.pricingType),
    pricing: normalizePricingDetails(data.pricing),
    rvCompatibility: normalizeRvCompatibility(data.rvCompatibility),
    privateAccessInstructions: readString(privateData.accessInstructions),
    maxLengthFt: readNumber(data.maxLengthFt) ?? 0,
    hookups: safeHookups(data.hookups),
    description: readString(data.description),
    nearbyAttractions: readString(data.nearbyAttractions),

    power30: power ? powerIncludes(power, "30") : legacyAmenities.power30 === true,
    power50: power ? powerIncludes(power, "50") : legacyAmenities.power50 === true,
    water: water ? isOneOf(water, "Yes") : legacyAmenities.water === true,
    sewer: sewer ? isOneOf(sewer, "Yes") : legacyAmenities.sewer === true,
    dump: sewer ? isOneOf(sewer, "Dump station") : legacyAmenities.dump === true,
    laundry: laundry
      ? isOneOf(laundry, "Washer/Dryer", "Both")
      : legacyAmenities.laundry === true,
    washFold: laundry
      ? isOneOf(laundry, "Wash & Fold", "Both")
      : legacyAmenities.washFold === true,

    wifi: data.wifi === true,
    petsAllowed: data.petsAllowed === true,
    firePit: data.firePit === true,
    picnicTable: data.picnicTable === true,
    pullThrough: data.pullThrough === true,
    trashPickup: data.trashPickup === true,
    securityCameras: data.securityCameras === true,
    gym: data.gym === true,
    bathrooms: data.bathrooms === true,
    showers: data.showers === true,

    manualLocationEnabled: manualLocation.manualLocationEnabled,
    manualLat: manualLocation.manualLat,
    manualLng: manualLocation.manualLng,
  };
}

export default function EditListingPage() {
  return (
    <HostGuard>
      <EditListingContent />
    </HostGuard>
  );
}

function EditListingContent() {
  const router = useRouter();
  const params = useParams<{ id?: string | string[] }>();
  const rawId = params?.id;
  const listingId = (Array.isArray(rawId) ? rawId[0] : rawId ?? "").trim();

  const { user, loading: authLoading } = useAuth();
  const userUid = user?.uid ?? "";

  const [loadState, setLoadState] = useState<LoadState>({ kind: "loading" });
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string>("");
  const canRedirect = useRef(true);
  const pendingWrite = useRef<{ signature: string; operationId: string } | null>(null);

  // When the signed-in user (or listing id) changes, drop the previous user's listing data
  // immediately and show the loading state until the effect below re-fetches the listing and
  // re-checks ownership for the new user. Resetting during render (not in an effect) means the
  // old form is never painted for a different user.
  const loadKey = `${userUid}:${listingId}`;
  const [loadedKey, setLoadedKey] = useState(loadKey);
  if (loadedKey !== loadKey) {
    setLoadedKey(loadKey);
    setLoadState({ kind: "loading" });
    setStatus("");
    pendingWrite.current = null;
  }

  useEffect(() => {
    if (authLoading || !userUid) return;
    let cancelled = false;

    (async () => {
      if (!listingId) {
        if (!cancelled) setLoadState({ kind: "not-found" });
        return;
      }
      try {
        const snap = await getDoc(doc(db, "listings", listingId));
        if (cancelled) return;
        if (!snap.exists()) {
          setLoadState({ kind: "not-found" });
          return;
        }
        const data = snap.data() as ListingDoc;
        const ownerId = readString(data.hostId).trim();
        if (!ownerId || ownerId !== userUid) {
          setLoadState({ kind: "not-authorized" });
          return;
        }
        const privateSnap = await getDoc(doc(db, "listingPrivate", listingId));
        if (cancelled) return;
        const privateData = privateSnap.exists() ? privateSnap.data() as ListingDoc : {};
        const values = listingToFormValues(data, privateData);
        const privateLat = readNumber(privateData.exactLat);
        const privateLng = readNumber(privateData.exactLng);
        const hasPrivateCoordinates = privateLat !== null && privateLng !== null;
        const hasUnmarkedLegacyCoordinates = data.locationPrecision !== "coarse";
        const exactLat = hasPrivateCoordinates ? privateLat
          : hasUnmarkedLegacyCoordinates ? readNumber(data.lat) : null;
        const exactLng = hasPrivateCoordinates ? privateLng
          : hasUnmarkedLegacyCoordinates ? readNumber(data.lng) : null;
        const exactLocation: Extract<GeocodeResult, { ok: true }> | null =
          exactLat !== null && exactLng !== null
            ? {
                ok: true,
                lat: exactLat,
                lng: exactLng,
                geocodeAddress: readString(privateData.geocodeAddress) || readString(data.geocodeAddress),
                formattedAddress: readString(privateData.geocodeAddress) || readString(data.geocodeAddress),
                placeId: readString(privateData.placeId) || readString(data.placeId),
              }
            : null;
        const hadCoords = exactLocation !== null;
        const geocodeAddress = readString(privateData.geocodeAddress) || readString(data.geocodeAddress);
        // An empty-string geocodeAddress marks coordinates kept after a failed geocode for a
        // changed location (see handleSave); treat them as needing a fresh geocode next save.
        const hadAutoCoords =
          !values.manualLocationEnabled && hadCoords && geocodeAddress !== "";
        const rawAmenities: RawAmenities = {
          power: readString(data.power),
          water: readString(data.water),
          sewer: readString(data.sewer),
          laundry: readString(data.laundry),
        };
        const rawCompatibility = data.rvCompatibility && typeof data.rvCompatibility === "object"
          ? data.rvCompatibility as Record<string, unknown> : {};
        const hasPublicLegacyAccessInstructions =
          typeof rawCompatibility.accessInstructions === "string"
          && rawCompatibility.accessInstructions.trim().length > 0;
        const storedRevision = privateData.writeRevision;
        setLoadState({
          kind: "ready",
          photos: data,
          values,
          hadAutoCoords,
          hadCoords,
          exactLocation,
          rawAmenities,
          legacyHints: unrecognizedAmenities(rawAmenities),
          hasPublicLegacyAccessInstructions,
          isDemoRecord: privateData.isDemoRecord === true,
          writeRevision: typeof storedRevision === "number"
            && Number.isSafeInteger(storedRevision) && storedRevision >= 0 ? storedRevision : 0,
        });
        if (hasPublicLegacyAccessInstructions) {
          setStatus("⚠️ This listing contains legacy arrival instructions in a publicly readable field. Saving is blocked until an owner-authorized audit and migration are completed.");
        }
      } catch (e) {
        console.error(e);
        if (!cancelled) {
          setLoadState({ kind: "error", message: "Could not load this listing. Please try again." });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authLoading, userUid, listingId]);

  async function handleSave(values: ListingFormValues, touched: AmenityTouches) {
    if (loadState.kind !== "ready") return;

    setStatus("");
    if (loadState.hasPublicLegacyAccessInstructions) {
      setStatus("⚠️ This listing contains legacy arrival instructions in a publicly readable field. Saving is blocked until an owner-authorized audit and migration are completed.");
      return;
    }
    const err = validateListingForm(values);
    if (err) {
      setStatus(`⚠️ ${err}`);
      return;
    }

    if (!userUid) {
      setStatus("⚠️ You must be logged in to edit a listing.");
      return;
    }

    const initial = loadState.values;
    const c = values.city.trim();
    const s = values.stateCode.trim().toUpperCase();

    // Keep existing auto-geocoded coordinates when the location inputs did not change.
    const locationUnchanged =
      !values.manualLocationEnabled &&
      loadState.hadAutoCoords &&
      sameLocationText(c, initial.city) &&
      sameLocationText(s, initial.stateCode);

    let geocodeWarning = "";
    canRedirect.current = true;

    setSaving(true);
    try {
      // Owner field (hostId) and createdAt are intentionally never written here.
      // Nested field patches preserve unrecognized stored keys, not just unrelated root data.
      const initialPublicFields = buildListingFields(initial);
      const nextPublicFields = buildListingFields(values);
      const updates = listingFieldEdits(initialPublicFields, nextPublicFields);
      const typeSpecificFields = [
        "maxLengthFt", "hookups", "rvCompatibility", "power", "water", "sewer", "laundry",
        "pullThrough", "trashPickup", "securityCameras", "gym", "accommodation", "stayAmenities",
      ];
      for (const field of typeSpecificFields) {
        if (Object.prototype.hasOwnProperty.call(initialPublicFields, field)
          && !Object.prototype.hasOwnProperty.call(nextPublicFields, field)) {
          updates[field] = null;
        }
      }

      // If the host never interacted with a stored amenity field, write its original string
      // back instead of the re-derived value, so legacy values (e.g. "30/50 amp") are never
      // silently downgraded to "None". Any real interaction (including clearing every box)
      // saves the new value.
      const raw = loadState.rawAmenities;
      (["power", "water", "sewer", "laundry"] as const).forEach((field) => {
        if (!(field in updates) || !raw[field] || touched[field]) return;
        // Untouched water/sewer/laundry values that recognizably map to a checkbox state
        // (e.g. "yes", " both ") keep the canonical value from buildListingFields ("Yes",
        // "Both", ...), which is the exact form search/page.tsx filters on. Power always keeps
        // its stored text (search matches it by substring), as do unrecognized values.
        const recognized = field !== "power" && !loadState.legacyHints[field];
        if (!recognized) updates[field] = raw[field];
      });

      let exactLocation = loadState.exactLocation;
      if (!locationUnchanged) {
        const { location: resolvedLocation, geocode: geo } = await resolveLocationFields(
          values,
          c,
          s,
          geocodeCityState,
        );
        if (resolvedLocation) {
          exactLocation = resolvedLocation;
        } else if (geo && geo.ok === false && geo.status === "ZERO_RESULTS") {
          // The geocoder genuinely found no match for the new location: clear the old pin
          // (same outcome as create when no location can be resolved).
          exactLocation = null;
        } else if (loadState.hadCoords) {
          // Network error, non-OK response, or any other geocoder status: keep the existing
          // exact pin instead of wiping it, and warn the host. Clear its address marker so a
          // previous MANUAL_PIN is not restored after the host turns manual mode off.
          exactLocation = exactLocation ? { ...exactLocation, geocodeAddress: "", formattedAddress: "" } : null;
          geocodeWarning = `⚠️ Changes saved, but we couldn't look up the map location for ${c}, ${s} right now. The previous map location was kept for now — try saving again later, or set a manual pin.`;
        } else {
          // Same failure, but the listing never had coordinates: nothing to keep.
          exactLocation = null;
          geocodeWarning = `⚠️ Changes saved, but we couldn't look up the map location for ${c}, ${s} right now, so this listing has no map location yet — try saving again later, or set a manual pin.`;
        }
      }

      const publicPatch = Object.fromEntries(Object.entries(updates).filter(([key]) =>
        !["hostId", "createdAt", "publicPrivacyVersion", "lat", "lng", "locationPrecision",
          "geocodeAddress", "formattedAddress", "placeId"].includes(key)));
      const privateFields: ListingPrivateFields = {
        accessInstructions: values.privateAccessInstructions.trim(),
        exactLocation: exactLocation ? {
          lat: exactLocation.lat,
          lng: exactLocation.lng,
          geocodeAddress: exactLocation.geocodeAddress ?? exactLocation.formattedAddress ?? "",
          placeId: exactLocation.placeId ?? "",
        } : null,
      };
      const requestBase = {
        schemaVersion: 1 as const,
        listingId,
        expectedRevision: loadState.writeRevision,
        publicPatch,
        privateFields,
      };
      const signature = JSON.stringify(requestBase);
      if (pendingWrite.current?.signature !== signature) {
        pendingWrite.current = { signature, operationId: crypto.randomUUID() };
      }
      const result = await updateListing({
        ...requestBase,
        operationId: pendingWrite.current.operationId,
      });
      pendingWrite.current = null;
      setLoadState((current) => current.kind === "ready"
        ? { ...current, writeRevision: result.writeRevision }
        : current);

      if (geocodeWarning) {
        // Stay on the page so the warning is visible.
        setStatus(geocodeWarning);
        canRedirect.current = false;
      }

      return listingId;
    } catch (e) {
      console.error(e);
      setStatus(`❌ Could not save listing changes: ${e instanceof Error ? e.message : "The request was rejected."}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <main style={wrap}>
      <div style={hero}>
        <div>
          <Link href="/host" style={backLink}>
            ← Back to dashboard
          </Link>
          <h1 style={heroTitle}>Edit listing</h1>
          <p style={heroSub}>
            Update your spot&apos;s details. Changes appear on your listing page as soon as you
            save.
          </p>
        </div>
      </div>

      {loadState.kind === "ready" ? (
        <HostListingForm
          key={loadKey}
          initialValues={loadState.values}
          saving={saving}
          status={status}
          submitLabel="Save Changes"
          savingLabel="Saving..."
          onSubmit={handleSave}
          legacyAmenityHints={loadState.legacyHints}
          photoOwnerId={userUid}
          photoListingId={listingId}
          initialPhotos={loadState.photos}
          onComplete={() => { if (canRedirect.current) router.push("/host"); }}
        />
      ) : (
        <section style={stateCard}>
          {loadState.kind === "loading" && <div style={stateTitle}>Loading listing...</div>}
          {loadState.kind === "not-found" && (
            <>
              <div style={stateTitle}>Listing not found</div>
              <p style={stateText}>This listing doesn&apos;t exist or may have been removed.</p>
            </>
          )}
          {loadState.kind === "not-authorized" && (
            <>
              <div style={stateTitle}>Not authorized</div>
              <p style={stateText}>You can only edit listings that you host.</p>
            </>
          )}
          {loadState.kind === "error" && (
            <>
              <div style={stateTitle}>Something went wrong</div>
              <p style={stateText}>{loadState.message}</p>
            </>
          )}
          {loadState.kind !== "loading" && (
            <Link href="/host" style={backLink}>
              ← Back to dashboard
            </Link>
          )}
        </section>
      )}
    </main>
  );
}

const stateCard: React.CSSProperties = {
  padding: 20,
  borderRadius: 18,
  border: "1px solid rgba(255,255,255,0.12)",
  background: "rgba(255,255,255,0.05)",
  maxWidth: 760,
  margin: "0 auto",
};

const stateTitle: React.CSSProperties = { fontSize: 20, fontWeight: 900 };
const stateText: React.CSSProperties = { marginTop: 8, opacity: 0.8, lineHeight: 1.5 };
