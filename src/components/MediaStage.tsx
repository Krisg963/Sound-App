import { useEffect, useMemo, useRef, useState } from "react";
import {
  Captions,
  CaptionsOff,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { AudioSettings, MediaInfo, SubtitleSegment, SubtitleStyle } from "../types";
import { applyAudioSettings, createAudioChain, type AudioGraphNodes } from "../lib/audioEngine";
import { formatBytes, formatClockShort } from "../lib/presets";
import { drawSubtitleOnCanvas, type SubtitleRenderBox } from "../lib/subtitles";

interface MediaStageProps {
  media: MediaInfo;
  audioSettings: AudioSettings;
  onToggleEnhanced: (enabled: boolean) => void;
  isolatedAudioUrl?: string | null;
  useIsolatedAudio?: boolean;
  isolatedLabel?: string | null;
  onToggleUseIsolated?: (enabled: boolean) => void;
  segments: SubtitleSegment[];
  subtitleStyle: SubtitleStyle;
  onChangeSubtitleY: (yPercent: number) => void;
  showSubtitles: boolean;
  onToggleSubtitles: () => void;
  waveformPeaks: number[];
  currentTime: number;
  onTimeUpdate: (time: number) => void;
  seekRequest: { time: number; seq: number } | null;
  playToggleSeq: number;
  pauseSeq: number;
  skipRequest: { delta: number; seq: number } | null;
}

export function MediaStage({
  media,
  audioSettings,
  onToggleEnhanced,
  isolatedAudioUrl = null,
  useIsolatedAudio = false,
  isolatedLabel = null,
  onToggleUseIsolated,
  segments,
  subtitleStyle,
  onChangeSubtitleY,
  showSubtitles,
  onToggleSubtitles,
  waveformPeaks,
  currentTime,
  onTimeUpdate,
  seekRequest,
  playToggleSeq,
  pauseSeq,
  skipRequest,
}: MediaStageProps) {
  const mediaRef = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);
  const isolatedAudioRef = useRef<HTMLAudioElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const meterCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const graphRef = useRef<AudioGraphNodes | null>(null);
  const connectedElsRef = useRef<WeakSet<HTMLMediaElement>>(new WeakSet());
  const audioSettingsRef = useRef<AudioSettings>(audioSettings);
  const useIsolatedRef = useRef<boolean>(false);
  const subtitleBoxRef = useRef<SubtitleRenderBox | null>(null);
  const draggingRef = useRef<{ active: boolean; pointerYOffset: number }>({
    active: false,
    pointerYOffset: 0,
  });

  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState(media.duration || 0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [isDraggingSubtitle, setIsDraggingSubtitle] = useState(false);
  const [isHoveringSubtitle, setIsHoveringSubtitle] = useState(false);

  const isUsingIsolated = Boolean(isolatedAudioUrl && useIsolatedAudio);
  audioSettingsRef.current = audioSettings;
  useIsolatedRef.current = isUsingIsolated;

  useEffect(() => {
    if (audioCtxRef.current && graphRef.current) {
      applyAudioSettings(audioCtxRef.current, graphRef.current, audioSettings);
    }
  }, [audioSettings]);

  // Keep mute/playback state synced whenever user switches between original and isolated audio
  useEffect(() => {
    const primary = mediaRef.current;
    const iso = isolatedAudioRef.current;
    if (primary) {
      primary.muted = isUsingIsolated || isMuted;
      primary.volume = isMuted ? 0 : volume;
    }
    if (iso) {
      iso.muted = !isUsingIsolated || isMuted;
      iso.volume = isMuted ? 0 : volume;
      if (isUsingIsolated && primary && !primary.paused) {
        if (Number.isFinite(iso.duration) && primary.currentTime < iso.duration - 0.1) {
          iso.currentTime = primary.currentTime;
        }
        iso.play().catch(() => {});
      } else {
        iso.pause();
      }
    }
  }, [isUsingIsolated, isMuted, volume, isolatedAudioUrl]);

  useEffect(() => {
    setIsPlaying(false);
    setDuration(media.duration || 0);
    setMediaError(null);
  }, [media.url, media.duration]);

  useEffect(() => {
    return () => {
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
        graphRef.current = null;
        connectedElsRef.current = new WeakSet();
      }
    };
  }, []);

  const connectElementToGraph = (el: HTMLMediaElement | null) => {
    if (!el || !audioCtxRef.current || !graphRef.current) return;
    if (connectedElsRef.current.has(el)) return;
    try {
      const source = audioCtxRef.current.createMediaElementSource(el);
      source.connect(graphRef.current.input);
      connectedElsRef.current.add(el);
    } catch {
      // Element may already be connected
    }
  };

  const ensureAudioGraph = () => {
    const el = mediaRef.current;
    if (!el) return;

    if (!audioCtxRef.current) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const graph = createAudioChain(ctx, audioSettingsRef.current);
      graph.output.connect(ctx.destination);
      audioCtxRef.current = ctx;
      graphRef.current = graph;
    }

    if (audioCtxRef.current.state === "suspended") {
      audioCtxRef.current.resume().catch(() => {});
    }

    connectElementToGraph(el);
    if (isolatedAudioRef.current) {
      connectElementToGraph(isolatedAudioRef.current);
    }
  };

  const syncIsolatedTime = (targetTime: number) => {
    const iso = isolatedAudioRef.current;
    if (!iso || !isolatedAudioUrl) return;
    if (Number.isFinite(iso.duration) && iso.duration > 0) {
      iso.currentTime = Math.max(0, Math.min(iso.duration - 0.02, targetTime));
    } else {
      iso.currentTime = Math.max(0, targetTime);
    }
  };

  const togglePlay = () => {
    const el = mediaRef.current;
    if (!el) return;
    ensureAudioGraph();
    if (el.paused) {
      // Jump inside trim region if currently outside
      const trimEnd =
        audioSettingsRef.current.trimEnd > 0
          ? audioSettingsRef.current.trimEnd
          : duration || media.duration;
      if (el.currentTime >= trimEnd - 0.1 || el.currentTime < audioSettingsRef.current.trimStart) {
        const startPos = audioSettingsRef.current.trimStart || 0;
        el.currentTime = startPos;
        syncIsolatedTime(startPos);
      } else {
        syncIsolatedTime(el.currentTime);
      }
      el.play().catch(() => {
        setMediaError("Nettleseren blokkerte avspilling. Klikk spill av på nytt.");
      });
      if (useIsolatedRef.current && isolatedAudioRef.current) {
        isolatedAudioRef.current.play().catch(() => {});
      }
    } else {
      el.pause();
      isolatedAudioRef.current?.pause();
    }
  };

  const seekBy = (delta: number) => {
    const el = mediaRef.current;
    if (!el) return;
    const total = duration || el.duration || 0;
    const next = Math.max(0, Math.min(total, el.currentTime + delta));
    el.currentTime = next;
    syncIsolatedTime(next);
    onTimeUpdate(next);
  };

  // External seek requests (e.g. clicking a transcript timestamp)
  useEffect(() => {
    if (!seekRequest || !mediaRef.current) return;
    const clamped = Math.max(0, Math.min(duration || media.duration || 999999, seekRequest.time));
    mediaRef.current.currentTime = clamped;
    syncIsolatedTime(clamped);
    onTimeUpdate(clamped);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seekRequest, duration, media.duration, onTimeUpdate]);

  // Keyboard shortcut bridges from App
  useEffect(() => {
    if (playToggleSeq > 0) togglePlay();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playToggleSeq]);

  useEffect(() => {
    if (pauseSeq > 0 && mediaRef.current) mediaRef.current.pause();
  }, [pauseSeq]);

  useEffect(() => {
    if (skipRequest) seekBy(skipRequest.delta);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skipRequest]);

  const activeSegment = useMemo(() => {
    return segments.find((s) => currentTime >= s.start && currentTime <= s.end) ?? null;
  }, [segments, currentTime]);

  // Render pixel-accurate subtitle overlay (including speaker labels & karaoke highlight)
  useEffect(() => {
    const canvas = overlayCanvasRef.current;
    if (!canvas || !media.isVideo) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = media.width > 0 ? media.width : 1280;
    const h = media.height > 0 ? media.height : 720;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    ctx.clearRect(0, 0, w, h);
    if (showSubtitles && activeSegment?.text) {
      const box = drawSubtitleOnCanvas(ctx, activeSegment.text, w, h, subtitleStyle, {
        speaker: activeSegment.speaker,
        secondaryText: activeSegment.secondaryText,
        keywords: activeSegment.keywords,
        currentTime,
        segmentStart: activeSegment.start,
        segmentEnd: activeSegment.end,
      });
      subtitleBoxRef.current = box;

      // Subtle dashed drag guide while repositioning
      if (isDraggingSubtitle && box) {
        ctx.save();
        ctx.strokeStyle = "rgba(56, 189, 248, 0.9)";
        ctx.lineWidth = Math.max(2, Math.round(h / 360));
        ctx.setLineDash([8, 6]);
        ctx.strokeRect(box.x - 6, box.y - 6, box.width + 12, box.height + 12);
        ctx.restore();
      }
    } else {
      subtitleBoxRef.current = null;
    }
  }, [
    media.isVideo,
    media.width,
    media.height,
    showSubtitles,
    activeSegment,
    subtitleStyle,
    currentTime,
    isDraggingSubtitle,
  ]);

  // Helper to convert pointer coordinates to canvas internal pixel coordinates
  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = overlayCanvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;

    // Account for object-contain letterboxing inside canvas element
    const canvasRatio = canvas.width / canvas.height;
    const rectRatio = rect.width / rect.height;
    let drawW = rect.width;
    let drawH = rect.height;
    let offsetX = 0;
    let offsetY = 0;

    if (rectRatio > canvasRatio) {
      drawW = rect.height * canvasRatio;
      offsetX = (rect.width - drawW) / 2;
    } else {
      drawH = rect.width / canvasRatio;
      offsetY = (rect.height - drawH) / 2;
    }

    const x = ((e.clientX - rect.left - offsetX) / drawW) * canvas.width;
    const y = ((e.clientY - rect.top - offsetY) / drawH) * canvas.height;
    return { x, y, width: canvas.width, height: canvas.height };
  };

  const isInsideSubtitleBox = (x: number, y: number) => {
    const box = subtitleBoxRef.current;
    if (!box) return false;
    const pad = 18;
    return x >= box.x - pad && x <= box.x + box.width + pad && y >= box.y - pad && y <= box.y + box.height + pad;
  };

  const handleOverlayPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getCanvasPoint(e);
    if (!pt) return;
    if (showSubtitles && activeSegment && isInsideSubtitleBox(pt.x, pt.y) && subtitleBoxRef.current) {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      draggingRef.current = {
        active: true,
        pointerYOffset: subtitleBoxRef.current.centerY - pt.y,
      };
      setIsDraggingSubtitle(true);
    } else {
      togglePlay();
    }
  };

  const handleOverlayPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getCanvasPoint(e);
    if (!pt) return;

    if (draggingRef.current.active) {
      const nextCenterY = pt.y + draggingRef.current.pointerYOffset;
      const pct = Math.max(6, Math.min(94, Math.round((nextCenterY / pt.height) * 1000) / 10));
      onChangeSubtitleY(pct);
    } else {
      setIsHoveringSubtitle(showSubtitles && Boolean(activeSegment) && isInsideSubtitleBox(pt.x, pt.y));
    }
  };

  const handleOverlayPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (draggingRef.current.active) {
      draggingRef.current.active = false;
      setIsDraggingSubtitle(false);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
  };

  // Real-time audio spectrum meter
  useEffect(() => {
    const canvas = meterCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const barCount = 32;
      const gap = 3;
      const barWidth = (w - gap * (barCount - 1)) / barCount;

      const isDark = document.documentElement.classList.contains("dark");
      const activeColor = audioSettingsRef.current.enabled
        ? isDark
          ? "#38bdf8"
          : "#0284c7"
        : isDark
          ? "#64748b"
          : "#94a3b8";
      const idleColor = isDark ? "#242b36" : "#dfe4ec";

      const analyser = graphRef.current?.analyser;
      if (analyser && isPlaying) {
        const data = new Uint8Array(analyser.frequencyBinCount);
        analyser.getByteFrequencyData(data);
        for (let i = 0; i < barCount; i += 1) {
          const bin = Math.floor((i / barCount) * (data.length * 0.72));
          const val = data[bin] / 255;
          const barH = Math.max(3, val * (h - 2));
          const x = i * (barWidth + gap);
          const y = h - barH;
          ctx.fillStyle = val > 0.04 ? activeColor : idleColor;
          ctx.fillRect(x, y, barWidth, barH);
        }
      } else {
        for (let i = 0; i < barCount; i += 1) {
          const x = i * (barWidth + gap);
          ctx.fillStyle = idleColor;
          ctx.fillRect(x, h - 3, barWidth, 3);
        }
      }

      if (isPlaying) {
        rafId = requestAnimationFrame(draw);
      }
    };

    draw();
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, audioSettings.enabled]);

  const handleWaveformClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const total = duration || media.duration || 0;
    if (total <= 0 || !mediaRef.current) return;
    const targetTime = pct * total;
    mediaRef.current.currentTime = targetTime;
    syncIsolatedTime(targetTime);
    onTimeUpdate(targetTime);
  };

  const handleVolumeChange = (nextVol: number) => {
    setVolume(nextVol);
    setIsMuted(nextVol === 0);
    if (mediaRef.current) {
      mediaRef.current.volume = nextVol;
      mediaRef.current.muted = isUsingIsolated || nextVol === 0;
    }
    if (isolatedAudioRef.current) {
      isolatedAudioRef.current.volume = nextVol;
      isolatedAudioRef.current.muted = !isUsingIsolated || nextVol === 0;
    }
  };

  const toggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (mediaRef.current) {
      mediaRef.current.muted = isUsingIsolated || nextMuted;
    }
    if (isolatedAudioRef.current) {
      isolatedAudioRef.current.muted = !isUsingIsolated || nextMuted;
    }
  };

  const totalDur = duration || media.duration || 0;
  const progressPct = totalDur > 0 ? Math.min(100, (currentTime / totalDur) * 100) : 0;
  const trimStartPct = totalDur > 0 ? Math.max(0, (audioSettings.trimStart / totalDur) * 100) : 0;
  const trimEndPct =
    totalDur > 0 && audioSettings.trimEnd > audioSettings.trimStart
      ? Math.min(100, (audioSettings.trimEnd / totalDur) * 100)
      : 100;

  return (
    <section className="flex flex-col gap-4">
      {/* File summary row (clean unboxed metadata) */}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="truncate text-base font-semibold text-[var(--text-primary)] max-w-full sm:max-w-[65%]">
          {media.name}
        </h1>
        <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] tabular-nums">
          {media.isVideo && media.width > 0 && media.height > 0 && (
            <>
              <span>
                {media.width}×{media.height}
              </span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <span>{formatClockShort(totalDur)}</span>
          <span aria-hidden="true">·</span>
          <span>{formatBytes(media.sizeBytes)}</span>
        </div>
      </div>

      {/* Hidden synced audio element for local spectral isolation or AI speech reconstruction */}
      {isolatedAudioUrl && (
        <audio
          ref={isolatedAudioRef}
          src={isolatedAudioUrl}
          preload="auto"
          className="hidden"
        />
      )}

      {/* Main video or audio viewport */}
      <div className="relative overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-black">
        {media.isVideo ? (
          <div className="relative flex aspect-video w-full items-center justify-center bg-black">
            <video
              ref={(el) => {
                mediaRef.current = el;
              }}
              src={media.url}
              playsInline
              preload="metadata"
              onLoadedMetadata={(e) => {
                const target = e.currentTarget;
                if (Number.isFinite(target.duration)) setDuration(target.duration);
              }}
              onTimeUpdate={(e) => {
                const t = e.currentTarget.currentTime;
                const trimEnd =
                  audioSettingsRef.current.trimEnd > audioSettingsRef.current.trimStart
                    ? audioSettingsRef.current.trimEnd
                    : 0;
                if (trimEnd > 0 && t >= trimEnd && !e.currentTarget.paused) {
                  e.currentTarget.pause();
                  isolatedAudioRef.current?.pause();
                }
                const iso = isolatedAudioRef.current;
                if (
                  useIsolatedRef.current &&
                  iso &&
                  !e.currentTarget.paused &&
                  Number.isFinite(iso.duration) &&
                  t < iso.duration - 0.15 &&
                  Math.abs(iso.currentTime - t) > 0.18
                ) {
                  iso.currentTime = t;
                }
                onTimeUpdate(t);
              }}
              onPlay={() => {
                ensureAudioGraph();
                if (useIsolatedRef.current && isolatedAudioRef.current) {
                  syncIsolatedTime(mediaRef.current?.currentTime || 0);
                  isolatedAudioRef.current.play().catch(() => {});
                }
                setIsPlaying(true);
              }}
              onPause={() => {
                isolatedAudioRef.current?.pause();
                setIsPlaying(false);
              }}
              onEnded={() => {
                isolatedAudioRef.current?.pause();
                setIsPlaying(false);
              }}
              onError={() => setMediaError("Kunne ikke spille av videofilen i denne nettleseren.")}
              className="h-full w-full object-contain"
            />
            <canvas
              ref={overlayCanvasRef}
              onPointerDown={handleOverlayPointerDown}
              onPointerMove={handleOverlayPointerMove}
              onPointerUp={handleOverlayPointerUp}
              onPointerLeave={() => {
                if (!draggingRef.current.active) setIsHoveringSubtitle(false);
              }}
              aria-label="Videovisning med flyttbare undertekster"
              className={`absolute inset-0 h-full w-full object-contain touch-none ${
                isDraggingSubtitle
                  ? "cursor-grabbing"
                  : isHoveringSubtitle
                    ? "cursor-ns-resize"
                    : "cursor-pointer"
              }`}
            />
          </div>
        ) : (
          <div className="relative flex min-h-[240px] flex-col items-center justify-center gap-5 bg-[var(--bg-surface)] px-6 py-10 text-center">
            <audio
              ref={(el) => {
                mediaRef.current = el;
              }}
              src={media.url}
              preload="metadata"
              onLoadedMetadata={(e) => {
                const target = e.currentTarget;
                if (Number.isFinite(target.duration)) setDuration(target.duration);
              }}
              onTimeUpdate={(e) => {
                const t = e.currentTarget.currentTime;
                const trimEnd =
                  audioSettingsRef.current.trimEnd > audioSettingsRef.current.trimStart
                    ? audioSettingsRef.current.trimEnd
                    : 0;
                if (trimEnd > 0 && t >= trimEnd && !e.currentTarget.paused) {
                  e.currentTarget.pause();
                  isolatedAudioRef.current?.pause();
                }
                const iso = isolatedAudioRef.current;
                if (
                  useIsolatedRef.current &&
                  iso &&
                  !e.currentTarget.paused &&
                  Number.isFinite(iso.duration) &&
                  t < iso.duration - 0.15 &&
                  Math.abs(iso.currentTime - t) > 0.18
                ) {
                  iso.currentTime = t;
                }
                onTimeUpdate(t);
              }}
              onPlay={() => {
                ensureAudioGraph();
                if (useIsolatedRef.current && isolatedAudioRef.current) {
                  syncIsolatedTime(mediaRef.current?.currentTime || 0);
                  isolatedAudioRef.current.play().catch(() => {});
                }
                setIsPlaying(true);
              }}
              onPause={() => {
                isolatedAudioRef.current?.pause();
                setIsPlaying(false);
              }}
              onEnded={() => {
                isolatedAudioRef.current?.pause();
                setIsPlaying(false);
              }}
              onError={() => setMediaError("Kunne ikke spille av lydfilen i denne nettleseren.")}
            />
            <p className="text-xs font-medium text-[var(--text-muted)]">
              {isUsingIsolated && isolatedLabel
                ? `Spiller: ${isolatedLabel}`
                : "Lydspor klar for forbedring og transkribering"}
            </p>
            <div className="min-h-[3.5rem] max-w-xl px-4">
              {showSubtitles && activeSegment?.text ? (
                <div className="flex flex-col gap-1">
                  <p className="text-lg font-semibold leading-snug text-[var(--text-primary)]">
                    {subtitleStyle.showSpeakers && activeSegment.speaker && (
                      <span className="mr-1.5 text-[var(--accent)]">{activeSegment.speaker}:</span>
                    )}
                    {activeSegment.text.split(/\s+/).map((word, idx, arr) => {
                      const norm = word.toLowerCase().replace(/^[^a-zæøå0-9]+|[^a-zæøå0-9]+$/gi, "");
                      const isKw =
                        subtitleStyle.highlightKeywords &&
                        Boolean(
                          activeSegment.keywords?.some(
                            (k) =>
                              k.toLowerCase().replace(/^[^a-zæøå0-9]+|[^a-zæøå0-9]+$/gi, "") === norm,
                          ),
                        );
                      return (
                        <span key={`${word}-${idx}`}>
                          <span style={isKw ? { color: subtitleStyle.keywordColor } : undefined}>
                            {word}
                          </span>
                          {idx < arr.length - 1 ? " " : ""}
                        </span>
                      );
                    })}
                  </p>
                  {subtitleStyle.bilingualEnabled && activeSegment.secondaryText && (
                    <p
                      className="text-sm font-medium leading-snug opacity-90"
                      style={{ color: subtitleStyle.secondaryTextColor }}
                    >
                      {activeSegment.secondaryText}
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-sm text-[var(--text-muted)]">
                  {segments.length > 0
                    ? "Ingen aktiv undertekst akkurat nå"
                    : "Start transkribering for å se teksten her under avspilling"}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {mediaError && (
        <div
          role="alert"
          className="rounded-lg border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-4 py-2.5 text-sm text-[var(--text-primary)]"
        >
          {mediaError}
        </div>
      )}

      {/* Waveform timeline + playback transport */}
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
        {/* Interactive waveform scrubber with trim shading */}
        <div
          onClick={handleWaveformClick}
          role="slider"
          aria-label="Tidslinje"
          aria-valuemin={0}
          aria-valuemax={Math.round(totalDur)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") seekBy(5);
            if (e.key === "ArrowLeft") seekBy(-5);
          }}
          className="relative flex h-16 cursor-pointer items-center gap-[2px] overflow-hidden rounded-lg bg-[var(--bg-surface-elevated)] px-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        >
          {/* Trimmed-out regions */}
          {trimStartPct > 0.2 && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-0 top-0 z-10 bg-black/45 dark:bg-black/60"
              style={{ width: `${trimStartPct}%` }}
            />
          )}
          {trimEndPct < 99.8 && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 right-0 top-0 z-10 bg-black/45 dark:bg-black/60"
              style={{ width: `${100 - trimEndPct}%` }}
            />
          )}

          {/* Subtitle segment range indicators */}
          {totalDur > 0 &&
            segments.map((seg) => {
              const left = Math.max(0, (seg.start / totalDur) * 100);
              const width = Math.max(0.5, ((seg.end - seg.start) / totalDur) * 100);
              return (
                <span
                  key={seg.id}
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-0 h-1 bg-[var(--accent)]/60"
                  style={{ left: `${left}%`, width: `${width}%` }}
                />
              );
            })}

          {waveformPeaks.map((peak, index) => {
            const barPct = (index / Math.max(1, waveformPeaks.length)) * 100;
            const passed = barPct <= progressPct;
            return (
              <span
                key={index}
                className={`flex-1 rounded-full transition-colors duration-75 ${
                  passed ? "bg-[var(--accent)]" : "bg-[var(--text-muted)]/30"
                }`}
                style={{ height: `${Math.round(peak * 78)}%` }}
              />
            );
          })}

          {/* Playhead */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 top-0 z-20 w-[2px] bg-[var(--text-primary)]"
            style={{ left: `${progressPct}%` }}
          />
        </div>

        {/* Transport & A/B controls */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? "Pause" : "Spill av"}
              title="Spill av / Pause (Mellomrom)"
              className="flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--accent)] text-[var(--accent-contrast)] transition-colors hover:bg-[var(--accent-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 translate-x-[1px]" />}
            </button>

            <button
              type="button"
              onClick={() => seekBy(-5)}
              aria-label="Spol 5 sekunder tilbake"
              title="−5 sek (J / Venstrepil)"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => seekBy(5)}
              aria-label="Spol 5 sekunder frem"
              title="+5 sek (L / Høyrepil)"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <RotateCw className="h-4 w-4" />
            </button>

            <span className="ml-1 font-mono-tabular text-xs text-[var(--text-primary)] whitespace-nowrap">
              {formatClockShort(currentTime)}
              <span className="text-[var(--text-muted)]"> / {formatClockShort(totalDur)}</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Instant A/B(/C) Audio Switch */}
            <div
              role="group"
              aria-label="Lydsammenligning"
              className="flex items-center rounded-lg bg-[var(--bg-surface-elevated)] p-0.5"
            >
              <button
                type="button"
                onClick={() => {
                  onToggleEnhanced(false);
                  onToggleUseIsolated?.(false);
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  !audioSettings.enabled && !isUsingIsolated
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                Original
              </button>
              <button
                type="button"
                onClick={() => {
                  onToggleEnhanced(true);
                  if (isolatedAudioUrl && !isUsingIsolated) {
                    onToggleUseIsolated?.(false);
                  }
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  audioSettings.enabled && !isUsingIsolated
                    ? "bg-[var(--accent)] text-[var(--accent-contrast)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                Forbedret
              </button>
              {isolatedAudioUrl && (
                <button
                  type="button"
                  onClick={() => {
                    onToggleEnhanced(true);
                    onToggleUseIsolated?.(true);
                  }}
                  title={isolatedLabel || "Isolert stemmespor"}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isUsingIsolated
                      ? "bg-[var(--accent)] text-[var(--accent-contrast)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  Isolert
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onToggleSubtitles}
              aria-label={showSubtitles ? "Skjul undertekster" : "Vis undertekster"}
              title={showSubtitles ? "Skjul undertekster" : "Vis undertekster"}
              className={`flex h-9 w-9 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                showSubtitles
                  ? "border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              {showSubtitles ? <Captions className="h-4 w-4" /> : <CaptionsOff className="h-4 w-4" />}
            </button>

            <div className="hidden sm:flex items-center gap-2 pl-1">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? "Slå på lyd" : "Demp lyd"}
                className="flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {isMuted || volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={isMuted ? 0 : volume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                aria-label="Avspillingsvolum"
                className="studio-slider w-20"
              />
            </div>
          </div>
        </div>

        {/* Live frequency response strip & quiet shortcut hint */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-3">
          <span className="text-xs text-[var(--text-muted)]">
            {media.isVideo && showSubtitles && activeSegment
              ? "Dra teksten på videoen for å flytte den · Mellomrom for spill/pause"
              : "Mellomrom: spill/pause · J/L: ±5 sek · Ctrl+Z: angre"}
          </span>
          <canvas
            ref={meterCanvasRef}
            width={240}
            height={22}
            aria-hidden="true"
            className="h-[22px] w-44 sm:w-56"
          />
        </div>
      </div>
    </section>
  );
}
