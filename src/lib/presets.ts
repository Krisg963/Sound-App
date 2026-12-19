import type {
  AudioPresetId,
  AudioSettings,
  CustomAudioPreset,
  LoudnessTarget,
  SubtitlePresetId,
  SubtitleStyle,
  TranscriptShortcutAction,
  TranscriptShortcuts,
} from "../types";

export const AUDIO_PRESETS: Record<
  Exclude<AudioPresetId, "custom">,
  { label: string; description: string; settings: AudioSettings }
> = {
  podcast: {
    label: "Podkast og intervju",
    description: "Varm og jevn stemme med tydelig tale og lett demping av romklang.",
    settings: {
      preset: "podcast",
      enabled: true,
      highPassHz: 85,
      mudCutDb: -3,
      voiceBoostDb: 4,
      deEsserDb: -3,
      lowPassHz: 11500,
      noiseGateDb: -50,
      compression: 55,
      outputGainDb: 2.5,
      loudnessTarget: "podcast",
      trimStart: 0,
      trimEnd: 0,
      fadeInSec: 0,
      fadeOutSec: 0,
      isolationStrength: 0,
    },
  },
  noisy: {
    label: "Stemme i støy",
    description: "Kraftigere fjerning av bakgrunnsstøy, viftesus og lavfrekvent brum.",
    settings: {
      preset: "noisy",
      enabled: true,
      highPassHz: 135,
      mudCutDb: -5.5,
      voiceBoostDb: 6,
      deEsserDb: -4.5,
      lowPassHz: 8200,
      noiseGateDb: -38,
      compression: 68,
      outputGainDb: 3.5,
      loudnessTarget: "podcast",
      trimStart: 0,
      trimEnd: 0,
      fadeInSec: 0,
      fadeOutSec: 0,
      isolationStrength: 62,
    },
  },
  outdoor: {
    label: "Utendørs og vind",
    description: "Skarp kutting av vindstøy og jevnere lydnivå i skiftende omgivelser.",
    settings: {
      preset: "outdoor",
      enabled: true,
      highPassHz: 170,
      mudCutDb: -4.5,
      voiceBoostDb: 5,
      deEsserDb: -3.5,
      lowPassHz: 9200,
      noiseGateDb: -42,
      compression: 62,
      outputGainDb: 3,
      loudnessTarget: "social",
      trimStart: 0,
      trimEnd: 0,
      fadeInSec: 0,
      fadeOutSec: 0,
      isolationStrength: 68,
    },
  },
  natural: {
    label: "Skånsom klarhet",
    description: "Lett finpuss som bevarer den naturlige lyden i gode opptak.",
    settings: {
      preset: "natural",
      enabled: true,
      highPassHz: 60,
      mudCutDb: -1.5,
      voiceBoostDb: 2.2,
      deEsserDb: -1.5,
      lowPassHz: 14000,
      noiseGateDb: -62,
      compression: 28,
      outputGainDb: 1,
      loudnessTarget: "off",
      trimStart: 0,
      trimEnd: 0,
      fadeInSec: 0,
      fadeOutSec: 0,
      isolationStrength: 0,
    },
  },
};

export const LOUDNESS_TARGETS: Array<{
  id: LoudnessTarget;
  label: string;
  targetDb: number | null;
  detail: string;
}> = [
  { id: "off", label: "Av", targetDb: null, detail: "Ingen automatisk normalisering" },
  { id: "social", label: "−14 LUFS", targetDb: -14, detail: "Sosiale medier / YouTube" },
  { id: "podcast", label: "−16 LUFS", targetDb: -16, detail: "Podkast / tale" },
  { id: "broadcast", label: "−23 LUFS", targetDb: -23, detail: "TV / kringkasting" },
];

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = { ...AUDIO_PRESETS.podcast.settings };

export const AI_VOICE_OPTIONS = [
  { id: "Kore", label: "Kore (Rolig og klar)" },
  { id: "Puck", label: "Puck (Varm og livlig)" },
  { id: "Charon", label: "Charon (Dyp og tydelig)" },
  { id: "Zephyr", label: "Zephyr (Lys og naturlig)" },
];

export const SUBTITLE_PRESETS: Record<
  SubtitlePresetId,
  { label: string; description: string; style: SubtitleStyle }
