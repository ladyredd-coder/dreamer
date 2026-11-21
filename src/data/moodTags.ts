import {
  CloudLightning,
  Feather,
  Sun,
  Orbit,
  CloudRain,
  Zap,
  Hourglass,
  Moon,
  type LucideIcon,
} from "lucide-react";
import type { DreamMoodTag } from "../types/dream";

export interface MoodTagOption {
  id: DreamMoodTag;
  label: string;
  hint: string;
  icon: LucideIcon;
}

export const DREAM_MOOD_OPTIONS: MoodTagOption[] = [
  {
    id: "Anxious",
    label: "Anxious",
    hint: "Urgency, pursuit, or tension",
    icon: CloudLightning,
  },
  {
    id: "Ethereal",
    label: "Ethereal",
    hint: "Weightless, luminous, or serene",
    icon: Feather,
  },
  {
    id: "Joyful",
    label: "Joyful",
    hint: "Warmth, relief, or elation",
    icon: Sun,
  },
  {
    id: "Surreal",
    label: "Surreal",
    hint: "Impossible physics or morphing forms",
    icon: Orbit,
  },
  {
    id: "Melancholic",
    label: "Melancholic",
    hint: "Quiet grief, longing, or solitude",
    icon: CloudRain,
  },
  {
    id: "Lucid",
    label: "Lucid",
    hint: "Heightened awareness inside the dream",
    icon: Zap,
  },
  {
    id: "Nostalgic",
    label: "Nostalgic",
    hint: "Past places or childhood echoes",
    icon: Hourglass,
  },
  {
    id: "Uncanny",
    label: "Uncanny",
    hint: "Familiar yet strangely altered",
    icon: Moon,
  },
];
