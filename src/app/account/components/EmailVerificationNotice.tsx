"use client";

import { useState } from "react";
import { sendEmailVerification } from "firebase/auth";
import { useAuth } from "@/lib/auth-context";
import styles from "./EmailVerificationNotice.module.css";

export default function EmailVerificationNotice() {
  const { user, refreshUser } = useAuth();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  if (!user || user.emailVerified) return null;

  async function resend() {
    if (!user) return;
    setBusy(true);
    setMessage("");
    try {
      await sendEmailVerification(user);
      setMessage("Verification email sent. Check your inbox and spam folder.");
    } catch (error) {
      console.error("[RVNB] verification email resend failed", error);
      setMessage("We couldn't send the verification email. Please try again later.");
    } finally {
      setBusy(false);
    }
  }

  async function checkStatus() {
    setBusy(true);
    setMessage("");
    try {
      const refreshedUser = await refreshUser();
      setMessage(refreshedUser?.emailVerified
        ? "Your email is verified."
        : "Verification is not confirmed yet. Open the link in your email, then check again.");
    } catch (error) {
      console.error("[RVNB] verification status refresh failed", error);
      setMessage("We couldn't refresh your verification status. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.notice} aria-labelledby="email-verification-title">
      <div>
        <h2 id="email-verification-title">Verify your email</h2>
        <p>Verify your email to create or edit listings and send booking inquiries.</p>
        {message && <p className={styles.status} role="status" aria-live="polite">{message}</p>}
      </div>
      <div className={styles.actions}>
        <button type="button" onClick={resend} disabled={busy}>
          {busy ? "Please wait…" : "Resend verification"}
        </button>
        <button type="button" onClick={checkStatus} disabled={busy}>
          I verified my email
        </button>
      </div>
    </section>
  );
}
