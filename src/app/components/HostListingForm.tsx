"use client";

/**
 * Shared host listing form used by both /host/listings/new (create) and
 * /host/listings/[id]/edit (edit). The form UI, validation and the
 * Firestore field mapping live here so both pages write identical
 * field names/types/normalization.
 */

import React, { useMemo, useRef, useState } from "react";
import ListingPhotoEditor, { type PhotoSave } from "./ListingPhotoEditor";
import type { PhotoFields } from "@/lib/listing-photos";

import HostLocationPicker from "./HostLocationPicker";
import AccommodationFields from "./AccommodationFields";
import stayStyles from "./stayFields.module.css";
import { auth } from "@/lib/firebase";
import { EMPTY_ACCOMMODATION, LISTING_TYPES, isAccommodation, listingType, validateAccommodation, type Accommodation, type ListingType } from "@/lib/listing-types";
import { amenityProjections, type StayAmenities } from "@/lib/stay-amenities";
import { isValidMoneyAmount, validatePricingDetails, type PricingDetails } from "@/lib/pricing-estimate";
import { EMPTY_RV_COMPATIBILITY, RV_TYPES, validateRvCompatibility, type RvCompatibility } from "@/lib/rv-compatibility";
import { approximatePublicCoordinates } from "@/lib/location-privacy";

export type Hookups = "Full" | "Partial" | "None";
export type PricingType = "Night" | "Weekly" | "Monthly";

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

export async function geocodeCityState(
  city: string,
  state: string
): Promise<GeocodeResult | null> {
  try {
    // /api/geocode requires a signed-in Firebase user; the server verifies
    // this token before spending Google Geocoding quota.
    const idToken = await auth.currentUser?.getIdToken();
    if (!idToken) return null;

    const res = await fetch("/api/geocode", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ city, state }),
    });

    const data = await res.json();
    if (!data) return null;

    if (data.ok === true && typeof data.lat === "number" && typeof data.lng === "number") {
      return {
        ok: true,
        address: data.address,
        formattedAddress: data.formattedAddress,
        geocodeAddress: data.geocodeAddress,
        lat: data.lat,
        lng: data.lng,
        placeId: data.placeId,
      };
    }

    if (data.ok === false) {
      return {
        ok: false,
        status: data.status,
        error_message: data.error_message,
        address: data.address,
      };
    }

    return null;
  } catch {
    return null;
  }
}

export type ListingFormValues = {
  listingType?: ListingType | "";
  accommodation?: Accommodation;
  stayAmenities?: StayAmenities;
  title: string;
  city: string;
  stateCode: string;
  price: number;
  pricingType: PricingType;
  pricing: PricingDetails;
  rvCompatibility: RvCompatibility;
  privateAccessInstructions: string;
  maxLengthFt: number;
  hookups: Hookups;
  description: string;
  nearbyAttractions: string;
  power30: boolean;
  power50: boolean;
  water: boolean;
  sewer: boolean;
  dump: boolean;
  laundry: boolean;
  washFold: boolean;
  wifi: boolean;
  petsAllowed: boolean;
  firePit: boolean;
  picnicTable: boolean;
  pullThrough: boolean;
  trashPickup: boolean;
  securityCameras: boolean;
  gym: boolean;
  bathrooms: boolean;
  showers: boolean;
  manualLocationEnabled: boolean;
  manualLat: number | null;
  manualLng: number | null;
};

/** Defaults used by the create page (unchanged from the original create form). */
export const DEFAULT_LISTING_FORM_VALUES: ListingFormValues = {
  listingType: "rv_space",
  title: "",
  city: "",
  stateCode: "",
  price: 35,
  pricingType: "Night",
  pricing: {
    electricityMode: "unconfirmed",
    includedElectricityKwh: 0,
    electricityRatePerKwh: 0,
    refundableDeposit: 0,
    cleaningFee: 0,
    mandatoryFee: 0,
    mandatoryFeeLabel: "",
    petFee: 0,
    additionalVehicleFee: 0,
  },
  rvCompatibility: { ...EMPTY_RV_COMPATIBILITY },
  privateAccessInstructions: "",
  maxLengthFt: 35,
  hookups: "Full",
  description: "",
  nearbyAttractions: "",
  power30: false,
  power50: true,
  water: false,
  sewer: false,
  dump: false,
  laundry: false,
  washFold: false,
  wifi: false,
  petsAllowed: false,
  firePit: false,
  picnicTable: false,
  pullThrough: false,
  trashPickup: false,
  securityCameras: false,
  gym: false,
  bathrooms: false,
  showers: false,
  manualLocationEnabled: false,
  manualLat: null,
  manualLng: null,
};

export function toPowerValue(power30: boolean, power50: boolean): string {
  if (power30 && power50) return "30A/50A";
  if (power30) return "30A";
  if (power50) return "50A";
  return "None";
}

export function toWaterValue(water: boolean): string {
  return water ? "Yes" : "None";
}

export function toSewerValue(sewer: boolean, dump: boolean): string {
  if (sewer) return "Yes";
  if (dump) return "Dump station";
  return "None";
}

export function toLaundryValue(laundry: boolean, washFold: boolean): string {
  if (laundry && washFold) return "Both";
  if (laundry) return "Washer/Dryer";
  if (washFold) return "Wash & Fold";
  return "None";
}

