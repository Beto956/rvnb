import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  where,
  type Firestore,
  type QueryDocumentSnapshot,
} from "firebase/firestore";

export const CONVERSATION_PAGE_SIZE = 50;

export type ConversationSummary = {
  id: string;
  contextType: "booking" | "spot_response";
  bookingId: string;
  requestId: string;
  listingId: string;
  guestId: string;
  hostId: string;
  lastMessageText: string;
  unreadCounts: Record<string, number>;
  lastMessageAt: number;
};

export function timestampMillis(value: unknown): number {
  if (value && typeof value === "object" && "toMillis" in value && typeof value.toMillis === "function") {
    const millis = value.toMillis();
    return Number.isFinite(millis) ? millis : 0;
  }
  return 0;
}

// Both participant roles are queried newest-first so the limit never hides a recent thread.
export function conversationRoleQueries(db: Firestore, uid: string, pageSize: number) {
  const conversations = collection(db, "conversations");
  const safePageSize = Number.isInteger(pageSize) && pageSize > 0 ? pageSize : CONVERSATION_PAGE_SIZE;
  return (["guestId", "hostId"] as const).map((field) => query(
    conversations,
    where(field, "==", uid),
    orderBy("lastMessageAt", "desc"),
    limit(safePageSize),
  ));
}

// Legacy documents do not match the ordered lastMessageAt query because the sort field is absent.
// A bounded fallback query discovers those participants without a migration.
export function conversationRoleFallbackQueries(db: Firestore, uid: string, pageSize: number) {
  const conversations = collection(db, "conversations");
  const safePageSize = Number.isInteger(pageSize) && pageSize > 0 ? pageSize : CONVERSATION_PAGE_SIZE;
  return (["guestId", "hostId"] as const).map((field) => query(
    conversations,
    where(field, "==", uid),
    limit(safePageSize),
  ));
}

export function normalizeConversation(id: string, data: Record<string, unknown>): ConversationSummary {
  return {
    id,
    contextType: data.contextType === "spot_response" ? "spot_response" : "booking",
    bookingId: typeof data.bookingId === "string" ? data.bookingId : "",
    requestId: typeof data.requestId === "string" ? data.requestId : "",
    listingId: typeof data.listingId === "string" ? data.listingId : "",
    guestId: typeof data.guestId === "string" ? data.guestId : "",
    hostId: typeof data.hostId === "string" ? data.hostId : "",
    lastMessageText: typeof data.lastMessageText === "string" ? data.lastMessageText : "",
    unreadCounts: data.unreadCounts && typeof data.unreadCounts === "object"
      ? data.unreadCounts as Record<string, number> : {},
    lastMessageAt: timestampMillis(data.lastMessageAt),
  };
}

export function mergeConversations(
  groups: ReadonlyArray<ReadonlyArray<ConversationSummary>>,
): ConversationSummary[] {
  const byId = new Map<string, ConversationSummary>();
  for (const group of groups) {
    for (const item of group) {
      const existing = byId.get(item.id);
      if (!existing || item.lastMessageAt > existing.lastMessageAt) byId.set(item.id, item);
    }
  }
  return [...byId.values()].sort((left, right) =>
    right.lastMessageAt - left.lastMessageAt || left.id.localeCompare(right.id));
}

export type ConversationPage = {
  items: ConversationSummary[];
  // True when either role query filled its page, so an additional page may exist.
  hasMore: boolean;
};

export async function loadConversationPage(db: Firestore, uid: string, pageSize: number): Promise<ConversationPage> {
  const allQueries = [
    ...conversationRoleQueries(db, uid, pageSize),
    ...conversationRoleFallbackQueries(db, uid, pageSize),
  ];
  const snapshots = await Promise.all(allQueries.map((item) => getDocs(item)));
  const groups = snapshots.map((snapshot) => snapshot.docs.map((entry: QueryDocumentSnapshot) =>
    normalizeConversation(entry.id, entry.data() as Record<string, unknown>)));
  const merged = mergeConversations(groups);
  return {
    items: merged.slice(0, pageSize),
    hasMore: snapshots.some((snapshot) => snapshot.size >= pageSize),
  };
}

// Documents that predate `lastMessageAt` are excluded by the ordered queries; a direct link
// still resolves them through a participant-authorized single-document read.
export async function loadConversationById(db: Firestore, uid: string, conversationId: string): Promise<ConversationSummary | null> {
  if (!conversationId || conversationId.includes("/")) return null;
  const snapshot = await getDoc(doc(db, "conversations", conversationId));
  if (!snapshot.exists()) return null;
  const summary = normalizeConversation(snapshot.id, snapshot.data() as Record<string, unknown>);
  return summary.guestId === uid || summary.hostId === uid ? summary : null;
}
