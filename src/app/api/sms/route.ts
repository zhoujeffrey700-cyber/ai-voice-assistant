import { NextRequest, NextResponse } from "next/server";
import { addToConversation, getConversation, addSmsNotification } from "@/lib/sms-queue";
import { processChat } from "@/lib/chat-engine";
import { getValidAccessToken } from "@/lib/token-store";
import twilio from "twilio";

async function processAndReply(from: string, userText: string) {
  try {
    const accessToken = await getValidAccessToken();
    console.log(`[SMS] Processing message from ${from}, has token: ${!!accessToken}`);

    const history = getConversation(from);

    const result = await processChat(
      history.map((m) => ({ role: m.role, content: m.content })),
      accessToken
    );

    const replyText = result.message || "Sorry, I couldn't process that.";
    console.log(`[SMS] AI response: ${replyText.slice(0, 100)}...`);

    // Store assistant reply in conversation history
    addToConversation(from, "assistant", replyText);

    // Notify frontend about the assistant reply
    addSmsNotification({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      from,
      body: replyText,
      timestamp: Date.now(),
      role: "assistant",
      toolResults: result.toolResults.length > 0 ? result.toolResults : undefined,
    });

    // Send the reply back via Twilio SMS
    const accountSid = process.env.TWILIO_ACCOUNT_SID;
    const authToken = process.env.TWILIO_AUTH_TOKEN;
    const fromNumber = process.env.TWILIO_PHONE_NUMBER;

    if (accountSid && authToken && fromNumber) {
      const client = twilio(accountSid, authToken);
      await client.messages.create({
        body: replyText,
        from: fromNumber,
        to: from,
      });
      console.log(`[SMS] Replied to ${from}`);
    } else {
      console.error("[SMS] Twilio credentials not configured, could not reply");
    }
  } catch (err) {
    console.error("[SMS] Processing error:", err);
  }
}

// Twilio sends POST with form-encoded data when an SMS arrives
export async function POST(req: NextRequest) {
  const formData = await req.formData();
  const from = formData.get("From") as string;
  const body = formData.get("Body") as string;

  if (!from || !body) {
    return new NextResponse("<Response></Response>", {
      headers: { "Content-Type": "text/xml" },
    });
  }

  const userText = body.trim();
  console.log(`[SMS] Received from ${from}: ${userText}`);

  // Add user message to conversation history
  addToConversation(from, "user", userText);

  // Notify frontend about the incoming SMS
  addSmsNotification({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    from,
    body: userText,
    timestamp: Date.now(),
    role: "user",
  });

  // Fire-and-forget: process in background, don't block Twilio response
  processAndReply(from, userText).catch((err) =>
    console.error("[SMS] Background processing failed:", err)
  );

  // Respond to Twilio immediately with empty TwiML
  return new NextResponse("<Response></Response>", {
    headers: { "Content-Type": "text/xml" },
  });
}