/** Case/whitespace-insensitive comparison used to detect a city/state change. */
function sameLocationText(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

export function validateListingForm(values: ListingFormValues): string | null {
  const t = values.title.trim();
  const c = values.city.trim();
  const s = values.stateCode.trim().toUpperCase();

  if (!t || t.length > 200) return "Please enter a listing title, up to 200 characters.";
  if (!c || c.length > 120) return "Please enter a city, up to 120 characters.";
  if (s.length !== 2) return "State must be 2 letters (example: TX).";
  if (!isValidMoneyAmount(values.price)) return "Price must be from 0 to 1,000,000 and use whole cents.";
  if (!["Night", "Weekly", "Monthly"].includes(values.pricingType)) return "Choose a billing period.";
  const pricingError = validatePricingDetails(values.pricing);
  if (pricingError) return pricingError;
  const compatibilityError = validateRvCompatibility(values.rvCompatibility);
  if (compatibilityError) return compatibilityError;
  if (values.description.trim().length > 800) return "Description must be up to 800 characters.";
  if (values.privateAccessInstructions.length > 2000) return "Private arrival instructions must be up to 2,000 characters.";
  if (values.listingType && !listingType(values.listingType)) return "Select a supported listing type.";
  if (isAccommodation(values.listingType)) {
    if (!values.description.trim()) return "Describe the accommodation.";
    const error = validateAccommodation(values.accommodation ?? EMPTY_ACCOMMODATION, values.listingType);
    if (error) return error;
  }
  if (!isAccommodation(values.listingType) && (!Number.isFinite(values.maxLengthFt) || values.maxLengthFt < 0)) {
    return "Max length must be 0 or more.";
  }

  if (values.manualLocationEnabled) {
    if (values.manualLat === null || values.manualLng === null) {
      return "Manual location is enabled — please drop a pin on the map (or turn manual location off).";
    }
    if (approximatePublicCoordinates(values.manualLat, values.manualLng) === null) {
      return "The selected map pin must be within valid latitude and longitude ranges.";
    }
  }

  return null;
}

/**
 * Listing content fields written by both create and edit.
 * Never includes the owner field (hostId), createdAt, or location fields.
 */
export function buildListingFields(values: ListingFormValues): Record<string, unknown> {
  const common = {
    title: values.title.trim(),
    city: values.city.trim(),
    state: values.stateCode.trim().toUpperCase(),
    publicPrivacyVersion: 1,

    price: Number(values.price) || 0,
    pricingType: values.pricingType,
    pricing: values.pricing,
    description: values.description.trim(),
    nearbyAttractions: values.nearbyAttractions.trim(),
    ...(values.listingType ? { listingType: values.listingType } : {}),
  };
  if (isAccommodation(values.listingType)) return {
    ...common, accommodation: values.accommodation, stayAmenities: values.stayAmenities ?? {},
    ...amenityProjections(values.stayAmenities ?? {}),
  };
  return {
    ...common,

    maxLengthFt: Number(values.maxLengthFt) || 0,
    hookups: values.hookups,
    rvCompatibility: { ...values.rvCompatibility, accessInstructions: "" },

    power: toPowerValue(values.power30, values.power50),
    water: toWaterValue(values.water),
    sewer: toSewerValue(values.sewer, values.dump),
    laundry: toLaundryValue(values.laundry, values.washFold),

    wifi: values.wifi,
    petsAllowed: values.petsAllowed,
    firePit: values.firePit,
    picnicTable: values.picnicTable,
    pullThrough: values.pullThrough,
    trashPickup: values.trashPickup,
    securityCameras: values.securityCameras,
    gym: values.gym,
    bathrooms: values.bathrooms,
    showers: values.showers,
  };
}

/**
 * Location fields written when a location is known (manual pin wins over geocode).
 * Returns null when neither a manual pin nor a successful geocode is available.
 */
export function buildLocationFields(
  values: ListingFormValues,
  geo: GeocodeResult | null
): Extract<GeocodeResult, { ok: true }> | null {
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
      geocodeAddress: (geo.formattedAddress ?? geo.address ?? "").toString(),
    };
  }
  return null;
}

export function buildPublicLocationFields(
  location: Extract<GeocodeResult, { ok: true }>
): { lat: number; lng: number; locationPrecision: "coarse" } | null {
  const coordinates = approximatePublicCoordinates(location.lat, location.lng);
  return coordinates ? { ...coordinates, locationPrecision: "coarse" } : null;
}

/** Amenity fields stored as a single string on the listing doc. */
export type AmenityField = "power" | "water" | "sewer" | "laundry";

/** Which stored amenity fields the host actually interacted with in this form session. */
export type AmenityTouches = Record<AmenityField, boolean>;

type HostListingFormProps = {
  initialValues: ListingFormValues;
  saving: boolean;
  status: string;
  submitLabel: string;
  savingLabel: string;
  onSubmit: (values: ListingFormValues, touched: AmenityTouches) => Promise<string | undefined>;
  photoOwnerId: string;
  photoListingId?: string;
  initialPhotos?: PhotoFields;
  onComplete: () => void;
  /** Stored amenity values that did not map to any checkbox (edit flow only), shown as hints. */
  legacyAmenityHints?: Partial<Record<AmenityField, string>>;
};

const AMENITY_LABELS: Record<AmenityField, string> = {
  power: "Power",
  water: "Water",
  sewer: "Sewer",
  laundry: "Laundry",
};

