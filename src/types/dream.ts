export type ImageSize = "1K" | "2K" | "4K";

export type DreamMoodTag =
  | "Anxious"
  | "Ethereal"
  | "Joyful"
  | "Surreal"
  | "Melancholic"
  | "Lucid"
  | "Nostalgic"
  | "Uncanny";

export interface JungianArchetype {
  name: string;
  category: string;
  manifestation: string;
  meaning: string;
}

export interface DreamSymbol {
  symbol: string;
  contextInDream: string;
  psychologicalSignificance: string;
}

export interface DreamInterpretation {
  title: string;
  emotionalCore: string;
  affectiveTone: string;
  imagePrompt: string;
  archetypes: JungianArchetype[];
  symbols: DreamSymbol[];
  synthesis: string;
  reflectionPrompts: string[];
}

export interface ChatMessage {
  id: string;
  role: "user" | "model";
  text: string;
  createdAt: string;
}

export interface DreamEntry {
  id: string;
  createdAt: string;
  durationSeconds?: number;
  audioDataUrl?: string;
  transcript: string;
  moodTags?: DreamMoodTag[];
  interpretation: DreamInterpretation;
  imageUrl?: string;
  imageSize: ImageSize;
  imageError?: string;
  chatHistory: ChatMessage[];
  isSample?: boolean;
}