> = {
  classic: {
    label: "Klassisk kino",
    description: "Tydelig hvit tekst i dempet boks nederst på bildet.",
    style: {
      preset: "classic",
      position: "bottom",
      verticalOffsetPct: 8,
      customYPercent: null,
      fontSizePx: 42,
      textColor: "#FFFFFF",
      bgStyle: "box",
      bgColor: "#000000",
      bgOpacity: 74,
      fontWeight: 600,
      maxWidthPct: 84,
      highlightActiveWord: false,
      highlightColor: "#38BDF8",
      showSpeakers: true,
      highlightKeywords: false,
      keywordColor: "#38BDF8",
      keywordAnimation: "pop",
      bilingualEnabled: false,
      secondaryTextColor: "#CBD5E1",
      secondaryScalePct: 80,
    },
  },
  social: {
    label: "Kortvideo / Fet",
    description: "Stor, slående tekst med ord-utheving som synes godt på mobil.",
    style: {
      preset: "social",
      position: "center",
      verticalOffsetPct: 14,
      customYPercent: null,
      fontSizePx: 54,
      textColor: "#FFFFFF",
      bgStyle: "outline",
      bgColor: "#000000",
      bgOpacity: 90,
      fontWeight: 700,
      maxWidthPct: 82,
      highlightActiveWord: true,
      highlightColor: "#FACC15",
      showSpeakers: false,
      highlightKeywords: true,
      keywordColor: "#FB7185",
      keywordAnimation: "pop",
      bilingualEnabled: false,
      secondaryTextColor: "#E2E8F0",
      secondaryScalePct: 76,
    },
  },
  minimal: {
    label: "Minimal",
    description: "Luftig tekst med lett skygge for rolige presentasjoner.",
    style: {
      preset: "minimal",
      position: "bottom",
      verticalOffsetPct: 7,
      customYPercent: null,
      fontSizePx: 38,
      textColor: "#F8FAFC",
      bgStyle: "outline",
      bgColor: "#000000",
      bgOpacity: 70,
      fontWeight: 500,
      maxWidthPct: 86,
      highlightActiveWord: false,
      highlightColor: "#7DD3FC",
      showSpeakers: true,
      highlightKeywords: false,
      keywordColor: "#7DD3FC",
      keywordAnimation: "glow",
      bilingualEnabled: false,
      secondaryTextColor: "#CBD5E1",
      secondaryScalePct: 80,
    },
  },
};

export const DEFAULT_SUBTITLE_STYLE: SubtitleStyle = { ...SUBTITLE_PRESETS.classic.style };

export const SUBTITLE_COLOR_SWATCHES = [
  { label: "Hvit", hex: "#FFFFFF" },
  { label: "Gul", hex: "#FACC15" },
  { label: "Lys blå", hex: "#7DD3FC" },
  { label: "Lys grønn", hex: "#86EFAC" },
];

export const HIGHLIGHT_COLOR_SWATCHES = [
  { label: "Gul", hex: "#FACC15" },
  { label: "Himmelblå", hex: "#38BDF8" },
  { label: "Grønn", hex: "#4ADE80" },
  { label: "Korall", hex: "#FB7185" },
];

export const TRANSLATION_LANGUAGES = [
  { code: "en", label: "Engelsk" },
  { code: "nb", label: "Norsk (bokmål)" },
  { code: "sv", label: "Svensk" },
  { code: "da", label: "Dansk" },
  { code: "de", label: "Tysk" },
  { code: "es", label: "Spansk" },
  { code: "fr", label: "Fransk" },
];

const CUSTOM_PRESETS_KEY = "klarlyd-custom-audio-presets";

export function loadCustomAudioPresets(): CustomAudioPreset[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomAudioPresets(presets: CustomAudioPreset[]): void {
  try {
    localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(presets));
  } catch {
    // ignore storage errors
  }
}

const TRANSCRIPT_SHORTCUTS_KEY = "klarlyd-transcript-shortcuts";

export const DEFAULT_TRANSCRIPT_SHORTCUTS: TranscriptShortcuts = {
  prevLine: "Alt+ArrowUp",
  nextLine: "Alt+ArrowDown",
  splitSegment: "Alt+S",
  mergeWithNext: "Alt+M",
};

export const TRANSCRIPT_SHORTCUT_META: Array<{
  action: TranscriptShortcutAction;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    action: "prevLine",
    label: "Forrige linje",
    shortLabel: "Forrige",
    description: "Hopp til forrige tekstlinje og spol videoen dit.",
  },
  {
    action: "nextLine",
    label: "Neste linje",
    shortLabel: "Neste",
    description: "Hopp til neste tekstlinje og spol videoen dit.",
  },
  {
    action: "splitSegment",
    label: "Splitt segment",
    shortLabel: "Splitt",
    description: "Del aktiv linje i to ved markøren (eller på midten).",
  },
  {
    action: "mergeWithNext",
    label: "Slå sammen med neste",
    shortLabel: "Slå sammen",
    description: "Slå sammen aktiv linje med neste undertekstlinje.",
  },
];

