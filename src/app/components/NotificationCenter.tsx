"use client";

import { useEffect, useRef, useState } from "react";
import {
  collection,
  doc,
  getCountFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type Timestamp,
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { db, functions } from "@/lib/firebase";
import styles from "./NotificationCenter.module.css";

type NotificationItem = {
  id: string;
  type: string;
  entityId: string;
  title: string;
  body: string;
  readAt: Timestamp | null;
  createdAt: Timestamp;
};

type NotificationFeed = {
  uid: string;
  items: NotificationItem[];
  unreadCount: number;
  isLoading: boolean;
  error: string;
};

function notificationHref(type: string, entityId: string): string {
  if (type.startsWith("booking_")) return "/account/requests";
  if (type === "spot_response") return "/account/requests";
  if (type === "message") return `/messages?conversationId=${encodeURIComponent(entityId)}`;
  if (type.startsWith("account_")) return "/account";
  return "/account";
}

export default function NotificationCenter() {
  const { user, loading } = useAuth();
  const [feed, setFeed] = useState<NotificationFeed>({
    uid: "",
    items: [],
    unreadCount: 0,
    isLoading: true,
    error: "",
  });
  const [readingId, setReadingId] = useState("");
  const verificationRecordedUid = useRef("");
  const visibleFeed = user?.uid === feed.uid
    ? feed
    : { uid: user?.uid ?? "", items: [], unreadCount: 0, isLoading: true, error: "" };

  useEffect(() => {
    if (!user || loading || !user.emailVerified) return;
    if (verificationRecordedUid.current === user.uid) return;
    verificationRecordedUid.current = user.uid;
    const callable = httpsCallable(functions, "recordEmailVerified");
    callable({}).catch((failure: unknown) => {
      console.error("[RVNB] Verified-account activity could not be recorded", failure);
      if (verificationRecordedUid.current === user.uid) verificationRecordedUid.current = "";
      setFeed((previous) => ({
        uid: user.uid,
        items: previous.uid === user.uid ? previous.items : [],
        unreadCount: previous.uid === user.uid ? previous.unreadCount : 0,
        isLoading: previous.uid === user.uid ? previous.isLoading : false,
        error: "Verified-account activity could not be recorded.",
      }));
    });
  }, [loading, user, verificationRecordedUid]);

  useEffect(() => {
    if (!user || loading) return;

    let active = true;
    let countRequest = 0;
    const notifications = collection(db, "notifications");
    const recentQuery = query(
      notifications,
      where("recipientId", "==", user.uid),
      orderBy("createdAt", "desc"),
      limit(20),
    );
    const unreadQuery = query(
      notifications,
      where("recipientId", "==", user.uid),
      where("readAt", "==", null),
    );
    const unsubscribe = onSnapshot(recentQuery, (snapshot) => {
      if (!active) return;
      const items = snapshot.docs.map((entry) => ({
        id: entry.id,
        ...(entry.data() as Omit<NotificationItem, "id">),
      }));
      setFeed((previous) => ({
        uid: user.uid,
        items,
        unreadCount: previous.uid === user.uid ? previous.unreadCount : 0,
        isLoading: false,
        error: "",
      }));
      const requestNumber = ++countRequest;
      getCountFromServer(unreadQuery).then((countSnapshot) => {
        if (active && requestNumber === countRequest) {
          setFeed((previous) => previous.uid === user.uid
            ? { ...previous, unreadCount: countSnapshot.data().count }
            : previous);
        }
      }).catch((failure: unknown) => {
        console.error("[RVNB] Unread notification count failed", failure);
        if (active) {
          setFeed((previous) => previous.uid === user.uid
            ? { ...previous, error: "Unread count is temporarily unavailable." }
            : previous);
        }
      });
    }, (failure) => {
      console.error("[RVNB] Notifications could not be loaded", failure);
      if (active) {
        setFeed((previous) => previous.uid === user.uid
          ? { ...previous, isLoading: false, error: "Notifications could not be loaded. Try again later." }
          : { uid: user.uid, items: [], unreadCount: 0, isLoading: false, error: "Notifications could not be loaded. Try again later." });
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [loading, user]);

  async function markRead(item: NotificationItem) {
    if (item.readAt || readingId) return;
    setReadingId(item.id);
    setFeed((previous) => previous.uid === user?.uid
      ? { ...previous, error: "" }
      : previous);
    try {
      await updateDoc(doc(db, "notifications", item.id), { readAt: serverTimestamp() });
    } catch (failure) {
      console.error("[RVNB] Notification could not be marked read", failure);
      setFeed((previous) => previous.uid === user?.uid
        ? { ...previous, error: "This notification could not be marked read." }
        : previous);
    } finally {
      setReadingId("");
    }
  }

  if (!user || loading) return null;

  return (
    <details className={styles.root}>
      <summary className={styles.trigger} aria-label={`Notifications, ${visibleFeed.unreadCount} unread`}>
        Notifications
        {visibleFeed.unreadCount > 0 && <span className={styles.count}>{visibleFeed.unreadCount > 99 ? "99+" : visibleFeed.unreadCount}</span>}
      </summary>
      <section className={styles.panel} aria-label="Notifications">
        <h2 className={styles.heading}>Notifications</h2>
        {visibleFeed.error && <p className={styles.error} role="alert">{visibleFeed.error}</p>}
        {visibleFeed.isLoading && <p className={styles.empty}>Loading notifications…</p>}
        {!visibleFeed.isLoading && !visibleFeed.items.length && !visibleFeed.error && <p className={styles.empty}>You&apos;re all caught up.</p>}
        {visibleFeed.items.length > 0 && (
          <ul className={styles.list}>
            {visibleFeed.items.map((item) => (
              <li key={item.id} className={item.readAt ? styles.read : styles.unread}>
                <Link href={notificationHref(item.type, item.entityId)} className={styles.itemLink}>
                  <strong>{item.title}</strong>
                  <span>{item.body}</span>
                </Link>
                {!item.readAt && (
                  <button
                    type="button"
                    className={styles.readButton}
                    disabled={Boolean(readingId)}
                    onClick={() => void markRead(item)}
                  >
                    {readingId === item.id ? "Saving…" : "Mark read"}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </details>
  );
}
