import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AudioClarityReport,
  AudioSettings,
  CustomAudioPreset,
  ExportAspect,
  JobProgress,
  KeywordsResponse,
  MediaInfo,
  ProjectDraft,
  ReconstructSpeechResponse,
  SubtitleSegment,
  SubtitleStyle,
  TranscribeResponse,
  TranslateResponse,
  TranscriptShortcuts,
  WorkspaceTab,
} from "./types";
import {
  analyzeAudioClarity,
  computeAutoClaritySettings,
  computeWaveformPeaks,
  decodeMediaAudio,
  encodeWav16Bit,
  extractChunksForTranscription,
  renderEnhancedAudioBuffer,
} from "./lib/audioEngine";
import {
  createSegmentId,
  DEFAULT_AUDIO_SETTINGS,
  DEFAULT_SUBTITLE_STYLE,
  loadCustomAudioPresets,
  loadTranscriptShortcuts,
  saveCustomAudioPresets,
  saveTranscriptShortcuts,
  stripExtension,
} from "./lib/presets";
import {
  buildSrt,
  buildTxt,
  buildVtt,
  cleanFillersAndSplitSegments,
  mergeSegmentWithNext,
  parseSrtOrVtt,
  splitSegmentAtCursor,
  triggerDownload,
  unifiedTextToSegments,
} from "./lib/subtitles";
import { exportBurnedInVideo } from "./lib/videoExporter";
import { runSpectralVoiceIsolation } from "./lib/spectralIsolation";
import { TopBar } from "./components/TopBar";
import { UploadView } from "./components/UploadView";
import { MediaStage } from "./components/MediaStage";
import { AudioPanel } from "./components/AudioPanel";
import { TranscriptPanel } from "./components/TranscriptPanel";
import { StylePanel } from "./components/StylePanel";
import { ExportPanel } from "./components/ExportPanel";

const SUPPORTED_EXT_RE = /\.(mp4|mov|webm|mkv|m4v|mp3|wav|m4a|ogg|aac)$/i;
const MAX_HISTORY = 40;

function readInitialDark(): boolean {
  try {
    return localStorage.getItem("klarlyd-theme") !== "light";
  } catch {
    return true;
  }
}

function getDraftStorageKey(info: Pick<MediaInfo, "name" | "sizeBytes" | "duration">): string {
  return `klarlyd-draft:${info.name}:${info.sizeBytes}:${Math.round(info.duration || 0)}`;
}

