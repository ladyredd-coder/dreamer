import { useEffect, useState } from "react";
import { MotionConfig } from "motion/react";
import { Sun, Moon } from "lucide-react";
import { Header, type AppView } from "./components/Header";
import { VoiceRecorder } from "./components/VoiceRecorder";
import { DreamMonograph } from "./components/DreamMonograph";
import { DreamArchive } from "./components/DreamArchive";
import { ArchetypeIndex } from "./components/ArchetypeIndex";
import type { DreamEntry } from "./types/dream";
import { deleteDream, loadDreams, saveDream } from "./utils/dreamStorage";

type ThemeMode = "light" | "dark";

export default function App() {
  const [view, setView] = useState<AppView>("capture");
  const [dreams, setDreams] = useState<DreamEntry[]>([]);
  const [selectedDreamId, setSelectedDreamId] = useState<string | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem("somnia_theme");
      return saved === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    try {
      localStorage.setItem("somnia_theme", theme);
    } catch {
      // Ignore storage failures
    }
  }, [theme]);

  useEffect(() => {
    let active = true;
    loadDreams()
      .then((items) => {
        if (!active) return;
        setDreams(items);
        if (items.length > 0) {
          setSelectedDreamId(items[0].id);
        }
        setIsLoaded(true);
      })
      .catch(() => {
        if (active) setIsLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleDreamCreated(newDream: DreamEntry) {
    setDreams((prev) => [newDream, ...prev]);
    setSelectedDreamId(newDream.id);
    setView("monograph");
    await saveDream(newDream);
  }

  async function handleUpdateDream(updated: DreamEntry) {
    setDreams((prev) =>
      prev.map((d) => (d.id === updated.id ? updated : d))
    );
    await saveDream(updated);
  }

  async function handleDeleteDream(id: string) {
    setDreams((prev) => prev.filter((d) => d.id !== id));
    if (selectedDreamId === id) {
      setSelectedDreamId(null);
      if (view === "monograph") {
        setView("archive");
      }
    }
    await deleteDream(id);
  }

  function handleOpenDream(id: string) {
    setSelectedDreamId(id);
    setView("monograph");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const activeDream =
    dreams.find((d) => d.id === selectedDreamId) ?? dreams[0] ?? null;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex flex-col bg-[#FFFAE8] text-[#000000] dark:bg-[#050911] dark:text-[#FFFAE8] transition-colors duration-200">
        <Header
          activeView={view}
          onNavigate={(nextView) => {
            setView(nextView);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          onNewDream={() => {
            setView("capture");
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          dreamCount={dreams.length}
        />

        {/* Workspace Theme Toolbar */}
        <div className="mx-auto w-full max-w-6xl px-6 pt-5 flex items-center justify-end">
          <div
            role="radiogroup"
            aria-label="Color theme"
            className="inline-flex items-center gap-1 rounded-lg border border-[#003F7D]/15 dark:border-[#84CEEF]/15 bg-white/80 dark:bg-[#0A1424] p-1"
          >
            <button
              type="button"
              role="radio"
              aria-checked={theme === "light"}
              onClick={() => setTheme("light")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                theme === "light"
                  ? "bg-[#0D79B9] text-white"
                  : "text-[#28425E] dark:text-[#A4C4DE] hover:text-[#000000] dark:hover:text-[#FFFAE8]"
              }`}
            >
              <Sun className="h-3.5 w-3.5" />
              Light
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={theme === "dark"}
              onClick={() => setTheme("dark")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                theme === "dark"
                  ? "bg-[#29A9E2] text-[#000000]"
                  : "text-[#28425E] dark:text-[#A4C4DE] hover:text-[#000000] dark:hover:text-[#FFFAE8]"
              }`}
            >
              <Moon className="h-3.5 w-3.5" />
              Dark
            </button>
          </div>
        </div>

        <main className="flex-1">
          {!isLoaded ? (
            <div className="mx-auto max-w-6xl px-6 py-20 text-center text-sm text-[#28425E] dark:text-[#A4C4DE]">
              Opening Somnia archive...
            </div>
          ) : (
            <>
              {view === "capture" && (
                <VoiceRecorder
                  onDreamCreated={handleDreamCreated}
                  recentDreams={dreams}
                  onOpenDream={handleOpenDream}
                />
              )}

              {view === "monograph" && activeDream && (
                <DreamMonograph
                  dream={activeDream}
                  onUpdateDream={handleUpdateDream}
                  onBackToArchive={() => setView("archive")}
                />
              )}

              {view === "archive" && (
                <DreamArchive
                  dreams={dreams}
                  onOpenDream={handleOpenDream}
                  onDeleteDream={handleDeleteDream}
                  onRecordNew={() => setView("capture")}
                />
              )}

              {view === "archetypes" && (
                <ArchetypeIndex
                  dreams={dreams}
                  onOpenDream={handleOpenDream}
                />
              )}
            </>
          )}
        </main>

        <footer className="border-t border-[#003F7D]/12 dark:border-[#84CEEF]/12 py-6 px-6">
          <div className="mx-auto max-w-6xl flex flex-wrap items-center justify-between gap-4 text-xs text-[#28425E] dark:text-[#A4C4DE]">
            <span>Somnia — Private Dream Journal</span>
            <span>Stored locally in your browser</span>
          </div>
        </footer>
      </div>
    </MotionConfig>
  );
}
