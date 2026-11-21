import "dotenv/config";
import express, { type Request, type Response } from "express";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { WebSocketServer, WebSocket } from "ws";
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  Type,
  type LiveServerMessage,
} from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured. Please add your API key in Settings > Secrets."
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function unwrapErrorMessage(raw: string): string {
  let current = raw.trim();
  for (let i = 0; i < 3; i++) {
    if (current.startsWith("{")) {
      try {
        const parsed = JSON.parse(current) as {
          error?: { message?: string } | string;
          message?: string;
        };
        if (typeof parsed.error === "object" && parsed.error?.message) {
          current = parsed.error.message;
          continue;
        }
        if (typeof parsed.error === "string") {
          current = parsed.error;
          continue;
        }
        if (typeof parsed.message === "string") {
          current = parsed.message;
          continue;
        }
      } catch {
        break;
      }
    }
    break;
  }
  return current;
}

function isHighDemandError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return (
    raw.includes("503") ||
    raw.includes("UNAVAILABLE") ||
    raw.includes("high demand")
  );
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const statusMatch = raw.match(/\b(400|401|403|404|429|500|503)\b/);
  const status = statusMatch ? Number(statusMatch[1]) : 500;

  if (
    raw.includes("GEMINI_API_KEY") ||
    raw.includes("API_KEY_INVALID") ||
    status === 401
  ) {
    return {
      status: 400,
      message:
        "Invalid or missing Gemini API key. Please check or select an API key in Settings > Secrets.",
    };
  }
  if (raw.includes("PERMISSION_DENIED") || status === 403) {
    return {
      status: 403,
      message:
        "Permission denied for this Gemini model. Please verify your API key in Settings > Secrets.",
    };
  }
  if (raw.includes("RESOURCE_EXHAUSTED") || status === 429) {
    return {
      status: 429,
      message:
        "Quota exhausted or billing-enabled API key required for this model (such as gemini-3-pro-image-preview). You can select a paid-tier API key in Settings > Secrets.",
    };
  }
  const cleanMessage = unwrapErrorMessage(raw);
  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: cleanMessage || "An unexpected error occurred while contacting Gemini.",
  };
}

async function withRetry<T>(fn: () => Promise<T>, retries = 0): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    const isTransient = raw.includes("ECONNRESET");
    if (retries > 0 && isTransient) {
      await new Promise((r) => setTimeout(r, 700));
      return withRetry(fn, retries - 1);
    }
    throw err;
  }
}

interface DreamContextPayload {
  title?: string;
  transcript?: string;
  emotionalCore?: string;
  moodTags?: string[];
  archetypes?: Array<{ name: string; manifestation: string; meaning: string }>;
  symbols?: Array<{
    symbol: string;
    contextInDream: string;
    psychologicalSignificance: string;
  }>;
  synthesis?: string;
}

function buildDreamAnalystInstruction(dreamContext?: DreamContextPayload): string {
  if (!dreamContext || (!dreamContext.transcript && !dreamContext.title)) {
    return `You are Somnia's Jungian Dream Analyst, a warm, insightful depth psychologist guiding the dreamer in real time immediately upon waking. Help them articulate dream fragments, notice emotional nuances, and explore archetypal symbols with curiosity rather than rigid dictionary meanings. Keep spoken responses natural, calm, and concise (2 to 4 sentences per turn).`;
  }

  const archetypeSummary = (dreamContext.archetypes ?? [])
    .map((a) => `- ${a.name}: ${a.manifestation} (${a.meaning})`)
    .join("\n");
  const symbolSummary = (dreamContext.symbols ?? [])
    .map(
      (s) =>
        `- ${s.symbol}: ${s.contextInDream} -> ${s.psychologicalSignificance}`
    )
    .join("\n");
  const moodLine =
    dreamContext.moodTags && dreamContext.moodTags.length > 0
      ? dreamContext.moodTags.join(", ")
      : "Unspecified";

  return `You are Somnia's Jungian Dream Analyst, a thoughtful, grounded depth psychologist guiding the dreamer in exploring symbols and emotional undercurrents from their dream.

Context of the dream being discussed:
Title: ${dreamContext.title || "Untitled Dream"}
Core Emotional Theme: ${dreamContext.emotionalCore || "Unspecified"}
Dreamer-Tagged Moods: ${moodLine}
Dream Transcript:
"""
${dreamContext.transcript || "No transcript provided."}
"""

Active Jungian Archetypes Identified:
${archetypeSummary || "None recorded."}

Key Symbols Identified:
${symbolSummary || "None recorded."}

Initial Psychological Synthesis:
${dreamContext.synthesis || "None recorded."}

Guidelines for this dialogue:
- Address the dreamer directly with warmth, intellectual depth, and curiosity.
- When asked about a specific symbol, explore its personal associations, archetypal resonance, and compensatory role in the dreamer's psyche—invite the dreamer's own associations rather than dictating rigid meanings.
- Keep responses focused, evocative, and natural.`;
}

