"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { useVoice } from "@/hooks/use-voice";
import { Orb } from "@/components/orb";
import { Mic, MicOff, Send, VolumeX } from "lucide-react";
import { cn } from "@/lib/utils";

interface Message {
  role: "user" | "assistant";
  content: string;
  source?: "voice" | "text" | "sms";
  smsFrom?: string;
}

export function OrbAgent() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [textInput, setTextInput] = useState("");
  const [lastResponse, setLastResponse] = useState("");
  const [showTranscript, setShowTranscript] = useState(false);
  const [showFlash, setShowFlash] = useState(false);
  const [sentText, setSentText] = useState("");
  const messagesRef = useRef<Message[]>([]);
  const isProcessingRef = useRef(false);
  const speakRef = useRef<(text: string) => void>(() => {});
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    isProcessingRef.current = isProcessing;
  }, [isProcessing]);

  const sendMessage = useCallback(async (text: string) => {
    if (!text.trim() || isProcessingRef.current) return;

    const userMessage: Message = { role: "user", content: text };
    const newMessages = [...messagesRef.current, userMessage];
    setMessages(newMessages);
    messagesRef.current = newMessages;
    setIsProcessing(true);
    isProcessingRef.current = true;
    setLastResponse("");

    // Visual flash to confirm message received
    setShowFlash(true);
    setSentText(text);
    setTimeout(() => setShowFlash(false), 600);
    setTimeout(() => setSentText(""), 2000);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: newMessages.map((m) => ({
            role: m.role,
            content: m.content,
          })),
        }),
      });

      const data = await res.json();

      if (data.error) {
        const errorMsg: Message = {
          role: "assistant",
          content: `Sorry, there was an error: ${data.error}`,
        };
        setMessages((prev) => {
          const updated = [...prev, errorMsg];
          messagesRef.current = updated;
          return updated;
        });
        setLastResponse(errorMsg.content);
      } else {
        const assistantMsg: Message = {
          role: "assistant",
          content: data.message,
        };
        setMessages((prev) => {
          const updated = [...prev, assistantMsg];
          messagesRef.current = updated;
          return updated;
        });
        setLastResponse(data.message);

        // Handle tool results (auto-open tabs/links)
        if (data.toolResults && data.toolResults.length > 0) {
          for (const tr of data.toolResults) {
            if (tr.action === "open_tab" && tr.result?.url) {
              const a = document.createElement("a");
              a.href = tr.result.url;
              a.target = "_blank";
              a.rel = "noopener noreferrer";
              document.body.appendChild(a);
              a.click();
              document.body.removeChild(a);
            }
            if (tr.result?.link) {
              const a = document.createElement("a");
              a.href = tr.result.link;
              a.target = "_blank";
              a.rel = "noopener noreferrer";
              document.body.appendChild(a);
              a.click();
              document.body.removeChild(a);
            }
          }
        }

        // Speak the response
        if (data.message) {
          speakRef.current(data.message);
        }
      }
    } catch {
      const errorMsg: Message = {
        role: "assistant",
        content: "Sorry, I had trouble connecting. Please try again.",
      };
      setMessages((prev) => [...prev, errorMsg]);
      setLastResponse(errorMsg.content);
    } finally {
      setIsProcessing(false);
      isProcessingRef.current = false;
    }
  }, []);

  // Poll for SMS notifications
  useEffect(() => {
    const pollSms = async () => {
      try {
        const res = await fetch("/api/sms/pending");
        if (!res.ok) return;

        const { notifications } = await res.json();
        if (!notifications || notifications.length === 0) return;

          for (const notif of notifications) {
            const msg: Message = {
              role: notif.role,
              content: notif.body,
              source: "sms",
              smsFrom: notif.from,
            };
            setMessages((prev) => {
              const updated = [...prev, msg];
              messagesRef.current = updated;
              return updated;
            });

            if (notif.role === "user") {
              // Flash + show sent text for incoming SMS user messages
              setShowFlash(true);
              setSentText(`SMS from ${notif.from}: ${notif.body}`);
              setTimeout(() => setShowFlash(false), 600);
              setTimeout(() => setSentText(""), 2000);
              // Show processing state while waiting for assistant reply
              setIsProcessing(true);
              isProcessingRef.current = true;
            }

            if (notif.role === "assistant") {
              setLastResponse(notif.body);
              setIsProcessing(false);
              isProcessingRef.current = false;
              // Speak the assistant response aloud
              if (notif.body) {
                speakRef.current(notif.body);
              }
            }

            if (notif.toolResults && notif.toolResults.length > 0) {
              for (const tr of notif.toolResults) {
                if (tr.action === "open_tab" && tr.result?.url) {
                  const a = document.createElement("a");
                  a.href = tr.result.url;
                  a.target = "_blank";
                  a.rel = "noopener noreferrer";
                  document.body.appendChild(a);
                  a.click();
                  document.body.removeChild(a);
                }
                if (tr.result?.link) {
                  const a = document.createElement("a");
                  a.href = tr.result.link;
                  a.target = "_blank";
                  a.rel = "noopener noreferrer";
                  document.body.appendChild(a);
                  a.click();
                  document.body.removeChild(a);
                }
              }
            }
          }

        await fetch("/api/sms/pending", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ids: notifications.map((n: { id: string }) => n.id),
          }),
        });
      } catch {
        // Ignore poll errors
      }
    };

    const interval = setInterval(pollSms, 3000);
    return () => clearInterval(interval);
  }, []);

  const {
    isListening,
    isSpeaking,
    transcript,
    supported,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
  } = useVoice({ onTranscript: sendMessage });

  useEffect(() => {
    speakRef.current = speak;
  }, [speak]);

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (textInput.trim()) {
      sendMessage(textInput);
      setTextInput("");
    }
  };

  // Determine orb state
  const orbState = isSpeaking
    ? "speaking"
    : isProcessing
      ? "processing"
      : isListening
        ? "listening"
        : "idle";

  const statusText = isSpeaking
    ? "Speaking..."
    : isProcessing
      ? "Thinking..."
      : isListening
        ? "Listening..."
        : "Ready";

    return (
      <div className="relative flex flex-col items-center justify-center h-full bg-[#0a0a0f] overflow-hidden select-none">
      {/* Orb canvas — takes center area */}
      <div className="absolute inset-0">
        <Orb state={orbState} />
      </div>

      {/* Flash on message send */}
      {showFlash && (
        <div className="absolute inset-0 z-[5] pointer-events-none">
          <div className="absolute inset-0 bg-cyan-400/10 animate-[flash_0.6s_ease-out_forwards]" />
        </div>
      )}

        {/* Title */}
        <div className="absolute z-10 top-8 left-0 right-0">
          <h1 className="text-center text-lg font-light tracking-wide text-white/60">
            AI Assistant
          </h1>
        </div>

      {/* Status label */}
    <div className="relative z-10 mt-auto mb-2">
      <p className="text-xs tracking-[0.3em] uppercase text-white/40 text-center">
        {statusText}
      </p>
    </div>

    {/* Sent message confirmation */}
    {sentText && (
      <div className="relative z-10 max-w-lg px-6 mb-2 animate-[flash_2s_ease-out_forwards]">
        <p className="text-center text-xs text-cyan-300/50 italic truncate">
          &quot;{sentText}&quot;
        </p>
      </div>
    )}

      {/* Response text overlay */}
      {lastResponse && (
        <div
          className="relative z-10 max-w-lg px-6 mb-4 cursor-pointer"
          onClick={() => setShowTranscript(!showTranscript)}
        >
          <p className="text-center text-sm leading-relaxed text-white/70 line-clamp-3">
            {lastResponse}
          </p>
        </div>
      )}

      {/* Live transcript while listening */}
      {isListening && transcript && (
        <div className="relative z-10 max-w-lg px-6 mb-2">
          <p className="text-center text-sm text-cyan-300/60 italic">
            {transcript}
          </p>
        </div>
      )}

      {/* Bottom controls */}
      <div className="relative z-10 mb-8 flex flex-col items-center gap-4 w-full max-w-md px-6">
        {/* Text input */}
        <form
          onSubmit={handleTextSubmit}
          className="flex w-full items-center gap-2"
        >
          <input
            ref={inputRef}
            type="text"
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            placeholder={isListening ? "Listening..." : "Type a message..."}
            disabled={isProcessing || isListening}
            className="flex-1 rounded-full border border-white/10 bg-white/5 backdrop-blur-sm px-4 py-3 text-sm text-white placeholder-white/30 outline-none focus:border-white/25 disabled:opacity-40 transition-colors"
          />
          <button
            type="submit"
            disabled={!textInput.trim() || isProcessing}
            className={cn(
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-all",
              "bg-white/10 text-white/60 hover:bg-white/20 hover:text-white",
              (!textInput.trim() || isProcessing) &&
                "opacity-30 cursor-not-allowed"
            )}
          >
            <Send className="h-4 w-4" />
          </button>
        </form>

        {/* Voice + stop speaking buttons */}
        <div className="flex items-center gap-4">
          <button
            onClick={isListening ? stopListening : startListening}
            disabled={!supported || isProcessing}
            className={cn(
              "relative flex h-14 w-14 items-center justify-center rounded-full transition-all",
              isListening
                ? "bg-red-500/80 text-white shadow-lg shadow-red-500/30"
                : "bg-white/10 text-white/70 hover:bg-white/20 hover:text-white",
              (!supported || isProcessing) && "opacity-30 cursor-not-allowed"
            )}
          >
            {isListening && (
              <span className="absolute inset-0 animate-ping rounded-full bg-red-500 opacity-20" />
            )}
            {isListening ? (
              <MicOff className="h-6 w-6 relative z-10" />
            ) : (
              <Mic className="h-6 w-6" />
            )}
          </button>

          {isSpeaking && (
            <button
              onClick={stopSpeaking}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white/60 hover:bg-white/20 hover:text-white transition-all"
              title="Stop speaking"
            >
              <VolumeX className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Conversation history toggle */}
      {showTranscript && messages.length > 0 && (
        <div
          className="absolute inset-0 z-20 bg-black/80 backdrop-blur-md overflow-y-auto p-6 pt-12"
          onClick={() => setShowTranscript(false)}
        >
          <div
            className="max-w-lg mx-auto space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-xs tracking-[0.2em] uppercase text-white/40 mb-4">
              Conversation History
            </h3>
            {messages.map((msg, i) => (
              <div
                key={i}
                className={cn(
                  "rounded-xl px-4 py-3 text-sm",
                  msg.role === "user"
                    ? "bg-white/10 text-white/80 ml-8"
                    : "bg-white/5 text-white/60 mr-8"
                )}
              >
                <span className="text-[10px] uppercase tracking-wider text-white/30 block mb-1">
                  {msg.role === "user"
                    ? msg.source === "sms"
                      ? `SMS ${msg.smsFrom || ""}`
                      : "You"
                    : "Agent"}
                </span>
                {msg.content}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
