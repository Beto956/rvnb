"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/lib/auth-context";
import {
  CONVERSATION_PAGE_SIZE,
  loadConversationById,
  loadConversationPage,
  type ConversationSummary,
} from "@/lib/conversation-list";
import {
  getOrCreateConversation,
  getOrCreateSpotConversation,
  markMarketplaceConversationRead,
  reportMarketplaceMessage,
  sendMarketplaceMessage,
} from "@/lib/messaging";
import AuthNav from "../../components/authnav";
import styles from "./page.module.css";

type Conversation = ConversationSummary;

type Message = {
  id: string;
  senderId: string;
  body: string;
  createdAt: number;
};

function timestampValue(value: unknown): number {
  if (value && typeof value === "object" && "toMillis" in value && typeof value.toMillis === "function") {
    return value.toMillis();
  }
  return 0;
}

function AccountMessagesContent() {
  const router = useRouter();
  const params = useSearchParams();
  const bookingId = params.get("bookingId")?.trim() || "";
  const responseId = params.get("responseId")?.trim() || "";
  const selectedId = params.get("conversationId")?.trim() || "";
  const { user, loading } = useAuth();
  const currentUid = user?.uid || "";
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [hasMoreConversations, setHasMoreConversations] = useState(false);
  const [conversationPageSize, setConversationPageSize] = useState(CONVERSATION_PAGE_SIZE);
  const [listOwnerUid, setListOwnerUid] = useState("");
  const [conversationsState, setConversationsState] = useState<"loading" | "ready" | "error">("loading");
  const [conversationError, setConversationError] = useState("");
  const [openingError, setOpeningError] = useState("");
  const [listAttempt, setListAttempt] = useState(0);
  const listOwnerUidRef = useRef("");
  const [opening, setOpening] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [messagesState, setMessagesState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [messagesError, setMessagesError] = useState("");
  const [messageAttempt, setMessageAttempt] = useState(0);
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [sendMessage, setSendMessage] = useState("");
  const [reportId, setReportId] = useState("");
  const [reportReason, setReportReason] = useState<"harassment" | "spam" | "scam" | "private_information" | "other">("other");
  const [reportDetails, setReportDetails] = useState("");
  const [reportMessage, setReportMessage] = useState("");
  const [directConversation, setDirectConversation] = useState<ConversationSummary | null>(null);
  const [directConversationState, setDirectConversationState] = useState<"idle" | "loading" | "ready" | "unavailable">("idle");
  const visibleConversations = useMemo(
    () => listOwnerUid === currentUid ? conversations : [],
    [conversations, currentUid, listOwnerUid],
  );
  const selectedConversation = visibleConversations.find((item) => item.id === selectedId)
    || (directConversation?.id === selectedId ? directConversation : null);
  const activeConversationId = selectedConversation?.id || "";
  const unreadTotal = useMemo(() => user
    ? visibleConversations.reduce((sum, item) => sum + (Number.isInteger(item.unreadCounts?.[user.uid])
      ? item.unreadCounts[user.uid] : 0), 0)
    : 0, [user, visibleConversations]);

  useEffect(() => {
    if (loading || !currentUid) {
      if (!loading) setConversationsState("ready");
      return;
    }
    let active = true;
    setConversationsState("loading");
    setConversationError("");
    if (listOwnerUidRef.current !== currentUid) {
      listOwnerUidRef.current = currentUid;
      setListOwnerUid("");
      setConversations([]);
      setHasMoreConversations(false);
    }
    loadConversationPage(db, currentUid, conversationPageSize).then((page) => {
      if (active) {
        setConversations(page.items);
        setHasMoreConversations(page.hasMore);
        setListOwnerUid(currentUid);
        setConversationsState("ready");
      }
    }).catch((error: unknown) => {
      console.error("[RVNB] Marketplace conversation list failed", error);
      if (active) {
        setConversationError("Conversations could not be loaded.");
        setConversationsState("error");
      }
    });
    return () => { active = false; };
  }, [currentUid, loading, listAttempt, conversationPageSize]);

  useEffect(() => {
    if (!currentUid || !selectedId) {
      setDirectConversation(null);
      setDirectConversationState("idle");
      return;
    }
    if (visibleConversations.some((item) => item.id === selectedId)) {
      setDirectConversation(null);
      setDirectConversationState("idle");
      return;
    }
    let active = true;
    setDirectConversationState("loading");
    loadConversationById(db, currentUid, selectedId).then((conversation) => {
      if (active) {
        setDirectConversation(conversation);
        setDirectConversationState(conversation ? "ready" : "unavailable");
      }
    }).catch((error: unknown) => {
      console.error("[RVNB] Direct conversation lookup failed", error);
      if (active) {
        setDirectConversation(null);
        setDirectConversationState("unavailable");
      }
    });
    return () => { active = false; };
  }, [currentUid, selectedId, visibleConversations]);

  useEffect(() => {
    if ((!bookingId && !responseId) || loading || !user) return;
    let active = true;
    setOpening(true);
    setOpeningError("");
    const openConversation = bookingId
      ? getOrCreateConversation(bookingId)
      : getOrCreateSpotConversation(responseId);
    openConversation.then((conversationId) => {
      if (active) {
        setListAttempt((value) => value + 1);
        router.replace(`/account/messages?conversationId=${encodeURIComponent(conversationId)}`);
      }
    }).catch((error: unknown) => {
      console.error("[RVNB] Marketplace conversation authorization failed", error);
      if (active) setOpeningError("You can message only a participant in an eligible Request a Spot response or booking.");
    }).finally(() => { if (active) setOpening(false); });
    return () => { active = false; };
  }, [bookingId, loading, responseId, router, user]);

  useEffect(() => {
    if (!currentUid || !activeConversationId) {
      setMessages([]);
      setMessagesState("idle");
      return;
    }
    let active = true;
    setMessagesState("loading");
    setMessagesError("");
    getDocs(query(
      collection(db, "conversations", activeConversationId, "messages"),
      orderBy("createdAt", "desc"),
      limit(100),
    )).then(async (snapshot) => {
      if (!active) return;
      setMessages(snapshot.docs.map((entry) => {
        const data = entry.data();
        return {
          id: entry.id,
          senderId: typeof data.senderId === "string" ? data.senderId : "",
          body: typeof data.body === "string" ? data.body : "",
          createdAt: timestampValue(data.createdAt),
        };
      }).reverse());
      setMessagesState("ready");
      const unread = selectedConversation?.unreadCounts?.[currentUid] || 0;
      if (unread > 0) {
        try {
          await markMarketplaceConversationRead(activeConversationId);
          if (active) setListAttempt((value) => value + 1);
        } catch (error) {
          console.error("[RVNB] Conversation read state update failed", error);
          if (active) setMessagesError("Messages loaded, but the unread state could not be updated.");
        }
      }
    }).catch((error: unknown) => {
      console.error("[RVNB] Marketplace messages load failed", error);
      if (active) {
        setMessagesError("Messages could not be loaded.");
        setMessagesState("error");
      }
    });
    return () => { active = false; };
  }, [activeConversationId, currentUid, messageAttempt, selectedConversation?.unreadCounts]);

  useEffect(() => {
    setBody("");
    setReportId("");
    setReportMessage("");
  }, [selectedId]);

  async function submitMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedConversation || !body.trim()) return;
    setSending(true);
    setSendMessage("");
    try {
      await sendMarketplaceMessage(selectedConversation.id, crypto.randomUUID(), body);
      setBody("");
      setMessageAttempt((value) => value + 1);
      setListAttempt((value) => value + 1);
    } catch (error) {
      console.error("[RVNB] Marketplace message send failed", error);
      setSendMessage(error instanceof Error ? error.message : "Message could not be sent. Please retry.");
    } finally {
      setSending(false);
    }
  }

  async function submitReport(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedConversation || !reportId) return;
    try {
      await reportMarketplaceMessage(selectedConversation.id, reportId, reportReason, reportDetails);
      setReportMessage("Report sent for review.");
      setReportId("");
      setReportDetails("");
    } catch (error) {
      console.error("[RVNB] Message report submission failed", error);
      setReportMessage(error instanceof Error ? error.message : "Report could not be submitted.");
    }
  }

  if (loading) return <main className={styles.page}><p role="status">Checking your session…</p></main>;
  if (!user) return <main className={styles.page}><h1>Marketplace messages</h1><p>Sign in to view your private conversations.</p><Link href="/login">Sign in</Link></main>;

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <Link href="/" className={styles.brand}>RVNB</Link>
        <nav aria-label="Primary navigation">
          <Link href="/account">My Account</Link>
          <AuthNav />
        </nav>
      </header>
      <section className={styles.heading}>
        <p>PRIVATE MARKETPLACE MESSAGES</p>
        <h1>Messages</h1>
        <span aria-live="polite">{unreadTotal} unread</span>
      </section>
      <div className={styles.layout}>
        <aside className={styles.threadList} aria-label="Conversations">
          <h2>Your conversations</h2>
          {opening && <p role="status">{responseId && !bookingId ? "Opening Request a Spot conversation…" : "Opening booking conversation…"}</p>}
          {openingError && <p role="alert">{openingError}</p>}
          {conversationsState === "loading" ? <p role="status">Loading conversations…</p> :
            conversationsState === "error" ? <div role="alert"><p>{conversationError}</p><button type="button" onClick={() => setListAttempt((value) => value + 1)}>Retry</button></div> :
              conversations.length === 0 ? <p>No private conversations yet.</p> :
                visibleConversations.map((item) => {
                  const unread = Number.isInteger(item.unreadCounts?.[user.uid]) ? item.unreadCounts[user.uid] : 0;
                  return <Link key={item.id} className={item.id === selectedId ? styles.selected : ""} href={`/account/messages?conversationId=${encodeURIComponent(item.id)}`}>
                    <strong>{item.contextType === "spot_response"
                      ? "Request a Spot conversation"
                      : item.guestId === user.uid ? "Host conversation" : "Traveler conversation"}</strong>
                    <span>{item.lastMessageText || "No messages yet"}</span>
                    {unread > 0 && <span className={styles.unread}>{unread} unread</span>}
                  </Link>;
                })}
          {conversationsState === "ready" && hasMoreConversations && (
            <button type="button" onClick={() => setConversationPageSize((value) => value + CONVERSATION_PAGE_SIZE)}>
              Load older conversations
            </button>
          )}
        </aside>
        <section className={styles.thread} aria-label="Selected conversation" aria-live="polite">
          {!selectedId ? <div className={styles.empty}><h2>Select a conversation</h2><p>Marketplace messages are available to participants in an eligible booking or Request a Spot response.</p></div> :
            !selectedConversation ? directConversationState === "unavailable"
              ? <div role="status"><p>This conversation is unavailable.</p><button type="button" onClick={() => router.replace("/account/messages")}>Back to messages</button></div>
              : <p role="status">Loading conversation…</p> :
              <>
                <header className={styles.threadHeader}>
                  <h2>{selectedConversation.contextType === "spot_response"
                    ? "Request a Spot conversation"
                    : selectedConversation.guestId === user.uid ? "Conversation with host" : "Conversation with traveler"}</h2>
                  {selectedConversation.listingId && <Link href={`/listings/${encodeURIComponent(selectedConversation.listingId)}`}>View listing</Link>}
                </header>
                <div className={styles.messageList} aria-label="Messages">
                  {messagesState === "loading" ? <p role="status">Loading messages…</p> :
                    messagesState === "error" ? <div role="alert"><p>{messagesError}</p><button type="button" onClick={() => setMessageAttempt((value) => value + 1)}>Retry</button></div> :
                      messages.length === 0 ? <p className={styles.empty}>No messages yet. Keep communication relevant to this stay.</p> :
                        messages.map((message) => <article key={message.id} className={message.senderId === user.uid ? styles.ownMessage : styles.otherMessage}>
                          <p>{message.body}</p>
                          <small>{message.senderId === user.uid ? "You" : "Participant"} · {message.createdAt ? new Date(message.createdAt).toLocaleString() : "Just now"}</small>
                          {message.senderId !== user.uid && <button type="button" onClick={() => { setReportId(message.id); setReportMessage(""); }}>Report message</button>}
                        </article>)}
                </div>
                {reportId && <form className={styles.reportForm} onSubmit={submitReport}>
                  <label>Report reason<select value={reportReason} onChange={(event) => setReportReason(event.target.value as typeof reportReason)}>
                    <option value="harassment">Harassment</option><option value="spam">Spam</option><option value="scam">Scam or misleading content</option><option value="private_information">Private information</option><option value="other">Other</option>
                  </select></label>
                  <label>Additional details<textarea value={reportDetails} maxLength={500} onChange={(event) => setReportDetails(event.target.value)} /></label>
                  <button type="submit">Submit report</button><button type="button" onClick={() => setReportId("")}>Cancel</button>
                </form>}
                {reportMessage && <p role="status">{reportMessage}</p>}
                <form className={styles.compose} onSubmit={submitMessage}>
                  <label htmlFor="marketplace-message">Message (up to 2,000 characters)</label>
                  <textarea id="marketplace-message" value={body} maxLength={2000} onChange={(event) => setBody(event.target.value)} required />
                  {sendMessage && <p role="alert">{sendMessage}</p>}
                  <button type="submit" disabled={sending || !body.trim()}>{sending ? "Sending…" : "Send message"}</button>
                </form>
              </>}
        </section>
      </div>
    </main>
  );
}

export default function AccountMessagesPage() {
  return <Suspense fallback={<main className="p-8">Loading messages…</main>}><AccountMessagesContent /></Suspense>;
}
