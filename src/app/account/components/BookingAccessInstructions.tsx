"use client";

import { useEffect, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/lib/auth-context";

type LoadResult =
  | { bookingId: string; userId: string; kind: "empty" }
  | {
      bookingId: string;
      userId: string;
      kind: "ready";
      instructions: string;
      exactLocation: { lat: number; lng: number } | null;
    }
  | { bookingId: string; userId: string; kind: "error" };

type Props = {
  bookingId: string;
  status: string;
};

export default function BookingAccessInstructions({ bookingId, status }: Props) {
  const { user } = useAuth();
  const [result, setResult] = useState<LoadResult | null>(null);
  const [retry, setRetry] = useState(0);
  const userId = user?.uid ?? "";
  const currentResult = result?.bookingId === bookingId && result.userId === userId ? result : null;

  useEffect(() => {
    if (status !== "approved" || !userId) return;
    let active = true;

    getDoc(doc(db, "bookingPrivate", bookingId))
      .then((snapshot) => {
        if (!active) return;
        if (!snapshot.exists()) {
          setResult({ bookingId, userId, kind: "empty" });
          return;
        }
        const data = snapshot.data();
        const instructions = data.accessInstructions === undefined ? "" : data.accessInstructions;
        if (typeof instructions !== "string" || instructions.length > 2000) {
          throw new Error("Private arrival instructions are invalid.");
        }
        const hasLatitude = data.exactLat !== undefined;
        const hasLongitude = data.exactLng !== undefined;
        if (hasLatitude !== hasLongitude) throw new Error("Private arrival coordinates are incomplete.");
        const exactLocation = hasLatitude && hasLongitude
          ? { lat: data.exactLat, lng: data.exactLng }
          : null;
        if (exactLocation && (
          typeof exactLocation.lat !== "number" ||
          typeof exactLocation.lng !== "number" ||
          !Number.isFinite(exactLocation.lat) ||
          !Number.isFinite(exactLocation.lng) ||
          exactLocation.lat < -90 ||
          exactLocation.lat > 90 ||
          exactLocation.lng < -180 ||
          exactLocation.lng > 180
        )) {
          throw new Error("Private arrival coordinates are invalid.");
        }
        setResult(instructions.trim() || exactLocation
          ? { bookingId, userId, kind: "ready", instructions, exactLocation }
          : { bookingId, userId, kind: "empty" });
      })
      .catch((error: unknown) => {
        console.error("[RVNB] Could not load private arrival information", error);
        if (active) setResult({ bookingId, userId, kind: "error" });
      });

    return () => {
      active = false;
    };
  }, [bookingId, retry, status, userId]);

  if (status !== "approved" || !userId) return null;
  if (!currentResult || currentResult.kind === "empty") {
    return currentResult?.kind === "empty"
      ? null
      : <p role="status">Loading private arrival information…</p>;
  }
  if (currentResult.kind === "error") {
    return (
      <p role="alert">
        Couldn&apos;t load private arrival information.{" "}
        <button type="button" onClick={() => setRetry((count) => count + 1)}>Try again</button>
      </p>
    );
  }

  const { instructions, exactLocation } = currentResult;
  return (
    <section aria-label="Private arrival information">
      {exactLocation && (
        <p>
          <a
            href={`https://www.google.com/maps?q=${exactLocation.lat},${exactLocation.lng}`}
            target="_blank"
            rel="noreferrer"
          >
            Open exact arrival location in Google Maps
          </a>
        </p>
      )}
      {instructions && (
        <details>
          <summary>Private arrival instructions</summary>
          <p style={{ whiteSpace: "pre-wrap" }}>{instructions}</p>
        </details>
      )}
    </section>
  );
}
