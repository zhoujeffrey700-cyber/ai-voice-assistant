"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useRef, useCallback, useEffect } from "react";

interface UseVoiceOptions {
  onTranscript?: (text: string) => void;
  lang?: string;
}

export function useVoice({ onTranscript, lang = "en-US" }: UseVoiceOptions = {}) {
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [supported, setSupported] = useState(true);
  const recognitionRef = useRef<any>(null);
  const synthRef = useRef<SpeechSynthesis | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fullTranscriptRef = useRef("");
  const onTranscriptRef = useRef(onTranscript);

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  }, [onTranscript]);

  const SILENCE_TIMEOUT = 1500; // ms of silence before auto-submitting

  const clearSilenceTimer = useCallback(() => {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const commitTranscript = useCallback(() => {
    clearSilenceTimer();
    const text = fullTranscriptRef.current.trim();
    if (text) {
      onTranscriptRef.current?.(text);
    }
    fullTranscriptRef.current = "";
    setIsListening(false);
    recognitionRef.current?.stop();
  }, [clearSilenceTimer]);

  const startSilenceTimer = useCallback(() => {
    clearSilenceTimer();
    silenceTimerRef.current = setTimeout(() => {
      commitTranscript();
    }, SILENCE_TIMEOUT);
  }, [clearSilenceTimer, commitTranscript]);

  useEffect(() => {
    const SpeechRecognition =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setSupported(false);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = lang;

    recognition.onresult = (event: any) => {
      let accumulated = "";

      for (let i = 0; i < event.results.length; i++) {
        accumulated += event.results[i][0].transcript;
      }

      fullTranscriptRef.current = accumulated;
      setTranscript(accumulated);

      // Reset silence timer on every new speech result
      startSilenceTimer();
    };

    recognition.onerror = (event: any) => {
      // "no-speech" is not a real error, just means silence
      if (event.error === "no-speech") return;
      clearSilenceTimer();
      setIsListening(false);
    };

    recognition.onend = () => {
      // In continuous mode the browser can still end the session.
      // If we're still "listening", the user didn't explicitly stop,
      // so commit whatever we have.
      clearSilenceTimer();
      if (fullTranscriptRef.current.trim()) {
        const text = fullTranscriptRef.current.trim();
        fullTranscriptRef.current = "";
        onTranscriptRef.current?.(text);
      }
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    synthRef.current = window.speechSynthesis;

    return () => {
      clearSilenceTimer();
      recognition.abort();
    };
  }, [lang, startSilenceTimer, clearSilenceTimer]);

  const startListening = useCallback(() => {
    if (!recognitionRef.current) return;
    // Stop any ongoing speech (both ElevenLabs audio and fallback Web Speech)
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    synthRef.current?.cancel();
    setIsSpeaking(false);
    setTranscript("");
    fullTranscriptRef.current = "";
    clearSilenceTimer();
    setIsListening(true);
    recognitionRef.current.start();
  }, [clearSilenceTimer]);

  const stopListening = useCallback(() => {
    if (!recognitionRef.current) return;
    clearSilenceTimer();
    recognitionRef.current.stop();
    // onend handler will commit any accumulated transcript
  }, [clearSilenceTimer]);

  const speak = useCallback(async (text: string) => {
    // Stop any current playback
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    synthRef.current?.cancel();

    setIsSpeaking(true);

    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });

      if (!res.ok) throw new Error("TTS request failed");

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audioRef.current = audio;

      audio.onended = () => {
        setIsSpeaking(false);
        audioRef.current = null;
        URL.revokeObjectURL(url);
      };
      audio.onerror = () => {
        setIsSpeaking(false);
        audioRef.current = null;
        URL.revokeObjectURL(url);
      };

      await audio.play();
    } catch {
      // Fallback to Web Speech API if ElevenLabs fails
      setIsSpeaking(false);
      if (synthRef.current) {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.onstart = () => setIsSpeaking(true);
        utterance.onend = () => setIsSpeaking(false);
        utterance.onerror = () => setIsSpeaking(false);
        synthRef.current.speak(utterance);
      }
    }
  }, []);

  const stopSpeaking = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    synthRef.current?.cancel();
    setIsSpeaking(false);
  }, []);

  return {
    isListening,
    isSpeaking,
    transcript,
    supported,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
  };
}