function loadDraft(info: Pick<MediaInfo, "name" | "sizeBytes" | "duration">): ProjectDraft | null {
  try {
    const raw = localStorage.getItem(getDraftStorageKey(info));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ProjectDraft;
    if (!parsed || !Array.isArray(parsed.segments)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function probeMediaMetadata(
  url: string,
  isVideo: boolean,
): Promise<{ duration: number; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const el = document.createElement(isVideo ? "video" : "audio");
    el.preload = "metadata";
    el.src = url;

    const cleanup = () => {
      el.removeEventListener("loadedmetadata", onLoaded);
      el.removeEventListener("error", onError);
    };

    const onLoaded = () => {
      cleanup();
      resolve({
        duration: Number.isFinite(el.duration) ? el.duration : 0,
        width: el instanceof HTMLVideoElement ? el.videoWidth : 0,
        height: el instanceof HTMLVideoElement ? el.videoHeight : 0,
      });
    };

    const onError = () => {
      cleanup();
      reject(new Error("Filen kunne ikke leses av nettleseren. Prøv MP4, WebM, MOV, MP3 eller WAV."));
    };

    el.addEventListener("loadedmetadata", onLoaded);
    el.addEventListener("error", onError);
  });
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export default function App() {
  const [isDark, setIsDark] = useState<boolean>(readInitialDark);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("audio");
  const [media, setMedia] = useState<MediaInfo | null>(null);
  const [audioBuffer, setAudioBuffer] = useState<AudioBuffer | null>(null);
  const [isolatedBuffer, setIsolatedBuffer] = useState<AudioBuffer | null>(null);
  const [isolatedAudioUrl, setIsolatedAudioUrl] = useState<string | null>(null);
  const [isolatedLabel, setIsolatedLabel] = useState<string | null>(null);
  const [useIsolatedAudio, setUseIsolatedAudio] = useState<boolean>(false);
  const [isolationJob, setIsolationJob] = useState<JobProgress | null>(null);
  const [reconstructJob, setReconstructJob] = useState<JobProgress | null>(null);
  const [audioActionError, setAudioActionError] = useState<string | null>(null);

  const [waveformPeaks, setWaveformPeaks] = useState<number[]>(() =>
    Array.from({ length: 140 }, () => 0.14),
  );
  const [audioSettings, setAudioSettings] = useState<AudioSettings>(DEFAULT_AUDIO_SETTINGS);
  const [audioApproved, setAudioApproved] = useState<boolean>(false);
  const [customPresets, setCustomPresets] = useState<CustomAudioPreset[]>(loadCustomAudioPresets);
  const [transcriptShortcuts, setTranscriptShortcuts] = useState<TranscriptShortcuts>(
    loadTranscriptShortcuts,
  );

  // Subtitle state with undo/redo history stacks
  const [segments, setSegments] = useState<SubtitleSegment[]>([]);
  const [undoStack, setUndoStack] = useState<SubtitleSegment[][]>([]);
  const [redoStack, setRedoStack] = useState<SubtitleSegment[][]>([]);
  const [detectedLanguage, setDetectedLanguage] = useState<string | null>(null);

  const [subtitleStyle, setSubtitleStyle] = useState<SubtitleStyle>(DEFAULT_SUBTITLE_STYLE);
  const [showSubtitles, setShowSubtitles] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [seekRequest, setSeekRequest] = useState<{ time: number; seq: number } | null>(null);
  const [playToggleSeq, setPlayToggleSeq] = useState(0);
  const [pauseSeq, setPauseSeq] = useState(0);
  const [skipRequest, setSkipRequest] = useState<{ delta: number; seq: number } | null>(null);

  const [isLoadingFile, setIsLoadingFile] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [transcribeJob, setTranscribeJob] = useState<JobProgress | null>(null);
  const [isTranslating, setIsTranslating] = useState(false);
  const [isExtractingKeywords, setIsExtractingKeywords] = useState(false);
  const [transcribeError, setTranscribeError] = useState<string | null>(null);
  const [videoExportJob, setVideoExportJob] = useState<JobProgress | null>(null);
  const [audioExportJob, setAudioExportJob] = useState<JobProgress | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoAbortRef = useRef<AbortController | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const segmentsRef = useRef<SubtitleSegment[]>(segments);
  const editHistoryDebounceRef = useRef<number | null>(null);
  const editSnapshotPendingRef = useRef<SubtitleSegment[] | null>(null);
  const lastEnhancedUseIsolatedRef = useRef<boolean>(false);

  segmentsRef.current = segments;

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  const commitSegmentsWithHistory = useCallback((next: SubtitleSegment[]) => {
    const prev = segmentsRef.current;
    setUndoStack((stack) => [...stack.slice(-(MAX_HISTORY - 1)), prev]);
    setRedoStack([]);
    setSegments(next);
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const previous = stack[stack.length - 1];
      setRedoStack((redo) => [...redo.slice(-(MAX_HISTORY - 1)), segmentsRef.current]);
      setSegments(previous);
      showToast("Angret siste endring");
      return stack.slice(0, -1);
    });
  }, [showToast]);

  const handleRedo = useCallback(() => {
    setRedoStack((redo) => {
      if (redo.length === 0) return redo;
      const next = redo[redo.length - 1];
      setUndoStack((stack) => [...stack.slice(-(MAX_HISTORY - 1)), segmentsRef.current]);
      setSegments(next);
      showToast("Gjorde om endringen");
      return redo.slice(0, -1);
    });
  }, [showToast]);

  // Sync dark/light theme cleanly to <html> and localStorage
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    try {
      localStorage.setItem("klarlyd-theme", isDark ? "dark" : "light");
    } catch {
      // ignore storage quota errors
    }
  }, [isDark]);

  const activeAudioBuffer = useIsolatedAudio && isolatedBuffer ? isolatedBuffer : audioBuffer;

  // Baseline clarity measurement of original unenhanced audio (A reference)
  const baselineClarity = useMemo<AudioClarityReport>(() => {
    if (!audioBuffer) {
      return {
        score: 0,
        isReady: false,
        estimatedSnrDb: 0,
        statusLabel: "Trenger mer klarhet",
        advice: "Last inn en fil med lyd for å analysere klarhet.",
      };
    }
    return analyzeAudioClarity(audioBuffer, { ...audioSettings, enabled: false });
  }, [audioBuffer, audioSettings]);

  // Real acoustic clarity report driving the editing gate (active playback path)
  const audioClarity = useMemo<AudioClarityReport>(() => {
    if (!activeAudioBuffer) {
      return {
        score: 0,
        isReady: false,
        estimatedSnrDb: 0,
        statusLabel: "Trenger mer klarhet",
        advice: "Last inn en fil med lyd for å analysere klarhet.",
      };
    }
    return analyzeAudioClarity(activeAudioBuffer, audioSettings);
  }, [activeAudioBuffer, audioSettings]);

  // Enhanced B reference score so A/B comparison always shows real B clarity even while previewing A
  const enhancedClarity = useMemo<AudioClarityReport>(() => {
    const bBuffer = isolatedBuffer ?? audioBuffer;
    if (!bBuffer) {
      return baselineClarity;
    }
    return analyzeAudioClarity(bBuffer, { ...audioSettings, enabled: true });
  }, [isolatedBuffer, audioBuffer, audioSettings, baselineClarity]);

  // Auto-save local draft whenever transcript, style, audio settings, or approval change
  useEffect(() => {
    if (!media) return;
    const timer = window.setTimeout(() => {
      const draft: ProjectDraft = {
        segments,
        detectedLanguage,
        subtitleStyle,
        audioSettings,
        audioApproved,
        savedAt: Date.now(),
      };
      try {
        localStorage.setItem(getDraftStorageKey(media), JSON.stringify(draft));
      } catch {
        // ignore storage quota issues
      }
    }, 600);
    return () => window.clearTimeout(timer);
  }, [media, segments, detectedLanguage, subtitleStyle, audioSettings, audioApproved]);

  // Global keyboard shortcuts (Space, J, K, L, ArrowLeft, ArrowRight, Undo/Redo)
  useEffect(() => {
    if (!media) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const meta = e.ctrlKey || e.metaKey;
      if (meta && e.key.toLowerCase() === "z" && !isEditableElement(e.target)) {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }
      if (meta && e.key.toLowerCase() === "y" && !isEditableElement(e.target)) {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (isEditableElement(e.target)) return;

      if (e.code === "Space") {
        e.preventDefault();
        setPlayToggleSeq((s) => s + 1);
      } else if (e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPauseSeq((s) => s + 1);
      } else if (e.key.toLowerCase() === "j" || e.key === "ArrowLeft") {
        e.preventDefault();
        setSkipRequest((prev) => ({ delta: -5, seq: (prev?.seq ?? 0) + 1 }));
      } else if (e.key.toLowerCase() === "l" || e.key === "ArrowRight") {
        e.preventDefault();
        setSkipRequest((prev) => ({ delta: 5, seq: (prev?.seq ?? 0) + 1 }));
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [media, handleUndo, handleRedo]);

  // Revoke object URLs on change / unmount
  useEffect(() => {
    return () => {
      if (media?.url) {
        URL.revokeObjectURL(media.url);
      }
    };
  }, [media?.url]);

  useEffect(() => {
    return () => {
      if (isolatedAudioUrl) {
        URL.revokeObjectURL(isolatedAudioUrl);
      }
    };
  }, [isolatedAudioUrl]);

  const handleFileSelected = useCallback(
    async (file: File) => {
      setFileError(null);
      setTranscribeError(null);
      setExportError(null);
      setAudioActionError(null);

      const isVideoMime = file.type.startsWith("video/");
      const isAudioMime = file.type.startsWith("audio/");
      const isSupportedExt = SUPPORTED_EXT_RE.test(file.name);

      if (!isVideoMime && !isAudioMime && !isSupportedExt) {
        setFileError(
          "Ustøttet filtype. Velg en video- eller lydfil (MP4, MOV, WebM, MKV, MP3, WAV, M4A eller OGG).",
        );
        return;
      }

      const isVideo = isVideoMime || (!isAudioMime && /\.(mp4|mov|webm|mkv|m4v)$/i.test(file.name));
      setIsLoadingFile(true);
      const url = URL.createObjectURL(file);

      try {
        const meta = await probeMediaMetadata(url, isVideo);
        const decoded = await decodeMediaAudio(file);
        const peaks = computeWaveformPeaks(decoded, 140);

        if (videoAbortRef.current) {
          videoAbortRef.current.abort();
          videoAbortRef.current = null;
        }

        const nextMedia: MediaInfo = {
          file,
          url,
          name: file.name,
          sizeBytes: file.size,
          duration: meta.duration || decoded.duration,
          width: meta.width,
          height: meta.height,
          isVideo,
          mimeType: file.type || (isVideo ? "video/mp4" : "audio/mpeg"),
        };

        // Check for a previously auto-saved draft for this exact file
        const savedDraft = loadDraft(nextMedia);

        setMedia(nextMedia);
        setAudioBuffer(decoded);
        setIsolatedBuffer(null);
        setIsolatedAudioUrl(null);
        setIsolatedLabel(null);
        setUseIsolatedAudio(false);
        setWaveformPeaks(peaks);
        setUndoStack([]);
        setRedoStack([]);
        setCurrentTime(0);
        setShowSubtitles(true);

        if (savedDraft) {
          setSegments(savedDraft.segments || []);
          setDetectedLanguage(savedDraft.detectedLanguage || null);
          setSubtitleStyle({ ...DEFAULT_SUBTITLE_STYLE, ...(savedDraft.subtitleStyle || {}) });
          setAudioSettings({ ...DEFAULT_AUDIO_SETTINGS, ...(savedDraft.audioSettings || {}) });
          setAudioApproved(Boolean(savedDraft.audioApproved));
          showToast("Gjenopprettet lagret utkast fra forrige økt");
        } else {
          setSegments([]);
          setDetectedLanguage(null);
          setSubtitleStyle(DEFAULT_SUBTITLE_STYLE);
          setAudioSettings(DEFAULT_AUDIO_SETTINGS);
          setAudioApproved(false);
        }

        setActiveTab("audio");
      } catch (err) {
        URL.revokeObjectURL(url);
        const message =
          err instanceof Error && err.message
            ? err.message
            : "Klarte ikke hente ut lydsporet fra filen. Kontroller at filen inneholder lyd og er i et støttet format.";
        setFileError(message);
      } finally {
        setIsLoadingFile(false);
      }
    },
    [showToast],
  );

  const handleSaveCustomPreset = useCallback(
    (name: string) => {
      const nextPreset: CustomAudioPreset = {
        id: `preset-${Date.now().toString(36)}`,
        name,
        settings: {
          ...audioSettings,
          preset: "custom",
          trimStart: 0,
          trimEnd: 0,
        },
      };
      const updated = [...customPresets, nextPreset];
      setCustomPresets(updated);
      saveCustomAudioPresets(updated);
      showToast(`Lagret lydprofilen «${name}»`);
    },
    [audioSettings, customPresets, showToast],
  );

  const handleDeleteCustomPreset = useCallback(
    (id: string) => {
      const updated = customPresets.filter((p) => p.id !== id);
      setCustomPresets(updated);
      saveCustomAudioPresets(updated);
      showToast("Lydprofil slettet");
    },
    [customPresets, showToast],
  );

  const handleSeek = useCallback((time: number) => {
    setSeekRequest((prev) => ({ time, seq: (prev?.seq ?? 0) + 1 }));
    setCurrentTime(time);
  }, []);

  const handleTranscribe = useCallback(
    async ({
      useEnhanced,
      mode,
      detectSpeakers,
    }: {
      useEnhanced: boolean;
      mode: "subtitles" | "verbatim";
      detectSpeakers: boolean;
    }) => {
      if (!activeAudioBuffer) {
        setTranscribeError("Fant ikke noe lydspor å transkribere.");
        return;
      }

      setTranscribeError(null);
      setTranscribeJob({
        active: true,
        label: "Forbereder lydspor...",
        detail: useIsolatedAudio
          ? `Bruker ${isolatedLabel?.toLowerCase() || "isolert lydspor"} for tydeligere talegjenkjenning.`
          : useEnhanced
            ? "Bruker forbedret lyd for tydeligere talegjenkjenning."
            : "Trekker ut 16 kHz mono-lyd fra originalfilen.",
        progress: 10,
      });

      try {
        const chunks = await extractChunksForTranscription(activeAudioBuffer, audioSettings, useEnhanced, 150);
        if (chunks.length === 0) {
          throw new Error("Lydsporet ser ut til å være tomt.");
        }

        const mergedSegments: SubtitleSegment[] = [];
        let primaryLanguage = "Norsk (bokmål)";

        for (let i = 0; i < chunks.length; i += 1) {
          const chunk = chunks[i];
          const chunkPctBase = 20 + (i / chunks.length) * 75;
          setTranscribeJob({
            active: true,
            label:
              chunks.length > 1
                ? `Transkriberer del ${i + 1} av ${chunks.length}...`
                : "Transkriberer tale...",
            detail: detectSpeakers
              ? "Gjenkjenner språk og skiller mellom talere."
              : "Automatisk språkgjenkjenning med norsk som standard.",
            progress: chunkPctBase,
          });

          const response = await fetch("/api/transcribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              audioBase64: chunk.base64,
              mimeType: chunk.mimeType,
              durationSec: chunk.durationSec,
              mode,
              detectSpeakers,
              languageHint: "auto",
            }),
          });

          const data = (await response.json().catch(() => ({}))) as TranscribeResponse & {
            error?: string;
          };

          if (!response.ok) {
            throw new Error(data.error || "Transkriberingen feilet på serveren. Prøv igjen.");
          }

          if (i === 0 && data.language) {
            primaryLanguage = data.language;
          }

          for (const seg of data.segments || []) {
            if (!seg.text?.trim()) continue;
            mergedSegments.push({
              id: createSegmentId(),
              start: Math.round((seg.start + chunk.offsetSec) * 100) / 100,
              end: Math.round((seg.end + chunk.offsetSec) * 100) / 100,
              text: seg.text.trim(),
              speaker: seg.speaker?.trim() || undefined,
            });
          }
        }

        mergedSegments.sort((a, b) => a.start - b.start);
        setDetectedLanguage(primaryLanguage);
        commitSegmentsWithHistory(mergedSegments);
        setShowSubtitles(true);

        if (mergedSegments.length === 0) {
          setTranscribeError(
            "Fant ingen hørbar tale i opptaket. Prøv å skru på lydforbedring og kjør på nytt.",
          );
        } else {
          showToast(`Ferdig transkribert · ${mergedSegments.length} linjer`);
        }
      } catch (err) {
        setTranscribeError(
          err instanceof Error ? err.message : "Noe gikk galt under transkriberingen. Prøv igjen.",
        );
      } finally {
        setTranscribeJob(null);
      }
    },
    [activeAudioBuffer, useIsolatedAudio, isolatedLabel, audioSettings, commitSegmentsWithHistory, showToast],
  );

  const handleTranslate = useCallback(
    async (targetLanguage: string, mode: "replace" | "bilingual" = "bilingual") => {
      if (segments.length === 0) return;
      setTranscribeError(null);
      setIsTranslating(true);

      try {
        const response = await fetch("/api/translate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            targetLanguage,
            segments: segments.map((s) => ({ id: s.id, text: s.text })),
          }),
        });

        const data = (await response.json().catch(() => ({}))) as TranslateResponse & {
          error?: string;
        };

        if (!response.ok) {
          throw new Error(data.error || "Klarte ikke oversette undertekstene.");
        }

        const translatedMap = new Map(data.segments.map((s) => [s.id, s.text]));

        if (mode === "bilingual") {
          const next = segments.map((seg) => ({
            ...seg,
            secondaryText: translatedMap.get(seg.id) || seg.secondaryText,
          }));
          commitSegmentsWithHistory(next);
          setSubtitleStyle((prev) => ({
            ...prev,
            bilingualEnabled: true,
            bilingualLanguage: targetLanguage,
          }));
          setShowSubtitles(true);
          showToast(`La til ${targetLanguage} som 2. språk`);
        } else {
          const next = segments.map((seg) => ({
            ...seg,
            text: translatedMap.get(seg.id) || seg.text,
          }));
          commitSegmentsWithHistory(next);
          setDetectedLanguage(targetLanguage);
          showToast(`Oversatt til ${targetLanguage}`);
        }
      } catch (err) {
        setTranscribeError(
          err instanceof Error ? err.message : "Noe gikk galt under oversettelsen.",
        );
      } finally {
        setIsTranslating(false);
      }
    },
    [segments, commitSegmentsWithHistory, showToast],
  );

  const handleExtractKeywords = useCallback(async () => {
    if (segments.length === 0) return;
    setTranscribeError(null);
    setIsExtractingKeywords(true);

    try {
      const response = await fetch("/api/keywords", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          segments: segments.map((s) => ({ id: s.id, text: s.text })),
        }),
      });

      const data = (await response.json().catch(() => ({}))) as KeywordsResponse & {
        error?: string;
      };

      if (!response.ok) {
        throw new Error(data.error || "Klarte ikke finne nøkkelord.");
      }

      const kwMap = new Map(
        (data.keywordsBySegment || []).map((item) => [item.id, item.keywords || []]),
      );

      let totalFound = 0;
      const next = segments.map((seg) => {
        const keywords = kwMap.get(seg.id) ?? [];
        totalFound += keywords.length;
        return { ...seg, keywords };
      });

      commitSegmentsWithHistory(next);
      setSubtitleStyle((prev) => ({
        ...prev,
        highlightKeywords: true,
      }));
      setShowSubtitles(true);
      showToast(
        totalFound > 0
          ? `Fremhevet ${totalFound} viktige nøkkelord`
          : "Fant ingen spesielle nøkkelord å fremheve",
      );
    } catch (err) {
      setTranscribeError(
        err instanceof Error ? err.message : "Noe gikk galt ved nøkkelordgjenkjenning.",
      );
    } finally {
      setIsExtractingKeywords(false);
    }
  }, [segments, commitSegmentsWithHistory, showToast]);

  const handleClearSecondaryLanguage = useCallback(() => {
    const next = segments.map((seg) => ({ ...seg, secondaryText: undefined }));
    commitSegmentsWithHistory(next);
    setSubtitleStyle((prev) => ({
      ...prev,
      bilingualEnabled: false,
      bilingualLanguage: undefined,
    }));
    showToast("Fjernet andrespråk fra undertekstene");
  }, [segments, commitSegmentsWithHistory, showToast]);

  const handleImportSubtitles = useCallback(
    async (file: File) => {
      setTranscribeError(null);
      try {
        const text = await file.text();
        const parsed = parseSrtOrVtt(text);
        if (parsed.length === 0) {
          setTranscribeError("Fant ingen gyldige undertekstlinjer i filen. Kontroller at det er SRT eller VTT.");
          return;
        }
        commitSegmentsWithHistory(parsed);
        setShowSubtitles(true);
        showToast(`Importerte ${parsed.length} linjer fra ${file.name}`);
      } catch {
        setTranscribeError("Klarte ikke lese undertekstfilen.");
      }
    },
    [commitSegmentsWithHistory, showToast],
  );

  const handleCleanFillers = useCallback(() => {
    const result = cleanFillersAndSplitSegments(segments, 64);
    if (result.fillersRemoved === 0 && result.linesSplit === 0) {
      showToast("Ingen fylleord eller for lange linjer å rydde");
      return;
    }
    commitSegmentsWithHistory(result.segments);
    showToast(
      `Fjernet ${result.fillersRemoved} fylleord · delte ${result.linesSplit} lange linjer`,
    );
  }, [segments, commitSegmentsWithHistory, showToast]);

  const handleChangeShortcuts = useCallback(
    (next: TranscriptShortcuts) => {
      setTranscriptShortcuts(next);
      saveTranscriptShortcuts(next);
    },
    [],
  );

  const handleSplitSegment = useCallback(
    (lineIndex: number, charOffsetInText: number): number | null => {
      const result = splitSegmentAtCursor(segmentsRef.current, lineIndex, charOffsetInText);
      if (!result) {
        showToast("Linjen har for få ord til å splittes");
        return null;
      }
      commitSegmentsWithHistory(result.segments);
      const newSeg = result.segments[result.newSegmentIndex];
      if (newSeg) handleSeek(newSeg.start);
      showToast("Splittet segment i to linjer");
      return result.newSegmentIndex;
    },
    [commitSegmentsWithHistory, handleSeek, showToast],
  );

  const handleMergeSegment = useCallback(
    (lineIndex: number): number | null => {
      const currentList = segmentsRef.current;
      // If user is on the very last line, merge it with the line above instead of failing silently
      const targetIndex =
        lineIndex >= currentList.length - 1 ? currentList.length - 2 : lineIndex;
      const result = mergeSegmentWithNext(currentList, targetIndex);
      if (!result) {
        showToast("Trenger minst to linjer for å slå sammen");
        return null;
      }
      commitSegmentsWithHistory(result.segments);
      const mergedSeg = result.segments[result.mergedIndex];
      if (mergedSeg) handleSeek(mergedSeg.start);
      showToast("Slo sammen to tekstsegmenter");
      return result.mergedIndex;
    },
    [commitSegmentsWithHistory, handleSeek, showToast],
  );

  const handleQuickAbToggle = useCallback(() => {
    const isListeningToB = audioSettings.enabled || (Boolean(isolatedBuffer) && useIsolatedAudio);
    if (isListeningToB) {
      lastEnhancedUseIsolatedRef.current = Boolean(isolatedBuffer) && useIsolatedAudio;
      setAudioSettings((prev) => ({ ...prev, enabled: false }));
      setUseIsolatedAudio(false);
      showToast("A/B: Spiller originallyd (A)");
    } else {
      const restoreIsolated = Boolean(isolatedBuffer) && lastEnhancedUseIsolatedRef.current;
      setAudioSettings((prev) => ({ ...prev, enabled: true }));
      if (restoreIsolated) {
        setUseIsolatedAudio(true);
        showToast(`A/B: Spiller ${isolatedLabel?.toLowerCase() || "isolert lyd"} (B)`);
      } else {
        showToast("A/B: Spiller forbedret lyd (B)");
      }
    }
  }, [audioSettings.enabled, isolatedBuffer, useIsolatedAudio, isolatedLabel, showToast]);

  const handleAutoEnhance = useCallback(() => {
    if (!activeAudioBuffer) return;
    const tuned = computeAutoClaritySettings(activeAudioBuffer, audioSettings);
    setAudioSettings(tuned);
    showToast("Lyden ble automatisk gjort klarere");
  }, [activeAudioBuffer, audioSettings, showToast]);

  const handleRunSpectralIsolation = useCallback(async () => {
    if (!audioBuffer) return;
    setAudioActionError(null);
    const strength = Math.max(15, Math.min(100, audioSettings.isolationStrength || 60));
    setIsolationJob({
      active: true,
      label: "Isolerer stemme lokalt...",
      detail: "Analyserer støyprofil og demper bakgrunnsstøy i frekvensdomenet.",
      progress: 4,
    });

    try {
      const cleaned = await runSpectralVoiceIsolation(audioBuffer, {
        strength,
        onProgress: (pct) => {
          setIsolationJob({
            active: true,
            label: `Isolerer stemme (${Math.round(pct)} %)`,
            detail: "Beholder originalstemmen mens vind, trafikk og sus fjernes.",
            progress: pct,
          });
        },
      });
      const wavBlob = encodeWav16Bit(cleaned);
      const nextUrl = URL.createObjectURL(wavBlob);
      setIsolatedBuffer(cleaned);
      setIsolatedAudioUrl(nextUrl);
      setIsolatedLabel("Lokal stemmeisolering");
      setUseIsolatedAudio(true);
      setWaveformPeaks(computeWaveformPeaks(cleaned, 140));
      setAudioSettings((prev) => ({ ...prev, enabled: true }));
      showToast("Stemmen er isolert fra bakgrunnsstøyen");
    } catch (err) {
      setAudioActionError(
        err instanceof Error ? err.message : "Klarte ikke kjøre lokal stemmeisolering.",
      );
    } finally {
      setIsolationJob(null);
    }
  }, [audioBuffer, audioSettings.isolationStrength, showToast]);

  const handleReconstructSpeech = useCallback(
    async (voice: string) => {
      if (!audioBuffer) return;
      setAudioActionError(null);
      setReconstructJob({
        active: true,
        label: "Forbereder opptak for AI...",
        detail: "Henter ut de første 2 minuttene for støyfri rekonstruksjon.",
        progress: 18,
      });

      try {
        const sourceForAi = isolatedBuffer && useIsolatedAudio ? isolatedBuffer : audioBuffer;
        const chunks = await extractChunksForTranscription(
          sourceForAi,
          { ...audioSettings, enabled: true },
          true,
          120,
        );
        const firstChunk = chunks[0];
        if (!firstChunk) {
          throw new Error("Lydsporet ser ut til å være tomt.");
        }

        setReconstructJob({
          active: true,
          label: "Gjenskaper ren AI-tale...",
          detail: "Leser ut ordene og lager nytt, støyfritt talespor via Gemini.",
          progress: 55,
        });

        const response = await fetch("/api/reconstruct-speech", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            audioBase64: firstChunk.base64,
            mimeType: firstChunk.mimeType,
            voice,
          }),
        });

        const data = (await response.json().catch(() => ({}))) as ReconstructSpeechResponse & {
          error?: string;
        };

        if (!response.ok) {
          throw new Error(data.error || "Klarte ikke gjenskape talen via Gemini.");
        }

        const wavBlob = base64ToBlob(data.audioBase64, data.mimeType || "audio/wav");
        const arrayBuf = await wavBlob.arrayBuffer();
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
        await ctx.close().catch(() => {});

        const nextUrl = URL.createObjectURL(wavBlob);
        setIsolatedBuffer(decoded);
        setIsolatedAudioUrl(nextUrl);
        setIsolatedLabel(`AI-talerestaurering (${voice})`);
        setUseIsolatedAudio(true);
        setWaveformPeaks(computeWaveformPeaks(decoded, 140));
        setAudioSettings((prev) => ({ ...prev, enabled: true }));
        showToast("Opprettet rent AI-talespor uten støy");
      } catch (err) {
        setAudioActionError(
          err instanceof Error ? err.message : "Noe gikk galt under AI-talerestaurering.",
        );
      } finally {
        setReconstructJob(null);
      }
    },
    [audioBuffer, isolatedBuffer, useIsolatedAudio, audioSettings, showToast],
  );

  const handleClearIsolated = useCallback(() => {
    setIsolatedBuffer(null);
    setIsolatedAudioUrl(null);
    setIsolatedLabel(null);
    setUseIsolatedAudio(false);
    if (audioBuffer) {
      setWaveformPeaks(computeWaveformPeaks(audioBuffer, 140));
    }
    showToast("Tilbake til originalt lydspor");
  }, [audioBuffer, showToast]);

  const handleApproveAudio = useCallback(() => {
    if (!audioClarity.isReady) {
      showToast("Gjør lyden klarere før redigering kan starte");
      return;
    }
    setAudioApproved(true);
    setActiveTab("transcript");
    showToast("Lyd godkjent – nå kan du tekste og redigere");
  }, [audioClarity.isReady, showToast]);

  const handleSelectTab = useCallback(
    (tab: WorkspaceTab) => {
      if (tab !== "audio" && !audioApproved) {
        showToast("Godkjenn lydklarhet først før redigering kan starte");
        return;
      }
      setActiveTab(tab);
    },
    [audioApproved, showToast],
  );

  const handleReplaceAllFromText = useCallback(
    (rawText: string, includeTimestamps: boolean) => {
      if (!editSnapshotPendingRef.current) {
        editSnapshotPendingRef.current = segmentsRef.current;
      }
      if (editHistoryDebounceRef.current) {
        window.clearTimeout(editHistoryDebounceRef.current);
      }
      editHistoryDebounceRef.current = window.setTimeout(() => {
        if (editSnapshotPendingRef.current) {
          const snap = editSnapshotPendingRef.current;
          editSnapshotPendingRef.current = null;
          setUndoStack((stack) => [...stack.slice(-(MAX_HISTORY - 1)), snap]);
          setRedoStack([]);
        }
      }, 600);

      const nextSegments = unifiedTextToSegments(
        rawText,
        segmentsRef.current,
        media?.duration || 0,
        !includeTimestamps,
      );
      setSegments(nextSegments);
      setShowSubtitles(true);
    },
    [media?.duration],
  );

  const handleExportWav = useCallback(async () => {
    if (!activeAudioBuffer || !media) return;
    setExportError(null);
    setAudioExportJob({ active: true, label: "Behandler lyd...", progress: 35 });

    try {
      const rendered = await renderEnhancedAudioBuffer(activeAudioBuffer, audioSettings);
      const blob = encodeWav16Bit(rendered);
      const baseName = stripExtension(media.name);
      const suffix = useIsolatedAudio
        ? "isolert"
        : audioSettings.enabled
          ? "forbedret"
          : "original";
      triggerDownload(blob, `${baseName}_${suffix}.wav`, "audio/wav");
      showToast("WAV-lydfil lastet ned");
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : "Kunne ikke eksportere WAV-lydfil.",
      );
    } finally {
      setAudioExportJob(null);
    }
  }, [activeAudioBuffer, media, audioSettings, useIsolatedAudio, showToast]);

  const handleExportVideos = useCallback(
    async ({ burnSubtitles, aspects }: { burnSubtitles: boolean; aspects: ExportAspect[] }) => {
      if (!media || !media.isVideo || aspects.length === 0) return;
      setExportError(null);
      const controller = new AbortController();
      videoAbortRef.current = controller;

      try {
        for (let i = 0; i < aspects.length; i += 1) {
          const aspect = aspects[i];
          const aspectLabel = aspect === "original" ? "Original" : aspect;
          setVideoExportJob({
            active: true,
            label:
              aspects.length > 1
                ? `Eksporterer ${i + 1} av ${aspects.length} (${aspectLabel})...`
                : "Eksporterer video...",
            detail: aspect === "9:16" ? "Tilpasser til vertikalt format" : aspect === "16:9" ? "Tilpasser til 16:9" : undefined,
            progress: (i / aspects.length) * 100,
          });

          const result = await exportBurnedInVideo({
            mediaUrl: media.url,
            audioSourceUrl: useIsolatedAudio ? isolatedAudioUrl : null,
            width: media.width || 1280,
            height: media.height || 720,
            duration: media.duration,
            aspect,
            audioSettings,
            segments,
            subtitleStyle,
            burnSubtitles,
            signal: controller.signal,
            onProgress: (pct) => {
              const overall = ((i + pct / 100) / aspects.length) * 100;
              setVideoExportJob({
                active: true,
                label:
                  aspects.length > 1
                    ? `Eksporterer ${i + 1} av ${aspects.length} (${aspectLabel})...`
                    : "Eksporterer video...",
                progress: overall,
              });
            },
          });

          const baseName = stripExtension(media.name);
          const aspectSuffix = aspect === "original" ? "" : `_${aspect.replace(":", "x")}`;
          const textSuffix = burnSubtitles ? "tekstet" : "klarlyd";
          triggerDownload(
            result.blob,
            `${baseName}_${textSuffix}${aspectSuffix}.${result.extension}`,
            result.mimeType,
          );
        }

        showToast(
          aspects.length > 1
            ? `${aspects.length} videoer lastet ned`
            : "Ferdig video lastet ned",
        );
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          showToast("Videoeksport avbrutt");
        } else {
          setExportError(
            err instanceof Error ? err.message : "Klarte ikke eksportere videoen.",
          );
        }
      } finally {
        videoAbortRef.current = null;
        setVideoExportJob(null);
      }
    },
    [media, useIsolatedAudio, isolatedAudioUrl, audioSettings, segments, subtitleStyle, showToast],
  );

  const handleCancelVideoExport = useCallback(() => {
    if (videoAbortRef.current) {
      videoAbortRef.current.abort();
      videoAbortRef.current = null;
    }
  }, []);

  const handleExportSrt = useCallback(() => {
    if (!media) return;
    triggerDownload(
      buildSrt(segments, subtitleStyle.showSpeakers, subtitleStyle.bilingualEnabled),
      `${stripExtension(media.name)}.srt`,
      "application/x-subrip;charset=utf-8",
    );
    showToast("SRT-fil lastet ned");
  }, [media, segments, subtitleStyle.showSpeakers, subtitleStyle.bilingualEnabled, showToast]);

  const handleExportVtt = useCallback(() => {
    if (!media) return;
    triggerDownload(
      buildVtt(segments, subtitleStyle.showSpeakers, subtitleStyle.bilingualEnabled),
      `${stripExtension(media.name)}.vtt`,
      "text/vtt;charset=utf-8",
    );
    showToast("VTT-fil lastet ned");
  }, [media, segments, subtitleStyle.showSpeakers, subtitleStyle.bilingualEnabled, showToast]);

  const handleExportTxt = useCallback(
    (includeTimestamps: boolean) => {
      if (!media) return;
      triggerDownload(
        buildTxt(
          segments,
          includeTimestamps,
          subtitleStyle.showSpeakers,
          subtitleStyle.bilingualEnabled,
        ),
        `${stripExtension(media.name)}.txt`,
      );
      showToast("TXT-fil lastet ned");
    },
    [media, segments, subtitleStyle.showSpeakers, subtitleStyle.bilingualEnabled, showToast],
  );

  const handleCopyTxt = useCallback(
    async (includeTimestamps: boolean) => {
      const content = buildTxt(
        segments,
        includeTimestamps,
        subtitleStyle.showSpeakers,
        subtitleStyle.bilingualEnabled,
      );
      try {
        await navigator.clipboard.writeText(content);
        showToast("Tekst kopiert til utklippstavlen");
      } catch {
        setExportError("Klarte ikke kopiere automatisk. Last ned TXT-filen i stedet.");
      }
    },
    [segments, subtitleStyle.showSpeakers, subtitleStyle.bilingualEnabled, showToast],
  );

  const effectiveTrimEnd =
    media && audioSettings.trimEnd > audioSettings.trimStart
      ? Math.min(media.duration, audioSettings.trimEnd)
      : media?.duration || 0;
  const trimDuration = Math.max(0, effectiveTrimEnd - (audioSettings.trimStart || 0));
  const isTrimmed = Boolean(
    media && (audioSettings.trimStart > 0.05 || (audioSettings.trimEnd > 0 && audioSettings.trimEnd < media.duration - 0.1)),
  );

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,audio/*,.mp4,.mov,.webm,.mkv,.m4v,.mp3,.wav,.m4a,.ogg,.aac"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFileSelected(f);
          e.target.value = "";
        }}
        className="hidden"
      />

      <TopBar
        hasMedia={Boolean(media)}
        audioApproved={audioApproved}
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
        onNewFile={() => fileInputRef.current?.click()}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
      />

      {!media ? (
        <UploadView
          onFileSelected={handleFileSelected}
          isLoading={isLoadingFile}
          errorMessage={fileError}
        />
      ) : (
        <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:py-8">
          {fileError && (
            <div
              role="alert"
              className="mb-5 rounded-lg border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-4 py-3 text-sm text-[var(--text-primary)]"
            >
              {fileError}
            </div>
          )}

          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_410px] lg:gap-8">
            <MediaStage
              media={media}
              audioSettings={audioSettings}
              onToggleEnhanced={(enabled) =>
                setAudioSettings((prev) => ({ ...prev, enabled }))
              }
              isolatedAudioUrl={isolatedAudioUrl}
              useIsolatedAudio={useIsolatedAudio}
              isolatedLabel={isolatedLabel}
              onToggleUseIsolated={(enabled) => setUseIsolatedAudio(enabled)}
              segments={segments}
              subtitleStyle={subtitleStyle}
              onChangeSubtitleY={(yPercent) =>
                setSubtitleStyle((prev) => ({ ...prev, customYPercent: yPercent }))
              }
              showSubtitles={showSubtitles}
              onToggleSubtitles={() => setShowSubtitles((prev) => !prev)}
              waveformPeaks={waveformPeaks}
              currentTime={currentTime}
              onTimeUpdate={setCurrentTime}
              seekRequest={seekRequest}
              playToggleSeq={playToggleSeq}
              pauseSeq={pauseSeq}
              skipRequest={skipRequest}
            />

            <aside className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
              {(activeTab === "audio" || !audioApproved) && (
                <AudioPanel
                  settings={audioSettings}
                  clarity={audioClarity}
                  baselineClarity={baselineClarity}
                  enhancedClarity={enhancedClarity}
                  audioApproved={audioApproved}
                  duration={media.duration}
                  currentTime={currentTime}
                  customPresets={customPresets}
                  hasIsolatedAudio={Boolean(isolatedAudioUrl)}
                  useIsolatedAudio={useIsolatedAudio}
                  isolatedLabel={isolatedLabel}
                  isolationJob={isolationJob}
                  reconstructJob={reconstructJob}
                  audioActionError={audioActionError}
                  onChange={setAudioSettings}
                  onAutoEnhance={handleAutoEnhance}
                  onQuickAbToggle={handleQuickAbToggle}
                  onApproveAudio={handleApproveAudio}
                  onSaveCustomPreset={handleSaveCustomPreset}
                  onDeleteCustomPreset={handleDeleteCustomPreset}
                  onRunSpectralIsolation={handleRunSpectralIsolation}
                  onReconstructSpeech={handleReconstructSpeech}
                  onToggleUseIsolated={(enabled) => {
                    lastEnhancedUseIsolatedRef.current = enabled;
                    setUseIsolatedAudio(enabled);
                  }}
                  onClearIsolated={handleClearIsolated}
                />
              )}

              {audioApproved && activeTab === "transcript" && (
                <TranscriptPanel
                  segments={segments}
                  detectedLanguage={detectedLanguage}
                  currentTime={currentTime}
                  isVideo={media.isVideo}
                  job={transcribeJob}
                  isTranslating={isTranslating}
                  isExtractingKeywords={isExtractingKeywords}
                  bilingualEnabled={Boolean(subtitleStyle.bilingualEnabled)}
                  bilingualLanguage={subtitleStyle.bilingualLanguage}
                  shortcuts={transcriptShortcuts}
                  errorMessage={transcribeError}
                  onTranscribe={handleTranscribe}
                  onTranslate={handleTranslate}
                  onExtractKeywords={handleExtractKeywords}
                  onToggleBilingual={(enabled) =>
                    setSubtitleStyle((prev) => ({ ...prev, bilingualEnabled: enabled }))
                  }
                  onClearSecondaryLanguage={handleClearSecondaryLanguage}
                  onChangeShortcuts={handleChangeShortcuts}
                  onSplitSegment={handleSplitSegment}
                  onMergeSegment={handleMergeSegment}
                  onImportSubtitles={handleImportSubtitles}
                  onCleanFillers={handleCleanFillers}
                  onSeek={handleSeek}
                  onReplaceAllFromText={handleReplaceAllFromText}
                  onClearAll={() => {
                    commitSegmentsWithHistory([]);
                    setDetectedLanguage(null);
                  }}
                />
              )}

              {audioApproved && activeTab === "style" && (
                <StylePanel
                  style={subtitleStyle}
                  onChange={(next) => {
                    setSubtitleStyle(next);
                    setShowSubtitles(true);
                  }}
                />
              )}

              {audioApproved && activeTab === "export" && (
                <ExportPanel
                  isVideo={media.isVideo}
                  hasAudioBuffer={Boolean(activeAudioBuffer)}
                  audioEnhancedEnabled={audioSettings.enabled}
                  useIsolatedAudio={useIsolatedAudio}
                  isolatedLabel={isolatedLabel}
                  bilingualEnabled={Boolean(subtitleStyle.bilingualEnabled)}
                  trimDuration={trimDuration}
                  isTrimmed={isTrimmed}
                  segments={segments}
                  videoJob={videoExportJob}
                  audioJob={audioExportJob}
                  exportError={exportError}
                  onExportVideos={handleExportVideos}
                  onCancelVideoExport={handleCancelVideoExport}
                  onExportWav={handleExportWav}
                  onExportSrt={handleExportSrt}
                  onExportVtt={handleExportVtt}
                  onExportTxt={handleExportTxt}
                  onCopyTxt={handleCopyTxt}
                />
              )}
            </aside>
          </div>
        </main>
      )}

      {/* Subtle completion toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
