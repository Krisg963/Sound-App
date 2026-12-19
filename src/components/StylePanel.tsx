import type {
  KeywordAnimation,
  SubtitleBgStyle,
  SubtitlePosition,
  SubtitlePresetId,
  SubtitleStyle,
} from "../types";
import {
  HIGHLIGHT_COLOR_SWATCHES,
  SUBTITLE_COLOR_SWATCHES,
  SUBTITLE_PRESETS,
} from "../lib/presets";

interface StylePanelProps {
  style: SubtitleStyle;
  onChange: (next: SubtitleStyle) => void;
}

const PRESET_ORDER: SubtitlePresetId[] = ["classic", "social", "minimal"];

const POSITIONS: Array<{ id: SubtitlePosition; label: string }> = [
  { id: "bottom", label: "Nederst" },
  { id: "center", label: "Midten" },
  { id: "top", label: "Øverst" },
];

const BG_STYLES: Array<{ id: SubtitleBgStyle; label: string }> = [
  { id: "box", label: "Halvgj. boks" },
  { id: "solid", label: "Hel boks" },
  { id: "outline", label: "Kontur" },
  { id: "none", label: "Ingen" },
];

const WEIGHTS: Array<{ value: 500 | 600 | 700; label: string }> = [
  { value: 500, label: "Normal" },
  { value: 600, label: "Halvfet" },
  { value: 700, label: "Fet" },
];

const KEYWORD_ANIMATIONS: Array<{ id: KeywordAnimation; label: string }> = [
  { id: "none", label: "Ingen" },
  { id: "pop", label: "Pop" },
  { id: "pulse", label: "Puls" },
  { id: "glow", label: "Glød" },
];

