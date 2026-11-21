import React, { useMemo } from "react";
import type { DreamEntry } from "../types/dream";

interface ArchetypeIndexProps {
  dreams: DreamEntry[];
  onOpenDream: (id: string) => void;
}

interface ClassicArchetype {
  name: string;
  keywords: string[];
  essence: string;
  wakingSignal: string;
}

const CLASSIC_JUNGIAN_ARCHETYPES: ClassicArchetype[] = [
  {
    name: "The Shadow",
    keywords: ["shadow"],
    essence:
      "Disowned instincts, repressed fears, or unrecognized vitality appearing as a pursuer, locked room, or dark double.",
    wakingSignal:
      "Calls for integration rather than rejection—what frightens or irritates you often holds unlived energy.",
  },
  {
    name: "Anima & Animus",
    keywords: ["anima", "animus"],
    essence:
      "The inner relational bridge to the unconscious, often appearing as an enigmatic guide, lover, or stranger across a threshold.",
    wakingSignal:
      "Reflects how you relate to vulnerability, intuition, and creative receptivity.",
  },
  {
    name: "The Self",
    keywords: ["self", "mandala", "wholeness", "center"],
    essence:
      "The organizing center of the total psyche—manifesting as sacred geometry, luminous thresholds, or quiet wholeness.",
    wakingSignal:
      "Points toward alignment between conscious ambition and deeper inner truth.",
  },
  {
    name: "The Wise Old Figure",
    keywords: ["wise", "mentor", "archivist", "elder", "sage"],
    essence:
      "An inner principle of discernment and calm perspective appearing as an archivist, teacher, or traveler with a lantern.",
    wakingSignal:
      "Surfaces when you already possess the quiet wisdom needed for an uncertain choice.",
  },
  {
    name: "The Persona",
    keywords: ["persona", "mask", "stage", "glass"],
    essence:
      "The social mask worn for adaptation, appearing in dreams of missing clothes, mirrors, transparent walls, or public stages.",
    wakingSignal:
      "Examines where outward performance has drifted from authentic feeling.",
  },
  {
    name: "The Threshold Guardian",
    keywords: ["threshold", "guardian", "staircase", "gate", "bridge"],
    essence:
      "Tests of readiness before psychological transition—bridges, narrow stairs, customs borders, or unguarded doorways.",
    wakingSignal:
      "Highlights the exact boundary where habitual safety ends and growth begins.",
  },
  {
    name: "The Trickster",
    keywords: ["trickster", "fool", "shift"],
    essence:
      "Disruptive reversals, absurd logic, and sudden transformations that puncture rigid ego certainty.",
    wakingSignal:
      "Invites humor and flexibility where plans have grown overly controlling.",
  },
  {
    name: "The Collective Unconscious",
    keywords: ["collective", "ocean", "flood", "tidal", "abyss"],
    essence:
      "Primal landscapes—deep oceans, ancient libraries, subterranean caves—carrying shared human mythic patterns.",
    wakingSignal:
      "Reminds the ego that personal struggles participate in deeper seasonal and human rhythms.",
  },
];

export const ArchetypeIndex: React.FC<ArchetypeIndexProps> = ({
  dreams,
  onOpenDream,
}) => {
  const archetypeMatches = useMemo(() => {
    return CLASSIC_JUNGIAN_ARCHETYPES.map((arch) => {
      const matchingDreams = dreams.filter((dream) =>
        dream.interpretation.archetypes.some((a) =>
          arch.keywords.some((kw) => a.name.toLowerCase().includes(kw))
        )
      );
      return {
        ...arch,
        matchingDreams,
      };
    });
  }, [dreams]);

  return (
    <div className="mx-auto max-w-6xl px-6 py-8 md:py-12 space-y-10">
      <div className="border-b border-[#003F7D]/12 dark:border-[#84CEEF]/12 pb-8 space-y-3">
        <p className="text-xs font-semibold tracking-[0.14em] uppercase text-[#0D79B9] dark:text-[#84CEEF]">
          Analytical Framework
        </p>
        <h1 className="font-display text-4xl font-semibold text-[#000000] dark:text-[#FFFAE8]">
          Jungian Archetype Index
        </h1>
        <p className="text-sm text-[#28425E] dark:text-[#A4C4DE] max-w-2xl leading-relaxed">
          Recognized structural patterns of the psyche observed across your dream archive. Select any linked dream monograph to revisit its interpretation and symbol dialogue.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {archetypeMatches.map((item) => (
          <section
            key={item.name}
            className="rounded-2xl border border-[#003F7D]/14 dark:border-[#84CEEF]/15 bg-white dark:bg-[#0A1424] p-6 flex flex-col justify-between space-y-5"
          >
            <div className="space-y-3">
              <div className="flex items-baseline justify-between gap-4">
                <h2 className="font-display text-2xl font-semibold text-[#000000] dark:text-[#FFFAE8]">
                  {item.name}
                </h2>
                <span className="font-mono text-xs font-medium text-[#6B4F94] dark:text-[#B89CE0] tabular-nums whitespace-nowrap">
                  {item.matchingDreams.length}{" "}
                  {item.matchingDreams.length === 1 ? "dream" : "dreams"}
                </span>
              </div>
              <p className="text-sm leading-relaxed text-[#17283A] dark:text-[#EAE6D7]">
                {item.essence}
              </p>
              <p className="text-xs leading-relaxed text-[#28425E] dark:text-[#A4C4DE]">
                {item.wakingSignal}
              </p>
            </div>

            {item.matchingDreams.length > 0 && (
              <div className="border-t border-[#003F7D]/10 dark:border-[#84CEEF]/12 pt-4 space-y-2">
                <span className="text-[11px] font-medium text-[#28425E] dark:text-[#A4C4DE]">
                  Appeared in
                </span>
                <div className="flex flex-col gap-1.5">
                  {item.matchingDreams.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => onOpenDream(d.id)}
                      className="text-left text-xs font-semibold text-[#0D79B9] dark:text-[#29A9E2] hover:text-[#003F7D] dark:hover:text-[#84CEEF] transition-colors truncate cursor-pointer"
                    >
                      {d.interpretation.title}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  );
};
