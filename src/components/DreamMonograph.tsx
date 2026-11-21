import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Maximize2,
  X,
  RefreshCw,
  Send,
  Loader2,
  MessageSquare,
  Edit3,
  Check,
  AlertCircle,
  Image as ImageIcon,
} from "lucide-react";
import type { ChatMessage, DreamEntry, DreamMoodTag, ImageSize } from "../types/dream";
import { DREAM_MOOD_OPTIONS } from "../data/moodTags";
import {
  generateSurrealistImage,
  interpretDreamTranscript,
  streamDreamChat,
} from "../utils/dreamApi";
import { LiveDreamVoice } from "./LiveDreamVoice";

interface DreamMonographProps {
  dream: DreamEntry;
  onUpdateDream: (updated: DreamEntry) => void;
  onBackToArchive: () => void;
}

type DialogueTab = "text" | "live";

function formatDateLabel(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatTimeLabel(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDuration(sec?: number): string | null {
  if (!sec || sec <= 0) return null;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

export const DreamMonograph: React.FC<DreamMonographProps> = ({
  dream,
  onUpdateDream,
  onBackToArchive,
}) => {
  const [selectedSize, setSelectedSize] = useState<ImageSize>(dream.imageSize || "1K");
  const [isRegeneratingImage, setIsRegeneratingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(dream.imageError || null);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const [isEditingTranscript, setIsEditingTranscript] = useState(false);
  const [editedTranscript, setEditedTranscript] = useState(dream.transcript);
  const [isReinterpreting, setIsReinterpreting] = useState(false);
  const [interpretError, setInterpretError] = useState<string | null>(null);

  const [dialogueTab, setDialogueTab] = useState<DialogueTab>("text");
  const [chatInput, setChatInput] = useState("");
  const [isStreamingChat, setIsStreamingChat] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const [chatError, setChatError] = useState<string | null>(null);

  const chatThreadRef = useRef<HTMLDivElement | null>(null);
  const chatSectionRef = useRef<HTMLElement | null>(null);
  const chatInputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    setSelectedSize(dream.imageSize || "1K");
    setImageError(dream.imageError || null);
    setEditedTranscript(dream.transcript);
    setIsEditingTranscript(false);
    setChatError(null);
    setStreamingText("");
  }, [dream.id, dream.imageSize, dream.imageError, dream.transcript]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && lightboxOpen) {
        setLightboxOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightboxOpen]);

  useEffect(() => {
    if (chatThreadRef.current) {
      chatThreadRef.current.scrollTop = chatThreadRef.current.scrollHeight;
    }
  }, [dream.chatHistory.length, streamingText]);

  function handleToggleMoodTag(moodId: DreamMoodTag) {
    const current = dream.moodTags ?? [];
    const next = current.includes(moodId)
      ? current.filter((m) => m !== moodId)
      : [...current, moodId];
    onUpdateDream({
      ...dream,
      moodTags: next.length > 0 ? next : undefined,
    });
  }

  async function handleRegenerateArtwork(targetSize: ImageSize = selectedSize) {
    setIsRegeneratingImage(true);
    setImageError(null);
    try {
      const result = await generateSurrealistImage(
        dream.interpretation.imagePrompt,
        targetSize,
        "4:3"
      );
      onUpdateDream({
        ...dream,
        imageUrl: result.imageUrl,
        imageSize: result.imageSize,
        imageError: undefined,
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Unable to generate surrealist artwork.";
      setImageError(msg);
      onUpdateDream({
        ...dream,
        imageSize: targetSize,
        imageError: msg,
      });
    } finally {
      setIsRegeneratingImage(false);
    }
  }

  async function handleSaveTranscriptAndReinterpret() {
    if (editedTranscript.trim().length < 15) {
      setInterpretError("Please keep at least a sentence in the dream transcript.");
      return;
    }
    setIsReinterpreting(true);
    setInterpretError(null);
    try {
      const nextInterpretation = await interpretDreamTranscript(
        editedTranscript.trim(),
        dream.moodTags
      );
      onUpdateDream({
        ...dream,
        transcript: editedTranscript.trim(),
        interpretation: nextInterpretation,
      });
      setIsEditingTranscript(false);
    } catch (err) {
      setInterpretError(
        err instanceof Error ? err.message : "Failed to re-interpret dream."
      );
    } finally {
      setIsReinterpreting(false);
    }
  }

  async function sendChatQuestion(questionText: string) {
    const trimmed = questionText.trim();
    if (!trimmed || isStreamingChat) return;

    setChatError(null);
    const userMsg: ChatMessage = {
      id: `msg-${Date.now()}-u`,
      role: "user",
      text: trimmed,
      createdAt: new Date().toISOString(),
    };

    const updatedHistory = [...dream.chatHistory, userMsg];
    onUpdateDream({
      ...dream,
      chatHistory: updatedHistory,
    });
    setChatInput("");
    setIsStreamingChat(true);
    setStreamingText("");

    try {
      const fullReply = await streamDreamChat(
        dream,
        dream.chatHistory,
        trimmed,
        (partial) => {
          setStreamingText(partial);
        }
      );

      const assistantMsg: ChatMessage = {
        id: `msg-${Date.now()}-m`,
        role: "model",
        text:
          fullReply.trim() ||
          "I am reflecting on that symbol—could you share what feeling it evoked for you upon waking?",
        createdAt: new Date().toISOString(),
      };

      onUpdateDream({
        ...dream,
        chatHistory: [...updatedHistory, assistantMsg],
      });
      setStreamingText("");
    } catch (err) {
      setChatError(
        err instanceof Error
          ? err.message
          : "Could not complete the symbol dialogue response."
      );
    } finally {
      setIsStreamingChat(false);
    }
  }

  function handleAskAboutSymbol(symbolName: string) {
    setDialogueTab("text");
    chatSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    const prompt = `What might the "${symbolName}" symbol represent psychologically in the context of my dream?`;
    sendChatQuestion(prompt);
  }

  const durationStr = formatDuration(dream.durationSeconds);
  const moodStr =
    dream.moodTags && dream.moodTags.length > 0
      ? dream.moodTags.join(", ")
      : null;

  return (
    <article className="mx-auto max-w-5xl px-6 py-8 md:py-12 space-y-12">
      <header className="space-y-5">
        <button
          type="button"
          onClick={onBackToArchive}
          className="inline-flex items-center gap-2 text-xs font-medium text-[#28425E] dark:text-[#A4C4DE] hover:text-[#000000] dark:hover:text-[#FFFAE8] transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Dream Archive
        </button>

        {/* Zero-Pill Unboxed Metadata Line */}
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#28425E] dark:text-[#A4C4DE] tabular-nums">
          <span>{formatDateLabel(dream.createdAt)}</span>
          <span aria-hidden="true">·</span>
          <span>{formatTimeLabel(dream.createdAt)}</span>
          <span aria-hidden="true">·</span>
          <span>{dream.interpretation.affectiveTone}</span>
          {moodStr && (
            <>
              <span aria-hidden="true">·</span>
              <span>Moods: {moodStr}</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span>{dream.imageSize} Study</span>
          {durationStr && (
            <>
              <span aria-hidden="true">·</span>
              <span>{durationStr} recording</span>
            </>
          )}
        </div>

        <div className="space-y-3">
          <h1 className="font-display text-4xl sm:text-5xl font-semibold tracking-tight text-[#000000] dark:text-[#FFFAE8] leading-[1.08]">
            {dream.interpretation.title}
          </h1>
          <p className="text-base sm:text-lg text-[#0D79B9] dark:text-[#84CEEF] font-medium">
            Core Emotional Theme: {dream.interpretation.emotionalCore}
          </p>
        </div>

        {/* Interactive Mood Tag Editor */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-xs text-[#28425E] dark:text-[#A4C4DE] mr-1">
            Dream Moods:
          </span>
          {DREAM_MOOD_OPTIONS.map((mood) => {
            const Icon = mood.icon;
            const active = (dream.moodTags ?? []).includes(mood.id);
            return (
              <button
                key={mood.id}
                type="button"
                aria-pressed={active}
                onClick={() => handleToggleMoodTag(mood.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? "border-[#866AAF] bg-[#866AAF]/15 text-[#4E3675] dark:bg-[#866AAF]/25 dark:text-[#FFFAE8]"
                    : "border-[#003F7D]/12 dark:border-[#84CEEF]/12 text-[#28425E] dark:text-[#A4C4DE] hover:border-[#118BD4] dark:hover:border-[#29A9E2]"
                }`}
              >
                <Icon className="h-3 w-3 shrink-0" />
                <span>{mood.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* Surrealist Emotional Artwork Hero */}
      <section aria-label="Surrealist dream artwork" className="space-y-4">
        <div className="relative overflow-hidden rounded-2xl border border-[#003F7D]/15 dark:border-[#84CEEF]/15 bg-white dark:bg-[#0A1424] aspect-[4/3]">
          {dream.imageUrl ? (
            <>
              <img
                src={dream.imageUrl}
                alt={`Surrealist painting representing ${dream.interpretation.emotionalCore}`}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                aria-label="Open full-screen artwork view"
                className="absolute top-4 right-4 flex h-10 w-10 items-center justify-center rounded-lg bg-[#FFFAE8]/85 dark:bg-[#050911]/80 text-[#000000] dark:text-[#FFFAE8] border border-[#003F7D]/20 dark:border-[#84CEEF]/20 backdrop-blur-sm transition-colors hover:bg-white dark:hover:bg-[#0A1424] cursor-pointer"
              >
                <Maximize2 className="h-4 w-4" />
              </button>
            </>
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#84CEEF]/20 via-[#FFFAE8] to-[#866AAF]/15 dark:from-[#003F7D]/35 dark:via-[#0A1424] dark:to-[#866AAF]/15 p-8 text-center">
              <ImageIcon className="mb-4 h-9 w-9 text-[#0D79B9] dark:text-[#29A9E2]" />
              <p className="font-display text-2xl font-semibold text-[#000000] dark:text-[#FFFAE8] mb-2">
                {dream.interpretation.title}
              </p>
              <p className="max-w-lg text-xs leading-relaxed text-[#28425E] dark:text-[#A4C4DE] mb-6">
                {dream.interpretation.imagePrompt}
              </p>
              <button
                type="button"
                disabled={isRegeneratingImage}
                onClick={() => handleRegenerateArtwork(selectedSize)}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0D79B9] dark:bg-[#29A9E2] px-4 py-2 text-xs font-semibold text-white dark:text-[#000000] hover:bg-[#003F7D] dark:hover:bg-[#84CEEF] disabled:opacity-50 cursor-pointer"
              >
                {isRegeneratingImage ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Painting {selectedSize} Artwork...
                  </>
                ) : (
                  <>
                    <RefreshCw className="h-3.5 w-3.5" />
                    Generate {selectedSize} Surrealist Artwork
                  </>
                )}
              </button>
            </div>
          )}

          {isRegeneratingImage && dream.imageUrl && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#FFFAE8]/80 dark:bg-[#050911]/80 backdrop-blur-sm text-center p-6">
              <Loader2 className="mb-3 h-7 w-7 animate-spin text-[#0D79B9] dark:text-[#29A9E2]" />
              <p className="text-sm font-medium text-[#000000] dark:text-[#FFFAE8]">
                Rendering {selectedSize} surrealist painting...
              </p>
            </div>
          )}
        </div>

        {/* Artwork Controls Bar (1K / 2K / 4K selector + Regenerate + Audio Playback) */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#003F7D]/12 dark:border-[#84CEEF]/12 pb-6">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs text-[#28425E] dark:text-[#A4C4DE]">
              Resolution
            </span>
            <div
              role="radiogroup"
              aria-label="Artwork resolution"
              className="inline-flex items-center gap-1 rounded-lg bg-white dark:bg-[#0A1424] p-1 border border-[#003F7D]/14 dark:border-[#84CEEF]/15"
            >
              {(["1K", "2K", "4K"] as ImageSize[]).map((size) => (
                <button
                  key={size}
                  type="button"
                  role="radio"
                  aria-checked={selectedSize === size}
                  disabled={isRegeneratingImage}
                  onClick={() => setSelectedSize(size)}
                  className={`px-2.5 py-1 text-xs font-mono tabular-nums font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedSize === size
                      ? "bg-[#0D79B9] text-white dark:bg-[#29A9E2] dark:text-[#000000]"
                      : "text-[#28425E] dark:text-[#A4C4DE] hover:text-[#000000] dark:hover:text-[#FFFAE8]"
                  }`}
                >
                  {size}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={isRegeneratingImage}
              onClick={() => handleRegenerateArtwork(selectedSize)}
              className="inline-flex items-center gap-2 rounded-lg border border-[#003F7D]/18 dark:border-[#84CEEF]/20 bg-white dark:bg-[#0A1424] px-3.5 py-1.5 text-xs font-medium text-[#000000] dark:text-[#FFFAE8] hover:border-[#118BD4] dark:hover:border-[#29A9E2] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isRegeneratingImage ? "animate-spin" : ""}`}
              />
              {dream.imageUrl ? `Regenerate at ${selectedSize}` : `Generate at ${selectedSize}`}
            </button>
          </div>

          {dream.audioDataUrl && (
            <div className="flex items-center gap-3">
              <span className="text-xs text-[#28425E] dark:text-[#A4C4DE] whitespace-nowrap">
                Voice Memo
              </span>
              <audio
                controls
                src={dream.audioDataUrl}
                className="h-9 w-56 sm:w-64"
              />
            </div>
          )}
        </div>

        {imageError && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-xl border border-rose-500/30 bg-rose-50 dark:bg-rose-950/35 p-3.5 text-xs leading-relaxed text-rose-900 dark:text-rose-200"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-300 mt-0.5" />
            <span>{imageError}</span>
          </div>
        )}
      </section>

      {/* Structured Psychological Interpretation (Directly Below Image) */}
      <section aria-label="Jungian psychological interpretation" className="space-y-12">
        <div className="space-y-4">
          <h2 className="font-display text-3xl font-semibold text-[#000000] dark:text-[#FFFAE8]">
            Psychological Interpretation
          </h2>
          <div className="space-y-4 max-w-[68ch] text-[15px] leading-[1.7] text-[#17283A] dark:text-[#EAE6D7]">
            {dream.interpretation.synthesis.split("\n\n").map((para, idx) => (
              <p key={idx}>{para}</p>
            ))}
          </div>
        </div>

        <div className="border-t border-[#003F7D]/12 dark:border-[#84CEEF]/12 pt-10 space-y-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-display text-2xl font-semibold text-[#000000] dark:text-[#FFFAE8]">
              Recognized Jungian Archetypes
            </h3>
            <span className="text-xs text-[#28425E] dark:text-[#A4C4DE]">
              Active psychic dynamics in this dream
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {dream.interpretation.archetypes.map((arch, idx) => (
              <div
                key={`${arch.name}-${idx}`}
                className="rounded-xl border border-[#003F7D]/14 dark:border-[#84CEEF]/15 bg-white dark:bg-[#0A1424] p-6 space-y-3"
              >
                <div className="flex items-baseline justify-between gap-4">
                  <h4 className="font-display text-xl font-semibold text-[#000000] dark:text-[#FFFAE8]">
                    {arch.name}
                  </h4>
                  <span className="text-xs font-medium text-[#6B4F94] dark:text-[#B89CE0] whitespace-nowrap">
                    {arch.category}
                  </span>
                </div>
                <p className="text-sm leading-relaxed text-[#28425E] dark:text-[#A4C4DE]">
                  <span className="text-[#000000] dark:text-[#FFFAE8] font-medium">
                    Manifestation:{" "}
                  </span>
                  {arch.manifestation}
                </p>
                <p className="text-sm leading-relaxed text-[#17283A] dark:text-[#EAE6D7]">
                  <span className="text-[#000000] dark:text-[#FFFAE8] font-medium">
                    Significance:{" "}
                  </span>
                  {arch.meaning}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Symbolic Lexicon */}
        <div className="border-t border-[#003F7D]/12 dark:border-[#84CEEF]/12 pt-10 space-y-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-display text-2xl font-semibold text-[#000000] dark:text-[#FFFAE8]">
              Dream Symbols
            </h3>
            <span className="text-xs text-[#28425E] dark:text-[#A4C4DE]">
              Select any symbol to explore it in dialogue below
            </span>
          </div>

          <div className="divide-y divide-[#003F7D]/12 dark:divide-[#84CEEF]/12 border-y border-[#003F7D]/12 dark:border-[#84CEEF]/12">
            {dream.interpretation.symbols.map((sym, idx) => (
              <div
                key={`${sym.symbol}-${idx}`}
                className="py-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-start"
              >
                <div className="md:col-span-3 space-y-1">
                  <h4 className="font-display text-xl font-semibold text-[#000000] dark:text-[#FFFAE8]">
                    {sym.symbol}
                  </h4>
                  <button
                    type="button"
                    onClick={() => handleAskAboutSymbol(sym.symbol)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0D79B9] dark:text-[#29A9E2] hover:text-[#003F7D] dark:hover:text-[#84CEEF] transition-colors cursor-pointer"
                  >
                    <MessageSquare className="h-3 w-3" />
                    Ask about this symbol
                  </button>
                </div>
                <div className="md:col-span-4 text-sm leading-relaxed text-[#28425E] dark:text-[#A4C4DE]">
                  {sym.contextInDream}
                </div>
                <div className="md:col-span-5 text-sm leading-relaxed text-[#17283A] dark:text-[#EAE6D7]">
                  {sym.psychologicalSignificance}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Verbatim Dream Transcript + Reflection Prompts */}
        <div className="border-t border-[#003F7D]/12 dark:border-[#84CEEF]/12 pt-10 grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-semibold text-[#000000] dark:text-[#FFFAE8]">
                Dream Transcript
              </h3>
              {!isEditingTranscript ? (
                <button
                  type="button"
                  onClick={() => setIsEditingTranscript(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#28425E] dark:text-[#A4C4DE] hover:text-[#000000] dark:hover:text-[#FFFAE8] transition-colors cursor-pointer"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit & Re-interpret
                </button>
              ) : (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={isReinterpreting}
                    onClick={() => {
                      setIsEditingTranscript(false);
                      setEditedTranscript(dream.transcript);
                      setInterpretError(null);
                    }}
                    className="text-xs text-[#28425E] dark:text-[#A4C4DE] hover:text-[#000000] dark:hover:text-[#FFFAE8] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isReinterpreting}
                    onClick={handleSaveTranscriptAndReinterpret}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0D79B9] dark:bg-[#29A9E2] px-3 py-1.5 text-xs font-semibold text-white dark:text-[#000000] hover:bg-[#003F7D] dark:hover:bg-[#84CEEF] disabled:opacity-50 cursor-pointer"
                  >
                    {isReinterpreting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Check className="h-3.5 w-3.5" />
                    )}
                    {isReinterpreting ? "Analyzing..." : "Save & Re-interpret"}
                  </button>
                </div>
              )}
            </div>

            {interpretError && (
              <p className="text-xs text-rose-700 dark:text-rose-300">
                {interpretError}
              </p>
            )}

            {isEditingTranscript ? (
              <textarea
                rows={7}
                value={editedTranscript}
                onChange={(e) => setEditedTranscript(e.target.value)}
                className="w-full rounded-xl border border-[#003F7D]/20 dark:border-[#84CEEF]/20 bg-white dark:bg-[#0A1424] p-4 text-sm leading-relaxed text-[#000000] dark:text-[#FFFAE8] focus:border-[#118BD4] dark:focus:border-[#29A9E2] focus:outline-none"
              />
            ) : (
              <blockquote className="rounded-xl border border-[#003F7D]/14 dark:border-[#84CEEF]/15 bg-white dark:bg-[#0A1424] p-6 text-[15px] leading-[1.7] text-[#17283A] dark:text-[#EAE6D7] font-normal">
                “{dream.transcript}”
              </blockquote>
            )}
          </div>

          <div className="lg:col-span-5 space-y-4">
            <h3 className="font-display text-2xl font-semibold text-[#000000] dark:text-[#FFFAE8]">
              Waking Reflections
            </h3>
            <ol className="space-y-4">
              {dream.interpretation.reflectionPrompts.map((prompt, idx) => (
                <li
                  key={idx}
                  className="flex gap-3 text-sm leading-relaxed text-[#28425E] dark:text-[#A4C4DE]"
                >
                  <span className="font-mono text-xs font-medium text-[#0D79B9] dark:text-[#29A9E2] tabular-nums pt-0.5">
                    0{idx + 1}.
                  </span>
                  <span className="text-[#17283A] dark:text-[#EAE6D7]">{prompt}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* Symbol Dialogue: Multi-Turn Text Chat + Live Voice Conversation */}
      <section
        ref={chatSectionRef}
        aria-label="Symbol dialogue"
        className="border-t border-[#003F7D]/12 dark:border-[#84CEEF]/12 pt-10 space-y-6"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-3xl font-semibold text-[#000000] dark:text-[#FFFAE8]">
              Symbol Dialogue
            </h2>
            <p className="mt-1 text-sm text-[#28425E] dark:text-[#A4C4DE]">
              Explore specific symbols, characters, or emotional shifts via text or real-time voice.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Dialogue mode"
            className="inline-flex items-center gap-1 rounded-lg bg-white dark:bg-[#0A1424] p-1 border border-[#003F7D]/14 dark:border-[#84CEEF]/15"
          >
            <button
              type="button"
              role="tab"
              aria-selected={dialogueTab === "text"}
              onClick={() => setDialogueTab("text")}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                dialogueTab === "text"
                  ? "bg-[#0D79B9] text-white dark:bg-[#29A9E2] dark:text-[#000000]"
                  : "text-[#28425E] dark:text-[#A4C4DE] hover:text-[#000000] dark:hover:text-[#FFFAE8]"
              }`}
            >
              Text Chat
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={dialogueTab === "live"}
              onClick={() => setDialogueTab("live")}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                dialogueTab === "live"
                  ? "bg-[#0D79B9] text-white dark:bg-[#29A9E2] dark:text-[#000000]"
                  : "text-[#28425E] dark:text-[#A4C4DE] hover:text-[#000000] dark:hover:text-[#FFFAE8]"
              }`}
            >
              Live Voice
            </button>
          </div>
        </div>

        {dialogueTab === "live" ? (
          <LiveDreamVoice dream={dream} />
        ) : (
          <>
            {dream.interpretation.symbols.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-[#28425E] dark:text-[#A4C4DE] mr-1">
                  Ask about:
                </span>
                {dream.interpretation.symbols.map((sym, idx) => (
                  <button
                    key={`chip-${idx}`}
                    type="button"
                    disabled={isStreamingChat}
                    onClick={() =>
                      sendChatQuestion(
                        `Tell me more about the symbol of "${sym.symbol}" in this dream and how it connects to the emotional core.`
                      )
                    }
                    className="rounded-lg border border-[#003F7D]/18 dark:border-[#84CEEF]/20 bg-white dark:bg-[#0A1424] px-3 py-1.5 text-xs font-medium text-[#000000] dark:text-[#FFFAE8] hover:border-[#118BD4] dark:hover:border-[#29A9E2] hover:text-[#0D79B9] dark:hover:text-[#84CEEF] transition-colors disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {sym.symbol}
                  </button>
                ))}
              </div>
            )}

            <div className="rounded-2xl border border-[#003F7D]/15 dark:border-[#84CEEF]/15 bg-white dark:bg-[#0A1424] overflow-hidden">
              <div
                ref={chatThreadRef}
                className="max-h-[440px] min-h-[220px] overflow-y-auto p-6 space-y-6"
              >
                {dream.chatHistory.length === 0 && !streamingText ? (
                  <div className="py-10 text-center space-y-2">
                    <p className="font-display text-xl font-semibold text-[#000000] dark:text-[#FFFAE8]">
                      Begin a depth-psychology dialogue
                    </p>
                    <p className="text-xs text-[#28425E] dark:text-[#A4C4DE] max-w-md mx-auto leading-relaxed">
                      Select a symbol above or ask your own question—for instance, why an object behaved unexpectedly or what a recurring setting evokes.
                    </p>
                  </div>
                ) : (
                  <>
                    {dream.chatHistory.map((msg) => (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${
                          msg.role === "user" ? "items-end" : "items-start"
                        }`}
                      >
                        <span className="mb-1.5 text-[11px] font-medium text-[#28425E] dark:text-[#A4C4DE]">
                          {msg.role === "user" ? "You" : "Dream Analyst"}
                        </span>
                        <div
                          className={`max-w-[82%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                            msg.role === "user"
                              ? "bg-[#003F7D] text-[#FFFAE8] dark:bg-[#118BD4]/25 dark:text-[#FFFAE8] border border-[#003F7D]/20 dark:border-[#29A9E2]/30"
                              : "bg-[#FFFAE8] text-[#000000] dark:bg-[#050911] dark:text-[#EAE6D7] border border-[#003F7D]/12 dark:border-[#84CEEF]/12"
                          }`}
                        >
                          {msg.text}
                        </div>
                      </div>
                    ))}

                    {streamingText && (
                      <div className="flex flex-col items-start">
                        <span className="mb-1.5 text-[11px] font-medium text-[#0D79B9] dark:text-[#84CEEF]">
                          Dream Analyst
                        </span>
                        <div className="max-w-[82%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap bg-[#FFFAE8] text-[#000000] dark:bg-[#050911] dark:text-[#EAE6D7] border border-[#003F7D]/12 dark:border-[#84CEEF]/12">
                          {streamingText}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>

              {chatError && (
                <div className="mx-6 mb-4 flex items-start gap-2.5 rounded-lg border border-rose-500/30 bg-rose-50 dark:bg-rose-950/35 p-3 text-xs text-rose-900 dark:text-rose-200">
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-300 mt-0.5" />
                  <span>{chatError}</span>
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendChatQuestion(chatInput);
                }}
                className="flex items-end gap-3 border-t border-[#003F7D]/12 dark:border-[#84CEEF]/12 bg-[#FFFAE8]/60 dark:bg-[#050911]/60 p-4"
              >
                <textarea
                  ref={chatInputRef}
                  rows={2}
                  disabled={isStreamingChat}
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      sendChatQuestion(chatInput);
                    }
                  }}
                  placeholder="Ask about a symbol, color, character, or lingering feeling..."
                  className="flex-1 resize-none rounded-lg border border-[#003F7D]/18 dark:border-[#84CEEF]/18 bg-white dark:bg-[#050911] px-3.5 py-2.5 text-sm text-[#000000] dark:text-[#FFFAE8] placeholder:text-[#28425E]/50 dark:placeholder:text-[#A4C4DE]/45 focus:border-[#118BD4] dark:focus:border-[#29A9E2] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={isStreamingChat || !chatInput.trim()}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0D79B9] dark:bg-[#29A9E2] px-4 text-xs font-semibold text-white dark:text-[#000000] transition-colors hover:bg-[#003F7D] dark:hover:bg-[#84CEEF] disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isStreamingChat ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  Ask
                </button>
              </form>
            </div>
          </>
        )}
      </section>

      {/* Fullscreen Lightbox Modal */}
      {lightboxOpen && dream.imageUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={dream.interpretation.title}
          onClick={() => setLightboxOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#000000]/92 p-6 backdrop-blur-sm"
        >
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            aria-label="Close full-screen artwork"
            className="absolute top-6 right-6 flex h-10 w-10 items-center justify-center rounded-lg border border-[#84CEEF]/25 bg-[#0A1424] text-[#FFFAE8] hover:border-[#29A9E2] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-5xl w-full space-y-3"
          >
            <img
              src={dream.imageUrl}
              alt={dream.interpretation.title}
              referrerPolicy="no-referrer"
              className="max-h-[82vh] w-full object-contain rounded-xl"
            />
            <div className="flex items-center justify-between text-xs text-[#A4C4DE]">
              <span className="font-display text-lg text-[#FFFAE8]">
                {dream.interpretation.title}
              </span>
              <span className="font-mono tabular-nums">
                {dream.imageSize} Surrealist Painting
              </span>
            </div>
          </div>
        </div>
      )}
    </article>
  );
};
