import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  FileUp,
  Highlighter,
  Keyboard,
  Languages,
  Loader2,
  Merge,
  RotateCcw,
  Scissors,
  Sparkles,
  Wand2,
} from "lucide-react";
import type {
  JobProgress,
  SubtitleSegment,
  TranscriptShortcutAction,
  TranscriptShortcuts,
} from "../types";
import {
  DEFAULT_TRANSCRIPT_SHORTCUTS,
  eventToShortcutString,
  formatShortcutLabel,
  formatTime,
  matchesShortcut,
  TRANSCRIPT_SHORTCUT_META,
  TRANSLATION_LANGUAGES,
} from "../lib/presets";
import { segmentsToUnifiedText } from "../lib/subtitles";

interface TranscriptPanelProps {
  segments: SubtitleSegment[];
  detectedLanguage: string | null;
  currentTime: number;
  isVideo: boolean;
  job: JobProgress | null;
  isTranslating: boolean;
  isExtractingKeywords: boolean;
  bilingualEnabled: boolean;
  bilingualLanguage?: string;
  shortcuts: TranscriptShortcuts;
  errorMessage: string | null;
  onTranscribe: (opts: {
    useEnhanced: boolean;
    mode: "subtitles" | "verbatim";
    detectSpeakers: boolean;
  }) => void;
  onTranslate: (targetLanguage: string, mode: "replace" | "bilingual") => void;
  onExtractKeywords: () => void;
  onToggleBilingual: (enabled: boolean) => void;
  onClearSecondaryLanguage: () => void;
  onChangeShortcuts: (next: TranscriptShortcuts) => void;
  onSplitSegment: (lineIndex: number, charOffsetInText: number) => number | null;
  onMergeSegment: (lineIndex: number) => number | null;
  onImportSubtitles: (file: File) => void;
  onCleanFillers: () => void;
  onSeek: (time: number) => void;
  onReplaceAllFromText: (text: string, includeTimestamps: boolean) => void;
  onClearAll: () => void;
}

