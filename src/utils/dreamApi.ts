import type {
  ChatMessage,
  DreamEntry,
  DreamInterpretation,
  DreamMoodTag,
  ImageSize,
} from "../types/dream";

async function parseJsonResponse<T>(
  res: Response,
  fallbackError: string
): Promise<T> {
  const raw = await res.text();
  const trimmed = raw.trim();

  if (!trimmed) {
    throw new Error(`${fallbackError} (empty response, HTTP ${res.status}).`);
  }

  if (trimmed.startsWith("<")) {
    throw new Error(
      `The server returned an HTML page instead of JSON (HTTP ${res.status}). This usually means the request timed out or the server was restarting—please try again.`
    );
  }

  let parsed: T & { error?: string };
  try {
    parsed = JSON.parse(trimmed) as T & { error?: string };
  } catch {
    throw new Error(`${fallbackError} (invalid JSON response, HTTP ${res.status}).`);
  }

  if (!res.ok) {
    throw new Error(parsed.error || `${fallbackError} (HTTP ${res.status}).`);
  }

  return parsed;
}

export async function transcribeDreamAudio(
  audioBase64: string,
  mimeType: string
): Promise<string> {
  const res = await fetch("/api/dreams/transcribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ audioBase64, mimeType }),
  });
  const data = await parseJsonResponse<{ transcript?: string }>(
    res,
    "Failed to transcribe dream audio"
  );
  if (!data.transcript) {
    throw new Error("No speech transcript was returned.");
  }
  return data.transcript;
}

export async function interpretDreamTranscript(
  transcript: string,
  moodTags?: DreamMoodTag[]
): Promise<DreamInterpretation> {
  const res = await fetch("/api/dreams/interpret", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ transcript, moodTags }),
  });
  const data = await parseJsonResponse<DreamInterpretation>(
    res,
    "Failed to generate psychological interpretation"
  );
  if (!data.title) {
    throw new Error("Incomplete interpretation returned by the model.");
  }
  return data;
}

export async function generateSurrealistImage(
  prompt: string,
  imageSize: ImageSize,
  aspectRatio = "4:3"
): Promise<{ imageUrl: string; imageSize: ImageSize }> {
  const res = await fetch("/api/dreams/image", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt, imageSize, aspectRatio }),
  });
  const data = await parseJsonResponse<{
    imageUrl?: string;
    imageSize?: ImageSize;
  }>(res, "Failed to generate surrealist artwork");
  if (!data.imageUrl) {
    throw new Error("No image data was returned.");
  }
  return {
    imageUrl: data.imageUrl,
    imageSize: data.imageSize || imageSize,
  };
}

export async function streamDreamChat(
  dream: DreamEntry,
  history: ChatMessage[],
  message: string,
  onChunk: (partialText: string) => void
): Promise<string> {
  const res = await fetch("/api/dreams/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      dreamContext: {
        title: dream.interpretation.title,
        transcript: dream.transcript,
        emotionalCore: dream.interpretation.emotionalCore,
        moodTags: dream.moodTags,
        archetypes: dream.interpretation.archetypes,
        symbols: dream.interpretation.symbols,
        synthesis: dream.interpretation.synthesis,
      },
      history: history.map((m) => ({ role: m.role, text: m.text })),
      message,
    }),
  });

  if (!res.ok) {
    const raw = await res.text();
    if (raw.trim().startsWith("<")) {
      throw new Error(
        `Dream Analyst connection returned an unexpected HTML response (HTTP ${res.status}). Please try again.`
      );
    }
    try {
      const errData = JSON.parse(raw) as { error?: string };
      throw new Error(errData.error || "Failed to connect to Dream Analyst.");
    } catch {
      throw new Error(`Failed to connect to Dream Analyst (HTTP ${res.status}).`);
    }
  }

  const reader = res.body?.getReader();
  if (!reader) {
    throw new Error("Streaming response unavailable.");
  }

  const decoder = new TextDecoder();
  let buffer = "";
  let accumulated = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const events = buffer.split("\n\n");
    buffer = events.pop() ?? "";

    for (const evt of events) {
      const line = evt.split("\n").find((l) => l.startsWith("data: "));
      if (!line) continue;
      const jsonStr = line.slice(6).trim();
      if (!jsonStr) continue;

      const parsed = JSON.parse(jsonStr) as {
        text?: string;
        done?: boolean;
        error?: string;
      };
      if (parsed.error) {
        throw new Error(parsed.error);
      }
      if (parsed.text) {
        accumulated += parsed.text;
        onChunk(accumulated);
      }
    }
  }

  return accumulated;
}