export function StylePanel({ style, onChange }: StylePanelProps) {
  const applyPreset = (id: SubtitlePresetId) => {
    onChange({ ...SUBTITLE_PRESETS[id].style, customYPercent: null });
  };

  const patch = (partial: Partial<SubtitleStyle>) => {
    onChange({ ...style, ...partial });
  };

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="text-base font-semibold text-[var(--text-primary)]">Undertekststil</h2>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          Tilpass utseende, ord-utheving og talervisning. Dra teksten rett på videoen for å flytte den.
        </p>
      </div>

      {/* Style presets */}
      <div>
        <p className="mb-2 text-xs font-medium text-[var(--text-muted)]">Hurtigvalg</p>
        <div className="grid grid-cols-3 gap-2">
          {PRESET_ORDER.map((id) => {
            const preset = SUBTITLE_PRESETS[id];
            const active = style.preset === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => applyPreset(id)}
                className={`rounded-lg border px-2.5 py-2 text-center text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]"
                    : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-elevated)]"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)]">
        {/* Karaoke highlight & speakers */}
        <div className="flex flex-col gap-3 py-3.5">
          <label className="flex cursor-pointer items-center justify-between gap-2">
            <div>
              <span className="block text-sm font-medium text-[var(--text-primary)]">
                Ord-for-ord utheving
              </span>
              <span className="block text-xs text-[var(--text-muted)]">
                Fremhever ordet som blir sagt akkurat nå
              </span>
            </div>
            <input
              type="checkbox"
              checked={Boolean(style.highlightActiveWord)}
              onChange={(e) => patch({ highlightActiveWord: e.target.checked })}
              className="h-4 w-4 rounded accent-[var(--accent)]"
            />
          </label>

          {style.highlightActiveWord && (
            <div className="flex items-center gap-2 pt-0.5">
              <span className="text-xs text-[var(--text-muted)]">Uthevingsfarge</span>
              <div className="ml-auto flex items-center gap-1.5">
                {HIGHLIGHT_COLOR_SWATCHES.map((sw) => {
                  const selected =
                    (style.highlightColor || "#FACC15").toLowerCase() === sw.hex.toLowerCase();
                  return (
                    <button
                      key={sw.hex}
                      type="button"
                      onClick={() => patch({ highlightColor: sw.hex })}
                      title={sw.label}
                      aria-label={`Uthevingsfarge ${sw.label}`}
                      className={`h-6 w-6 rounded-md border cursor-pointer ${
                        selected
                          ? "border-[var(--text-primary)] ring-2 ring-[var(--accent-soft)]"
                          : "border-[var(--border-hairline)]"
                      }`}
                      style={{ backgroundColor: sw.hex }}
                    />
                  );
                })}
                <input
                  type="color"
                  value={style.highlightColor || "#FACC15"}
                  onChange={(e) => patch({ highlightColor: e.target.value })}
                  aria-label="Velg egen uthevingsfarge"
                  className="h-6 w-6 cursor-pointer border-0 bg-transparent p-0"
                />
              </div>
            </div>
          )}

          <label className="flex cursor-pointer items-center justify-between gap-2 pt-1">
            <div>
              <span className="block text-sm font-medium text-[var(--text-primary)]">
                Vis talernavn
              </span>
              <span className="block text-xs text-[var(--text-muted)]">
                Viser f.eks. «Taler 1:» foran teksten og i eksport
              </span>
            </div>
            <input
              type="checkbox"
              checked={Boolean(style.showSpeakers)}
              onChange={(e) => patch({ showSpeakers: e.target.checked })}
              className="h-4 w-4 rounded accent-[var(--accent)]"
            />
          </label>

          {/* Keyword highlight color & animation */}
          <div className="border-t border-[var(--border-hairline)] pt-3">
            <label className="flex cursor-pointer items-center justify-between gap-2">
              <div>
                <span className="block text-sm font-medium text-[var(--text-primary)]">
                  Fremhev nøkkelord
                </span>
                <span className="block text-xs text-[var(--text-muted)]">
                  Automatisk farge og animasjon på viktige ord
                </span>
              </div>
              <input
                type="checkbox"
                checked={Boolean(style.highlightKeywords)}
                onChange={(e) => patch({ highlightKeywords: e.target.checked })}
                className="h-4 w-4 rounded accent-[var(--accent)]"
              />
            </label>

            {style.highlightKeywords && (
              <div className="mt-3 flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-[var(--text-muted)]">Nøkkelordfarge</span>
                  <div className="ml-auto flex items-center gap-1.5">
                    {HIGHLIGHT_COLOR_SWATCHES.map((sw) => {
                      const selected =
                        (style.keywordColor || "#FB7185").toLowerCase() === sw.hex.toLowerCase();
                      return (
                        <button
                          key={sw.hex}
                          type="button"
                          onClick={() => patch({ keywordColor: sw.hex })}
                          title={sw.label}
                          aria-label={`Nøkkelordfarge ${sw.label}`}
                          className={`h-6 w-6 rounded-md border cursor-pointer ${
                            selected
                              ? "border-[var(--text-primary)] ring-2 ring-[var(--accent-soft)]"
                              : "border-[var(--border-hairline)]"
                          }`}
                          style={{ backgroundColor: sw.hex }}
                        />
                      );
                    })}
                    <input
                      type="color"
                      value={style.keywordColor || "#FB7185"}
                      onChange={(e) => patch({ keywordColor: e.target.value })}
                      aria-label="Velg egen nøkkelordfarge"
                      className="h-6 w-6 cursor-pointer border-0 bg-transparent p-0"
                    />
                  </div>
                </div>

                <div>
                  <span className="mb-1.5 block text-xs text-[var(--text-muted)]">Animasjon</span>
                  <div className="grid grid-cols-4 gap-1 rounded-lg bg-[var(--bg-surface-elevated)] p-1">
                    {KEYWORD_ANIMATIONS.map((anim) => (
                      <button
                        key={anim.id}
                        type="button"
                        onClick={() => patch({ keywordAnimation: anim.id })}
                        className={`rounded-md py-1 text-xs font-medium transition-colors cursor-pointer ${
                          (style.keywordAnimation || "pop") === anim.id
                            ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                            : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {anim.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Bilingual dual-language subtitle styling */}
          <div className="border-t border-[var(--border-hairline)] pt-3">
            <label className="flex cursor-pointer items-center justify-between gap-2">
              <div>
                <span className="block text-sm font-medium text-[var(--text-primary)]">
                  Tospråklige undertekster
                </span>
                <span className="block text-xs text-[var(--text-muted)]">
                  Viser originalspråk og oversettelse samtidig
                </span>
              </div>
              <input
                type="checkbox"
                checked={Boolean(style.bilingualEnabled)}
                onChange={(e) => patch({ bilingualEnabled: e.target.checked })}
                className="h-4 w-4 rounded accent-[var(--accent)]"
              />
            </label>

            {style.bilingualEnabled && (
              <div className="mt-3 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[var(--text-muted)]">Farge på 2. språk</span>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--text-primary)]">
                    <span className="font-mono-tabular">
                      {(style.secondaryTextColor || "#CBD5E1").toUpperCase()}
                    </span>
                    <input
                      type="color"
                      value={style.secondaryTextColor || "#CBD5E1"}
                      onChange={(e) => patch({ secondaryTextColor: e.target.value })}
                      aria-label="Velg farge på andrespråk"
                      className="h-5 w-5 cursor-pointer border-0 bg-transparent p-0"
                    />
                  </label>
                </div>

                <div>
                  <div className="flex justify-between text-xs">
                    <span className="text-[var(--text-muted)]">Størrelse på 2. språk</span>
                    <span className="font-mono-tabular text-[var(--text-muted)]">
                      {style.secondaryScalePct || 80} %
                    </span>
                  </div>
                  <input
                    type="range"
                    min={65}
                    max={95}
                    step={2}
                    value={style.secondaryScalePct || 80}
                    onChange={(e) => patch({ secondaryScalePct: Number(e.target.value) })}
                    className="studio-slider mt-2"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Position */}
        <div className="py-3.5">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-medium text-[var(--text-primary)]">Posisjon</p>
            {typeof style.customYPercent === "number" && (
              <span className="font-mono-tabular text-xs text-[var(--accent)]">
                Egendefinert ({Math.round(style.customYPercent)} %)
              </span>
            )}
          </div>
          <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-[var(--bg-surface-elevated)] p-1">
            {POSITIONS.map((pos) => (
              <button
                key={pos.id}
                type="button"
                onClick={() => patch({ position: pos.id, customYPercent: null })}
                className={`rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  typeof style.customYPercent !== "number" && style.position === pos.id
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                {pos.label}
              </button>
            ))}
          </div>

          {typeof style.customYPercent !== "number" && style.position !== "center" && (
            <div className="mt-3">
              <div className="flex justify-between text-xs">
                <span className="text-[var(--text-muted)]">Avstand fra kant</span>
                <span className="font-mono-tabular text-[var(--text-muted)]">
                  {style.verticalOffsetPct} %
                </span>
              </div>
              <input
                type="range"
                min={2}
                max={30}
                step={1}
                value={style.verticalOffsetPct}
                onChange={(e) => patch({ verticalOffsetPct: Number(e.target.value) })}
                className="studio-slider mt-2"
              />
            </div>
          )}
        </div>

        {/* Font size & weight */}
        <div className="py-3.5">
          <div className="flex items-baseline justify-between">
            <label className="text-sm font-medium text-[var(--text-primary)]">Skriftstørrelse</label>
            <span className="font-mono-tabular text-xs text-[var(--text-muted)]">
              {style.fontSizePx} px
            </span>
          </div>
          <input
            type="range"
            min={24}
            max={80}
            step={2}
            value={style.fontSizePx}
            onChange={(e) => patch({ fontSizePx: Number(e.target.value) })}
            className="studio-slider mt-2"
          />

          <p className="mb-2 mt-4 text-sm font-medium text-[var(--text-primary)]">Skriftvekt</p>
          <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-[var(--bg-surface-elevated)] p-1">
            {WEIGHTS.map((w) => (
              <button
                key={w.value}
                type="button"
                onClick={() => patch({ fontWeight: w.value })}
                className={`rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  style.fontWeight === w.value
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                {w.label}
              </button>
            ))}
          </div>
        </div>

        {/* Text color */}
        <div className="py-3.5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-[var(--text-primary)]">Tekstfarge</span>
            <span className="font-mono-tabular text-xs text-[var(--text-muted)]">
              {style.textColor.toUpperCase()}
            </span>
          </div>
          <div className="mt-2.5 flex items-center gap-2">
            {SUBTITLE_COLOR_SWATCHES.map((swatch) => {
              const selected = style.textColor.toLowerCase() === swatch.hex.toLowerCase();
              return (
                <button
                  key={swatch.hex}
                  type="button"
                  onClick={() => patch({ textColor: swatch.hex })}
                  title={swatch.label}
                  aria-label={`Tekstfarge ${swatch.label}`}
                  className={`h-8 w-8 rounded-lg border transition-transform cursor-pointer ${
                    selected
                      ? "scale-105 border-[var(--accent)] ring-2 ring-[var(--accent-soft)]"
                      : "border-[var(--border-hairline)]"
                  }`}
                  style={{ backgroundColor: swatch.hex }}
                />
              );
            })}
            <label className="ml-auto flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-surface-elevated)]">
              <span>Egen</span>
              <input
                type="color"
                value={style.textColor}
                onChange={(e) => patch({ textColor: e.target.value })}
                aria-label="Velg egendefinert tekstfarge"
                className="h-5 w-5 cursor-pointer border-0 bg-transparent p-0"
              />
            </label>
          </div>
        </div>

        {/* Background style */}
        <div className="py-3.5">
          <p className="mb-2 text-sm font-medium text-[var(--text-primary)]">Bakgrunn og kontrast</p>
          <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-[var(--bg-surface-elevated)] p-1">
            {BG_STYLES.map((bg) => (
              <button
                key={bg.id}
                type="button"
                onClick={() => patch({ bgStyle: bg.id })}
                className={`rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  style.bgStyle === bg.id
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                {bg.label}
              </button>
            ))}
          </div>

          {(style.bgStyle === "box" || style.bgStyle === "solid") && (
            <div className="mt-3 flex items-center justify-between gap-2">
              <span className="text-xs text-[var(--text-muted)]">Bakgrunnsfarge</span>
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--text-primary)]">
                <span className="font-mono-tabular">{style.bgColor.toUpperCase()}</span>
                <input
                  type="color"
                  value={style.bgColor}
                  onChange={(e) => patch({ bgColor: e.target.value })}
                  aria-label="Velg bakgrunnsfarge"
                  className="h-5 w-5 cursor-pointer border-0 bg-transparent p-0"
                />
              </label>
            </div>
          )}

          {(style.bgStyle === "box" || style.bgStyle === "outline") && (
            <div className="mt-3">
              <div className="flex justify-between text-xs">
                <span className="text-[var(--text-muted)]">
                  {style.bgStyle === "box" ? "Dekning på boks" : "Styrke på kontur"}
                </span>
                <span className="font-mono-tabular text-[var(--text-muted)]">
                  {style.bgOpacity} %
                </span>
              </div>
              <input
                type="range"
                min={20}
                max={100}
                step={2}
                value={style.bgOpacity}
                onChange={(e) => patch({ bgOpacity: Number(e.target.value) })}
                className="studio-slider mt-2"
              />
            </div>
          )}
        </div>

        {/* Max width */}
        <div className="py-3.5">
          <div className="flex items-baseline justify-between">
            <label className="text-sm font-medium text-[var(--text-primary)]">Maks tekstbredde</label>
            <span className="font-mono-tabular text-xs text-[var(--text-muted)]">
              {style.maxWidthPct} %
            </span>
          </div>
          <input
            type="range"
            min={50}
            max={94}
            step={2}
            value={style.maxWidthPct}
            onChange={(e) => patch({ maxWidthPct: Number(e.target.value) })}
            className="studio-slider mt-2"
          />
        </div>
      </div>
    </div>
  );
}