export function TranscriptPanel({
  segments,
  detectedLanguage,
  currentTime,
  isVideo,
  job,
  isTranslating,
  isExtractingKeywords,
  bilingualEnabled,
  bilingualLanguage,
  shortcuts,
  errorMessage,
  onTranscribe,
  onTranslate,
  onExtractKeywords,
  onToggleBilingual,
  onClearSecondaryLanguage,
  onChangeShortcuts,
  onSplitSegment,
  onMergeSegment,
  onImportSubtitles,
  onCleanFillers,
  onSeek,
  onReplaceAllFromText,
  onClearAll,
}: TranscriptPanelProps) {
  const [detectSpeakers, setDetectSpeakers] = useState(true);
  const [showTimestampsInBox, setShowTimestampsInBox] = useState(false);
  const [targetLang, setTargetLang] = useState("Engelsk");
  const [translateMode, setTranslateMode] = useState<"replace" | "bilingual">("bilingual");
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [recordingAction, setRecordingAction] = useState<TranscriptShortcutAction | null>(null);
  const [shortcutFeedback, setShortcutFeedback] = useState<string | null>(null);
  const [activeLineIdx, setActiveLineIdx] = useState(0);
  const [draftText, setDraftText] = useState(() =>
    segmentsToUnifiedText(segments, false, true),
  );
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const isUserTypingRef = useRef(false);

  const externalSerialized = useMemo(
    () => segmentsToUnifiedText(segments, showTimestampsInBox, true),
    [segments, showTimestampsInBox],
  );

  // Sync external updates (transcribe, translate, undo/redo, import, toggle timestamps)
  useEffect(() => {
    if (!isUserTypingRef.current) {
      setDraftText(externalSerialized);
    }
  }, [externalSerialized]);

  // Also force resync whenever timestamp visibility toggle changes
  useEffect(() => {
    isUserTypingRef.current = false;
    setDraftText(segmentsToUnifiedText(segments, showTimestampsInBox, true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showTimestampsInBox]);

  const totalWords = useMemo(() => {
    return draftText.trim() ? draftText.trim().split(/\s+/).filter(Boolean).length : 0;
  }, [draftText]);

  const activeSeg = useMemo(() => {
    return segments.find((s) => currentTime >= s.start && currentTime <= s.end) ?? null;
  }, [segments, currentTime]);

  const hasSecondaryText = useMemo(() => {
    return segments.some((s) => Boolean(s.secondaryText?.trim()));
  }, [segments]);

  const totalKeywords = useMemo(() => {
    const unique = new Set<string>();
    for (const s of segments) {
      for (const k of s.keywords || []) {
        const clean = k.trim().toLowerCase();
        if (clean) unique.add(clean);
      }
    }
    return unique.size;
  }, [segments]);

  const getCaretLineInfo = () => {
    const el = textareaRef.current;
    const text = el ? el.value : draftText;
    const caret = el ? (el.selectionStart ?? 0) : 0;
    const before = text.slice(0, caret);
    const linesBefore = before.split("\n");
    const lineIndex = Math.max(0, Math.min(Math.max(0, segments.length - 1), linesBefore.length - 1));
    const colInLine = linesBefore[linesBefore.length - 1]?.length ?? 0;
    const allLines = text.split("\n");
    const rawLine = allLines[lineIndex] || "";
    return { lineIndex, colInLine, rawLine, allLines };
  };

  const getCharOffsetInSegmentText = (lineIndex: number, rawLine: string, colInLine: number): number => {
    const seg = segments[lineIndex];
    if (!seg) return colInLine;
    let prefixLen = 0;
    if (showTimestampsInBox) {
      const tsMatch = /^\[\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?\]\s*/.exec(rawLine);
      if (tsMatch) prefixLen += tsMatch[0].length;
    }
    const afterTs = rawLine.slice(prefixLen);
    if (seg.speaker?.trim()) {
      const expectedSpeaker = `${seg.speaker.trim()}: `;
      if (afterTs.startsWith(expectedSpeaker)) {
        prefixLen += expectedSpeaker.length;
      }
    }
    return Math.max(0, colInLine - prefixLen);
  };

  const focusLineAtIndex = (targetIdx: number) => {
    if (segments.length === 0) return;
    const clamped = Math.max(0, Math.min(segments.length - 1, targetIdx));
    setActiveLineIdx(clamped);
    const targetSeg = segments[clamped];
    if (targetSeg) {
      onSeek(targetSeg.start);
    }

    window.requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      const lines = el.value.split("\n");
      let startPos = 0;
      for (let i = 0; i < Math.min(clamped, lines.length); i += 1) {
        startPos += lines[i].length + 1;
      }
      el.focus();
      el.setSelectionRange(startPos, startPos);
    });
  };

  const runJumpRelative = (delta: -1 | 1) => {
    if (segments.length === 0) return;
    const { lineIndex } = getCaretLineInfo();
    const baseIdx = document.activeElement === textareaRef.current ? lineIndex : activeLineIdx;
    const targetIdx = Math.max(0, Math.min(segments.length - 1, baseIdx + delta));
    focusLineAtIndex(targetIdx);
  };

  const runSplitCurrent = () => {
    if (segments.length === 0) return;
    const { lineIndex, rawLine, colInLine } = getCaretLineInfo();
    const targetIdx = document.activeElement === textareaRef.current ? lineIndex : activeLineIdx;
    const offset = getCharOffsetInSegmentText(targetIdx, rawLine, colInLine);
    isUserTypingRef.current = false;
    const resultIdx = onSplitSegment(targetIdx, offset);
    if (resultIdx !== null) {
      setActiveLineIdx(resultIdx);
      window.requestAnimationFrame(() => {
        const el = textareaRef.current;
        if (!el) return;
        const lines = el.value.split("\n");
        let startPos = 0;
        for (let i = 0; i < Math.min(resultIdx, lines.length); i += 1) {
          startPos += lines[i].length + 1;
        }
        el.focus();
        el.setSelectionRange(startPos, startPos);
      });
    }
  };

  const runMergeCurrent = () => {
    if (segments.length < 2) return;
    const { lineIndex } = getCaretLineInfo();
    const targetIdx = document.activeElement === textareaRef.current ? lineIndex : activeLineIdx;
    isUserTypingRef.current = false;
    const mergedIdx = onMergeSegment(targetIdx);
    if (mergedIdx !== null) {
      setActiveLineIdx(mergedIdx);
      window.requestAnimationFrame(() => {
        const el = textareaRef.current;
        if (!el) return;
        const lines = el.value.split("\n");
        let startPos = 0;
        for (let i = 0; i < Math.min(mergedIdx, lines.length); i += 1) {
          startPos += lines[i].length + 1;
        }
        el.focus();
        el.setSelectionRange(startPos, startPos);
      });
    }
  };

  const handleShortcutKeyCapture = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!recordingAction) return;
    if (e.key === "Escape") {
      setRecordingAction(null);
      setShortcutFeedback(null);
      return;
    }
    const combo = eventToShortcutString(e);
    if (!combo) {
      setShortcutFeedback("Kombiner med Alt, Ctrl/Cmd eller Shift (eller bruk piltast/F-tast).");
      return;
    }
    const conflict = (Object.keys(shortcuts) as TranscriptShortcutAction[]).find(
      (action) => action !== recordingAction && shortcuts[action].toLowerCase() === combo.toLowerCase(),
    );
    if (conflict) {
      const conflictMeta = TRANSCRIPT_SHORTCUT_META.find((m) => m.action === conflict);
      setShortcutFeedback(
        `«${formatShortcutLabel(combo)}» brukes allerede for «${conflictMeta?.label || conflict}».`,
      );
      return;
    }
    onChangeShortcuts({ ...shortcuts, [recordingAction]: combo });
    setRecordingAction(null);
    setShortcutFeedback(`Lagret hurtigtast: ${formatShortcutLabel(combo)}`);
    window.setTimeout(() => setShortcutFeedback(null), 2200);
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (segments.length === 0) return;
    if (matchesShortcut(e, shortcuts.prevLine)) {
      e.preventDefault();
      runJumpRelative(-1);
    } else if (matchesShortcut(e, shortcuts.nextLine)) {
      e.preventDefault();
      runJumpRelative(1);
    } else if (matchesShortcut(e, shortcuts.splitSegment)) {
      e.preventDefault();
      runSplitCurrent();
    } else if (matchesShortcut(e, shortcuts.mergeWithNext)) {
      e.preventDefault();
      runMergeCurrent();
    }
  };

  const handleTextChange = (nextText: string) => {
    isUserTypingRef.current = true;
    setDraftText(nextText);
    onReplaceAllFromText(nextText, showTimestampsInBox);
    window.setTimeout(() => {
      isUserTypingRef.current = false;
    }, 120);
  };

  // Click on any line in the single textarea jumps playback to that subtitle's timestamp
  const handleTextareaClick = (e: React.MouseEvent<HTMLTextAreaElement>) => {
    if (segments.length === 0) return;
    const caret = e.currentTarget.selectionStart ?? 0;
    const lineIndex = e.currentTarget.value.slice(0, caret).split("\n").length - 1;
    setActiveLineIdx(Math.max(0, Math.min(segments.length - 1, lineIndex)));
    const targetSeg = segments[lineIndex];
    if (targetSeg) {
      onSeek(targetSeg.start);
    }
  };

  const isTranscribing = Boolean(job?.active);

  return (
    <div className="flex flex-col gap-4">
      <input
        ref={importInputRef}
        type="file"
        accept=".srt,.vtt,text/plain,text/vtt"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onImportSubtitles(f);
          e.target.value = "";
        }}
        className="hidden"
      />

      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-[var(--text-primary)]">Tekst og undertekster</h2>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Alt samlet i én tekstboks. Én linje = én undertekst på videoen.
          </p>
        </div>
        <button
          type="button"
          onClick={() => importInputRef.current?.click()}
          title="Importer SRT- eller VTT-fil"
          className="flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-hairline)] px-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-elevated)] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <FileUp className="h-3.5 w-3.5" />
          <span>Importer</span>
        </button>
      </div>

      {/* Primary transcription action */}
      <div className="flex flex-col gap-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)]/50 p-3">
        <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-primary)]">
          <input
            type="checkbox"
            checked={detectSpeakers}
            onChange={(e) => setDetectSpeakers(e.target.checked)}
            className="h-4 w-4 rounded accent-[var(--accent)]"
          />
          <span>Merk hvem som snakker (Taler 1, Taler 2)</span>
        </label>

        <button
          type="button"
          disabled={isTranscribing || isTranslating}
          onClick={() =>
            onTranscribe({
              useEnhanced: true,
              mode: "subtitles",
              detectSpeakers,
            })
          }
          className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-contrast)] transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
        >
          {isTranscribing ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{job?.label || "Transkriberer..."}</span>
            </>
          ) : (
            <>
              <Wand2 className="h-4 w-4" />
              <span>
                {segments.length > 0
                  ? "Transkriber på nytt"
                  : isVideo
                    ? "Transkriber video"
                    : "Transkriber lyd"}
              </span>
            </>
          )}
        </button>

        {isTranscribing && job && (
          <div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-hairline)]">
              <div
                className="h-full rounded-full bg-[var(--accent)] transition-all duration-200"
                style={{ width: `${Math.max(4, Math.min(100, job.progress))}%` }}
              />
            </div>
            {job.detail && <p className="mt-1 text-xs text-[var(--text-muted)]">{job.detail}</p>}
          </div>
        )}
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-3.5 py-2.5 text-xs text-[var(--text-primary)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--danger)]" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Single unified caption text box */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <label className="flex cursor-pointer items-center gap-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]">
            <input
              type="checkbox"
              checked={showTimestampsInBox}
              onChange={(e) => setShowTimestampsInBox(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
            />
            <span>Vis tidsstempler i boksen</span>
          </label>

          {segments.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="text-xs text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
            >
              Tøm tekst
            </button>
          )}
        </div>

        <textarea
          ref={textareaRef}
          value={draftText}
          onChange={(e) => handleTextChange(e.target.value)}
          onClick={handleTextareaClick}
          onKeyDown={handleTextareaKeyDown}
          onKeyUp={() => {
            if (segments.length > 0) {
              setActiveLineIdx(getCaretLineInfo().lineIndex);
            }
          }}
          rows={14}
          spellCheck={true}
          placeholder={
            "Skriv eller transkriber all tekst her.\n\nÉn linje blir én undertekst på videoen.\nTrykk Enter for å lage en ny undertekst."
          }
          aria-label="Samlet tekstboks for all teksting"
          className={`studio-scroll min-h-[310px] w-full resize-y rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/70 focus:border-[var(--accent)] focus:outline-none ${
            showTimestampsInBox ? "font-mono-tabular text-[12.5px]" : ""
          }`}
        />

        {/* Quick line jump / split / merge toolbar */}
        {segments.length > 0 && (
          <div className="grid grid-cols-4 gap-1.5">
            <button
              type="button"
              onClick={() => runJumpRelative(-1)}
              title={`Forrige linje (${formatShortcutLabel(shortcuts.prevLine)})`}
              className="flex h-8 items-center justify-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-1.5 text-[11px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-elevated)] cursor-pointer whitespace-nowrap"
            >
              <ArrowUp className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
              <span>Forrige</span>
            </button>
            <button
              type="button"
              onClick={() => runJumpRelative(1)}
              title={`Neste linje (${formatShortcutLabel(shortcuts.nextLine)})`}
              className="flex h-8 items-center justify-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-1.5 text-[11px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-elevated)] cursor-pointer whitespace-nowrap"
            >
              <ArrowDown className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
              <span>Neste</span>
            </button>
            <button
              type="button"
              onClick={runSplitCurrent}
              title={`Splitt segment (${formatShortcutLabel(shortcuts.splitSegment)})`}
              className="flex h-8 items-center justify-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-1.5 text-[11px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-elevated)] cursor-pointer whitespace-nowrap"
            >
              <Scissors className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
              <span>Splitt</span>
            </button>
            <button
              type="button"
              disabled={segments.length < 2}
              onClick={runMergeCurrent}
              title={`Slå sammen med neste (${formatShortcutLabel(shortcuts.mergeWithNext)})`}
              className="flex h-8 items-center justify-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-1.5 text-[11px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-elevated)] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Merge className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
              <span>Slå sammen</span>
            </button>
          </div>
        )}

        {/* Collapsible customizable keyboard shortcuts editor */}
        <div className="border-t border-[var(--border-hairline)] pt-2">
          <button
            type="button"
            onClick={() => {
              setShowShortcuts((prev) => !prev);
              setRecordingAction(null);
              setShortcutFeedback(null);
            }}
            aria-expanded={showShortcuts}
            className="flex w-full items-center justify-between py-0.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <Keyboard className="h-3.5 w-3.5" />
              <span>Egendefinerte hurtigtaster</span>
            </span>
            {showShortcuts ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>

          {showShortcuts && (
            <div className="mt-2.5 flex flex-col gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)]/40 p-3">
              <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                Klikk en tastekombinasjon for å endre den. Hurtigtastene virker mens du redigerer i tekstboksen.
              </p>

              <div className="divide-y divide-[var(--border-hairline)]">
                {TRANSCRIPT_SHORTCUT_META.map((item) => {
                  const isRecording = recordingAction === item.action;
                  return (
                    <div
                      key={item.action}
                      className="flex items-center justify-between gap-2 py-2 first:pt-1 last:pb-1"
                    >
                      <div className="min-w-0">
                        <span className="block text-xs font-medium text-[var(--text-primary)]">
                          {item.label}
                        </span>
                        <span className="block truncate text-[11px] text-[var(--text-muted)]">
                          {item.description}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setRecordingAction(isRecording ? null : item.action);
                          setShortcutFeedback(null);
                        }}
                        onKeyDown={isRecording ? handleShortcutKeyCapture : undefined}
                        onBlur={() => {
                          if (isRecording) setRecordingAction(null);
                        }}
                        aria-label={`Endre hurtigtast for ${item.label}`}
                        className={`shrink-0 rounded-md border px-2.5 py-1 font-mono-tabular text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          isRecording
                            ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)] ring-2 ring-[var(--accent)]/30"
                            : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:border-[var(--accent)]/60"
                        }`}
                      >
                        {isRecording ? "Trykk taster..." : formatShortcutLabel(shortcuts[item.action])}
                      </button>
                    </div>
                  );
                })}
              </div>

              {shortcutFeedback && (
                <p className="text-[11px] font-medium text-[var(--accent)]">{shortcutFeedback}</p>
              )}

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onChangeShortcuts({ ...DEFAULT_TRANSCRIPT_SHORTCUTS });
                    setRecordingAction(null);
                    setShortcutFeedback("Tilbakestilte hurtigtaster til standard");
                    window.setTimeout(() => setShortcutFeedback(null), 2000);
                  }}
                  className="flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Tilbakestill standard</span>
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)] tabular-nums">
          <div className="flex items-center gap-2">
            <span>{detectedLanguage || "Norsk (bokmål)"}</span>
            <span aria-hidden="true">·</span>
            <span>{segments.length} linjer</span>
            <span aria-hidden="true">·</span>
            <span>{totalWords} ord</span>
          </div>
          {activeSeg && (
            <span className="font-mono-tabular text-[var(--accent)]">
              Aktiv: {formatTime(activeSeg.start)}
            </span>
          )}
        </div>
      </div>

      {/* Translate, bilingual, keywords & cleanup utilities below the single box */}
      {segments.length > 0 && (
        <div className="flex flex-col gap-2.5 border-t border-[var(--border-hairline)] pt-3.5">
          {/* Bilingual / Replace mode switch */}
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--bg-surface-elevated)] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setTranslateMode("bilingual")}
              className={`rounded-md py-1 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                translateMode === "bilingual"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              2. språk (tospråklig)
            </button>
            <button
              type="button"
              onClick={() => setTranslateMode("replace")}
              className={`rounded-md py-1 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                translateMode === "replace"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              Erstatt tekst
            </button>
          </div>

          <div className="flex items-center gap-2">
            <Languages className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
            <select
              value={targetLang}
              onChange={(e) => setTargetLang(e.target.value)}
              aria-label="Målspråk for oversettelse"
              className="h-8 flex-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
            >
              {TRANSLATION_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.label}>
                  {lang.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={isTranslating || isTranscribing || isExtractingKeywords}
              onClick={() => onTranslate(targetLang, translateMode)}
              className="flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-3 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent)]/60 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isTranslating ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Oversetter...</span>
                </>
              ) : (
                <span>{translateMode === "bilingual" ? "Legg til" : "Oversett"}</span>
              )}
            </button>
          </div>

          {hasSecondaryText && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
              <label className="flex cursor-pointer items-center gap-1.5 text-[var(--text-primary)]">
                <input
                  type="checkbox"
                  checked={bilingualEnabled}
                  onChange={(e) => onToggleBilingual(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
                />
                <span>
                  Vis tospråklig ({detectedLanguage || "Original"} + {bilingualLanguage || "2. språk"})
                </span>
              </label>
              <button
                type="button"
                onClick={onClearSecondaryLanguage}
                className="text-xs text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
              >
                Fjern 2. språk
              </button>
            </div>
          )}

          <button
            type="button"
            disabled={isExtractingKeywords || isTranscribing || isTranslating}
            onClick={onExtractKeywords}
            className="flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-[var(--accent)]/40 bg-[var(--accent-soft)]/35 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--accent-soft)]/70 disabled:opacity-50 cursor-pointer"
          >
            {isExtractingKeywords ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
                <span>Finner viktige nøkkelord...</span>
              </>
            ) : (
              <>
                <Highlighter className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>
                  {totalKeywords > 0
                    ? `Oppdater nøkkelord (${totalKeywords} markert)`
                    : "Fremhev nøkkelord automatisk (AI)"}
                </span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onCleanFillers}
            className="flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Rydd fylleord og del lange linjer</span>
          </button>
        </div>
      )}
    </div>
  );
}
