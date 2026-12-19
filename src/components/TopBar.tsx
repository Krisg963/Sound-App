import { Lock, Moon, Redo2, Sun, Undo2, Upload } from "lucide-react";
import type { WorkspaceTab } from "../types";

interface TopBarProps {
  hasMedia: boolean;
  audioApproved: boolean;
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  onNewFile: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}

const TABS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: "audio", label: "Lyd" },
  { id: "transcript", label: "Tekst" },
  { id: "style", label: "Stil" },
  { id: "export", label: "Eksport" },
];

export function TopBar({
  hasMedia,
  audioApproved,
  activeTab,
  onSelectTab,
  isDark,
  onToggleTheme,
  onNewFile,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:gap-8">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            if (hasMedia) onSelectTab("audio");
          }}
          className="text-lg font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded"
        >
          KlarLyd
        </a>

        {hasMedia ? (
          <nav
            aria-label="Arbeidsområder"
            className="hidden md:flex items-center gap-1 rounded-lg bg-[var(--bg-surface-elevated)] p-1"
          >
            {TABS.map((tab) => {
              const active = activeTab === tab.id;
              const locked = tab.id !== "audio" && !audioApproved;
              return (
                <button
                  key={tab.id}
                  type="button"
                  disabled={locked}
                  title={locked ? "Gjør lyden klar nok og godkjenn den først" : undefined}
                  onClick={() => !locked && onSelectTab(tab.id)}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 text-sm font-medium rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                    locked
                      ? "cursor-not-allowed text-[var(--text-muted)]/50"
                      : active
                        ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm cursor-pointer"
                        : "text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  }`}
                >
                  {locked && <Lock className="h-3 w-3" />}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>
        ) : (
          <div className="hidden md:block" />
        )}

        <div className="flex items-center gap-1.5 shrink-0">
          {hasMedia && audioApproved && (
            <>
              <button
                type="button"
                onClick={onUndo}
                disabled={!canUndo}
                aria-label="Angre (Ctrl+Z)"
                title="Angre (Ctrl+Z)"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-elevated)] disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer"
              >
                <Undo2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onRedo}
                disabled={!canRedo}
                aria-label="Gjør om (Ctrl+Shift+Z)"
                title="Gjør om (Ctrl+Shift+Z)"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-elevated)] disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer"
              >
                <Redo2 className="h-4 w-4" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? "Bytt til lys modus" : "Bytt til mørk modus"}
            title={isDark ? "Bytt til lys modus" : "Bytt til mørk modus"}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          {hasMedia && (
            <button
              type="button"
              onClick={onNewFile}
              className="ml-1 flex h-9 items-center gap-2 rounded-lg bg-[var(--accent)] px-3.5 text-sm font-semibold text-[var(--accent-contrast)] transition-colors duration-150 hover:bg-[var(--accent-hover)] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-surface)] cursor-pointer"
            >
              <Upload className="h-4 w-4" />
              <span>Ny fil</span>
            </button>
          )}
        </div>
      </div>

      {hasMedia && (
        <nav
          aria-label="Arbeidsområder mobil"
          className="flex md:hidden items-center gap-1 overflow-x-auto border-t border-[var(--border-hairline)] px-4 py-2"
        >
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            const locked = tab.id !== "audio" && !audioApproved;
            return (
              <button
                key={tab.id}
                type="button"
                disabled={locked}
                onClick={() => !locked && onSelectTab(tab.id)}
                className={`flex items-center gap-1 px-3 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  locked
                    ? "cursor-not-allowed text-[var(--text-muted)]/50"
                    : active
                      ? "bg-[var(--accent-soft)] text-[var(--accent)] cursor-pointer"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                }`}
              >
                {locked && <Lock className="h-3 w-3" />}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      )}
    </header>
  );
}
