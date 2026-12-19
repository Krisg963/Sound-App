import { useState } from "react";
import {
  AlertCircle,
  ArrowLeftRight,
  ArrowRight,
  BookmarkPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Mic,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Wand2,
} from "lucide-react";
import type {
  AudioClarityReport,
  AudioPresetId,
  AudioSettings,
  CustomAudioPreset,
  JobProgress,
} from "../types";
import {
  applyClarityLevel,
  CLARITY_READY_THRESHOLD,
  estimateClaritySliderLevel,
} from "../lib/audioEngine";
import { AI_VOICE_OPTIONS, AUDIO_PRESETS, formatClockShort, LOUDNESS_TARGETS } from "../lib/presets";

interface AudioPanelProps {
  settings: AudioSettings;
  clarity: AudioClarityReport;
  baselineClarity: AudioClarityReport;
  enhancedClarity: AudioClarityReport;
  audioApproved: boolean;
  duration: number;
  currentTime: number;
  customPresets: CustomAudioPreset[];
  hasIsolatedAudio: boolean;
  useIsolatedAudio: boolean;
  isolatedLabel: string | null;
  isolationJob: JobProgress | null;
  reconstructJob: JobProgress | null;
  audioActionError: string | null;
  onChange: (next: AudioSettings) => void;
  onAutoEnhance: () => void;
  onQuickAbToggle: () => void;
  onApproveAudio: () => void;
  onSaveCustomPreset: (name: string) => void;
  onDeleteCustomPreset: (id: string) => void;
  onRunSpectralIsolation: () => void;
  onReconstructSpeech: (voice: string) => void;
  onToggleUseIsolated: (enabled: boolean) => void;
  onClearIsolated: () => void;
}

interface SliderRowProps {
  label: string;
  helper: string;
  valueLabel: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
}

function SliderRow({
  label,
  helper,
  valueLabel,
  min,
  max,
  step,
  value,
  onChange,
}: SliderRowProps) {
  return (
    <div className="py-3">
      <div className="flex items-baseline justify-between gap-2">
        <label className="text-sm font-medium text-[var(--text-primary)]">{label}</label>
        <span className="font-mono-tabular text-xs text-[var(--text-muted)]">{valueLabel}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="studio-slider mt-2"
      />
      <p className="mt-1 text-xs text-[var(--text-muted)]">{helper}</p>
    </div>
  );
}

const PRESET_ORDER: Array<Exclude<AudioPresetId, "custom">> = [
  "podcast",
  "noisy",
  "outdoor",
  "natural",
];