export function loadTranscriptShortcuts(): TranscriptShortcuts {
  try {
    const raw = localStorage.getItem(TRANSCRIPT_SHORTCUTS_KEY);
    if (!raw) return { ...DEFAULT_TRANSCRIPT_SHORTCUTS };
    const parsed = JSON.parse(raw) as Partial<TranscriptShortcuts>;
    return {
      prevLine:
        typeof parsed.prevLine === "string" && parsed.prevLine.trim()
          ? parsed.prevLine.trim()
          : DEFAULT_TRANSCRIPT_SHORTCUTS.prevLine,
      nextLine:
        typeof parsed.nextLine === "string" && parsed.nextLine.trim()
          ? parsed.nextLine.trim()
          : DEFAULT_TRANSCRIPT_SHORTCUTS.nextLine,
      splitSegment:
        typeof parsed.splitSegment === "string" && parsed.splitSegment.trim()
          ? parsed.splitSegment.trim()
          : DEFAULT_TRANSCRIPT_SHORTCUTS.splitSegment,
      mergeWithNext:
        typeof parsed.mergeWithNext === "string" && parsed.mergeWithNext.trim()
          ? parsed.mergeWithNext.trim()
          : DEFAULT_TRANSCRIPT_SHORTCUTS.mergeWithNext,
    };
  } catch {
    return { ...DEFAULT_TRANSCRIPT_SHORTCUTS };
  }
}

export function saveTranscriptShortcuts(shortcuts: TranscriptShortcuts): void {
  try {
    localStorage.setItem(TRANSCRIPT_SHORTCUTS_KEY, JSON.stringify(shortcuts));
  } catch {
    // ignore storage errors
  }
}

function normalizeShortcutKeyFromCode(code: string, key: string): string | null {
  if (["Control", "Meta", "Alt", "Shift", "AltGraph"].includes(key)) {
    return null;
  }
  if (/^Key[A-Z]$/.test(code)) {
    return code.slice(3);
  }
  if (/^Digit[0-9]$/.test(code)) {
    return code.slice(5);
  }
  const specialMap: Record<string, string> = {
    ArrowUp: "ArrowUp",
    ArrowDown: "ArrowDown",
    ArrowLeft: "ArrowLeft",
    ArrowRight: "ArrowRight",
    Enter: "Enter",
    Space: "Space",
    BracketLeft: "[",
    BracketRight: "]",
    Comma: ",",
    Period: ".",
    Slash: "/",
    Semicolon: ";",
    Minus: "-",
    Equal: "=",
  };
  if (specialMap[code]) return specialMap[code];
  if (key.length === 1) return key.toUpperCase();
  return key || null;
}

export function eventToShortcutString(e: {
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  code: string;
  key: string;
}): string | null {
  const normalizedKey = normalizeShortcutKeyFromCode(e.code, e.key);
  if (!normalizedKey) return null;
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  // Require at least one modifier or an arrow/function key so typing normal letters still works
  const isNavKey = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(normalizedKey) || /^F([1-9]|1[0-2])$/.test(normalizedKey);
  if (parts.length === 0 && !isNavKey) return null;
  parts.push(normalizedKey);
  return parts.join("+");
}

export function matchesShortcut(
  e: {
    ctrlKey: boolean;
    metaKey: boolean;
    altKey: boolean;
    shiftKey: boolean;
    code: string;
    key: string;
  },
  combo: string,
): boolean {
  if (!combo) return false;
  const tokens = combo.split("+").map((t) => t.trim()).filter(Boolean);
  if (tokens.length === 0) return false;

  const needCtrl = tokens.some((t) => t.toLowerCase() === "ctrl" || t.toLowerCase() === "cmd");
  const needAlt = tokens.some((t) => t.toLowerCase() === "alt");
  const needShift = tokens.some((t) => t.toLowerCase() === "shift");
  const keyToken = tokens[tokens.length - 1];

  const hasCtrl = e.ctrlKey || e.metaKey;
  if (hasCtrl !== needCtrl || e.altKey !== needAlt || e.shiftKey !== needShift) {
    return false;
  }

  const actualKey = normalizeShortcutKeyFromCode(e.code, e.key);
  if (!actualKey) return false;
  return actualKey.toLowerCase() === keyToken.toLowerCase();
}

export function formatShortcutLabel(combo: string): string {
  if (!combo) return "Ikke satt";
  return combo
    .split("+")
    .map((part) => {
      if (part === "ArrowUp") return "↑";
      if (part === "ArrowDown") return "↓";
      if (part === "ArrowLeft") return "←";
      if (part === "ArrowRight") return "→";
      if (part === "Space") return "Mellomrom";
      return part;
    })
    .join(" + ");
}

export function formatTime(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.floor((safe % 1) * 10);
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${ms}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${ms}`;
}

export function formatClockShort(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / Math.pow(1024, idx);
  return `${val >= 10 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

export function stripExtension(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot > 0 ? filename.slice(0, dot) : filename;
}

export function createSegmentId(): string {
  return `seg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
