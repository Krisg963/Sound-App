import type {
  AudioPresetId,
  AudioSettings,
  CustomAudioPreset,
  LoudnessTarget,
  SubtitlePresetId,
  SubtitleStyle,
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