export default function HostListingForm({
  initialValues,
  saving,
  status,
  submitLabel,
  savingLabel,
  onSubmit,
  legacyAmenityHints,
  photoOwnerId,
  photoListingId,
  initialPhotos = {},
  onComplete,
}: HostListingFormProps) {
  const photoSave = useRef<PhotoSave | null>(null);
  const locked = useRef(false);
  const [photoSaving, setPhotoSaving] = useState(false);
  const [photoPreparing, setPhotoPreparing] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [needsRetry, setNeedsRetry] = useState(false);
  const busy = saving || photoSaving;
  const [title, setTitle] = useState(initialValues.title);
  const [offeringType, setOfferingType] = useState(initialValues.listingType ?? "");
  const [accommodation, setAccommodation] = useState(initialValues.accommodation ?? EMPTY_ACCOMMODATION);
  const [stayAmenities, setStayAmenities] = useState(initialValues.stayAmenities ?? {});
  const accommodationMode = isAccommodation(offeringType);
  const [city, setCity] = useState(initialValues.city);
  const [stateCode, setStateCode] = useState(initialValues.stateCode);

  const [price, setPrice] = useState<number>(initialValues.price);
  const [pricingType, setPricingType] = useState<PricingType>(initialValues.pricingType);
  const [pricing, setPricing] = useState<PricingDetails>(initialValues.pricing);
  const [rvCompatibility, setRvCompatibility] = useState<RvCompatibility>(initialValues.rvCompatibility);
  const [isPriceFocused, setIsPriceFocused] = useState(false);

  const [maxLengthFt, setMaxLengthFt] = useState<number>(initialValues.maxLengthFt);
  const [hookups, setHookups] = useState<Hookups>(initialValues.hookups);

  const [description, setDescription] = useState(initialValues.description);
  const [nearbyAttractions, setNearbyAttractions] = useState(initialValues.nearbyAttractions);
  const [privateAccessInstructions, setPrivateAccessInstructions] = useState(initialValues.privateAccessInstructions);

  const [power30, setPower30] = useState(initialValues.power30);
  const [power50, setPower50] = useState(initialValues.power50);
  const [water, setWater] = useState(initialValues.water);
  const [sewer, setSewer] = useState(initialValues.sewer);
  const [dump, setDump] = useState(initialValues.dump);

  const [laundry, setLaundry] = useState(initialValues.laundry);
  const [washFold, setWashFold] = useState(initialValues.washFold);

  const [touched, setTouched] = useState<AmenityTouches>({
    power: false,
    water: false,
    sewer: false,
    laundry: false,
  });
  function touch(field: AmenityField, set: (v: boolean) => void) {
    return (v: boolean) => {
      setTouched((t) => (t[field] ? t : { ...t, [field]: true }));
      set(v);
    };
  }

  const [wifi, setWifi] = useState(initialValues.wifi);
  const [petsAllowed, setPetsAllowed] = useState(initialValues.petsAllowed);
  const [firePit, setFirePit] = useState(initialValues.firePit);
  const [picnicTable, setPicnicTable] = useState(initialValues.picnicTable);
  const [pullThrough, setPullThrough] = useState(initialValues.pullThrough);
  const [trashPickup, setTrashPickup] = useState(initialValues.trashPickup);
  const [securityCameras, setSecurityCameras] = useState(initialValues.securityCameras);

  const [gym, setGym] = useState(initialValues.gym);
  const [bathrooms, setBathrooms] = useState(initialValues.bathrooms);
  const [showers, setShowers] = useState(initialValues.showers);

  const [manualLocationEnabled, setManualLocationEnabled] = useState(
    initialValues.manualLocationEnabled
  );
  const [manualLat, setManualLat] = useState<number | null>(initialValues.manualLat);
  const [manualLng, setManualLng] = useState<number | null>(initialValues.manualLng);

  // A pin loaded with the listing (edit flow) belongs to the original city/state. If the host
  // changes city/state and has not placed a new pin since, that old pin must not override the
  // new location: it is hidden and the form submits without it, so the save geocodes the new
  // location. New listings never start with a pin, so the create flow is unaffected.
  const [initialPinUntouched, setInitialPinUntouched] = useState(true);
  const hadInitialPin =
    initialValues.manualLocationEnabled &&
    initialValues.manualLat !== null &&
    initialValues.manualLng !== null;
  const initialPinStale =
    hadInitialPin &&
    initialPinUntouched &&
    manualLocationEnabled &&
    (!sameLocationText(city, initialValues.city) ||
      !sameLocationText(stateCode, initialValues.stateCode));

  const showDollar = isPriceFocused || price > 0;

  const values = useMemo<ListingFormValues>(
    () => ({
      listingType: offeringType, accommodation, stayAmenities,
      title,
      city,
      stateCode,
      price,
      pricingType,
      pricing,
      rvCompatibility,
      maxLengthFt,
      hookups,
      description,
      nearbyAttractions,
      privateAccessInstructions,
      power30,
      power50,
      water,
      sewer,
      dump,
      laundry,
      washFold,
      wifi,
      petsAllowed,
      firePit,
      picnicTable,
      pullThrough,
      trashPickup,
      securityCameras,
      gym,
      bathrooms,
      showers,
      manualLocationEnabled: initialPinStale ? false : manualLocationEnabled,
      manualLat: initialPinStale ? null : manualLat,
      manualLng: initialPinStale ? null : manualLng,
    }),
    [
      offeringType, accommodation, stayAmenities,
      title,
      city,
      stateCode,
      price,
      pricingType,
      pricing,
      rvCompatibility,
      maxLengthFt,
      hookups,
      description,
      nearbyAttractions,
      privateAccessInstructions,
      power30,
      power50,
      water,
      sewer,
      dump,
      laundry,
      washFold,
      wifi,
      petsAllowed,
      firePit,
      picnicTable,
      pullThrough,
      trashPickup,
      securityCameras,
      gym,
      bathrooms,
      showers,
      manualLocationEnabled,
      manualLat,
      manualLng,
      initialPinStale,
    ]
  );

  async function handleSubmit() {
    if (locked.current || photoPreparing) return;
    if (!auth.currentUser?.emailVerified) {
      setSaveError("Verify your email before creating or editing a listing. Visit your account to resend the verification email.");
      return;
    }
    const error = validateListingForm(values);
    if (error) { setSaveError(error); return; }
    locked.current = true;
    setPhotoSaving(true);
    setSaveError("");
    try {
      const id = await onSubmit(values, touched);
      if (id) {
        const complete = await photoSave.current?.(id);
        setNeedsRetry(!complete);
        if (complete) onComplete();
      }
    } catch (error) {
      console.error("[RVNB] listing save failed", error);
      setSaveError(error instanceof Error ? error.message : "Could not save listing. Try Save again.");
      setNeedsRetry(true);
    } finally {
      locked.current = false;
      setPhotoSaving(false);
    }
  }

  return (
    <section style={card} className={stayStyles.hostForm}>
      {status && <div role="status" style={statusBox}>{status}</div>}
      {saveError && <div role="alert" style={statusBox}>{saveError}</div>}
      <fieldset disabled={busy} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
      <ListingPhotoEditor initial={initialPhotos} uid={photoOwnerId} listingId={photoListingId}
        busy={busy} register={save => { photoSave.current = save; }} onPreparing={setPhotoPreparing} />
      <div style={fieldBlock}>
        <label style={label} htmlFor="listing-offering-type">Listing type — one independently bookable unit</label>
        <select id="listing-offering-type" style={selectFull} value={offeringType} onChange={event => setOfferingType(event.target.value as ListingType | "")}>
          {!initialValues.listingType && <option value="">Keep existing legacy RV / land space</option>}
          {Object.entries(LISTING_TYPES).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
        </select>
        <p style={tinyHelp}>Changing type does not erase stored prices, photos, location, or hidden fields. RV length and hookups do not describe accommodation amenities. Review the selected type before saving; only its offering is available to guests.</p>
      </div>

      <div style={fieldBlock}>
        <label style={label} htmlFor="listing-title">{accommodationMode ? "Accommodation title" : "Listing title"}</label>
        <input
          id="listing-title"
          style={input}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Example: Bet RV Park"
        />
      </div>

      <div style={row2}>
        <div style={fieldBlock}>
          <label style={label} htmlFor="listing-city">City</label>
          <input
            id="listing-city"
            style={input}
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="Mission"
          />
        </div>

        <div style={fieldBlock}>
          <label style={label} htmlFor="listing-state">State</label>
          <input
            id="listing-state"
            style={input}
            value={stateCode}
            onChange={(e) => setStateCode(e.target.value.toUpperCase().trim())}
            placeholder="TX"
            maxLength={2}
          />
        </div>
      </div>

      <div style={{ ...mutedBox, marginTop: 14 }}>
        <label style={{ display: "flex", gap: 10, alignItems: "center", cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={manualLocationEnabled}
            onChange={(e) => {
              const on = e.target.checked;
              setInitialPinUntouched(false);
              setManualLocationEnabled(on);
              if (!on) {
                setManualLat(null);
                setManualLng(null);
              }
            }}
          />
          <div>
            <div style={{ fontWeight: 900 }}>
              Set exact location manually (recommended for rural)
            </div>
            <div style={{ opacity: 0.8, fontSize: 12, marginTop: 2 }}>
              If enabled, you&apos;ll drop a private exact pin. Public maps show an
              approximate location; approved travelers can access the exact pin.
            </div>
          </div>
        </label>

        {initialPinStale && (
          <div style={{ marginTop: 10, fontSize: 13, fontWeight: 700, color: "#fbbf24" }}>
            📍 City/state changed, so your previous map pin was cleared. We&apos;ll auto-locate
            the new location when you save — drop a new pin below if you want an exact spot.
          </div>
        )}

        {manualLocationEnabled && (
          <div style={{ marginTop: 12 }}>
            <HostLocationPicker
              height={320}
              initialValue={
                !initialPinStale && manualLat !== null && manualLng !== null
                  ? { lat: manualLat, lng: manualLng }
                  : null
              }
              onChange={(v: { lat: number; lng: number } | null) => {
                setInitialPinUntouched(false);
                setManualLat(v?.lat ?? null);
                setManualLng(v?.lng ?? null);
              }}
            />
          </div>
        )}
      </div>

      <div style={fieldBlock}>
        <label style={label} htmlFor="listing-price">Price</label>
        <div style={priceRow}>
          <div style={priceInputWrapper}>
            {showDollar && <span style={priceSymbol}>$</span>}
            <input
              id="listing-price"
              style={{ ...priceInput, paddingLeft: showDollar ? 22 : 12 }}
              type="number"
              min={0}
              step="0.01"
              value={price}
              onChange={(e) => setPrice(Math.max(0, Number(e.target.value)))}
              onFocus={() => setIsPriceFocused(true)}
              onBlur={() => setIsPriceFocused(false)}
              placeholder="0"
            />
          </div>

          <select
            aria-label="Billing period"
            style={select}
            value={pricingType}
            onChange={(e) => setPricingType(e.target.value as PricingType)}
          >
            <option style={optionStyle} value="Night">
              Night
            </option>
            <option style={optionStyle} value="Weekly">
              Weekly
            </option>
            <option style={optionStyle} value="Monthly">
              Monthly
            </option>
          </select>
        </div>
      </div>

      <div style={{ ...mutedBox, marginTop: 14 }}>
        <h3 style={{ margin: "0 0 8px" }}>Fees and electricity</h3>
        <p style={tinyHelp}>Shown separately from rent. Variable electricity is excluded from estimates and requires host confirmation. Deposits are listed separately and are not part of the estimated stay cost.</p>
        <label style={label} htmlFor="listing-electricity-mode">Electricity billing</label>
        <select
          id="listing-electricity-mode"
          style={selectFull}
          value={pricing.electricityMode}
          onChange={(event) => setPricing((current) => ({ ...current, electricityMode: event.target.value as PricingDetails["electricityMode"] }))}
        >
          <option value="unconfirmed">Not specified — confirm with host</option>
          <option value="included">Included, no usage charge</option>
          <option value="capped">Included up to a usage cap; excess is variable</option>
          <option value="metered">Metered; actual usage is variable</option>
        </select>
        {(pricing.electricityMode === "capped" || pricing.electricityMode === "metered") && (
          <div style={{ ...row2, marginTop: 10 }}>
            {pricing.electricityMode === "capped" && (
              <label style={label} htmlFor="listing-electricity-cap">Included kWh per night
                <input id="listing-electricity-cap" style={input} type="number" min={0} max={10000} step="0.1" value={pricing.includedElectricityKwh} onChange={(event) => setPricing((current) => ({ ...current, includedElectricityKwh: Number(event.target.value) }))} />
              </label>
            )}
            <label style={label} htmlFor="listing-electricity-rate">Variable rate per kWh
              <input id="listing-electricity-rate" style={input} type="number" min={0} max={1000000} step="0.01" value={pricing.electricityRatePerKwh} onChange={(event) => setPricing((current) => ({ ...current, electricityRatePerKwh: Number(event.target.value) }))} />
            </label>
          </div>
        )}
        <div style={{ ...row2, marginTop: 10 }}>
          <label style={label} htmlFor="listing-cleaning-fee">Mandatory cleaning fee per stay
            <input id="listing-cleaning-fee" style={input} type="number" min={0} max={1000000} step="0.01" value={pricing.cleaningFee} onChange={(event) => setPricing((current) => ({ ...current, cleaningFee: Number(event.target.value) }))} />
          </label>
          <label style={label} htmlFor="listing-other-fee">Other mandatory fee per stay
            <input id="listing-other-fee" style={input} type="number" min={0} max={1000000} step="0.01" value={pricing.mandatoryFee} onChange={(event) => setPricing((current) => ({ ...current, mandatoryFee: Number(event.target.value) }))} />
          </label>
        </div>
        {pricing.mandatoryFee > 0 && (
          <label style={{ ...label, display: "block", marginTop: 10 }} htmlFor="listing-other-fee-label">Mandatory fee name
            <input id="listing-other-fee-label" style={input} maxLength={80} value={pricing.mandatoryFeeLabel} onChange={(event) => setPricing((current) => ({ ...current, mandatoryFeeLabel: event.target.value }))} />
          </label>
        )}
        <div style={{ ...row2, marginTop: 10 }}>
          <label style={label} htmlFor="listing-deposit">Refundable deposit (shown separately)
            <input id="listing-deposit" style={input} type="number" min={0} max={1000000} step="0.01" value={pricing.refundableDeposit} onChange={(event) => setPricing((current) => ({ ...current, refundableDeposit: Number(event.target.value) }))} />
          </label>
          <label style={label} htmlFor="listing-pet-fee">Optional pet fee per pet
            <input id="listing-pet-fee" style={input} type="number" min={0} max={1000000} step="0.01" value={pricing.petFee} onChange={(event) => setPricing((current) => ({ ...current, petFee: Number(event.target.value) }))} />
          </label>
        </div>
        <label style={{ ...label, display: "block", marginTop: 10 }} htmlFor="listing-extra-vehicle-fee">Optional additional-vehicle fee per vehicle
          <input id="listing-extra-vehicle-fee" style={input} type="number" min={0} max={1000000} step="0.01" value={pricing.additionalVehicleFee} onChange={(event) => setPricing((current) => ({ ...current, additionalVehicleFee: Number(event.target.value) }))} />
        </label>
      </div>

      {!accommodationMode && <div style={fieldBlock}>
        <label style={label} htmlFor="listing-max-length">Max RV length allowed</label>
        <div style={unitRow}>
          <input
            id="listing-max-length"
            style={unitInput}
            type="number"
            min={0}
            max={50}
            value={maxLengthFt}
            onChange={(e) => {
              const val = Number(e.target.value);
              if (Number.isNaN(val)) return;
              setMaxLengthFt(Math.min(50, Math.max(0, val)));
            }}
          />
          <span style={unitSuffix}>ft</span>
        </div>
        <small style={tinyHelp}>Enter the longest RV that can fit (max 50 ft).</small>
      </div>}

      {!accommodationMode && <div style={fieldBlock}>
        <label style={label} htmlFor="listing-hookups">Hookups</label>
        <select
          id="listing-hookups"
          style={selectFull}
          value={hookups}
          onChange={(e) => setHookups(e.target.value as Hookups)}
        >
          <option style={optionStyle} value="Full">
            Full Hookups
          </option>
          <option style={optionStyle} value="Partial">
            Partial Hookups
          </option>
          <option style={optionStyle} value="None">
            No Hookups
          </option>
        </select>
      </div>}

      {!accommodationMode && <div style={{ ...mutedBox, marginTop: 14 }}>
        <h3 style={{ margin: "0 0 8px" }}>RV size, access, and compatibility</h3>
        <p style={tinyHelp}>Unknown limits remain unconfirmed; only list RV types and clearances you have checked at the property.</p>
        <div style={row2}>
          <label style={label} htmlFor="listing-max-height">Maximum RV height (ft)
            <input id="listing-max-height" style={input} type="number" min={6} max={30} step="0.1" value={rvCompatibility.maxHeightFt ?? ""} onChange={(event) => setRvCompatibility((current) => ({ ...current, maxHeightFt: event.target.value === "" ? null : Number(event.target.value) }))} />
          </label>
          <label style={label} htmlFor="listing-max-width">Maximum RV width (ft)
            <input id="listing-max-width" style={input} type="number" min={6} max={15} step="0.1" value={rvCompatibility.maxWidthFt ?? ""} onChange={(event) => setRvCompatibility((current) => ({ ...current, maxWidthFt: event.target.value === "" ? null : Number(event.target.value) }))} />
          </label>
        </div>
        <div style={{ ...row2, marginTop: 10 }}>
          <label style={label} htmlFor="listing-entrance-clearance">Lowest entrance clearance (ft)
            <input id="listing-entrance-clearance" style={input} type="number" min={6} max={30} step="0.1" value={rvCompatibility.entranceClearanceFt ?? ""} onChange={(event) => setRvCompatibility((current) => ({ ...current, entranceClearanceFt: event.target.value === "" ? null : Number(event.target.value) }))} />
          </label>
          <label style={label} htmlFor="listing-extra-parking">Additional vehicle spaces
            <input id="listing-extra-parking" style={input} type="number" min={0} max={50} step={1} value={rvCompatibility.additionalParkingSpaces ?? ""} onChange={(event) => setRvCompatibility((current) => ({ ...current, additionalParkingSpaces: event.target.value === "" ? null : Number(event.target.value) }))} />
          </label>
        </div>
        <div style={{ ...row2, marginTop: 10 }}>
          <label style={label} htmlFor="listing-road-surface">Access road surface
            <select id="listing-road-surface" style={selectFull} value={rvCompatibility.roadSurface} onChange={(event) => setRvCompatibility((current) => ({ ...current, roadSurface: event.target.value as RvCompatibility["roadSurface"] }))}>
              <option value="unknown">Not confirmed</option><option value="paved">Paved</option><option value="gravel">Gravel</option><option value="dirt">Dirt</option><option value="mixed">Mixed</option>
            </select>
          </label>
          <label style={label} htmlFor="listing-site-access">Site access
            <select id="listing-site-access" style={selectFull} value={rvCompatibility.siteAccess} onChange={(event) => setRvCompatibility((current) => ({ ...current, siteAccess: event.target.value as RvCompatibility["siteAccess"] }))}>
              <option value="unknown">Not confirmed</option><option value="pull_through">Pull-through</option><option value="back_in">Back-in</option><option value="both">Pull-through or back-in</option>
            </select>
          </label>
        </div>
        <label style={{ ...label, display: "block", marginTop: 10 }} htmlFor="listing-step-free-entrance">Step-free entrance (host-described)
          <select id="listing-step-free-entrance" style={selectFull} value={rvCompatibility.stepFreeEntrance} onChange={(event) => setRvCompatibility((current) => ({ ...current, stepFreeEntrance: event.target.value as RvCompatibility["stepFreeEntrance"] }))}>
            <option value="unknown">Not confirmed</option><option value="available">Available</option><option value="unavailable">Unavailable</option>
          </select>
        </label>
        <fieldset style={{ border: 0, margin: "10px 0 0", padding: 0 }}>
          <legend style={label}>RV types confirmed to fit (leave unchecked if unknown)</legend>
          <div style={amenityWrap}>{RV_TYPES.map((type) => <Checkbox key={type} label={type} checked={rvCompatibility.rvTypesAllowed.includes(type)} onChange={(checked) => setRvCompatibility((current) => ({ ...current, rvTypesAllowed: checked ? [...current.rvTypesAllowed, type] : current.rvTypesAllowed.filter((item) => item !== type) }))} />)}</div>
        </fieldset>
        <p style={tinyHelp}>Keep gate codes and private arrival instructions out of public listing details. Share sensitive access information only with authorized booking participants.</p>
        <label style={{ ...label, display: "block", marginTop: 10 }} htmlFor="listing-turning-limitations">Turning limitations
          <textarea id="listing-turning-limitations" style={textarea} maxLength={500} value={rvCompatibility.turningLimitations} onChange={(event) => setRvCompatibility((current) => ({ ...current, turningLimitations: event.target.value }))} />
        </label>
        <label style={{ ...label, display: "block", marginTop: 10 }} htmlFor="listing-rv-restrictions">Vehicle/site restrictions
          <textarea id="listing-rv-restrictions" style={textarea} maxLength={500} value={rvCompatibility.restrictions} onChange={(event) => setRvCompatibility((current) => ({ ...current, restrictions: event.target.value }))} />
        </label>
      </div>}

      <div style={fieldBlock}>
        <label style={label} htmlFor="listing-description">{accommodationMode ? "Accommodation description (required)" : "Spot description (optional)"}</label>
        <textarea
          id="listing-description"
          style={textarea}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Example: Level gravel pad, quiet at night, easy pull-through, close to highway..."
          maxLength={800}
        />
        <div style={counterRow}>
          <span style={tinyHelp}>Shows on the listing page later.</span>
          <span style={tinyHelp}>{description.length}/800</span>
        </div>
      </div>

      <div style={fieldBlock}>
        <label style={label} htmlFor="listing-nearby">Nearby attractions / theme parks (optional)</label>
        <textarea
          id="listing-nearby"
          style={textarea}
          value={nearbyAttractions}
          onChange={(e) => setNearbyAttractions(e.target.value)}
          placeholder="Example: Six Flags (15 min), Water park (10 min), State park trails (5 min)..."
          maxLength={500}
        />
        <div style={counterRow}>
          <span style={tinyHelp}>Helps guests see what&apos;s around your location.</span>
          <span style={tinyHelp}>{nearbyAttractions.length}/500</span>
        </div>
      </div>

      <div style={fieldBlock}>
        <label style={label} htmlFor="listing-private-arrival">Private arrival instructions (optional)</label>
        <p style={tinyHelp}>Only you and travelers with an approved reservation can access these instructions. They are stored separately from your public listing. Approved travelers receive a snapshot; edits apply to future approvals.</p>
        <textarea
          id="listing-private-arrival"
          style={textarea}
          value={privateAccessInstructions}
          onChange={(event) => setPrivateAccessInstructions(event.target.value)}
          placeholder="Gate code, arrival directions, or other sensitive access details..."
          maxLength={2000}
        />
        <div style={counterRow}>
          <span style={tinyHelp}>Do not put sensitive details in your public description.</span>
          <span style={tinyHelp}>{privateAccessInstructions.length}/2000</span>
        </div>
      </div>

      <div style={divider} />
      {accommodationMode && <AccommodationFields type={offeringType} value={accommodation} amenities={stayAmenities} onChange={setAccommodation} onAmenities={setStayAmenities} />}

      {!accommodationMode && legacyAmenityHints &&
        (Object.keys(AMENITY_LABELS) as AmenityField[])
          .filter((f) => legacyAmenityHints[f])
          .map((f) =>
            touched[f] ? (
              <div key={f} style={{ ...tinyHelp, marginBottom: 6 }}>
                {AMENITY_LABELS[f]} — previously saved: &quot;{legacyAmenityHints[f]}&quot; — will
                be replaced by your selection when you save.
              </div>
            ) : (
              <div key={f} style={{ ...tinyHelp, marginBottom: 6 }}>
                {AMENITY_LABELS[f]} — current saved value: &quot;{legacyAmenityHints[f]}&quot;
                (doesn&apos;t match a checkbox; kept as-is unless you change this field).
              </div>
            )
          )}

      {!accommodationMode && <div style={amenityWrap}>
        <AmenitySection title="RV Infrastructure">
          <Checkbox label="🔌 30 Amp Power" checked={power30} onChange={touch("power", setPower30)} />
          <Checkbox label="🔌 50 Amp Power" checked={power50} onChange={touch("power", setPower50)} />
          <Checkbox label="💧 Water Hookup" checked={water} onChange={touch("water", setWater)} />
          <Checkbox label="🚽 Full Sewer Hookup" checked={sewer} onChange={touch("sewer", setSewer)} />
          <Checkbox label="♻️ Dump Station Onsite" checked={dump} onChange={touch("sewer", setDump)} />
        </AmenitySection>

        <AmenitySection title="Laundry">
          <Checkbox
            label="🧺 Washer/Dryer Onsite"
            checked={laundry}
            onChange={touch("laundry", setLaundry)}
          />
          <Checkbox
            label="🧼 Wash & Fold Service"
            checked={washFold}
            onChange={touch("laundry", setWashFold)}
          />
        </AmenitySection>

        <AmenitySection title="Facilities">
          <Checkbox label="🏋️ Gym Onsite" checked={gym} onChange={setGym} />
          <Checkbox label="🚻 Bathrooms Onsite" checked={bathrooms} onChange={setBathrooms} />
          <Checkbox label="🚿 Showers Onsite" checked={showers} onChange={setShowers} />
        </AmenitySection>

        <AmenitySection title="Convenience">
          <Checkbox label="📶 Wi-Fi" checked={wifi} onChange={setWifi} />
          <Checkbox label="🗑️ Trash Pickup" checked={trashPickup} onChange={setTrashPickup} />
          <Checkbox
            label="📹 Security Cameras"
            checked={securityCameras}
            onChange={setSecurityCameras}
          />
        </AmenitySection>

        <AmenitySection title="Recreation / Site Features">
          <Checkbox label="🐶 Pets Allowed" checked={petsAllowed} onChange={setPetsAllowed} />
          <Checkbox label="🔥 Fire Pit" checked={firePit} onChange={setFirePit} />
          <Checkbox label="🧺 Picnic Table" checked={picnicTable} onChange={setPicnicTable} />
          <Checkbox
            label="🚚 Pull-Through Site"
            checked={pullThrough}
            onChange={setPullThrough}
          />
        </AmenitySection>
      </div>}

      <button style={{ ...btn, opacity: busy ? 0.7 : 1 }} onClick={handleSubmit} disabled={busy || photoPreparing}>
        {busy ? savingLabel : needsRetry ? "Retry save" : submitLabel}
      </button>
      </fieldset>

      <div style={tinyHelp}>
        Saved legacy-compatible fields: <b>power</b>, <b>water</b>, <b>sewer</b>,{" "}
        <b>laundry</b>. New amenities are additive & safe.
      </div>
    </section>
  );
}

function Checkbox({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label style={checkRow}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

function AmenitySection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={amenityCard}>
      <div style={amenityTitle}>{title}</div>
      <div style={amenityGrid}>{children}</div>
    </div>
  );
}

export const wrap: React.CSSProperties = {
  minHeight: "100vh",
  padding: 24,
  background: "#060b14",
  color: "white",
};

export const hero: React.CSSProperties = {
  maxWidth: 760,
  margin: "0 auto",
  paddingBottom: 16,
};

export const backLink: React.CSSProperties = {
  display: "inline-block",
  color: "#93c5fd",
  fontWeight: 700,
  fontSize: 13,
  textDecoration: "none",
  marginBottom: 12,
};

export const heroTitle: React.CSSProperties = { fontSize: 32, fontWeight: 950, margin: 0 };
export const heroSub: React.CSSProperties = {
  marginTop: 10,
  opacity: 0.8,
  maxWidth: 640,
  lineHeight: 1.5,
};

const card: React.CSSProperties = {
  padding: 20,
  borderRadius: 18,
  border: "1px solid rgba(255,255,255,0.12)",
  background: "rgba(255,255,255,0.05)",
  maxWidth: 760,
  margin: "0 auto",
};

const mutedBox: React.CSSProperties = {
  marginTop: 14,
  padding: 14,
  borderRadius: 12,
  border: "1px solid rgba(255,255,255,0.10)",
  background: "rgba(0,0,0,0.18)",
  opacity: 0.95,
};

const statusBox: React.CSSProperties = {
  marginTop: 12,
  padding: 12,
  borderRadius: 12,
  border: "1px solid rgba(255,255,255,0.12)",
  background: "rgba(255,255,255,0.06)",
  fontWeight: 800,
};

const fieldBlock: React.CSSProperties = { marginTop: 14 };

const row2: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 200px), 1fr))",
  gap: 12,
};

