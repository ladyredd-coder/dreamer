import React, { useMemo, useState } from "react";
import { Search, Trash2, Image as ImageIcon } from "lucide-react";
import type { DreamEntry } from "../types/dream";

interface DreamArchiveProps {
  dreams: DreamEntry[];
  onOpenDream: (id: string) => void;
  onDeleteDream: (id: string) => void;
  onRecordNew: () => void;
}

export const DreamArchive: React.FC<DreamArchiveProps> = ({
  dreams,
  onOpenDream,
  onDeleteDream,
  onRecordNew,
}) => {
  const [query, setQuery] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filteredDreams = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return dreams;
    return dreams.filter((d) => {
      const inTitle = d.interpretation.title.toLowerCase().includes(q);
      const inCore = d.interpretation.emotionalCore.toLowerCase().includes(q);
      const inTranscript = d.transcript.toLowerCase().includes(q);
      const inMoods = (d.moodTags ?? []).some((m) =>
        m.toLowerCase().includes(q)
      );
      const inArchetypes = d.interpretation.archetypes.some((a) =>
        a.name.toLowerCase().includes(q)
      );
      const inSymbols = d.interpretation.symbols.some((s) =>
        s.symbol.toLowerCase().includes(q)
      );
      return (
        inTitle ||
        inCore ||
        inTranscript ||
        inMoods ||
        inArchetypes ||
        inSymbols
      );
    });
  }, [dreams, query]);

  return (
    <div className="mx-auto max-w-6xl px-6 py-8 md:py-12 space-y-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-[#003F7D]/12 dark:border-[#84CEEF]/12 pb-8">
        <div className="space-y-2">
          <h1 className="font-display text-4xl font-semibold text-[#000000] dark:text-[#FFFAE8]">
            Dream Archive
          </h1>
          <p className="text-sm text-[#28425E] dark:text-[#A4C4DE]">
            Your recorded dream monographs, surrealist paintings, and symbol dialogues.
          </p>
        </div>

        <div className="relative w-full md:w-80">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#28425E] dark:text-[#A4C4DE]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search moods, symbols, archetypes..."
            aria-label="Search dream archive"
            className="w-full rounded-lg border border-[#003F7D]/16 dark:border-[#84CEEF]/18 bg-white dark:bg-[#0A1424] py-2.5 pl-10 pr-4 text-sm text-[#000000] dark:text-[#FFFAE8] placeholder:text-[#28425E]/50 dark:placeholder:text-[#A4C4DE]/45 focus:border-[#118BD4] dark:focus:border-[#29A9E2] focus:outline-none"
          />
        </div>
      </div>

      {filteredDreams.length === 0 ? (
        <div className="rounded-2xl border border-[#003F7D]/14 dark:border-[#84CEEF]/15 bg-white dark:bg-[#0A1424] py-16 px-6 text-center space-y-4">
          <p className="font-display text-2xl font-semibold text-[#000000] dark:text-[#FFFAE8]">
            {query ? "No matching dream monographs" : "Your archive is empty"}
          </p>
          <p className="text-sm text-[#28425E] dark:text-[#A4C4DE] max-w-md mx-auto">
            {query
              ? "Try searching for another mood, symbol, emotion, or archetype."
              : "Record your first waking dream to generate its surrealist painting and Jungian interpretation."}
          </p>
          {!query && (
            <button
              type="button"
              onClick={onRecordNew}
              className="mt-2 rounded-lg bg-[#0D79B9] dark:bg-[#29A9E2] px-5 py-2.5 text-xs font-semibold text-white dark:text-[#000000] hover:bg-[#003F7D] dark:hover:bg-[#84CEEF] cursor-pointer"
            >
              Record Dream
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
          {filteredDreams.map((dream) => {
            const dateStr = new Date(dream.createdAt).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
              year: "numeric",
            });
            const primaryArchetype =
              dream.interpretation.archetypes[0]?.name || "Archetypal Study";
            const moodSummary =
              dream.moodTags && dream.moodTags.length > 0
                ? dream.moodTags.slice(0, 2).join(" / ")
                : null;

            return (
              <div
                key={dream.id}
                className="group flex flex-col justify-between rounded-2xl border border-[#003F7D]/14 dark:border-[#84CEEF]/15 bg-white dark:bg-[#0A1424] overflow-hidden transition-colors duration-150 hover:border-[#118BD4] dark:hover:border-[#29A9E2]"
              >
                <button
                  type="button"
                  onClick={() => onOpenDream(dream.id)}
                  className="text-left flex-1 flex flex-col cursor-pointer"
                >
                  <div className="aspect-[4/3] w-full overflow-hidden bg-[#FFFAE8] dark:bg-[#050911]">
                    {dream.imageUrl ? (
                      <img
                        src={dream.imageUrl}
                        alt={dream.interpretation.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#84CEEF]/20 to-[#866AAF]/15 dark:from-[#003F7D]/30 dark:to-[#050911] p-6 text-center">
                        <ImageIcon className="mb-2 h-6 w-6 text-[#0D79B9] dark:text-[#29A9E2]" />
                        <span className="text-xs text-[#28425E] dark:text-[#A4C4DE]">
                          Artwork pending
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="p-5 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#28425E] dark:text-[#A4C4DE] tabular-nums">
                      <span>{dateStr}</span>
                      <span aria-hidden="true">·</span>
                      <span>{moodSummary || primaryArchetype}</span>
                      <span aria-hidden="true">·</span>
                      <span>{dream.imageSize}</span>
                    </div>

                    <h2 className="font-display text-2xl font-semibold text-[#000000] dark:text-[#FFFAE8] group-hover:text-[#0D79B9] dark:group-hover:text-[#29A9E2] transition-colors leading-snug">
                      {dream.interpretation.title}
                    </h2>

                    <p className="text-xs leading-relaxed text-[#28425E] dark:text-[#A4C4DE] line-clamp-2">
                      {dream.interpretation.emotionalCore} — {dream.transcript}
                    </p>
                  </div>
                </button>

                <div className="flex items-center justify-between border-t border-[#003F7D]/10 dark:border-[#84CEEF]/12 px-5 py-3 text-xs">
                  <button
                    type="button"
                    onClick={() => onOpenDream(dream.id)}
                    className="font-semibold text-[#0D79B9] dark:text-[#29A9E2] hover:text-[#003F7D] dark:hover:text-[#84CEEF] cursor-pointer"
                  >
                    Open Monograph
                  </button>

                  {confirmDeleteId === dream.id ? (
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteDream(dream.id);
                          setConfirmDeleteId(null);
                        }}
                        className="text-rose-700 dark:text-rose-300 hover:underline font-medium cursor-pointer"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="text-[#28425E] dark:text-[#A4C4DE] hover:text-[#000000] dark:hover:text-[#FFFAE8] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(dream.id)}
                      aria-label={`Delete ${dream.interpretation.title}`}
                      className="text-[#28425E]/70 dark:text-[#A4C4DE]/70 hover:text-rose-600 dark:hover:text-rose-300 transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
