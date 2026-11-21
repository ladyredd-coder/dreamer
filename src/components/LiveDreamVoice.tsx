import React, { useEffect, useRef, useState } from "react";
import { Mic, PhoneOff, Loader2, AlertCircle, Volume2 } from "lucide-react";
import type { DreamEntry } from "../types/dream";

interface LiveDreamVoiceProps {
  dream?: DreamEntry;
}

interface LiveTranscriptTurn {
  id: string;
  role: "user" | "model";
  text: string;
}

type ConnectionState = "idle" | "connecting" | "live" | "error";

function float32ToPcmBase64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const clamped = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToInt16Array(base64: string): Int16Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Int16Array(
    bytes.buffer,
    bytes.byteOffset,
    Math.floor(bytes.byteLength / 2)
  );
}

export const LiveDreamVoice: React.FC<LiveDreamVoiceProps> = ({ dream }) => {
  const [status, setStatus] = useState<ConnectionState>("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [turns, setTurns] = useState<LiveTranscriptTurn[]>([]);
  const [isModelSpeaking, setIsModelSpeaking] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const isLiveRef = useRef<boolean>(false);
  const logRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      stopSession();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dream?.id]);

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [turns]);

  function stopPlaybackQueue() {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // Ignore already stopped sources
      }
    }
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
    setIsModelSpeaking(false);
  }

  function playOutputPcmChunk(base64Audio: string) {
    const ctx = outputCtxRef.current;
    if (!ctx) return;

    const int16 = base64ToInt16Array(base64Audio);
    if (int16.length === 0) return;

    const audioBuffer = ctx.createBuffer(1, int16.length, 24000);
    const channelData = audioBuffer.getChannelData(0);
    for (let i = 0; i < int16.length; i++) {
      channelData[i] = int16[i] / 32768;
    }

    const startAt = Math.max(ctx.currentTime, nextStartTimeRef.current);
    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(ctx.destination);
    activeSourcesRef.current.add(source);
    setIsModelSpeaking(true);

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        setIsModelSpeaking(false);
      }
    };

    source.start(startAt);
    nextStartTimeRef.current = startAt + audioBuffer.duration;
  }

  function appendTranscriptTurn(role: "user" | "model", textChunk: string) {
    if (!textChunk) return;
    setTurns((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.role === role) {
        return [
          ...prev.slice(0, -1),
          { ...last, text: last.text + textChunk },
        ];
      }
      return [
        ...prev,
        {
          id: `live-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role,
          text: textChunk,
        },
      ];
    });
  }

  function stopSession() {
    isLiveRef.current = false;
    stopPlaybackQueue();

    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (inputCtxRef.current && inputCtxRef.current.state !== "closed") {
      inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current && outputCtxRef.current.state !== "closed") {
      outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
    if (wsRef.current) {
      if (
        wsRef.current.readyState === WebSocket.OPEN ||
        wsRef.current.readyState === WebSocket.CONNECTING
      ) {
        wsRef.current.close();
      }
      wsRef.current = null;
    }
    setStatus("idle");
  }

  async function startSession() {
    setErrorMsg(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg(
        "Microphone capture is unavailable in this browser. Use the Text Dialogue tab instead."
      );
      setStatus("error");
      return;
    }

    try {
      setStatus("connecting");
      setTurns([]);

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

      const inputCtx = new AudioCtx({ sampleRate: 16000 });
      const outputCtx = new AudioCtx({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      const protocol = window.location.protocol === "https:" ? "wss" : "ws";
      const ws = new WebSocket(`${protocol}://${window.location.host}/api/live`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: "init",
            dreamContext: dream
              ? {
                  title: dream.interpretation.title,
                  transcript: dream.transcript,
                  emotionalCore: dream.interpretation.emotionalCore,
                  moodTags: dream.moodTags,
                  archetypes: dream.interpretation.archetypes,
                  symbols: dream.interpretation.symbols,
                  synthesis: dream.interpretation.synthesis,
                }
              : undefined,
          })
        );
      };

      ws.onmessage = (event) => {
        const msg = JSON.parse(String(event.data)) as {
          type?: string;
          data?: string;
          text?: string;
          message?: string;
        };

        if (msg.type === "ready") {
          isLiveRef.current = true;
          setStatus("live");

          const source = inputCtx.createMediaStreamSource(stream);
          const processor = inputCtx.createScriptProcessor(4096, 1, 1);
          processorRef.current = processor;

          processor.onaudioprocess = (e) => {
            if (!isLiveRef.current || ws.readyState !== WebSocket.OPEN) return;
            const pcmBase64 = float32ToPcmBase64(e.inputBuffer.getChannelData(0));
            ws.send(JSON.stringify({ type: "audio", data: pcmBase64 }));
          };

          source.connect(processor);
          processor.connect(inputCtx.destination);
          return;
        }

        if (msg.type === "audio" && msg.data) {
          playOutputPcmChunk(msg.data);
          return;
        }

        if (msg.type === "inputTranscript" && msg.text) {
          appendTranscriptTurn("user", msg.text);
          return;
        }

        if (msg.type === "outputTranscript" && msg.text) {
          appendTranscriptTurn("model", msg.text);
          return;
        }

        if (msg.type === "interrupted") {
          stopPlaybackQueue();
          return;
        }

        if (msg.type === "error") {
          setErrorMsg(msg.message || "Live voice session encountered an error.");
          stopSession();
          setStatus("error");
          return;
        }

        if (msg.type === "closed") {
          stopSession();
        }
      };

      ws.onerror = () => {
        setErrorMsg("Unable to open the real-time voice WebSocket connection.");
        stopSession();
        setStatus("error");
      };

      ws.onclose = () => {
        if (isLiveRef.current) {
          stopSession();
        }
      };
    } catch {
      setErrorMsg(
        "Microphone permission was denied or unavailable for live voice conversation."
      );
      stopSession();
      setStatus("error");
    }
  }

  return (
    <div className="rounded-2xl border border-[#003F7D]/15 dark:border-[#84CEEF]/15 bg-white dark:bg-[#0A1424] overflow-hidden">
      {/* Live Session Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#003F7D]/12 dark:border-[#84CEEF]/12 px-6 py-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <span className="font-display text-lg font-semibold text-[#000000] dark:text-[#FFFAE8]">
              Live Voice Dream Analyst
            </span>
            <span className="text-xs text-[#28425E] dark:text-[#A4C4DE]">
              ·{" "}
              {status === "idle" && "Ready to connect"}
              {status === "connecting" && "Connecting voice stream..."}
              {status === "live" &&
                (isModelSpeaking ? "Analyst speaking" : "Listening in real time")}
              {status === "error" && "Session ended"}
            </span>
          </div>
          <p className="text-xs text-[#28425E] dark:text-[#A4C4DE]">
            Speak directly about dream fragments, feelings, or symbols for immediate voice responses.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {status === "live" || status === "connecting" ? (
            <button
              type="button"
              onClick={stopSession}
              className="inline-flex items-center gap-2 rounded-lg bg-rose-700 dark:bg-rose-500 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-800 dark:hover:bg-rose-400 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <PhoneOff className="h-3.5 w-3.5" />
              End Voice Session
            </button>
          ) : (
            <button
              type="button"
              onClick={startSession}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0D79B9] dark:bg-[#29A9E2] px-4 py-2 text-xs font-semibold text-white dark:text-[#000000] transition-colors hover:bg-[#003F7D] dark:hover:bg-[#84CEEF] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Mic className="h-3.5 w-3.5" />
              Start Live Voice
            </button>
          )}
        </div>
      </div>

      {/* Live Transcript Feed */}
      <div
        ref={logRef}
        className="max-h-[340px] min-h-[200px] overflow-y-auto p-6 space-y-4"
      >
        {turns.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            {status === "connecting" ? (
              <div className="inline-flex items-center gap-2 text-xs font-medium text-[#0D79B9] dark:text-[#84CEEF]">
                <Loader2 className="h-4 w-4 animate-spin" />
                Establishing low-latency audio channel...
              </div>
            ) : status === "live" ? (
              <div className="space-y-2">
                <Volume2 className="mx-auto h-6 w-6 text-[#0D79B9] dark:text-[#29A9E2]" />
                <p className="text-sm font-medium text-[#000000] dark:text-[#FFFAE8]">
                  Microphone is live — ask about any dream symbol aloud
                </p>
                <p className="text-xs text-[#28425E] dark:text-[#A4C4DE]">
                  You can interrupt naturally at any time while the analyst speaks.
                </p>
              </div>
            ) : (
              <>
                <p className="font-display text-xl font-semibold text-[#000000] dark:text-[#FFFAE8]">
                  Real-time spoken reflection
                </p>
                <p className="text-xs text-[#28425E] dark:text-[#A4C4DE] max-w-md mx-auto leading-relaxed">
                  {dream
                    ? `Start a live voice conversation pre-loaded with "${dream.interpretation.title}" and its Jungian symbols.`
                    : "Start a live voice conversation to talk through a fresh dream upon waking."}
                </p>
              </>
            )}
          </div>
        ) : (
          turns.map((turn) => (
            <div
              key={turn.id}
              className={`flex flex-col ${
                turn.role === "user" ? "items-end" : "items-start"
              }`}
            >
              <span className="mb-1 text-[11px] font-medium text-[#28425E] dark:text-[#A4C4DE]">
                {turn.role === "user" ? "You (spoken)" : "Dream Analyst (voice)"}
              </span>
              <div
                className={`max-w-[82%] rounded-xl px-4 py-2.5 text-sm leading-relaxed ${
                  turn.role === "user"
                    ? "bg-[#003F7D] text-[#FFFAE8] dark:bg-[#118BD4]/25 dark:text-[#FFFAE8] border border-[#003F7D]/20 dark:border-[#29A9E2]/30"
                    : "bg-[#FFFAE8] text-[#000000] dark:bg-[#050911] dark:text-[#EAE6D7] border border-[#003F7D]/12 dark:border-[#84CEEF]/12"
                }`}
              >
                {turn.text}
              </div>
            </div>
          ))
        )}
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="mx-6 mb-5 flex items-start gap-2.5 rounded-lg border border-rose-500/30 bg-rose-50 dark:bg-rose-950/35 p-3 text-xs text-rose-900 dark:text-rose-200"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-300 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}
    </div>
  );
};
