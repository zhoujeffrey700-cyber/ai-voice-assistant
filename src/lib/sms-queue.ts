import type { ToolResult } from "@/lib/chat-engine";

// Shared in-memory SMS queue
export interface SmsMessage {
  id: string;
  from: string;
  body: string;
  timestamp: number;
}

// Notifications for the frontend to display (both user SMS and assistant replies)
export interface SmsNotification {
  id: string;
  from: string;
  body: string;
  timestamp: number;
  role: "user" | "assistant";
  toolResults?: ToolResult[];
}

// Store conversation history per phone number for context
const conversationHistory: Map<string, Array<{ role: "user" | "assistant"; content: string }>> = new Map();

// Using globalThis to persist across hot reloads in dev
const globalQueue = globalThis as typeof globalThis & {
  __smsQueue?: SmsMessage[];
  __smsConversations?: Map<string, Array<{ role: "user" | "assistant"; content: string }>>;
  __smsNotifications?: SmsNotification[];
};

if (!globalQueue.__smsQueue) {
  globalQueue.__smsQueue = [];
}
if (!globalQueue.__smsConversations) {
  globalQueue.__smsConversations = conversationHistory;
}
if (!globalQueue.__smsNotifications) {
  globalQueue.__smsNotifications = [];
}

// Legacy queue functions (kept for backward compat)
export function getPendingMessages(): SmsMessage[] {
  return globalQueue.__smsQueue!;
}

export function clearMessages(ids: string[]): void {
  const queue = globalQueue.__smsQueue!;
  for (const id of ids) {
    const idx = queue.findIndex((m) => m.id === id);
    if (idx !== -1) queue.splice(idx, 1);
  }
}

export function addMessage(msg: SmsMessage): void {
  globalQueue.__smsQueue!.push(msg);
}

// Notification queue — frontend polls this to display SMS activity
export function addSmsNotification(notification: SmsNotification): void {
  globalQueue.__smsNotifications!.push(notification);
}

export function getPendingNotifications(): SmsNotification[] {
  return [...globalQueue.__smsNotifications!];
}

export function clearNotifications(ids: string[]): void {
  const notifs = globalQueue.__smsNotifications!;
  for (const id of ids) {
    const idx = notifs.findIndex((n) => n.id === id);
    if (idx !== -1) notifs.splice(idx, 1);
  }
}

// Conversation history
export function getConversation(phone: string): Array<{ role: "user" | "assistant"; content: string }> {
  return globalQueue.__smsConversations!.get(phone) || [];
}

export function addToConversation(phone: string, role: "user" | "assistant", content: string): void {
  const convos = globalQueue.__smsConversations!;
  if (!convos.has(phone)) {
    convos.set(phone, []);
  }
  const history = convos.get(phone)!;
  history.push({ role, content });
  // Keep last 20 messages per phone number
  if (history.length > 20) {
    history.splice(0, history.length - 20);
  }
}
