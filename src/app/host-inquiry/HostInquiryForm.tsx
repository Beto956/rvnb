"use client";

import Link from "next/link";
import { useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { submitProspectiveHostInquiry, type ProspectiveHostInquiryInput } from "@/lib/prospective-host-inquiry";
import styles from "./page.module.css";

export default function HostInquiryForm() {
  const { user, loading } = useAuth();
  const [city, setCity] = useState("");
  const [region, setRegion] = useState("");
  const [propertyType, setPropertyType] = useState<ProspectiveHostInquiryInput["propertyType"]>("rv_space");
  const [message, setMessage] = useState("");
  const [inquiryId, setInquiryId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !user.emailVerified) return;
    setSubmitting(true);
    setError("");
    const requestId = inquiryId || crypto.randomUUID();
    setInquiryId(requestId);
    try {
      await submitProspectiveHostInquiry({
        inquiryId: requestId,
        city,
        region,
        propertyType,
        message,
      });
      setSubmitted(true);
    } catch (submitError: unknown) {
      console.error("[RVNB] Prospective-host inquiry failed", submitError);
      setError("Your inquiry could not be submitted. Please retry without changing its details.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <p role="status">Checking your sign-in…</p>;
  if (!user) {
    return <p>
      <Link href={`/login?next=${encodeURIComponent("/host-inquiry")}`}>Sign in</Link> with a verified account to send a private inquiry.
    </p>;
  }
  if (!user.emailVerified) {
    return <p>
      Verify your account email before sending an inquiry. Visit <Link href="/account">My Account</Link> to review verification options.
    </p>;
  }
  if (submitted) {
    return <p role="status">Your private inquiry has been sent for owner review. This does not create a listing or guarantee a response.</p>;
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      <label>
        City
        <input value={city} maxLength={100} onChange={(event) => { setCity(event.target.value); setInquiryId(""); }} required />
      </label>
      <label>
        State or region
        <input value={region} maxLength={80} onChange={(event) => { setRegion(event.target.value); setInquiryId(""); }} required />
      </label>
      <label>
        Property type
        <select value={propertyType} onChange={(event) => { setPropertyType(event.target.value as ProspectiveHostInquiryInput["propertyType"]); setInquiryId(""); }}>
          <option value="rv_space">Private RV space</option>
          <option value="rv_park">RV park or campground</option>
          <option value="other">Other property</option>
        </select>
      </label>
      <label>
        How might the space work for RV travelers?
        <textarea value={message} maxLength={1200} rows={5} onChange={(event) => { setMessage(event.target.value); setInquiryId(""); }} required />
      </label>
      <p className={styles.notice}>
        Use only a general city or region. Do not include an exact address,
        gate code, private arrival instructions, or other sensitive information.
        RVNB will use your verified account email for this private inquiry.
      </p>
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={submitting}>
        {submitting ? "Sending…" : "Send private inquiry"}
      </button>
    </form>
  );
}
