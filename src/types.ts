export type WorkspaceTab = "audio" | "transcript" | "style" | "export";

export type AudioPresetId = "podcast" | "noisy" | "outdoor" | "natural" | "custom";

export type LoudnessTarget = "off" | "social" | "podcast" | "broadcast";

export interface AudioSettings {
  preset: AudioPresetId;
  enabled: boolean;
  /** High-pass cutoff frequency in Hz (removes rumble/wind) */
  highPassHz: number;
  /** Low-mid mud reduction gain in dB (around 280 Hz) */
  mudCutDb: number;
  /** Speech presence / clarity boost in dB (around 3000 Hz) */
  voiceBoostDb: number;
  /** Sibilance / de-esser attenuation in dB (around 6500 Hz) */
  deEsserDb: number;
  /** Low-pass cutoff frequency in Hz (tames hiss) */
  lowPassHz: number;
  /** Gentle noise gate threshold in dBFS (-70 = effectively off) */
  noiseGateDb: number;
  /** Compressor strength 0..100 */
  compression: number;
  /** Output makeup gain in dB */
  outputGainDb: number;
  /** Loudness normalization target applied during offline export & audio render */
  loudnessTarget: LoudnessTarget;
  /** Trim start time in seconds */
  trimStart: number;
  /** Trim end time in seconds (0 means full duration) */
  trimEnd: number;
  /** Smooth fade-in duration in seconds */
  fadeInSec: number;
  /** Smooth fade-out duration in seconds */
  fadeOutSec: number;
  /** Spectral voice isolation strength 0..100 for extreme background noise */
  isolationStrength: number;
}

export interface CustomAudioPreset {
  id: string;
  name: string;
  settings: AudioSettings;
}

export interface SubtitleSegment {
  id: string;
  start: number;
  end: number;
  text: string;
  speaker?: string;
  /** Optional secondary language line for bilingual subtitles */
  secondaryText?: string;
  /** Important keywords automatically detected for color/animation highlight */
  keywords?: string[];
}

export type SubtitlePresetId = "classic" | "social" | "minimal";
export type SubtitlePosition = "bottom" | "center" | "top";
export type SubtitleBgStyle = "box" | "solid" | "outline" | "none";
export type KeywordAnimation = "none" | "pop" | "pulse" | "glow";

export interface SubtitleStyle {
  preset: SubtitlePresetId;
  position: SubtitlePosition;
  /** Vertical position center/offset as % of video height (5..95 when dragged or offset) */
  verticalOffsetPct: number;
  /** Optional explicit Y center % (0..100) set when dragging directly on the video canvas */
  customYPercent?: number | null;
  /** Font size scaled relative to 1080p video height (24..80 px at 1080p) */
  fontSizePx: number;
  textColor: string;
  bgStyle: SubtitleBgStyle;
  bgColor: string;
  /** Background opacity 0..100 */
  bgOpacity: number;
  fontWeight: 500 | 600 | 700;
  maxWidthPct: number;
  /** Enable word-by-word active highlight (karaoke style) */
  highlightActiveWord: boolean;
  /** Color used for the currently spoken word */
  highlightColor: string;
  /** Prefix speaker label in subtitles & exports when present */
  showSpeakers: boolean;
  /** Automatically emphasize important keywords with color and animation */
  highlightKeywords: boolean;
  /** Color used for emphasized keywords */
  keywordColor: string;
  /** Animation style applied to emphasized keywords */
  keywordAnimation: KeywordAnimation;
  /** Show both primary and secondary language lines simultaneously */
  bilingualEnabled: boolean;
  /** Display label for the secondary language (e.g. Engelsk) */
  bilingualLanguage?: string;
  /** Text color for the secondary language line */
  secondaryTextColor: string;
  /** Font size scale of secondary language relative to primary (65..95%) */
  secondaryScalePct: number;
}

export type ExportAspect = "original" | "16:9" | "9:16";

export interface MediaInfo {
  file: File;
  url: string;
  name: string;
  sizeBytes: number;
  duration: number;
  width: number;
  height: number;
  isVideo: boolean;
  mimeType: string;
}

export interface JobProgress {
  active: boolean;
  label: string;
  detail?: string;
  progress: number; // 0..100
}

export interface TranscribeResponse {
  language: string;
  segments: Array<{
    start: number;
    end: number;
    text: string;
    speaker?: string;
  }>;
  fullText?: string;
}

export interface TranslateResponse {
  targetLanguage: string;
  segments: Array<{
    id: string;
    text: string;
  }>;
}

export interface KeywordsResponse {
  keywordsBySegment: Array<{
    id: string;
    keywords: string[];
  }>;
}

export interface ReconstructSpeechResponse {
  text: string;
  audioBase64: string;
  mimeType: string;
}

export interface AudioClarityReport {
  /** Overall clarity score from 0..100 based on measured SNR, rumble, loudness, and clipping */
  score: number;
  /** Whether the audio passes the minimum clarity gate to unlock editing */
  isReady: boolean;
  /** Estimated signal-to-noise ratio in dB */
  estimatedSnrDb: number;
  /** Short status label in Norwegian */
  statusLabel: "Trenger mer klarhet" | "Nesten klar" | "Klar for redigering";
  /** Plain-language tip explaining what to improve or confirming readiness */
  advice: string;
}

export interface ProjectDraft {
  segments: SubtitleSegment[];
  detectedLanguage: string | null;
  subtitleStyle: SubtitleStyle;
  audioSettings: AudioSettings;
  audioApproved?: boolean;
  savedAt: number;
}

export type TranscriptShortcutAction =
  | "prevLine"
  | "nextLine"
  | "splitSegment"
  | "mergeWithNext";

export type TranscriptShortcuts = Record<TranscriptShortcutAction, string>;

