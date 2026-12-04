import { httpsCallable } from "firebase/functions";
import { functions } from "@/lib/firebase";

export async function getOrCreateConversation(bookingId: string): Promise<string> {
  const callable = httpsCallable<{ bookingId: string }, { conversationId: string }>(
    functions,
    "getOrCreateConversation",
  );
  return (await callable({ bookingId })).data.conversationId;
}

export async function getOrCreateSpotConversation(responseId: string): Promise<string> {
  const callable = httpsCallable<{ responseId: string }, { conversationId: string }>(
    functions,
    "getOrCreateSpotConversation",
  );
  return (await callable({ responseId })).data.conversationId;
}

export async function sendMarketplaceMessage(
  conversationId: string,
  messageId: string,
  body: string,
): Promise<{ messageId: string; duplicate: boolean }> {
  const callable = httpsCallable<
    { conversationId: string; messageId: string; body: string },
    { messageId: string; duplicate: boolean }
  >(functions, "sendMessage");
  return (await callable({ conversationId, messageId, body })).data;
}

export async function markMarketplaceConversationRead(conversationId: string): Promise<void> {
  const callable = httpsCallable<
    { conversationId: string },
    { conversationId: string; read: boolean }
  >(functions, "markConversationRead");
  await callable({ conversationId });
}

export async function reportMarketplaceMessage(
  conversationId: string,
  messageId: string,
  reason: "harassment" | "spam" | "scam" | "private_information" | "other",
  details: string,
): Promise<{ reportId: string; duplicate: boolean }> {
  const callable = httpsCallable<
    { conversationId: string; messageId: string; reason: string; details: string },
    { reportId: string; duplicate: boolean }
  >(functions, "reportMessage");
  return (await callable({ conversationId, messageId, reason, details })).data;
}
