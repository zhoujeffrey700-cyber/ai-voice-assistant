"use client";

import { SessionProvider } from "@/components/session-provider";
import { useSession, signIn, signOut } from "next-auth/react";
import { OrbAgent } from "@/components/orb-agent";
import { Loader2, LogOut } from "lucide-react";

function AgentContent() {
  const { data: session, status } = useSession();

  if (status === "loading") {
    return (
      <div className="flex h-screen items-center justify-center bg-[#0a0a0f]">
        <Loader2 className="h-8 w-8 animate-spin text-white/40" />
      </div>
    );
  }

  if (!session) {
    return (
      <div className="flex h-screen flex-col items-center justify-center bg-[#0a0a0f] text-center px-6">
        <h1 className="text-2xl font-light text-white/80 mb-6">AI Assistant</h1>
        <button
          onClick={() => signIn("google")}
          className="flex items-center gap-3 rounded-full bg-white/10 border border-white/10 px-6 py-3 text-sm font-medium text-white/80 hover:bg-white/20 transition-colors"
        >
          Sign in with Google
        </button>
      </div>
    );
  }

    return (
      <div className="h-screen relative">
        <div className="absolute top-4 right-4 z-50 flex items-center gap-3">
          <span className="text-sm text-white/50">{session.user?.name}</span>
          <button
            onClick={() => signOut()}
            className="flex items-center gap-2 rounded-full bg-white/10 border border-white/10 px-4 py-2 text-sm text-white/70 hover:bg-white/20 transition-colors"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
        </div>
        <OrbAgent />
      </div>
    );
}

export default function HomePage() {
  return (
    <SessionProvider>
      <AgentContent />
    </SessionProvider>
  );
}