const app = express();
app.use(express.json({ limit: "35mb" }));

// 1. Transcribe Dream Audio (`gemini-3.5-transcribe`)
app.post("/api/dreams/transcribe", async (req: Request, res: Response) => {
  try {
    const { audioBase64, mimeType } = req.body as {
      audioBase64?: string;
      mimeType?: string;
    };
    if (!audioBase64 || typeof audioBase64 !== "string") {
      res.status(400).json({ error: "Missing audioBase64 payload." });
      return;
    }

    const ai = getAiClient();
    const cleanMime = (mimeType || "audio/webm").split(";")[0].trim();

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: "gemini-3.5-transcribe",
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: cleanMime,
                data: audioBase64,
              },
            },
            {
              text: "Transcribe this spoken dream recording faithfully into natural prose. Preserve vivid sensory details, hesitations only where meaningful, and emotional nuances without inventing words.",
            },
          ],
        },
      })
    );

    const transcript = (response.text ?? "").trim();
    if (!transcript) {
      res
        .status(422)
        .json({ error: "No speech could be transcribed from the recording." });
      return;
    }

    res.json({ transcript });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// 2. Structured Jungian Psychological Interpretation (`gemini-4-hydrogen` with ThinkingLevel.HIGH)
app.post("/api/dreams/interpret", async (req: Request, res: Response) => {
  try {
    const { transcript, moodTags } = req.body as {
      transcript?: string;
      moodTags?: string[];
    };
    if (!transcript || typeof transcript !== "string" || !transcript.trim()) {
      res
        .status(400)
        .json({ error: "Dream transcript is required for interpretation." });
      return;
    }

    const ai = getAiClient();
    const moodContext =
      Array.isArray(moodTags) && moodTags.length > 0
        ? `\n\nThe dreamer tagged this dream's waking mood as: ${moodTags.join(", ")}. Integrate this emotional nuance into your interpretation and surrealist visual prompt.`
        : "";

    const interpretConfig = {
      systemInstruction:
        "You are a seasoned Jungian depth psychologist and dream analyst. Interpret dreams with nuance, clinical warmth, and mythic precision. Avoid pop-psychology cliches, fortune-telling, or generic advice. Ground every archetype and symbol directly in the dreamer's narrative, emotional atmosphere, and the process of individuation. For imagePrompt, compose a museum-grade surrealist oil-painting prompt (inspired by Remedios Varo, Leonora Carrington, Rene Magritte, or Giorgio de Chirico) that captures the dream's core emotional theme and key symbols visually, with zero text, letters, or watermarks in the painting.",
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.LOW,
      },
      responseMimeType: "application/json",
      responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: {
                type: Type.STRING,
                description:
                  "Poetic 3 to 6 word title capturing the essence of the dream.",
              },
              emotionalCore: {
                type: Type.STRING,
                description:
                  "Concise evocative phrase summarizing the core emotional theme.",
              },
              affectiveTone: {
                type: Type.STRING,
                description:
                  "2 to 3 mood adjectives separated by commas, e.g. 'Liminal, Reverent, Unsettled'.",
              },
              imagePrompt: {
                type: Type.STRING,
                description:
                  "Detailed surrealist fine-art oil painting prompt representing the core emotional theme and symbols of the dream. Specify lighting, texture, atmosphere, and composition. No text in the image.",
              },
              archetypes: {
                type: Type.ARRAY,
                description:
                  "2 to 4 recognized Jungian archetypes active in the dream.",
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: {
                      type: Type.STRING,
                      description:
                        "Archetype name, e.g. The Shadow, Anima, The Self, Persona, Wise Old Figure, The Trickster, Threshold Guardian.",
                    },
                    category: {
                      type: Type.STRING,
                      description:
                        "Dynamic role, e.g. Confrontation, Guidance, Integration, Compensation.",
                    },
                    manifestation: {
                      type: Type.STRING,
                      description:
                        "How this archetype specifically manifested in the dream.",
                    },
                    meaning: {
                      type: Type.STRING,
                      description:
                        "Psychological significance for the dreamer's individuation and waking life.",
                    },
                  },
                  required: ["name", "category", "manifestation", "meaning"],
                },
              },
              symbols: {
                type: Type.ARRAY,
                description:
                  "3 to 6 key dream symbols extracted from the transcript.",
                items: {
                  type: Type.OBJECT,
                  properties: {
                    symbol: {
                      type: Type.STRING,
                      description: "Name of the dream symbol (1 to 3 words).",
                    },
                    contextInDream: {
                      type: Type.STRING,
                      description:
                        "Brief description of how it appeared or behaved in the dream.",
                    },
                    psychologicalSignificance: {
                      type: Type.STRING,
                      description:
                        "Jungian symbolic resonance and emotional weight.",
                    },
                  },
                  required: [
                    "symbol",
                    "contextInDream",
                    "psychologicalSignificance",
                  ],
                },
              },
              synthesis: {
                type: Type.STRING,
                description:
                  "A cohesive 2 to 3 paragraph psychological synthesis weaving the archetypes, shadow tensions, and compensatory message of the unconscious.",
              },
              reflectionPrompts: {
                type: Type.ARRAY,
                description:
                  "3 open-ended reflective questions for the dreamer to ponder.",
                items: { type: Type.STRING },
              },
            },
            required: [
              "title",
              "emotionalCore",
              "affectiveTone",
              "imagePrompt",
              "archetypes",
              "symbols",
              "synthesis",
              "reflectionPrompts",
            ],
          },
    };

    const contentsPrompt = `Analyze the following dream transcript through a rigorous Jungian analytical psychology lens:${moodContext}\n\n"""\n${transcript.trim()}\n"""`;

    let response;
    try {
      response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: contentsPrompt,
        config: interpretConfig,
      });
    } catch (primaryErr) {
      if (!isHighDemandError(primaryErr)) {
        throw primaryErr;
      }
      response = await ai.models.generateContent({
        model: "gemini-3.1-flash-lite",
        contents: contentsPrompt,
        config: {
          ...interpretConfig,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        },
      });
    }

    const jsonText = (response.text ?? "{}").trim();
    const parsed = JSON.parse(jsonText);
    res.json(parsed);
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// 3. Surrealist Artwork Generation (`gemini-3-pro-image-preview` with 1K / 2K / 4K support)
app.post("/api/dreams/image", async (req: Request, res: Response) => {
  try {
    const { prompt, imageSize, aspectRatio } = req.body as {
      prompt?: string;
      imageSize?: "1K" | "2K" | "4K";
      aspectRatio?: string;
    };

    if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
      res.status(400).json({ error: "Missing surrealist image prompt." });
      return;
    }

    const validSizes = new Set(["1K", "2K", "4K"]);
    const resolvedSize =
      imageSize && validSizes.has(imageSize) ? imageSize : "1K";
    const resolvedAspect = aspectRatio || "4:3";

    const ai = getAiClient();

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: "gemini-3-pro-image-preview",
        contents: {
          parts: [
            {
              text: `${prompt.trim()} Fine-art surrealist oil painting on textured linen canvas, museum gallery lighting, rich symbolic atmosphere, no text or typography anywhere in the frame.`,
            },
          ],
        },
        config: {
          imageConfig: {
            aspectRatio: resolvedAspect,
            imageSize: resolvedSize,
          },
        },
      })
    );

    let imageUrl = "";
    let caption = "";
    for (const part of response.candidates?.[0]?.content?.parts ?? []) {
      if (part.inlineData?.data) {
        const mime = part.inlineData.mimeType ?? "image/png";
        imageUrl = `data:${mime};base64,${part.inlineData.data}`;
      } else if (part.text) {
        caption += part.text;
      }
    }

    if (!imageUrl) {
      res.status(502).json({
        error: "Gemini did not return an image frame. Please try again.",
      });
      return;
    }

    res.json({
      imageUrl,
      imageSize: resolvedSize,
      caption: caption.trim() || undefined,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// 4. Multi-Turn Dream Symbol Dialogue Chat (`gemini-4-hydrogen`, SSE streaming)
app.post("/api/dreams/chat", async (req: Request, res: Response) => {
  try {
    const { dreamContext, history, message } = req.body as {
      dreamContext?: DreamContextPayload;
      history?: Array<{ role: "user" | "model"; text: string }>;
      message?: string;
    };

    if (!message || typeof message !== "string" || !message.trim()) {
      res.status(400).json({ error: "Message is required." });
      return;
    }

    const ai = getAiClient();
    const systemInstruction = buildDreamAnalystInstruction(dreamContext);

    const formattedHistory = (history ?? [])
      .filter(
        (m) =>
          m &&
          (m.role === "user" || m.role === "model") &&
          typeof m.text === "string" &&
          m.text.trim()
      )
      .map((m) => ({
        role: m.role,
        parts: [{ text: m.text }],
      }));

    const createAndStream = async (modelName: string) => {
      const chat = ai.chats.create({
        model: modelName,
        config: {
          systemInstruction,
        },
        history: formattedHistory,
      });
      return chat.sendMessageStream({
        message: message.trim(),
      });
    };

    let stream;
    try {
      stream = await createAndStream("gemini-4-hydrogen");
    } catch (primaryErr) {
      if (!isHighDemandError(primaryErr)) {
        throw primaryErr;
      }
      stream = await createAndStream("gemini-3.1-flash-lite");
    }

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");

    for await (const chunk of stream) {
      const textChunk = chunk.text ?? "";
      if (textChunk) {
        res.write(`data: ${JSON.stringify({ text: textChunk })}\n\n`);
      }
    }

    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
    res.end();
  } catch (err) {
    const formatted = formatGeminiError(err);
    if (!res.headersSent) {
      res.status(formatted.status).json({ error: formatted.message });
    } else {
      res.write(`data: ${JSON.stringify({ error: formatted.message })}\n\n`);
      res.end();
    }
  }
});

// Ensure unmatched /api/* routes and Express body-parser errors always return JSON, never HTML
app.use("/api", (_req: Request, res: Response) => {
  res.status(404).json({ error: "API endpoint not found." });
});

app.use(
  (
    err: unknown,
    req: Request,
    res: Response,
    next: express.NextFunction
  ) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    if (req.path.startsWith("/api")) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
      return;
    }
    next(err);
  }
);

