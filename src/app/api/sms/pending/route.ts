/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getPendingNotifications, clearNotifications } from "@/lib/sms-queue";
import { storeTokens } from "@/lib/token-store";

// Web app polls this to get SMS notifications (already processed server-side)
export async function GET() {
  const session = await auth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Keep tokens fresh for SMS handler on every poll
  const accessToken = (session as any).accessToken;
  const refreshToken = (session as any).refreshToken;
  const expiresAt = (session as any).expiresAt;
  if (accessToken) {
    storeTokens(accessToken, refreshToken, expiresAt);
  }

  const notifications = getPendingNotifications();
  return NextResponse.json({ notifications });
}

// Web app calls this to acknowledge displayed notifications
export async function POST(req: Request) {
  const session = await auth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { ids } = await req.json();
  if (ids && Array.isArray(ids)) {
    clearNotifications(ids);
  }
  return NextResponse.json({ success: true });
}