export function AudioPanel({
  settings,
  clarity,
  baselineClarity,
  enhancedClarity,
  audioApproved,
  duration,
  currentTime,
  customPresets,
  hasIsolatedAudio,
  useIsolatedAudio,
  isolatedLabel,
  isolationJob,
  reconstructJob,
  audioActionError,
  onChange,
  onAutoEnhance,
  onQuickAbToggle,
  onApproveAudio,
  onSaveCustomPreset,
  onDeleteCustomPreset,
  onRunSpectralIsolation,
  onReconstructSpeech,
  onToggleUseIsolated,
  onClearIsolated,
}: AudioPanelProps) {
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showAiRescue, setShowAiRescue] = useState(false);
  const [aiVoice, setAiVoice] = useState(AI_VOICE_OPTIONS[0].id);
  const [presetName, setPresetName] = useState("");
  const [showSaveInput, setShowSaveInput] = useState(false);

  const clarityLevel = estimateClaritySliderLevel(settings);
  const isBusy = Boolean(isolationJob?.active || reconstructJob?.active);

  const applyPreset = (id: Exclude<AudioPresetId, "custom">) => {
    const base = AUDIO_PRESETS[id].settings;
    onChange({
      ...base,
      trimStart: settings.trimStart,
      trimEnd: settings.trimEnd,
      fadeInSec: settings.fadeInSec,
      fadeOutSec: settings.fadeOutSec,
    });
  };

  const patch = (partial: Partial<AudioSettings>) => {
    onChange({
      ...settings,
      ...partial,
      preset: "custom",
    });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = presetName.trim();
    if (!cleaned) return;
    onSaveCustomPreset(cleaned);
    setPresetName("");
    setShowSaveInput(false);
  };

  const maxTrim = Math.max(0.5, duration || 0);
  const effectiveTrimEnd = settings.trimEnd > settings.trimStart ? settings.trimEnd : maxTrim;

  const barColor = clarity.isReady
    ? "bg-[var(--success)]"
    : clarity.score >= 42
      ? "bg-[var(--warning)]"
      : "bg-[var(--danger)]";

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="text-base font-semibold text-[var(--text-primary)]">
          {audioApproved ? "Lydklarhet" : "Steg 1: Gjør lyden klar"}
        </h2>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          {audioApproved
            ? "Lyden er godkjent. Du kan justere mer når som helst."
            : "Redigering og teksting låses opp så snart lyden er klar nok."}
        </p>
      </div>

      {/* Live Clarity Gate Meter */}
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)]/60 p-4">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-semibold text-[var(--text-primary)]">
            {clarity.statusLabel}
          </span>
          <span className="font-mono-tabular text-xs font-medium text-[var(--text-muted)]">
            {clarity.score} / 100
          </span>
        </div>

        <div className="relative mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[var(--border-hairline)]">
          <div
            className={`h-full rounded-full transition-all duration-200 ${barColor}`}
            style={{ width: `${Math.max(4, clarity.score)}%` }}
          />
          <span
            aria-hidden="true"
            title={`Minimum for redigering (${CLARITY_READY_THRESHOLD}/100)`}
            className="absolute bottom-0 top-0 w-[2px] bg-[var(--text-primary)]/70"
            style={{ left: `${CLARITY_READY_THRESHOLD}%` }}
          />
        </div>

        <p className="mt-2 text-xs leading-relaxed text-[var(--text-muted)]">
          {clarity.advice}
        </p>

        <button
          type="button"
          onClick={onAutoEnhance}
          className="mt-3.5 flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-contrast)] transition-colors hover:bg-[var(--accent-hover)] cursor-pointer"
        >
          <Wand2 className="h-4 w-4" />
          <span>Gjør lyden klar automatisk</span>
        </button>
      </div>

      {/* One-click A/B audio comparison */}
      {(() => {
        const isListeningToB = settings.enabled || (hasIsolatedAudio && useIsolatedAudio);
        const bLabel = hasIsolatedAudio ? isolatedLabel || "Isolert" : "Forbedret";
        const delta = enhancedClarity.score - baselineClarity.score;

        return (
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[var(--text-primary)]">
                A/B-sammenligning
              </span>
              <span className="font-mono-tabular text-xs text-[var(--text-muted)]">
                {isListeningToB ? `B · ${bLabel}` : "A · Original"}
              </span>
            </div>

            <button
              type="button"
              onClick={onQuickAbToggle}
              aria-pressed={isListeningToB}
              className={`mt-2.5 flex h-10 w-full items-center justify-center gap-2 rounded-lg border px-3 text-sm font-semibold transition-colors cursor-pointer ${
                isListeningToB
                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)] hover:bg-[var(--accent)]/20"
                  : "border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] hover:border-[var(--accent)]/60"
              }`}
            >
              <ArrowLeftRight className="h-4 w-4 text-[var(--accent)]" />
              <span>
                {isListeningToB
                  ? "Bytt til originallyd (A)"
                  : `Bytt til ${bLabel.toLowerCase()} lyd (B)`}
              </span>
            </button>

            <div className="mt-2.5 flex items-center justify-between gap-2 text-xs tabular-nums">
              <span
                className={
                  !isListeningToB
                    ? "font-semibold text-[var(--text-primary)]"
                    : "text-[var(--text-muted)]"
                }
              >
                A · Original: {baselineClarity.score}/100
              </span>
              <span
                className={
                  isListeningToB
                    ? "font-semibold text-[var(--text-primary)]"
                    : "text-[var(--text-muted)]"
                }
              >
                B · {bLabel}: {enhancedClarity.score}/100
                {delta > 0 && (
                  <span className="ml-1 font-medium text-[var(--success)]">+{delta}</span>
                )}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">
              Klikk under avspilling for å høre forskjellen umiddelbart uten å stoppe lyden.
            </p>
          </div>
        );
      })()}

      {/* ONE simple master clarity slider */}
      <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3.5">
        <div className="flex items-baseline justify-between gap-2">
          <label className="text-sm font-medium text-[var(--text-primary)]">
            Styrke på lydforbedring
          </label>
          <span className="font-mono-tabular text-xs text-[var(--text-muted)]">
            {settings.enabled ? `${clarityLevel} %` : "Av (original)"}
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          step={2}
          value={clarityLevel}
          onChange={(e) => onChange(applyClarityLevel(settings, Number(e.target.value)))}
          className="studio-slider mt-2.5"
        />
        <p className="mt-1.5 text-xs text-[var(--text-muted)]">
          Én glidebryter som balanserer støyfjerning, stemmeløft og volum samtidig.
        </p>

        <div className="mt-3 grid grid-cols-2 gap-1.5">
          {PRESET_ORDER.map((id) => {
            const preset = AUDIO_PRESETS[id];
            const active = settings.preset === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => applyPreset(id)}
                className={`rounded-md border px-2.5 py-1.5 text-center text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]"
                    : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Extreme noise reduction & voice isolation */}
      <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Ekstrem støyfjerning og stemmeisolering
            </h3>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              For svært støyende opptak (vind, trafikk, brum eller folkemengde).
            </p>
          </div>
          <span className="font-mono-tabular text-xs text-[var(--text-muted)] whitespace-nowrap">
            {settings.isolationStrength ?? 60} %
          </span>
        </div>

        <input
          type="range"
          min={15}
          max={100}
          step={5}
          value={settings.isolationStrength || 60}
          onChange={(e) => patch({ isolationStrength: Number(e.target.value) })}
          aria-label="Styrke på stemmeisolering"
          className="studio-slider mt-2.5"
        />

        <button
          type="button"
          disabled={isBusy}
          onClick={onRunSpectralIsolation}
          className="mt-3 flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-[var(--accent)]/50 bg-[var(--accent-soft)]/50 px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--accent-soft)] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
        >
          {isolationJob?.active ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
              <span>{isolationJob.label}</span>
            </>
          ) : (
            <>
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>Isoler stemme fra støy (lokal)</span>
            </>
          )}
        </button>

        {isolationJob?.active && (
          <div className="mt-2.5">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-hairline)]">
              <div
                className="h-full rounded-full bg-[var(--accent)] transition-all duration-150"
                style={{ width: `${Math.max(4, Math.min(100, isolationJob.progress))}%` }}
              />
            </div>
            {isolationJob.detail && (
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">{isolationJob.detail}</p>
            )}
          </div>
        )}

        {hasIsolatedAudio && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)]/60 px-2.5 py-2 text-xs">
            <label className="flex min-w-0 cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={useIsolatedAudio}
                onChange={(e) => onToggleUseIsolated(e.target.checked)}
                className="h-3.5 w-3.5 shrink-0 rounded accent-[var(--accent)]"
              />
              <span className="truncate text-[var(--text-primary)]">
                {isolatedLabel || "Isolert stemmespor"}
              </span>
            </label>
            <button
              type="button"
              onClick={onClearIsolated}
              className="shrink-0 text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
            >
              Fjern
            </button>
          </div>
        )}

        {/* Optional Gemini AI speech reconstruction for extreme rescue */}
        <div className="mt-3 border-t border-[var(--border-hairline)] pt-2.5">
          <button
            type="button"
            onClick={() => setShowAiRescue((prev) => !prev)}
            aria-expanded={showAiRescue}
            className="flex w-full items-center justify-between py-0.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <span>AI-talerestaurering for ekstreme opptak</span>
            {showAiRescue ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>

          {showAiRescue && (
            <div className="mt-2.5 flex flex-col gap-2.5">
              <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                Leser ut ordene fra opptaket og lager et helt rent talespor med syntetisk studiostemme. Brukes kun når originalstemmen drukner i støy.
              </p>

              <select
                value={aiVoice}
                onChange={(e) => setAiVoice(e.target.value)}
                aria-label="Velg AI-stemme"
                className="h-8 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
              >
                {AI_VOICE_OPTIONS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={isBusy}
                onClick={() => onReconstructSpeech(aiVoice)}
                className="flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent)]/60 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
              >
                {reconstructJob?.active ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
                    <span>{reconstructJob.label}</span>
                  </>
                ) : (
                  <>
                    <Mic className="h-3.5 w-3.5" />
                    <span>Gjenskap som ren AI-tale</span>
                  </>
                )}
              </button>

              {reconstructJob?.active && (
                <div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-hairline)]">
                    <div
                      className="h-full rounded-full bg-[var(--accent)] transition-all duration-200"
                      style={{ width: `${Math.max(4, Math.min(100, reconstructJob.progress))}%` }}
                    />
                  </div>
                  {reconstructJob.detail && (
                    <p className="mt-1 text-[11px] text-[var(--text-muted)]">{reconstructJob.detail}</p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {audioActionError && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-md border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-2.5 py-2 text-xs text-[var(--text-primary)]"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--danger)]" />
            <span>{audioActionError}</span>
          </div>
        )}
      </div>

      {/* Editing Gate Button */}
      <button
        type="button"
        disabled={!clarity.isReady}
        onClick={onApproveAudio}
        className={`flex h-11 w-full items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors ${
          clarity.isReady
            ? "border border-[var(--success)]/60 bg-[var(--success)]/15 text-[var(--text-primary)] hover:bg-[var(--success)]/25 cursor-pointer"
            : "cursor-not-allowed border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] text-[var(--text-muted)] opacity-70"
        }`}
      >
        {clarity.isReady ? (
          <>
            <CheckCircle2 className="h-4 w-4 text-[var(--success)]" />
            <span>
              {audioApproved ? "Gå til teksting og redigering" : "Lyden er klar – start redigering"}
            </span>
            <ArrowRight className="h-4 w-4" />
          </>
        ) : (
          <span>Gjør lyden klarere for å låse opp redigering</span>
        )}
      </button>

      {/* Collapsible Advanced Audio Controls */}
      <div className="border-t border-[var(--border-hairline)] pt-3">
        <button
          type="button"
          onClick={() => setShowAdvanced((prev) => !prev)}
          aria-expanded={showAdvanced}
          className="flex w-full items-center justify-between py-1 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <span>Avanserte lydinnstillinger</span>
          {showAdvanced ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>

        {showAdvanced && (
          <div className="mt-3 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-primary)]">
                <input
                  type="checkbox"
                  checked={settings.enabled}
                  onChange={(e) => onChange({ ...settings, enabled: e.target.checked })}
                  className="h-4 w-4 rounded accent-[var(--accent)]"
                />
                <span>Forbedret lyd aktiv</span>
              </label>

              <button
                type="button"
                onClick={() => applyPreset("podcast")}
                className="flex items-center gap-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Nullstill</span>
              </button>
            </div>

            {/* Custom saved presets */}
            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--text-muted)]">Egne lagrede profiler</span>
                <button
                  type="button"
                  onClick={() => setShowSaveInput((prev) => !prev)}
                  className="flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
                >
                  <BookmarkPlus className="h-3.5 w-3.5" />
                  <span>Lagre egen</span>
                </button>
              </div>

              {showSaveInput && (
                <form onSubmit={handleSave} className="mb-2 flex gap-2">
                  <input
                    type="text"
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                    placeholder="Navn på lydprofil..."
                    maxLength={32}
                    className="h-8 flex-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="h-8 rounded-md bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] cursor-pointer"
                  >
                    Lagre
                  </button>
                </form>
              )}

              {customPresets.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  {customPresets.map((cp) => (
                    <div
                      key={cp.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)]/40 px-3 py-1.5"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onChange({
                            ...cp.settings,
                            trimStart: settings.trimStart,
                            trimEnd: settings.trimEnd,
                          })
                        }
                        className="flex-1 truncate text-left text-xs font-medium text-[var(--text-primary)] hover:text-[var(--accent)] cursor-pointer"
                      >
                        {cp.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteCustomPreset(cp.id)}
                        aria-label={`Slett ${cp.name}`}
                        className="text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Loudness target */}
            <div>
              <p className="mb-1.5 text-xs font-medium text-[var(--text-primary)]">
                Loudness-normalisering
              </p>
              <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-[var(--bg-surface-elevated)] p-1">
                {LOUDNESS_TARGETS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => patch({ loudnessTarget: t.id })}
                    className={`rounded-md px-2 py-1 text-center text-xs font-medium transition-colors cursor-pointer ${
                      settings.loudnessTarget === t.id
                        ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                        : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)]">
              <SliderRow
                label="Fjern rumling og vind"
                helper="Demper dyp bassstøy, trafikk og pustelyder."
                valueLabel={`${settings.highPassHz} Hz`}
                min={20}
                max={260}
                step={5}
                value={settings.highPassHz}
                onChange={(v) => patch({ highPassHz: v })}
              />
              <SliderRow
                label="Demp grumsete mellomtone"
                helper="Gjør innestengte opptak renere rundt 280 Hz."
                valueLabel={`${settings.mudCutDb.toFixed(1)} dB`}
                min={-10}
                max={2}
                step={0.5}
                value={settings.mudCutDb}
                onChange={(v) => patch({ mudCutDb: v })}
              />
              <SliderRow
                label="Forsterk taleklarhet"
                helper="Løfter konsonanter rundt 3 kHz."
                valueLabel={`${settings.voiceBoostDb >= 0 ? "+" : ""}${settings.voiceBoostDb.toFixed(1)} dB`}
                min={-2}
                max={10}
                step={0.5}
                value={settings.voiceBoostDb}
                onChange={(v) => patch({ voiceBoostDb: v })}
              />
              <SliderRow
                label="De-esser (skarpe S-lyder)"
                helper="Demper hard S-lyd rundt 6.5 kHz."
                valueLabel={`${(settings.deEsserDb ?? -3).toFixed(1)} dB`}
                min={-12}
                max={0}
                step={0.5}
                value={settings.deEsserDb ?? -3}
                onChange={(v) => patch({ deEsserDb: v })}
              />
              <SliderRow
                label="Reduser sus"
                helper="Lavpassfilter i toppen."
                valueLabel={`${(settings.lowPassHz / 1000).toFixed(1)} kHz`}
                min={4500}
                max={16000}
                step={250}
                value={settings.lowPassHz}
                onChange={(v) => patch({ lowPassHz: v })}
              />
              <SliderRow
                label="Støyport i pauser"
                helper="Brukes ved WAV-eksport og forbedret transkribering."
                valueLabel={settings.noiseGateDb <= -68 ? "Av" : `${settings.noiseGateDb} dB`}
                min={-70}
                max={-24}
                step={2}
                value={settings.noiseGateDb}
                onChange={(v) => patch({ noiseGateDb: v })}
              />
              <SliderRow
                label="Jevn ut stemmenivå"
                helper="Komprimerer høye og svake partier."
                valueLabel={`${settings.compression} %`}
                min={0}
                max={100}
                step={5}
                value={settings.compression}
                onChange={(v) => patch({ compression: v })}
              />
              <SliderRow
                label="Utgangsvolum"
                helper="Hev eller senk det samlede nivået."
                valueLabel={`${settings.outputGainDb >= 0 ? "+" : ""}${settings.outputGainDb.toFixed(1)} dB`}
                min={-6}
                max={10}
                step={0.5}
                value={settings.outputGainDb}
                onChange={(v) => patch({ outputGainDb: v })}
              />
            </div>

            {/* Trim & fades */}
            <div className="border-t border-[var(--border-hairline)] pt-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[var(--text-primary)]">Trimming og toning</p>
                {(settings.trimStart > 0 ||
                  settings.trimEnd > 0 ||
                  settings.fadeInSec > 0 ||
                  settings.fadeOutSec > 0) && (
                  <button
                    type="button"
                    onClick={() =>
                      patch({ trimStart: 0, trimEnd: 0, fadeInSec: 0, fadeOutSec: 0 })
                    }
                    className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    Tilbakestill
                  </button>
                )}
              </div>

              <div className="mt-2.5 grid grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--text-muted)]">Start</span>
                    <button
                      type="button"
                      onClick={() =>
                        patch({
                          trimStart: Math.min(effectiveTrimEnd - 0.3, Math.round(currentTime * 10) / 10),
                        })
                      }
                      className="text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      Sett her
                    </button>
                  </div>
                  <input
                    type="number"
                    min={0}
                    max={Math.max(0, effectiveTrimEnd - 0.3)}
                    step={0.1}
                    value={Number((settings.trimStart || 0).toFixed(1))}
                    onChange={(e) => {
                      const v = Math.max(
                        0,
                        Math.min(effectiveTrimEnd - 0.3, Number(e.target.value) || 0),
                      );
                      patch({ trimStart: v });
                    }}
                    className="mt-1 h-8 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 font-mono-tabular text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--text-muted)]">Slutt</span>
                    <button
                      type="button"
                      onClick={() =>
                        patch({
                          trimEnd: Math.max(
                            settings.trimStart + 0.3,
                            Math.round(currentTime * 10) / 10,
                          ),
                        })
                      }
                      className="text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      Sett her
                    </button>
                  </div>
                  <input
                    type="number"
                    min={settings.trimStart + 0.3}
                    max={maxTrim}
                    step={0.1}
                    value={Number(effectiveTrimEnd.toFixed(1))}
                    onChange={(e) => {
                      const raw = Number(e.target.value);
                      const v = Number.isFinite(raw)
                        ? Math.max(settings.trimStart + 0.3, Math.min(maxTrim, raw))
                        : maxTrim;
                      patch({ trimEnd: v >= maxTrim - 0.05 ? 0 : v });
                    }}
                    className="mt-1 h-8 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 font-mono-tabular text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>

              <p className="mt-1 font-mono-tabular text-[11px] text-[var(--text-muted)]">
                Valgt lengde: {formatClockShort(Math.max(0, effectiveTrimEnd - (settings.trimStart || 0)))}
              </p>

              <div className="mt-2.5 grid grid-cols-2 gap-3">
                <div>
                  <div className="flex justify-between text-xs">
                    <span className="text-[var(--text-muted)]">Inn-toning</span>
                    <span className="font-mono-tabular text-[var(--text-muted)]">
                      {(settings.fadeInSec || 0).toFixed(1)} s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={4}
                    step={0.2}
                    value={settings.fadeInSec || 0}
                    onChange={(e) => patch({ fadeInSec: Number(e.target.value) })}
                    className="studio-slider mt-2"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs">
                    <span className="text-[var(--text-muted)]">Ut-toning</span>
                    <span className="font-mono-tabular text-[var(--text-muted)]">
                      {(settings.fadeOutSec || 0).toFixed(1)} s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={4}
                    step={0.2}
                    value={settings.fadeOutSec || 0}
                    onChange={(e) => patch({ fadeOutSec: Number(e.target.value) })}
                    className="studio-slider mt-2"
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
