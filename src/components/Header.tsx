import React from "react";

export type AppView = "capture" | "monograph" | "archive" | "archetypes";

interface HeaderProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  onNewDream: () => void;
  dreamCount: number;
}

export const Header: React.FC<HeaderProps> = ({
  activeView,
  onNavigate,
  onNewDream,
  dreamCount,
}) => {
  return (
    <header className="sticky top-0 z-40 border-b border-[#003F7D]/12 dark:border-[#84CEEF]/15 bg-[#FFFAE8]/92 dark:bg-[#050911]/92 backdrop-blur-md transition-colors duration-200">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => onNavigate("capture")}
          className="font-display text-2xl font-semibold tracking-tight text-[#000000] dark:text-[#FFFAE8] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#118BD4] dark:focus-visible:outline-[#29A9E2]"
        >
          Somnia
        </button>

        {/* Zone 2: Concise single-line text navigation links */}
        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-[#28425E] dark:text-[#A4C4DE]"
        >
          <button
            type="button"
            onClick={() => onNavigate("capture")}
            className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 py-1 border-b-2 ${
              activeView === "capture"
                ? "text-[#000000] dark:text-[#FFFAE8] border-[#118BD4] dark:border-[#29A9E2]"
                : "border-transparent hover:text-[#000000] dark:hover:text-[#FFFAE8]"
            }`}
          >
            Morning Capture
          </button>
          <button
            type="button"
            onClick={() => onNavigate("archive")}
            className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 py-1 border-b-2 ${
              activeView === "archive" || activeView === "monograph"
                ? "text-[#000000] dark:text-[#FFFAE8] border-[#118BD4] dark:border-[#29A9E2]"
                : "border-transparent hover:text-[#000000] dark:hover:text-[#FFFAE8]"
            }`}
          >
            Archive ({dreamCount})
          </button>
          <button
            type="button"
            onClick={() => onNavigate("archetypes")}
            className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 py-1 border-b-2 ${
              activeView === "archetypes"
                ? "text-[#000000] dark:text-[#FFFAE8] border-[#118BD4] dark:border-[#29A9E2]"
                : "border-transparent hover:text-[#000000] dark:hover:text-[#FFFAE8]"
            }`}
          >
            Archetypes
          </button>
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onNewDream}
            className="rounded-lg bg-[#0D79B9] dark:bg-[#29A9E2] px-4 py-2 text-xs font-semibold tracking-wide text-white dark:text-[#000000] transition-colors duration-150 hover:bg-[#003F7D] dark:hover:bg-[#84CEEF] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#118BD4] dark:focus-visible:outline-[#84CEEF]"
          >
            Record Dream
          </button>
        </div>
      </div>

      {/* Compact mobile navigation row */}
      <nav
        aria-label="Mobile navigation"
        className="flex md:hidden items-center justify-center gap-6 border-t border-[#003F7D]/10 dark:border-[#84CEEF]/12 px-4 py-2.5 text-xs font-medium text-[#28425E] dark:text-[#A4C4DE]"
      >
        <button
          type="button"
          onClick={() => onNavigate("capture")}
          className={`whitespace-nowrap shrink-0 cursor-pointer ${
            activeView === "capture"
              ? "text-[#0D79B9] dark:text-[#84CEEF] font-semibold"
              : "hover:text-[#000000] dark:hover:text-[#FFFAE8]"
          }`}
        >
          Morning Capture
        </button>
        <button
          type="button"
          onClick={() => onNavigate("archive")}
          className={`whitespace-nowrap shrink-0 cursor-pointer ${
            activeView === "archive" || activeView === "monograph"
              ? "text-[#0D79B9] dark:text-[#84CEEF] font-semibold"
              : "hover:text-[#000000] dark:hover:text-[#FFFAE8]"
          }`}
        >
          Archive ({dreamCount})
        </button>
        <button
          type="button"
          onClick={() => onNavigate("archetypes")}
          className={`whitespace-nowrap shrink-0 cursor-pointer ${
            activeView === "archetypes"
              ? "text-[#0D79B9] dark:text-[#84CEEF] font-semibold"
              : "hover:text-[#000000] dark:hover:text-[#FFFAE8]"
          }`}
        >
          Archetypes
        </button>
      </nav>
    </header>
  );
};