const input: React.CSSProperties = {
  width: "100%",
  padding: 12,
  marginTop: 8,
  borderRadius: 10,
  border: "1px solid rgba(255,255,255,0.15)",
  background: "rgba(255,255,255,0.08)",
  color: "white",
};

const textarea: React.CSSProperties = {
  width: "100%",
  padding: 12,
  marginTop: 8,
  borderRadius: 12,
  border: "1px solid rgba(255,255,255,0.15)",
  background: "rgba(255,255,255,0.08)",
  color: "white",
  minHeight: 90,
  resize: "vertical",
};

const counterRow: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  marginTop: 8,
};

const label: React.CSSProperties = { fontWeight: 800 };
const tinyHelp: React.CSSProperties = { opacity: 0.7, fontSize: 12 };

const priceRow: React.CSSProperties = { display: "flex", flexWrap: "wrap", gap: 12, marginTop: 8 };
const priceInputWrapper: React.CSSProperties = { position: "relative", flex: 1, minWidth: "min(100%, 160px)" };

const priceSymbol: React.CSSProperties = {
  position: "absolute",
  left: 12,
  top: "50%",
  transform: "translateY(-50%)",
  fontWeight: 900,
  opacity: 0.85,
};

const priceInput: React.CSSProperties = {
  width: "100%",
  padding: "12px 12px",
  borderRadius: 10,
  border: "1px solid rgba(255,255,255,0.15)",
  background: "rgba(255,255,255,0.08)",
  color: "white",
};

