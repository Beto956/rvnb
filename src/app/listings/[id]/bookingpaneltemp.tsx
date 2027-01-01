"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  collection,
  doc,
  getDoc,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/lib/auth-context";
import styles from "./listingdetail.module.css";
import { capacity, inquiryBookingType, inquiryNights, isAccommodation, listingTypeLabel, listingType as readListingType, type ListingType } from "@/lib/listing-types";
import { createBookingInquiry, fetchAvailability, type ListingAvailability } from "@/lib/inventory";
import { calculatePricingEstimate, normalizePricingDetails, type PricingDetails } from "@/lib/pricing-estimate";
import { CANCELLATION_POLICY_SUMMARY, CANCELLATION_POLICY_VERSION } from "@/lib/cancellation-policy";
import { formatUsdFromDollars } from "@/lib/format";

type BookingType = "RV" | "LAND" | "RV_PROVIDED";

type Props = {
  listingType?: ListingType | null;
  accommodation?: Record<string, unknown>;
  listingId: string;
  hostId: string;
  nightlyPrice: number;
  priceLabel: string;
  pricing: PricingDetails;
  petsAllowed: boolean;
};

// Safer parsing: avoids timezone weirdness
function toDateLocal(yyyyMmDd: string) {
  return new Date(`${yyyyMmDd}T00:00:00.000Z`);
}

