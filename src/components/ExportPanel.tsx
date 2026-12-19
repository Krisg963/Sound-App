import { useState } from "react";
import { AlertCircle, Check, Copy, Download, FileAudio, FileText, Film, Loader2, X } from "lucide-react";
import type { ExportAspect, JobProgress, SubtitleSegment } from "../types";
import { formatClockShort } from "../lib/presets";
import { getEstimatedExportExtension } from "../lib/videoExporter";

interface ExportPanelProps {
  isVideo: boolean;
  hasAudioBuffer: boolean;
  audioEnhancedEnabled: boolean;
  useIsolatedAudio?: boolean;
  isolatedLabel?: string | null;
  bilingualEnabled?: boolean;
  trimDuration: number;
  isTrimmed: boolean;
  segments: SubtitleSegment[];
  videoJob: JobProgress | null;
  audioJob: JobProgress | null;
  exportError: string | null;
  onExportVideos: (opts: { burnSubtitles: boolean; aspects: ExportAspect[] }) => void;
  onCancelVideoExport: () => void;
  onExportWav: () => void;
  onExportSrt: () => void;
  onExportVtt: () => void;
  onExportTxt: (includeTimestamps: boolean) => void;
  onCopyTxt: (includeTimestamps: boolean) => Promise<void>;
}

const ASPECT_OPTIONS: Array<{ id: ExportAspect; label: string; desc: string }> = [
  { id: "original", label: "Original", desc: "Samme størrelsesforhold" },
  { id: "16:9", label: "16:9", desc: "Landskap (YouTube)" },
  { id: "9:16", label: "9:16", desc: "Vertikal (Reels / TikTok)" },
];