async function startServer() {
  const httpServer = http.createServer(app);

  // 5. Real-Time Live Voice Conversations via WebSocket (`gemini-3.8-live`)
  const wss = new WebSocketServer({ server: httpServer, path: "/api/live" });

  wss.on("connection", (clientWs: WebSocket) => {
    let liveSession: Awaited<ReturnType<GoogleGenAI["live"]["connect"]>> | null =
      null;
    let isClosing = false;

    const safeSend = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const closeSession = () => {
      if (isClosing) return;
      isClosing = true;
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // Ignore close errors
        }
        liveSession = null;
      }
    };

    clientWs.on("message", async (rawData) => {
      try {
        const msg = JSON.parse(rawData.toString()) as {
          type?: string;
          data?: string;
          text?: string;
          dreamContext?: DreamContextPayload;
        };

        if (msg.type === "init" && !liveSession) {
          const ai = getAiClient();
          const systemInstruction =
            buildDreamAnalystInstruction(msg.dreamContext) +
            "\n\nBecause this is a real-time spoken voice session, respond concisely in 2 to 4 natural sentences per turn without markdown formatting.";

          liveSession = await ai.live.connect({
            model: "gemini-3.8-live",
            config: {
              responseModalities: [Modality.AUDIO],
              speechConfig: {
                voiceConfig: { prebuiltVoiceConfig: { voiceName: "Zephyr" } },
              },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              systemInstruction,
            },
            callbacks: {
              onopen: () => {
                safeSend({ type: "ready" });
              },
              onmessage: (message: LiveServerMessage) => {
                const content = message.serverContent;
                if (content?.inputTranscription?.text) {
                  safeSend({
                    type: "inputTranscript",
                    text: content.inputTranscription.text,
                  });
                }
                if (content?.outputTranscription?.text) {
                  safeSend({
                    type: "outputTranscript",
                    text: content.outputTranscription.text,
                  });
                }
                for (const part of content?.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    safeSend({ type: "audio", data: part.inlineData.data });
                  }
                }
                if (content?.interrupted) {
                  safeSend({ type: "interrupted" });
                }
                if (content?.turnComplete) {
                  safeSend({ type: "turnComplete" });
                }
              },
              onerror: (errEvent) => {
                const formatted = formatGeminiError(
                  errEvent instanceof Error
                    ? errEvent
                    : new Error("Live API connection error")
                );
                safeSend({ type: "error", message: formatted.message });
              },
              onclose: () => {
                safeSend({ type: "closed" });
              },
            },
          });
          return;
        }

        if (msg.type === "audio" && msg.data && liveSession) {
          liveSession.sendRealtimeInput({
            audio: {
              data: msg.data,
              mimeType: "audio/pcm;rate=16000",
            },
          });
          return;
        }

        if (msg.type === "text" && msg.text && liveSession) {
          liveSession.sendRealtimeInput({ text: msg.text });
        }
      } catch (err) {
        const formatted = formatGeminiError(err);
        safeSend({ type: "error", message: formatted.message });
      }
    });

    clientWs.on("close", closeSession);
    clientWs.on("error", closeSession);
  });

  const isProd = process.env.NODE_ENV === "production";

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Somnia server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