function addDays(yyyyMmDd: string, days: number) {
  const d = toDateLocal(yyyyMmDd);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export default function BookingPanel({ listingId, hostId, nightlyPrice, priceLabel, pricing, petsAllowed, listingType = null, accommodation = {} }: Props) {
  const router = useRouter();
  const { user } = useAuth();
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [bookingType, setBookingType] = useState<BookingType>("RV");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [guests, setGuests] = useState(1);
  const [petCount, setPetCount] = useState(0);
  const [additionalVehicleCount, setAdditionalVehicleCount] = useState(0);
  const [availability, setAvailability] = useState<ListingAvailability | null>(null);
  const blockedDates = availability?.blockedDates ?? [];
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [availabilityError, setAvailabilityError] = useState("");
  const [requestedResourceId, setRequestedResourceId] = useState("");
  const [cancellationPolicyAccepted, setCancellationPolicyAccepted] = useState(false);
  const locked = useRef(false);
  const pendingInquiryRef = useRef<{ fingerprint: string; bookingId: string } | null>(null);
  const accommodationMode = isAccommodation(listingType);
  const maximumGuests = capacity({ accommodation });
  const offeredBookingType = listingType ? inquiryBookingType(listingType) : bookingType;

  // Today in YYYY-MM-DD (used for min date)
  const today = useMemo(() => {
    const d = new Date();
    // local date -> yyyy-mm-dd
    const local = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    return `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, "0")}-${String(local.getDate()).padStart(2, "0")}`;
  }, []);

  const nights = useMemo(() => inquiryNights(checkIn, checkOut), [checkIn, checkOut]);

  const pricingPeriod = priceLabel === "week" ? "Weekly" : priceLabel === "month" ? "Monthly" : "Night";
  const estimate = useMemo(() => calculatePricingEstimate({
    price: nightlyPrice,
    pricingType: pricingPeriod,
    nights,
    checkIn,
    checkOut,
    pricing,
    petCount: Number.isInteger(petCount) ? petCount : 0,
    additionalVehicleCount: Number.isInteger(additionalVehicleCount) ? additionalVehicleCount : 0,
  }), [nightlyPrice, pricingPeriod, nights, checkIn, checkOut, pricing, petCount, additionalVehicleCount]);

  const minCheckout = useMemo(() => {
    if (!checkIn) return today;
    return addDays(checkIn, 1);
  }, [checkIn, today]);

  useEffect(() => {
    let active = true;
    setAvailability(null);
    setAvailabilityError("");
    setRequestedResourceId("");
    if (!checkIn || !checkOut || !nights) {
      setAvailabilityLoading(false);
      return () => { active = false; };
    }
    if (nights > 90) {
      setAvailability({
        listingId,
        status: "requires_host_confirmation",
        availableCount: 0,
        resources: [],
        confirmedAt: null,
        propertyTimeZone: null,
        checkedAt: new Date().toISOString(),
      });
      setAvailabilityLoading(false);
      return () => { active = false; };
    }
    setAvailabilityLoading(true);
    fetchAvailability([listingId], checkIn, checkOut).then((results) => {
      if (active) setAvailability(results[0] ?? null);
    }).catch((error: unknown) => {
      console.error("[RVNB] Booking availability check failed", error);
      if (active) setAvailabilityError("Availability could not be checked within the safe limit or due to a temporary issue. Try a shorter stay or confirm dates with the host.");
    }).finally(() => {
      if (active) setAvailabilityLoading(false);
    });
    return () => { active = false; };
  }, [listingId, checkIn, checkOut, nights]);

  async function handleBooking() {
    if (locked.current) return;
    setMessage("");

    if (!user) {
      setMessage("Please sign in to request dates for this listing.");
      router.push(`/login?next=${encodeURIComponent(`/listings/${listingId}`)}`);
      return;
    }
    if (!user.emailVerified) {
      setMessage("Verify your email before sending a booking inquiry. Visit your account to resend the verification email.");
      return;
    }
    if (!cancellationPolicyAccepted) {
      setMessage("Review and accept the cancellation policy before sending an inquiry.");
      return;
    }

    locked.current = true;
    setSaving(true);
    try {
    const listingSnap = await getDoc(doc(db, "listings", listingId));
    if (!listingSnap.exists()) {
      setMessage("This listing could not be found.");
      return;
    }

    const listingOwnerId = (listingSnap.data()?.hostId ?? "").toString().trim();
    if (!listingOwnerId) {
      setMessage("This listing is missing a valid host owner.");
      return;
    }

    if (user.uid === listingOwnerId) {
      setMessage("You cannot request dates for your own listing.");
      return;
    }

    if (!hostId || hostId.trim() === "") {
      setMessage("This listing does not have a valid host owner yet.");
      return;
    }

    if (hostId !== listingOwnerId) {
      setMessage("This listing owner no longer matches the current listing.");
      return;
    }
    const current = listingSnap.data();
    const currentType = readListingType(current.listingType);
    if (currentType !== listingType) { setMessage("The offering changed. Refresh this listing before requesting dates."); return; }
    if (accommodationMode) {
      const max = capacity(current);
      if (max === null || !Number.isInteger(guests) || guests < 1 || guests > max) {
        setMessage("Enter a guest count within the host's declared capacity. Missing capacity must be supplied by the host first."); return;
      }
    }
    const currentRate = typeof current.price === "number" ? current.price : current.pricePerNight;
    const currentPeriod = typeof current.price === "number" ? current.pricingType : "Night";
    const expectedLabel = currentPeriod === "Night" ? "night" : currentPeriod === "Weekly" ? "week" : currentPeriod === "Monthly" ? "month" : "";
    if (currentRate !== nightlyPrice || expectedLabel !== priceLabel) { setMessage("The rate changed or is incomplete. Refresh before requesting dates."); return; }
    if (JSON.stringify(normalizePricingDetails(current.pricing)) !== JSON.stringify(pricing)) {
      setMessage("The listing's fees or electricity terms changed. Refresh before requesting dates.");
      return;
    }

    if (!listingId) {
      setMessage("Listing id missing. Please refresh.");
      return;
    }

    if (!checkIn || !checkOut) {
      setMessage("Please select dates.");
      return;
    }

    if (!(checkOut > checkIn)) {
      setMessage("Check-out must be after check-in.");
      return;
    }
    if (!nights || nights > 400) {
      setMessage("Choose valid dates no more than 400 nights apart.");
      return;
    }
    if (!Number.isInteger(petCount) || petCount < 0 || petCount > 10 || (!petsAllowed && petCount > 0)) {
      setMessage("Enter a valid pet count for this listing.");
      return;
    }
    if (!Number.isInteger(additionalVehicleCount) || additionalVehicleCount < 0 || additionalVehicleCount > 10) {
      setMessage("Enter a valid additional-vehicle count.");
      return;
    }

    // Prevent past check-ins
    if (checkIn < today) {
      setMessage("Check-in cannot be in the past.");
      return;
    }

    // Optional: keep notes small & clean (prevents giant messages)
    const cleanNote = note.trim().slice(0, 500);

      if (nights <= 90) {
        let freshAvailability: ListingAvailability;
        try {
          const results = await fetchAvailability([listingId], checkIn, checkOut);
          if (!results[0]) throw new Error("The availability response was empty.");
          freshAvailability = results[0];
          setAvailability(freshAvailability);
        } catch (error) {
          console.error("[RVNB] Booking availability refresh failed", error);
          setMessage("Availability could not be checked within the safe limit or due to a temporary issue. Try a shorter stay or confirm dates with the host.");
          return;
        }
        if (freshAvailability.status === "unavailable") {
          setMessage("No confirmed inventory is available for those dates. Choose other dates or contact the host.");
          return;
        }
        if (requestedResourceId && !freshAvailability.resources.some((resource) => resource.id === requestedResourceId)) {
          setMessage("That space is no longer available for these dates. Choose another option.");
          return;
        }
      }

      // Pending inquiries do not reserve dates; host approval is authoritative.
      const inquiry = {
        listingId,
        checkIn,
        checkOut,
        bookingType: offeredBookingType,
        ...(listingType ? { listingType } : {}),
        ...(accommodationMode ? { guestCount: guests } : {}),
        ...(requestedResourceId ? { requestedInventoryResourceId: requestedResourceId } : {}),
        petCount,
        additionalVehicleCount,
        note: cleanNote || "",
      };
      const fingerprint = JSON.stringify([user.uid, inquiry]);
      const retry = pendingInquiryRef.current?.fingerprint === fingerprint
        ? pendingInquiryRef.current
        : { fingerprint, bookingId: doc(collection(db, "bookings")).id };
      pendingInquiryRef.current = retry;
      await createBookingInquiry({
        bookingId: retry.bookingId,
        ...inquiry,
      });

      pendingInquiryRef.current = null;
      setMessage("✅ Date inquiry sent. The host must approve it before the stay is confirmed.");
      setCheckIn("");
      setCheckOut("");
      setBookingType("RV");
      setNote("");
      setPetCount(0);
      setAdditionalVehicleCount(0);
    } catch (err: unknown) {
      console.error(err);
      setMessage("❌ Could not submit date inquiry.");
    } finally {
      locked.current = false;
      setSaving(false);
    }
  }

  return (
    <section className={styles.bookingCard} aria-labelledby="booking-title" aria-busy={saving}>
      <div className={styles.bookingTop}>
        <h2 id="booking-title" className={styles.bookingTitle}>Request your stay</h2>
        <p className={styles.bookingSub}>Send your dates to the host. This is an inquiry, not a confirmed booking.</p>
      </div>
      <div className={styles.bookingRate}>
        ${nightlyPrice} / {priceLabel}
      </div>

      <div className={styles.bookingBreakdown}>
        Listed rate: <b>${nightlyPrice} / {priceLabel}</b>. No automatic RV surcharge.
        {pricing.cleaningFee > 0 && <div>Mandatory cleaning fee: {formatUsdFromDollars(pricing.cleaningFee)}</div>}
        {pricing.mandatoryFee > 0 && <div>{pricing.mandatoryFeeLabel}: {formatUsdFromDollars(pricing.mandatoryFee)}</div>}
        {pricing.refundableDeposit > 0 && <div>Refundable deposit (separate): {formatUsdFromDollars(pricing.refundableDeposit)}</div>}
        {pricing.petFee > 0 && <div>Optional pet fee: {formatUsdFromDollars(pricing.petFee)} per pet</div>}
        {pricing.additionalVehicleFee > 0 && <div>Optional additional-vehicle fee: {formatUsdFromDollars(pricing.additionalVehicleFee)} per vehicle</div>}
        {pricing.electricityMode === "included" ? <div>Electricity: included</div>
          : pricing.electricityMode === "capped" ? <div>Electricity: {pricing.includedElectricityKwh} kWh/night included; usage above the cap is variable at ${pricing.electricityRatePerKwh.toFixed(2)}/kWh.</div>
            : <div>Electricity: variable or not confirmed; final usage charges require host confirmation.</div>}
      </div>

      <div className={styles.bookingFields}>
        {blockedDates.length > 0 && (
          <div className={styles.bookingSub}>
            Unavailable or blocked nights: {blockedDates.join(", ")}
          </div>
        )}
        <label className={styles.label} htmlFor="booking-check-in">Check-in</label>
        <input
          id="booking-check-in"
          type="date"
          value={checkIn}
          min={today}
          onChange={(e) => {
            const next = e.target.value;
            setCheckIn(next);

            // If checkout is now invalid, clear it
            if (checkOut && next) {
              const minCo = addDays(next, 1);
              if (toDateLocal(checkOut).getTime() < toDateLocal(minCo).getTime()) {
                setCheckOut("");
              }
            }
          }}
          className={styles.input}
        />

        <label className={styles.label} htmlFor="booking-check-out">Check-out</label>
        <input
          id="booking-check-out"
          aria-describedby={!checkIn ? "booking-check-out-help" : undefined}
          type="date"
          value={checkOut}
          min={minCheckout}
          onChange={(e) => setCheckOut(e.target.value)}
          className={styles.input}
          disabled={!checkIn}
        />

        {!checkIn && (
          <div id="booking-check-out-help" className={styles.bookingSub}>
            Select a check-in date first to unlock check-out.
          </div>
        )}

        {checkIn && checkOut && <div className={styles.bookingSub} role="status" aria-live="polite">
          {availabilityLoading ? "Checking confirmed availability…" : availabilityError ? availabilityError :
            availability?.status === "available" ? `Available when checked${availability.confirmedAt ? `; host inventory confirmed ${new Date(availability.confirmedAt).toLocaleDateString()}` : ""}. Host approval is still required.` :
              availability?.status === "unavailable" ? "No confirmed inventory is available for these dates." :
                availability?.status === "requires_host_confirmation" ? "Availability requires host confirmation. The inquiry will not reserve dates." : "Availability will be checked when both dates are selected."}
        </div>}
        {availability?.status === "available" && availability.resources.length > 1 && <div className={styles.bookingFields}>
          <label className={styles.label} htmlFor="booking-space">Preferred space (optional)</label>
          <select id="booking-space" value={requestedResourceId} onChange={(event) => setRequestedResourceId(event.target.value)} className={styles.input}>
            <option value="">Host selects available inventory</option>
            {availability.resources.map((resource) => <option key={resource.id} value={resource.id}>
              {resource.label}{resource.availableCount > 1 ? ` (${resource.availableCount} available)` : ""}
            </option>)}
          </select>
        </div>}
      </div>

      {!listingType ? <fieldset className={styles.bookingTypes}>
        <legend className={styles.label}>Booking type</legend>
        <div className={styles.segmentRow}>
          <SelectorButton
            label="🚐 RV Stay"
            active={bookingType === "RV"}
            onClick={() => setBookingType("RV")}
          />
          <SelectorButton
            label="🌾 Land"
            active={bookingType === "LAND"}
            onClick={() => setBookingType("LAND")}
          />
        </div>
      </fieldset> : <p className={styles.bookingSub}>Offering: {listingTypeLabel(listingType)}{accommodationMode ? ". Stationary accommodation; guests may not drive, tow, or remove it." : ""}</p>}
      {accommodationMode && <div className={styles.bookingFields}>
        <label htmlFor="booking-guests" className={styles.label}>Guests{maximumGuests ? ` (maximum ${maximumGuests})` : ""}</label>
        <input id="booking-guests" type="number" min={1} max={maximumGuests ?? undefined} step={1} value={Number.isNaN(guests) ? "" : guests} onChange={event => setGuests(event.target.value === "" ? NaN : Number(event.target.value))} className={styles.input} disabled={saving || maximumGuests === null} />
        {maximumGuests === null && <p className={styles.bookingSub}>The host has not declared guest capacity. Inquiries are unavailable until it is supplied.</p>}
      </div>}
      {petsAllowed && (
        <div className={styles.bookingFields}>
          <label htmlFor="booking-pets" className={styles.label}>Pets{pricing.petFee > 0 ? ` (${pricing.petFee.toFixed(2)} per pet)` : ""}</label>
          <input id="booking-pets" type="number" min={0} max={10} step={1} value={Number.isNaN(petCount) ? "" : petCount} onChange={(event) => setPetCount(event.target.value === "" ? NaN : Number(event.target.value))} className={styles.input} />
        </div>
      )}
      {pricing.additionalVehicleFee > 0 && (
        <div className={styles.bookingFields}>
          <label htmlFor="booking-extra-vehicles" className={styles.label}>Additional vehicles ({pricing.additionalVehicleFee.toFixed(2)} each)</label>
          <input id="booking-extra-vehicles" type="number" min={0} max={10} step={1} value={Number.isNaN(additionalVehicleCount) ? "" : additionalVehicleCount} onChange={(event) => setAdditionalVehicleCount(event.target.value === "" ? NaN : Number(event.target.value))} className={styles.input} />
        </div>
      )}

      {/* Note to host */}
      <div className={styles.bookingFields}>
        <label className={styles.label} htmlFor="booking-note">Note to host (optional)</label>
        <textarea
          id="booking-note"
          aria-describedby="booking-note-count"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={accommodationMode ? "Arrival questions or accommodation needs..." : "Example: arriving around 8pm, 32ft trailer, need a level spot…"}
          rows={3}
          className={styles.textarea}
          maxLength={500}
        />
        <div id="booking-note-count" className={styles.bookingSub}>
          {note.trim().length}/500
        </div>
      </div>

      <div className={styles.summary} aria-live="polite">
        Nights: <strong>{nights}</strong>
        {nights > 0 && (
          <>
            {estimate.baseRent !== null && <div>Base rent ({estimate.periods} {estimate.periodLabel}{estimate.periods === 1 ? "" : "s"}): ${estimate.baseRent.toFixed(2)}</div>}
            {estimate.cleaningFee !== null && estimate.cleaningFee > 0 && <div>Cleaning fee: ${estimate.cleaningFee.toFixed(2)}</div>}
            {estimate.mandatoryFee !== null && estimate.mandatoryFee > 0 && <div>{estimate.mandatoryFeeLabel || "Mandatory fee"}: ${estimate.mandatoryFee.toFixed(2)}</div>}
            {estimate.petFee !== null && estimate.petFee > 0 && <div>Pet fees: ${estimate.petFee.toFixed(2)}</div>}
            {estimate.additionalVehicleFee !== null && estimate.additionalVehicleFee > 0 && <div>Additional vehicle fees: ${estimate.additionalVehicleFee.toFixed(2)}</div>}
            {estimate.estimatedTotal === null
              ? <div>Rent total to be confirmed by host</div>
              : <div>Estimated known charges: <strong>${estimate.estimatedTotal.toFixed(2)}</strong></div>}
            {estimate.electricityMode === "included" && <div>Electricity is included in the listed pricing.</div>}
            {estimate.electricityMode === "capped" && (estimate.includedElectricityKwh > 0
              && estimate.electricityRatePerKwh !== null && estimate.electricityRatePerKwh > 0
              ? <div>Electricity includes up to {estimate.includedElectricityKwh} kWh/night; additional usage at ${estimate.electricityRatePerKwh.toFixed(2)}/kWh is variable.</div>
              : <div>Electricity cap and any overage rate require host confirmation.</div>)}
            {estimate.electricityMode === "metered" && (estimate.electricityRatePerKwh !== null && estimate.electricityRatePerKwh > 0
              ? <div>Metered electricity is variable at ${estimate.electricityRatePerKwh.toFixed(2)}/kWh and is not included in the estimate.</div>
              : <div>Metered electricity charges require host confirmation.</div>)}
            {estimate.electricityMode === "unconfirmed" && <div>Electricity billing terms are not confirmed.</div>}
            {estimate.requiresHostConfirmation && <div>Some costs are variable or require host confirmation; this is not a final quote.</div>}
            {estimate.refundableDeposit !== null && estimate.refundableDeposit > 0 && <div>Refundable deposit, separate from estimate: ${estimate.refundableDeposit.toFixed(2)}</div>}
          </>
        )}
      </div>

      <label className={styles.label}>
        <input
          type="checkbox"
          checked={cancellationPolicyAccepted}
          onChange={(event) => setCancellationPolicyAccepted(event.target.checked)}
        />{" "}
        I reviewed cancellation policy {CANCELLATION_POLICY_VERSION}.
      </label>
      <p className={styles.bookingSub}>{CANCELLATION_POLICY_SUMMARY}</p>

      <button
        type="button"
        onClick={handleBooking}
        disabled={saving || availabilityLoading || Boolean(availabilityError) || availability?.status === "unavailable" || (accommodationMode && maximumGuests === null)}
        className={styles.primaryAction}
      >
        {saving ? "Sending inquiry..." : "Request Booking"}
      </button>

      {message && <div role="status" aria-live="polite" className={styles.message}>{message}</div>}

      <p className={styles.bookingSub}>Selected dates do not verify availability. The host must approve your inquiry.</p>
      <div className={styles.bookingSub}>
        Client totals are estimates, not authoritative charges. No payment is collected.
      </div>
    </section>
  );
}

function SelectorButton({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`${styles.segmentBtn} ${active ? styles.segmentActive : ""}`}
    >
      {label}
    </button>
  );
}
