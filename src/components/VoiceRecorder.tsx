import React, { useEffect, useRef, useState } from "react";
import { Mic, Square, Upload, RotateCcw, Loader2, PenLine, AlertCircle } from "lucide-react";
import type { DreamEntry, DreamMoodTag, ImageSize } from "../types/dream";
import { DREAM_MOOD_OPTIONS } from "../data/moodTags";
import {
  generateSurrealistImage,
  interpretDreamTranscript,
  transcribeDreamAudio,
} from "../utils/dreamApi";
import { LiveDreamVoice } from "./LiveDreamVoice";

interface VoiceRecorderProps {
  onDreamCreated: (dream: DreamEntry) => void;
  recentDreams: DreamEntry[];
  onOpenDream: (id: string) => void;
}

type InputMode = "voice" | "write" | "upload" | "live";
type PipelineStage = "idle" | "transcribing" | "interpreting" | "painting";

function formatElapsed(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read audio data."));
    reader.readAsDataURL(blob);
  });
}

export const VoiceRecorder: React.FC<VoiceRecorderProps> = ({
  onDreamCreated,
  recentDreams,
  onOpenDream,
}) => {
  const [mode, setMode] = useState<InputMode>("voice");
  const [imageSize, setImageSize] = useState<ImageSize>("1K");
  const [selectedMoods, setSelectedMoods] = useState<DreamMoodTag[]>([]);

  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string>("");
  const [manualText, setManualText] = useState("");

  const [stage, setStage] = useState<PipelineStage>("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    return () => {
      cleanupAudioResources();
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function toggleMood(moodId: DreamMoodTag) {
    setSelectedMoods((prev) =>
      prev.includes(moodId)
        ? prev.filter((m) => m !== moodId)
        : [...prev, moodId]
    );
  }

  function cleanupAudioResources() {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  }

  function startWaveformVisualizer(stream: MediaStream) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const audioCtx = new AudioCtx();
    audioCtxRef.current = audioCtx;
    const source = audioCtx.createMediaStreamSource(stream);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 64;
    source.connect(analyser);

    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    const draw = () => {
      animFrameRef.current = requestAnimationFrame(draw);
      analyser.getByteFrequencyData(dataArray);

      const width = canvas.width;
      const height = canvas.height;
      ctx.clearRect(0, 0, width, height);

      const isDark = document.documentElement.classList.contains("dark");
      const barCount = 28;
      const gap = 5;
      const barWidth = (width - gap * (barCount - 1)) / barCount;

      for (let i = 0; i < barCount; i++) {
        const val = dataArray[i % bufferLength] / 255;
        const barHeight = Math.max(4, val * (height - 8));
        const x = i * (barWidth + gap);
        const y = (height - barHeight) / 2;

        if (val > 0.55) {
          ctx.fillStyle = isDark ? "#84CEEF" : "#003F7D";
        } else if (val > 0.25) {
          ctx.fillStyle = isDark ? "#29A9E2" : "#118BD4";
        } else {
          ctx.fillStyle = isDark
            ? "rgba(134, 106, 175, 0.45)"
            : "rgba(13, 121, 185, 0.25)";
        }

        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barHeight, 2);
        ctx.fill();
      }
    };

    draw();
  }

  async function handleStartRecording() {
    setErrorMsg(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg(
        "Microphone recording is unavailable in this browser. You can upload an audio file or type your dream directly."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const preferredTypes = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg;codecs=opus",
      ];
      const supportedMime = preferredTypes.find((type) =>
        MediaRecorder.isTypeSupported(type)
      );

      const recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        if (recordedUrl) URL.revokeObjectURL(recordedUrl);
        setRecordedBlob(blob);
        setRecordedUrl(URL.createObjectURL(blob));
        cleanupAudioResources();
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setRecordedBlob(null);
      setElapsedSeconds(0);
      setIsRecording(true);

      timerRef.current = window.setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);

      requestAnimationFrame(() => startWaveformVisualizer(stream));
    } catch {
      setErrorMsg(
        "Microphone access was denied or unavailable. Grant microphone permission, upload an audio file, or switch to Write Entry."
      );
      cleanupAudioResources();
    }
  }

  function handleStopRecording() {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  }

  function handleResetRecording() {
    if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    setRecordedBlob(null);
    setRecordedUrl(null);
    setUploadedFileName("");
    setElapsedSeconds(0);
    setErrorMsg(null);
  }

  function handleAudioFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    setErrorMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    setRecordedBlob(file);
    setRecordedUrl(URL.createObjectURL(file));
    setUploadedFileName(file.name);
    setElapsedSeconds(0);
  }

  async function handleProcessDream() {
    setErrorMsg(null);
    let transcript = "";
    let audioDataUrl: string | undefined;

    try {
      if (mode === "write") {
        if (manualText.trim().length < 15) {
          setErrorMsg(
            "Please describe your dream in at least a sentence or two before interpreting."
          );
          return;
        }
        transcript = manualText.trim();
      } else {
        if (!recordedBlob) {
          setErrorMsg("Record or upload a dream audio clip first.");
          return;
        }
        setStage("transcribing");
        audioDataUrl = await blobToDataUrl(recordedBlob);
        const commaIdx = audioDataUrl.indexOf(",");
        const audioBase64 = commaIdx >= 0 ? audioDataUrl.slice(commaIdx + 1) : audioDataUrl;
        const mimeType = recordedBlob.type || "audio/webm";
        transcript = await transcribeDreamAudio(audioBase64, mimeType);
      }

      setStage("interpreting");
      const interpretation = await interpretDreamTranscript(
        transcript,
        selectedMoods.length > 0 ? selectedMoods : undefined
      );

      setStage("painting");
      let imageUrl: string | undefined;
      let imageError: string | undefined;
      try {
        const imgResult = await generateSurrealistImage(
          interpretation.imagePrompt,
          imageSize,
          "4:3"
        );
        imageUrl = imgResult.imageUrl;
      } catch (imgErr) {
        imageError =
          imgErr instanceof Error
            ? imgErr.message
            : "Image generation could not complete.";
      }

      const newDream: DreamEntry = {
        id: `dream-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        createdAt: new Date().toISOString(),
        durationSeconds: elapsedSeconds > 0 ? elapsedSeconds : undefined,
        audioDataUrl,
        transcript,
        moodTags: selectedMoods.length > 0 ? [...selectedMoods] : undefined,
        interpretation,
        imageUrl,
        imageSize,
        imageError,
        chatHistory: [],
      };

      setStage("idle");
      onDreamCreated(newDream);
    } catch (err) {
      setStage("idle");
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Something went wrong while processing your dream."
      );
    }
  }

  const isBusy = stage !== "idle";

  return (
    <div className="mx-auto max-w-6xl px-6 py-8 md:py-12">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
        {/* Left column: Editorial Framing + Recent Entries */}
        <div className="lg:col-span-5 flex flex-col justify-between space-y-8">
          <div className="space-y-5">
            <p className="text-xs font-semibold tracking-[0.14em] uppercase text-[#0D79B9] dark:text-[#84CEEF]">
              Morning Threshold Studio
            </p>
            <h1 className="font-display text-4xl sm:text-5xl font-semibold leading-[1.08] tracking-tight text-[#000000] dark:text-[#FFFAE8]">
              Capture the dream before waking dissolves it.
            </h1>
            <p className="text-[15px] leading-relaxed text-[#28425E] dark:text-[#A4C4DE] max-w-md">
              Speak freely while the imagery is still vivid. Somnia transcribes your voice, paints the core emotional theme as surrealist artwork, maps recognized Jungian archetypes, and opens a dialogue on your symbols.
            </p>
          </div>

          {recentDreams.length > 0 && (
            <div className="border-t border-[#003F7D]/12 dark:border-[#84CEEF]/15 pt-6 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#28425E] dark:text-[#A4C4DE]">
                  Recent Monographs
                </span>
                <span className="text-xs text-[#28425E]/80 dark:text-[#A4C4DE]/75 tabular-nums">
                  {recentDreams.length} saved
                </span>
              </div>
              <div className="space-y-3">
                {recentDreams.slice(0, 2).map((dream) => (
                  <button
                    key={dream.id}
                    type="button"
                    onClick={() => onOpenDream(dream.id)}
                    className="group w-full flex items-center gap-4 rounded-xl border border-[#003F7D]/14 dark:border-[#84CEEF]/15 bg-white dark:bg-[#0A1424] p-3 text-left transition-colors duration-150 hover:border-[#118BD4] dark:hover:border-[#29A9E2] cursor-pointer"
                  >
                    <div className="h-14 w-18 shrink-0 overflow-hidden rounded-lg bg-[#FFFAE8] dark:bg-[#050911]">
                      {dream.imageUrl ? (
                        <img
                          src={dream.imageUrl}
                          alt={dream.interpretation.title}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="h-full w-full bg-gradient-to-br from-[#84CEEF]/30 to-[#003F7D]/20 dark:from-[#003F7D]/40 dark:to-[#050911]" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-display text-lg font-semibold text-[#000000] dark:text-[#FFFAE8] truncate group-hover:text-[#0D79B9] dark:group-hover:text-[#29A9E2] transition-colors">
                        {dream.interpretation.title}
                      </p>
                      <p className="text-xs text-[#28425E] dark:text-[#A4C4DE] truncate">
                        {dream.interpretation.emotionalCore}
                        {dream.moodTags && dream.moodTags.length > 0
                          ? ` · ${dream.moodTags.join(", ")}`
                          : ""}
                        {` · ${dream.imageSize}`}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right column: Immediate Capture Console */}
        <div className="lg:col-span-7 flex flex-col justify-between rounded-2xl border border-[#003F7D]/15 dark:border-[#84CEEF]/15 bg-white dark:bg-[#0A1424] p-6 sm:p-8 shadow-sm dark:shadow-none">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#003F7D]/12 dark:border-[#84CEEF]/12 pb-5">
            <div
              role="tablist"
              aria-label="Capture method"
              className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-[#FFFAE8] dark:bg-[#050911] p-1 border border-[#003F7D]/12 dark:border-[#84CEEF]/15"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === "voice"}
                disabled={isBusy || isRecording}
                onClick={() => {
                  setMode("voice");
                  setErrorMsg(null);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === "voice"
                    ? "bg-[#003F7D] text-[#FFFAE8] dark:bg-[#0D79B9] dark:text-white"
                    : "text-[#28425E] dark:text-[#A4C4DE] hover:text-[#000000] dark:hover:text-[#FFFAE8]"
                }`}
              >
                Voice Record
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "write"}
                disabled={isBusy || isRecording}
                onClick={() => {
                  setMode("write");
                  setErrorMsg(null);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === "write"
                    ? "bg-[#003F7D] text-[#FFFAE8] dark:bg-[#0D79B9] dark:text-white"
                    : "text-[#28425E] dark:text-[#A4C4DE] hover:text-[#000000] dark:hover:text-[#FFFAE8]"
                }`}
              >
                Write Entry
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "upload"}
                disabled={isBusy || isRecording}
                onClick={() => {
                  setMode("upload");
                  setErrorMsg(null);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === "upload"
                    ? "bg-[#003F7D] text-[#FFFAE8] dark:bg-[#0D79B9] dark:text-white"
                    : "text-[#28425E] dark:text-[#A4C4DE] hover:text-[#000000] dark:hover:text-[#FFFAE8]"
                }`}
              >
                Upload Audio
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "live"}
                disabled={isBusy || isRecording}
                onClick={() => {
                  setMode("live");
                  setErrorMsg(null);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === "live"
                    ? "bg-[#003F7D] text-[#FFFAE8] dark:bg-[#0D79B9] dark:text-white"
                    : "text-[#28425E] dark:text-[#A4C4DE] hover:text-[#000000] dark:hover:text-[#FFFAE8]"
                }`}
              >
                Live Voice
              </button>
            </div>

            {mode !== "live" && (
              <div className="flex items-center gap-2.5">
                <span className="text-xs text-[#28425E] dark:text-[#A4C4DE] whitespace-nowrap">
                  Artwork Size
                </span>
                <div
                  role="radiogroup"
                  aria-label="Surrealist image resolution"
                  className="inline-flex items-center gap-1 rounded-lg bg-[#FFFAE8] dark:bg-[#050911] p-1 border border-[#003F7D]/12 dark:border-[#84CEEF]/15"
                >
                  {(["1K", "2K", "4K"] as ImageSize[]).map((size) => (
                    <button
                      key={size}
                      type="button"
                      role="radio"
                      aria-checked={imageSize === size}
                      disabled={isBusy}
                      onClick={() => setImageSize(size)}
                      className={`px-2.5 py-1 text-xs font-mono tabular-nums font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        imageSize === size
                          ? "bg-[#0D79B9] text-white dark:bg-[#29A9E2] dark:text-[#000000]"
                          : "text-[#28425E] dark:text-[#A4C4DE] hover:text-[#000000] dark:hover:text-[#FFFAE8]"
                      }`}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="my-6 flex-1 flex flex-col justify-center">
            {mode === "voice" && (
              <div className="flex flex-col items-center text-center space-y-6 py-4">
                {!recordedBlob ? (
                  <>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={isRecording ? handleStopRecording : handleStartRecording}
                      aria-label={isRecording ? "Stop voice recording" : "Start voice recording"}
                      className={`relative flex h-24 w-24 items-center justify-center rounded-full border-2 transition-all duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#118BD4] dark:focus-visible:outline-[#29A9E2] ${
                        isRecording
                          ? "border-[#866AAF] bg-[#866AAF]/15 text-[#6B4F94] dark:border-[#29A9E2] dark:bg-[#29A9E2]/15 dark:text-[#84CEEF]"
                          : "border-[#003F7D]/25 dark:border-[#84CEEF]/30 bg-[#FFFAE8] dark:bg-[#050911] text-[#003F7D] dark:text-[#84CEEF] hover:border-[#118BD4] dark:hover:border-[#29A9E2]"
                      }`}
                    >
                      {isRecording ? (
                        <Square className="h-7 w-7 fill-current" />
                      ) : (
                        <Mic className="h-8 w-8" />
                      )}
                    </button>

                    <div className="space-y-2">
                      <div className="font-mono text-2xl font-medium tabular-nums text-[#000000] dark:text-[#FFFAE8]">
                        {formatElapsed(elapsedSeconds)}
                      </div>
                      <p className="text-sm text-[#28425E] dark:text-[#A4C4DE]">
                        {isRecording
                          ? "Listening — speak naturally about images, places, and feelings"
                          : "Press the microphone to record immediately upon waking"}
                      </p>
                    </div>

                    <div className="h-12 w-full max-w-xs flex items-center justify-center">
                      {isRecording ? (
                        <canvas
                          ref={canvasRef}
                          width={300}
                          height={48}
                          className="h-12 w-full"
                        />
                      ) : (
                        <div className="h-px w-48 bg-[#003F7D]/15 dark:bg-[#84CEEF]/15" />
                      )}
                    </div>
                  </>
                ) : (
                  <div className="w-full max-w-md space-y-5">
                    <div className="flex items-center justify-between text-xs text-[#28425E] dark:text-[#A4C4DE]">
                      <span>Captured Audio</span>
                      <span className="font-mono tabular-nums">
                        {formatElapsed(elapsedSeconds)}
                      </span>
                    </div>
                    {recordedUrl && (
                      <audio
                        controls
                        src={recordedUrl}
                        className="w-full h-11 rounded-lg"
                      />
                    )}
                    <div className="flex justify-center">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={handleResetRecording}
                        className="inline-flex items-center gap-2 text-xs font-medium text-[#28425E] dark:text-[#A4C4DE] hover:text-[#000000] dark:hover:text-[#FFFAE8] transition-colors cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Discard and record again
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {mode === "write" && (
              <div className="space-y-3">
                <label
                  htmlFor="dream-text-input"
                  className="flex items-center gap-2 text-xs font-medium text-[#28425E] dark:text-[#A4C4DE]"
                >
                  <PenLine className="h-3.5 w-3.5 text-[#0D79B9] dark:text-[#29A9E2]" />
                  Dream Narrative
                </label>
                <textarea
                  id="dream-text-input"
                  rows={7}
                  disabled={isBusy}
                  value={manualText}
                  onChange={(e) => setManualText(e.target.value)}
                  placeholder="Describe what you remember: where you were, who appeared, shifting objects, colors, and the prevailing emotion as you woke..."
                  className="w-full rounded-xl border border-[#003F7D]/18 dark:border-[#84CEEF]/18 bg-[#FFFAE8] dark:bg-[#050911] p-4 text-[15px] leading-relaxed text-[#000000] dark:text-[#FFFAE8] placeholder:text-[#28425E]/50 dark:placeholder:text-[#A4C4DE]/45 focus:border-[#118BD4] dark:focus:border-[#29A9E2] focus:outline-none resize-y"
                />
                <div className="flex items-center justify-between text-xs text-[#28425E]/80 dark:text-[#A4C4DE]/75">
                  <span>Write fragments or full prose</span>
                  <span className="font-mono tabular-nums">
                    {manualText.trim().length} chars
                  </span>
                </div>
              </div>
            )}

            {mode === "upload" && (
              <div className="flex flex-col items-center text-center space-y-5 py-4">
                <label className="flex w-full max-w-md cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#003F7D]/25 dark:border-[#84CEEF]/25 bg-[#FFFAE8]/70 dark:bg-[#050911]/70 px-6 py-9 transition-colors hover:border-[#118BD4] dark:hover:border-[#29A9E2]">
                  <Upload className="mb-3 h-7 w-7 text-[#0D79B9] dark:text-[#29A9E2]" />
                  <span className="text-sm font-medium text-[#000000] dark:text-[#FFFAE8]">
                    {uploadedFileName || "Select a voice memo"}
                  </span>
                  <span className="mt-1 text-xs text-[#28425E] dark:text-[#A4C4DE]">
                    Supports MP3, WAV, M4A, WEBM, or OGG
                  </span>
                  <input
                    type="file"
                    accept="audio/*"
                    disabled={isBusy}
                    onChange={handleAudioFileUpload}
                    className="sr-only"
                  />
                </label>

                {recordedUrl && (
                  <audio
                    controls
                    src={recordedUrl}
                    className="w-full max-w-md h-11 rounded-lg"
                  />
                )}
              </div>
            )}

            {mode === "live" && <LiveDreamVoice />}
          </div>

          {/* Emotional Mood Tagging Selector */}
          {mode !== "live" && (
            <div className="border-t border-[#003F7D]/10 dark:border-[#84CEEF]/12 pt-5 pb-6 space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-medium text-[#28425E] dark:text-[#A4C4DE]">
                  Waking Mood Tags
                </span>
                <span className="text-xs text-[#28425E]/75 dark:text-[#A4C4DE]/75 tabular-nums">
                  {selectedMoods.length > 0
                    ? `${selectedMoods.length} selected`
                    : "Optional"}
                </span>
              </div>
              <div
                role="group"
                aria-label="Dream mood tags"
                className="grid grid-cols-2 sm:grid-cols-4 gap-2"
              >
                {DREAM_MOOD_OPTIONS.map((mood) => {
                  const Icon = mood.icon;
                  const active = selectedMoods.includes(mood.id);
                  return (
                    <button
                      key={mood.id}
                      type="button"
                      aria-pressed={active}
                      disabled={isBusy}
                      title={mood.hint}
                      onClick={() => toggleMood(mood.id)}
                      className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#118BD4] dark:focus-visible:outline-[#29A9E2] ${
                        active
                          ? "border-[#866AAF] bg-[#866AAF]/15 text-[#4E3675] dark:border-[#866AAF] dark:bg-[#866AAF]/25 dark:text-[#FFFAE8]"
                          : "border-[#003F7D]/14 dark:border-[#84CEEF]/15 bg-[#FFFAE8]/50 dark:bg-[#050911]/60 text-[#28425E] dark:text-[#A4C4DE] hover:border-[#118BD4] dark:hover:border-[#29A9E2] hover:text-[#000000] dark:hover:text-[#FFFAE8]"
                      }`}
                    >
                      <Icon
                        className={`h-3.5 w-3.5 shrink-0 ${
                          active
                            ? "text-[#6B4F94] dark:text-[#B89CE0]"
                            : "text-[#0D79B9] dark:text-[#29A9E2]"
                        }`}
                      />
                      <span className="truncate">{mood.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {errorMsg && mode !== "live" && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-3 rounded-xl border border-rose-500/30 bg-rose-50 dark:bg-rose-950/35 p-3.5 text-xs leading-relaxed text-rose-900 dark:text-rose-200"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-300 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {mode !== "live" && (
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#003F7D]/12 dark:border-[#84CEEF]/12 pt-5">
              <div className="text-xs text-[#28425E] dark:text-[#A4C4DE]">
                {stage === "idle" && (
                  <span>
                    {imageSize} surrealist painting · Jungian archetype analysis · symbol chat
                  </span>
                )}
                {stage === "transcribing" && (
                  <span className="inline-flex items-center gap-2 text-[#0D79B9] dark:text-[#84CEEF] font-medium">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Transcribing spoken dream...
                  </span>
                )}
                {stage === "interpreting" && (
                  <span className="inline-flex items-center gap-2 text-[#0D79B9] dark:text-[#84CEEF] font-medium">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Mapping Jungian archetypes and emotional core...
                  </span>
                )}
                {stage === "painting" && (
                  <span className="inline-flex items-center gap-2 text-[#0D79B9] dark:text-[#84CEEF] font-medium">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Generating {imageSize} surrealist artwork...
                  </span>
                )}
              </div>

              <button
                type="button"
                disabled={
                  isBusy ||
                  isRecording ||
                  (mode === "write" ? manualText.trim().length < 15 : !recordedBlob)
                }
                onClick={handleProcessDream}
                className="rounded-lg bg-[#0D79B9] dark:bg-[#29A9E2] px-5 py-2.5 text-xs font-semibold tracking-wide text-white dark:text-[#000000] transition-colors duration-150 hover:bg-[#003F7D] dark:hover:bg-[#84CEEF] disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#118BD4] dark:focus-visible:outline-[#84CEEF]"
              >
                {isBusy
                  ? "Processing..."
                  : mode === "write"
                    ? "Interpret & Illustrate"
                    : "Transcribe & Interpret"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const DreamRecorder = VoiceRecorder;