export function ExportPanel({
  isVideo,
  hasAudioBuffer,
  audioEnhancedEnabled,
  useIsolatedAudio = false,
  isolatedLabel = null,
  bilingualEnabled = false,
  trimDuration,
  isTrimmed,
  segments,
  videoJob,
  audioJob,
  exportError,
  onExportVideos,
  onCancelVideoExport,
  onExportWav,
  onExportSrt,
  onExportVtt,
  onExportTxt,
  onCopyTxt,
}: ExportPanelProps) {
  const [burnSubtitles, setBurnSubtitles] = useState(true);
  const [selectedAspects, setSelectedAspects] = useState<ExportAspect[]>(["original"]);
  const [includeTimestampsInTxt, setIncludeTimestampsInTxt] = useState(true);
  const [copied, setCopied] = useState(false);

  const hasSubtitles = segments.some((s) => s.text.trim().length > 0);
  const hasBilingualContent =
    bilingualEnabled && segments.some((s) => Boolean(s.secondaryText?.trim()));
  const videoExt = getEstimatedExportExtension().toUpperCase();
  const isExportingVideo = Boolean(videoJob?.active);
  const isExportingAudio = Boolean(audioJob?.active);

  const toggleAspect = (id: ExportAspect) => {
    setSelectedAspects((prev) => {
      if (prev.includes(id)) {
        if (prev.length === 1) return prev; // Keep at least one selected
        return prev.filter((item) => item !== id);
      }
      return [...prev, id];
    });
  };

  const handleCopy = async () => {
    await onCopyTxt(includeTimestampsInTxt);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="text-base font-semibold text-[var(--text-primary)]">Eksport</h2>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          Eksporter ett eller flere videoformater, renset WAV-lydfil eller undertekstfiler.
        </p>
      </div>

      {exportError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-3.5 py-2.5 text-xs text-[var(--text-primary)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--danger)]" />
          <span>{exportError}</span>
        </div>
      )}

      <div className="divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)]">
        {/* 1. Burned-in video export with multi-aspect batch support */}
        {isVideo && (
          <div className="py-4">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                <Film className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Ferdig video ({videoExt})
                </h3>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  {useIsolatedAudio
                    ? isolatedLabel || "Isolert stemmespor"
                    : audioEnhancedEnabled
                      ? "Forbedret lyd"
                      : "Original lyd"}
                  {hasBilingualContent && " · Tospråklig"}
                  {isTrimmed && ` · Klippet (${formatClockShort(trimDuration)})`}
                </p>

                <div className="mt-3">
                  <p className="mb-1.5 text-xs font-medium text-[var(--text-muted)]">
                    Velg ett eller flere formater (gruppeeksport)
                  </p>
                  <div className="flex flex-col gap-1.5">
                    {ASPECT_OPTIONS.map((opt) => {
                      const checked = selectedAspects.includes(opt.id);
                      return (
                        <label
                          key={opt.id}
                          className={`flex cursor-pointer items-center justify-between rounded-md border px-2.5 py-1.5 text-xs transition-colors ${
                            checked
                              ? "border-[var(--accent)]/60 bg-[var(--accent-soft)]/50 text-[var(--text-primary)]"
                              : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)]"
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleAspect(opt.id)}
                              className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
                            />
                            <span className="font-semibold text-[var(--text-primary)]">{opt.label}</span>
                          </div>
                          <span>{opt.desc}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-[var(--text-primary)]">
                  <input
                    type="checkbox"
                    checked={burnSubtitles}
                    disabled={!hasSubtitles}
                    onChange={(e) => setBurnSubtitles(e.target.checked)}
                    className="h-4 w-4 rounded accent-[var(--accent)]"
                  />
                  <span className={!hasSubtitles ? "text-[var(--text-muted)]" : ""}>
                    Brenn inn undertekster på videoen
                  </span>
                </label>

                <p className="mt-2 text-[11px] leading-relaxed text-[var(--text-muted)]">
                  Kjøres i 1× hastighet per valgt format. Hold denne fanen åpen til nedlastingene er ferdige.
                </p>

                {isExportingVideo && videoJob ? (
                  <div className="mt-3 flex flex-col gap-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[var(--text-primary)]">{videoJob.label}</span>
                      <span className="font-mono-tabular text-[var(--text-muted)]">
                        {Math.round(videoJob.progress)} %
                      </span>
                    </div>
                    {videoJob.detail && (
                      <p className="text-[11px] text-[var(--text-muted)]">{videoJob.detail}</p>
                    )}
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-hairline)]">
                      <div
                        className="h-full rounded-full bg-[var(--accent)] transition-all duration-150"
                        style={{ width: `${Math.max(2, videoJob.progress)}%` }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={onCancelVideoExport}
                      className="mt-1 inline-flex h-8 w-fit items-center gap-1.5 rounded-md border border-[var(--border-hairline)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-elevated)] cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Avbryt eksport</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={isExportingAudio}
                    onClick={() =>
                      onExportVideos({
                        burnSubtitles: burnSubtitles && hasSubtitles,
                        aspects: selectedAspects,
                      })
                    }
                    className="mt-3 flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-contrast)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60 cursor-pointer"
                  >
                    <Download className="h-4 w-4" />
                    <span>
                      {selectedAspects.length > 1
                        ? `Last ned ${selectedAspects.length} videoer`
                        : "Last ned video"}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* 2. Separate enhanced WAV audio export */}
        <div className="py-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-surface-elevated)] text-[var(--text-primary)]">
              <FileAudio className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Forbedret lydspor (WAV)
              </h3>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                {useIsolatedAudio
                  ? `${isolatedLabel || "Isolert stemmespor"} · 16-bit WAV`
                  : "16-bit WAV med EQ, de-esser, normalisering og valgt toning"}
                {isTrimmed ? ` · ${formatClockShort(trimDuration)}` : ""}.
              </p>

              <button
                type="button"
                disabled={!hasAudioBuffer || isExportingAudio || isExportingVideo}
                onClick={onExportWav}
                className="mt-3 flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-elevated)] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                {isExportingAudio ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>{audioJob?.label || "Behandler lyd..."}</span>
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4" />
                    <span>Last ned WAV-lydfil</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* 3. Subtitle files (SRT & VTT) */}
        <div className="py-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-surface-elevated)] text-[var(--text-primary)]">
              <FileText className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Undertekstfiler (SRT / VTT)
              </h3>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                {hasSubtitles
                  ? hasBilingualContent
                    ? "Eksporteres med begge språk (tospråklige undertekster)."
                    : "Brukes i YouTube, Vimeo, VLC og videoredigeringsprogrammer."
                  : "Transkriber eller legg til undertekster først for å eksportere."}
              </p>

              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!hasSubtitles}
                  onClick={onExportSrt}
                  className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-elevated)] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>SRT</span>
                </button>
                <button
                  type="button"
                  disabled={!hasSubtitles}
                  onClick={onExportVtt}
                  className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-elevated)] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>VTT</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* 4. Plain TXT export & copy */}
        <div className="py-4">
          <div className="flex flex-col gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">Ren tekst (TXT)</h3>
              <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs text-[var(--text-primary)]">
                <input
                  type="checkbox"
                  checked={includeTimestampsInTxt}
                  onChange={(e) => setIncludeTimestampsInTxt(e.target.checked)}
                  className="h-4 w-4 rounded accent-[var(--accent)]"
                />
                <span>Inkluder tidsstempler i tekstfilen</span>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!hasSubtitles}
                onClick={() => onExportTxt(includeTimestampsInTxt)}
                className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-elevated)] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Last ned TXT</span>
              </button>
              <button
                type="button"
                disabled={!hasSubtitles}
                onClick={handleCopy}
                className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-elevated)] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-[var(--success)]" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? "Kopiert" : "Kopier tekst"}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
