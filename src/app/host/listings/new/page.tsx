"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { doc, collection, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/lib/auth-context";
import { createListing, updateListing, type ListingPrivateFields } from "@/lib/listing-write-client";

import HostGuard from "../../../components/HostGuard";
import HostListingForm, {
  DEFAULT_LISTING_FORM_VALUES,
  ListingFormValues,
  backLink,
  buildListingFields,
  geocodeCityState,
  resolveLocationFields,
  hero,
  heroSub,
  heroTitle,
  validateListingForm,
  wrap,
} from "../../../components/HostListingForm";

export default function NewListingPage() {
  const router = useRouter();
  const { user } = useAuth();
  const userUid = user?.uid ?? "";

  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string>("");
  const created = useRef<{
    uid: string;
    id: string;
    saved: boolean;
    writeRevision: number;
    pending: { signature: string; operationId: string } | null;
  } | null>(null);

  function privateFields(values: ListingFormValues, exactLocation: Awaited<ReturnType<typeof resolveLocationFields>>["location"]): ListingPrivateFields {
    return {
      accessInstructions: values.privateAccessInstructions.trim(),
      exactLocation: exactLocation ? {
        lat: exactLocation.lat,
        lng: exactLocation.lng,
        geocodeAddress: exactLocation.geocodeAddress ?? exactLocation.formattedAddress ?? "",
        placeId: exactLocation.placeId ?? "",
      } : null,
    };
  }

  function operationIdFor(target: NonNullable<typeof created.current>, signature: string): string {
    if (target.pending?.signature === signature) return target.pending.operationId;
    const operationId = crypto.randomUUID();
    target.pending = { signature, operationId };
    return operationId;
  }

  async function handleCreate(values: ListingFormValues) {
    setStatus("");
    const err = validateListingForm(values);
    if (err) {
      setStatus(`⚠️ ${err}`);
      return;
    }

    if (!userUid) {
      setStatus("⚠️ You must be logged in to create a listing.");
      return;
    }

    const c = values.city.trim();
    const s = values.stateCode.trim().toUpperCase();

    setSaving(true);
    try {
      const { location: exactLocation } = await resolveLocationFields(
        values,
        c,
        s,
        geocodeCityState,
      );

      const publicFields = buildListingFields(values);
      delete publicFields.publicPrivacyVersion;
      const privatePayload = privateFields(values, exactLocation);

      if (!created.current || created.current.uid !== userUid) {
        created.current = {
          uid: userUid,
          id: doc(collection(db, "listings")).id,
          saved: false,
          writeRevision: 0,
          pending: null,
        };
      }
      const target = created.current;
      let createdNow = false;
      if (!target.saved) {
        const requestBase = {
          schemaVersion: 1 as const,
          listingId: target.id,
          publicFields,
          privateFields: privatePayload,
        };
        const signature = JSON.stringify(requestBase);
        const opId = operationIdFor(target, signature);
        try {
          const result = await createListing({ ...requestBase, operationId: opId });
          target.saved = true;
          target.writeRevision = result.writeRevision;
          target.pending = null;
          createdNow = true;
        } catch (error) {
          const code = (error as { code?: string })?.code;
          if (code !== "functions/already-exists") throw error;
          const [listing, privateListing] = await Promise.all([
            getDoc(doc(db, "listings", target.id)),
            getDoc(doc(db, "listingPrivate", target.id)),
          ]);
          if (!listing.exists() || listing.data().hostId !== userUid
            || (privateListing.exists() && privateListing.data().hostId !== userUid)) {
            throw error;
          }
          target.saved = true;
          target.writeRevision = privateListing.exists()
            && Number.isSafeInteger(privateListing.data().writeRevision)
            ? privateListing.data().writeRevision : 0;
        }
      }

      if (!createdNow) {
        const allPublicKeys = [
          "title", "city", "state", "price", "pricingType", "pricing", "description",
          "nearbyAttractions", "listingType", "maxLengthFt", "hookups", "rvCompatibility",
          "power", "water", "sewer", "laundry", "wifi", "petsAllowed", "firePit",
          "picnicTable", "pullThrough", "trashPickup", "securityCameras", "gym",
          "bathrooms", "showers", "accommodation", "stayAmenities",
        ];
        const publicPatch = Object.fromEntries(allPublicKeys.map((key) => [
          key,
          Object.prototype.hasOwnProperty.call(publicFields, key) ? publicFields[key] : null,
        ]));
        const updateBase = {
          schemaVersion: 1 as const,
          listingId: target.id,
          expectedRevision: target.writeRevision,
          publicPatch,
          privateFields: privatePayload,
        };
        const signature = JSON.stringify(updateBase);
        target.pending = null;
        const opId = operationIdFor(target, signature);
        const result = await updateListing({ ...updateBase, operationId: opId });
        target.writeRevision = result.writeRevision;
        target.pending = null;
      }
      return target.id;
    } catch (e) {
      console.error(e);
      setStatus("❌ Could not create listing.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <HostGuard>
      <main style={wrap}>
        <div style={hero}>
          <div>
            <Link href="/host" style={backLink}>
              ← Back to dashboard
            </Link>
            <h1 style={heroTitle}>Add a new listing</h1>
            <p style={heroSub}>
              These fields match what your listing pages read. Create your spot and
              it will appear on your dashboard immediately.
            </p>
          </div>
        </div>

        <HostListingForm
          key={userUid}
          initialValues={DEFAULT_LISTING_FORM_VALUES}
          saving={saving}
          status={status}
          submitLabel="Create Listing"
          savingLabel="Creating..."
          onSubmit={handleCreate}
          photoOwnerId={userUid}
          onComplete={() => router.push("/host")}
        />
      </main>
    </HostGuard>
  );
}