const select: React.CSSProperties = {
  padding: 12,
  borderRadius: 10,
  border: "1px solid rgba(255,255,255,0.15)",
  background: "rgba(255,255,255,0.08)",
  color: "white",
  minWidth: 150,
};

const selectFull: React.CSSProperties = {
  width: "100%",
  padding: 12,
  marginTop: 8,
  borderRadius: 10,
  border: "1px solid rgba(255,255,255,0.15)",
  background: "rgba(255,255,255,0.08)",
  color: "white",
};

const optionStyle: React.CSSProperties = {
  backgroundColor: "#0b0f19",
  color: "white",
};

const unitRow: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 10,
  marginTop: 8,
};

const unitSuffix: React.CSSProperties = {
  padding: "10px 12px",
  borderRadius: 10,
  border: "1px solid rgba(255,255,255,0.15)",
  background: "rgba(255,255,255,0.06)",
  fontWeight: 900,
};

const unitInput: React.CSSProperties = {
  flex: 1,
  minWidth: 0,
  padding: 12,
  borderRadius: 10,
  border: "1px solid rgba(255,255,255,0.15)",
  background: "rgba(255,255,255,0.08)",
  color: "white",
};

const divider: React.CSSProperties = {
  height: 1,
  background: "rgba(255,255,255,0.10)",
  marginTop: 18,
};

const btn: React.CSSProperties = {
  marginTop: 18,
  padding: 14,
  width: "100%",
  borderRadius: 12,
  border: "1px solid rgba(96,165,250,0.4)",
  background: "linear-gradient(180deg, #3b82f6, #2563eb)",
  color: "white",
  fontWeight: 950,
  cursor: "pointer",
};

const checkRow: React.CSSProperties = {
  display: "flex",
  gap: 10,
  marginTop: 10,
  alignItems: "center",
};

const amenityWrap: React.CSSProperties = {
  marginTop: 18,
  display: "grid",
  gap: 12,
};

const amenityCard: React.CSSProperties = {
  padding: 12,
  borderRadius: 14,
  border: "1px solid rgba(255,255,255,0.10)",
  background: "rgba(0,0,0,0.18)",
};

const amenityTitle: React.CSSProperties = {
  fontWeight: 950,
  marginBottom: 8,
  opacity: 0.95,
};

const amenityGrid: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "1fr 1fr",
  gap: 8,
};
