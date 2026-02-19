/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { processChat } from "@/lib/chat-engine";
import { storeTokens } from "@/lib/token-store";

export const maxDuration = 120; // browser-use tasks can take up to ~60s

export async function POST(req: NextRequest) {
  const session = await auth();

  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const accessToken = (session as any).accessToken;
  if (!accessToken) {
    return NextResponse.json(
      { error: "No access token. Please sign in again." },
      { status: 401 }
    );
  }

  // Store tokens so SMS handler can use them
  storeTokens(accessToken, (session as any).refreshToken, (session as any).expiresAt);

  const { messages } = await req.json();

  try {
    const userEmail = session.user?.email || null;
      const result = await processChat(messages, accessToken, userEmail);

    return NextResponse.json({
      message: result.message,
      toolResults: result.toolResults,
    });
  } catch (err: any) {
    console.error("Chat API error:", err);
    return NextResponse.json(
      { error: err.message || "Internal server error" },
      { status: 500 }
    );
  }
}
