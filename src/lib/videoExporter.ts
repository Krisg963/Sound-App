import type { AudioSettings, ExportAspect, SubtitleSegment, SubtitleStyle } from "../types";
import { createAudioChain } from "./audioEngine";
import { drawSubtitleOnCanvas } from "./subtitles";

export interface ExportVideoOptions {
  mediaUrl: string;
  /** Optional isolated/reconstructed WAV object URL replacing the original audio track */
  audioSourceUrl?: string | null;
  width: number;
  height: number;
  duration: number;
  aspect: ExportAspect;
  audioSettings: AudioSettings;
  segments: SubtitleSegment[];
  subtitleStyle: SubtitleStyle;
  burnSubtitles: boolean;
  signal: AbortSignal;
  onProgress: (pct: number, elapsedSec: number) => void;
}

export interface ExportVideoResult {
  blob: Blob;
  extension: "mp4" | "webm";
  mimeType: string;
  aspect: ExportAspect;
}

function pickSupportedVideoMimeType(): { mimeType: string; extension: "mp4" | "webm" } {
  const candidates: Array<{ mimeType: string; extension: "mp4" | "webm" }> = [
    { mimeType: "video/mp4;codecs=avc1.42E01E,mp4a.40.2", extension: "mp4" },
    { mimeType: "video/mp4", extension: "mp4" },
    { mimeType: "video/webm;codecs=vp9,opus", extension: "webm" },
    { mimeType: "video/webm;codecs=vp8,opus", extension: "webm" },
    { mimeType: "video/webm", extension: "webm" },
  ];

  for (const c of candidates) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: "video/webm", extension: "webm" };
}

export function getEstimatedExportExtension(): "mp4" | "webm" {
  return pickSupportedVideoMimeType().extension;
}

function resolveCanvasDimensions(srcW: number, srcH: number, aspect: ExportAspect): { width: number; height: number } {
  if (aspect === "16:9") {
    return { width: 1280, height: 720 };
  }
  if (aspect === "9:16") {
    return { width: 720, height: 1280 };
  }
  const safeW = Math.max(320, Math.min(1920, Math.round(srcW || 1280)));
  const safeH = Math.max(240, Math.min(1920, Math.round(srcH || 720)));
  return { width: safeW, height: safeH };
}

function findActiveSegment(segments: SubtitleSegment[], time: number): SubtitleSegment | null {
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    if (time >= seg.start && time <= seg.end) {
      return seg;
    }
  }
  return null;
}

function drawVideoCoverOrContain(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  aspect: ExportAspect,
): void {
  if (aspect === "original" || srcW <= 0 || srcH <= 0) {
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, dstW, dstH);
    ctx.drawImage(video, 0, 0, dstW, dstH);
    return;
  }

  // Draw blurred cover backdrop so different aspect ratios look intentional and clean
  const coverScale = Math.max(dstW / srcW, dstH / srcH);
  const bgW = srcW * coverScale;
  const bgH = srcH * coverScale;
  ctx.save();
  ctx.filter = "blur(24px) brightness(0.42)";
  ctx.drawImage(video, (dstW - bgW) / 2, (dstH - bgH) / 2, bgW, bgH);
  ctx.restore();

  // Fit foreground video frame cleanly centered
  const containScale = Math.min(dstW / srcW, dstH / srcH);
  const fgW = srcW * containScale;
  const fgH = srcH * containScale;
  ctx.drawImage(video, (dstW - fgW) / 2, (dstH - fgH) / 2, fgW, fgH);
}

/**
 * Exports a video with burned-in styled subtitles (including speaker labels & karaoke highlight),
 * enhanced Web Audio mastering, trim boundaries, fades, and optional aspect ratio conversion.
 */
export async function exportBurnedInVideo(options: ExportVideoOptions): Promise<ExportVideoResult> {
  const {
    mediaUrl,
    audioSourceUrl,
    width,
    height,
    duration,
    aspect,
    audioSettings,
    segments,
    subtitleStyle,
    burnSubtitles,
    signal,
    onProgress,
  } = options;

  if (typeof MediaRecorder === "undefined") {
    throw new Error("Nettleseren støtter ikke direkte videoeksport. Prøv Chrome, Edge eller nyere Safari.");
  }

  const dims = resolveCanvasDimensions(width, height, aspect);
  const targetWidth = dims.width;
  const targetHeight = dims.height;

  const useExternalAudio = Boolean(audioSourceUrl);
  const video = document.createElement("video");
  video.src = mediaUrl;
  video.muted = useExternalAudio;
  video.playsInline = true;
  video.crossOrigin = "anonymous";
  video.preload = "auto";

  await new Promise<void>((resolve, reject) => {
    const onReady = () => {
      cleanup();
      resolve();
    };
    const onErr = () => {
      cleanup();
      reject(new Error("Klarte ikke laste videoen for eksport."));
    };
    const cleanup = () => {
      video.removeEventListener("loadeddata", onReady);
      video.removeEventListener("error", onErr);
    };
    video.addEventListener("loadeddata", onReady);
    video.addEventListener("error", onErr);
  });

  let extAudio: HTMLAudioElement | null = null;
  if (useExternalAudio && audioSourceUrl) {
    extAudio = document.createElement("audio");
    extAudio.src = audioSourceUrl;
    extAudio.preload = "auto";
    extAudio.crossOrigin = "anonymous";
    await new Promise<void>((resolve, reject) => {
      if (!extAudio) {
        resolve();
        return;
      }
      const onReady = () => {
        cleanup();
        resolve();
      };
      const onErr = () => {
        cleanup();
        reject(new Error("Klarte ikke laste det isolerte lydsporet for eksport."));
      };
      const cleanup = () => {
        extAudio?.removeEventListener("loadeddata", onReady);
        extAudio?.removeEventListener("error", onErr);
      };
      extAudio.addEventListener("loadeddata", onReady);
      extAudio.addEventListener("error", onErr);
    });
  }

  if (signal.aborted) {
    throw new DOMException("Avbrutt", "AbortError");
  }

  const totalDur = video.duration || duration || 1;
  const trimStart = Math.max(0, Math.min(totalDur - 0.2, audioSettings.trimStart || 0));
  const trimEnd =
    audioSettings.trimEnd > trimStart ? Math.min(totalDur, audioSettings.trimEnd) : totalDur;
  const clipDuration = Math.max(0.2, trimEnd - trimStart);

  if (trimStart > 0) {
    await new Promise<void>((resolve) => {
      const onSeeked = () => {
        video.removeEventListener("seeked", onSeeked);
        resolve();
      };
      video.addEventListener("seeked", onSeeked);
      video.currentTime = trimStart;
    });
    if (extAudio) {
      extAudio.currentTime = Math.min(extAudio.duration || trimStart, trimStart);
    }
  }

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Klarte ikke opprette tegneflate for videoeksport.");
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();
  await audioCtx.resume().catch(() => {});

  const audioSourceEl: HTMLMediaElement = extAudio ?? video;
  const sourceNode = audioCtx.createMediaElementSource(audioSourceEl);
  const chain = createAudioChain(audioCtx, audioSettings);
  const fadeGain = audioCtx.createGain();
  const destination = audioCtx.createMediaStreamDestination();
  sourceNode.connect(chain.input);
  chain.output.connect(fadeGain);
  fadeGain.connect(destination);

  const canvasStream = canvas.captureStream(30);
  const combinedTracks = [...canvasStream.getVideoTracks(), ...destination.stream.getAudioTracks()];
  const combinedStream = new MediaStream(combinedTracks);

  const format = pickSupportedVideoMimeType();
  const recorder = new MediaRecorder(combinedStream, {
    mimeType: format.mimeType,
    videoBitsPerSecond: targetWidth >= 1280 ? 5_000_000 : 3_200_000,
    audioBitsPerSecond: 192_000,
  });

  const chunks: BlobPart[] = [];
  let rafId = 0;
  let stopped = false;

  const updateFadeEnvelope = (t: number) => {
    const rel = t - trimStart;
    const remaining = trimEnd - t;
    let g = 1;
    if (audioSettings.fadeInSec > 0 && rel < audioSettings.fadeInSec) {
      g = Math.min(g, Math.max(0, rel / audioSettings.fadeInSec));
    }
    if (audioSettings.fadeOutSec > 0 && remaining < audioSettings.fadeOutSec) {
      g = Math.min(g, Math.max(0, remaining / audioSettings.fadeOutSec));
    }
    fadeGain.gain.setTargetAtTime(g, audioCtx.currentTime, 0.02);
  };

  const drawFrame = () => {
    if (stopped) return;
    const cur = video.currentTime;
    updateFadeEnvelope(cur);

    // Keep external isolated audio softly in sync if drift exceeds 120 ms
    if (extAudio && !extAudio.paused && Number.isFinite(extAudio.duration) && cur < extAudio.duration - 0.1) {
      if (Math.abs(extAudio.currentTime - cur) > 0.12) {
        extAudio.currentTime = cur;
      }
    }

    drawVideoCoverOrContain(
      ctx,
      video,
      video.videoWidth || width,
      video.videoHeight || height,
      targetWidth,
      targetHeight,
      aspect,
    );

    if (burnSubtitles) {
      const active = findActiveSegment(segments, cur);
      if (active?.text) {
        drawSubtitleOnCanvas(ctx, active.text, targetWidth, targetHeight, subtitleStyle, {
          speaker: active.speaker,
          secondaryText: active.secondaryText,
          keywords: active.keywords,
          currentTime: cur,
          segmentStart: active.start,
          segmentEnd: active.end,
        });
      }
    }

    const elapsed = Math.max(0, cur - trimStart);
    const pct = Math.min(99, Math.max(0, (elapsed / clipDuration) * 100));
    onProgress(pct, elapsed);

    if (cur >= trimEnd - 0.04) {
      stopped = true;
      video.pause();
      extAudio?.pause();
      if (recorder.state !== "inactive") {
        recorder.stop();
      }
      return;
    }

    if (!video.ended && !video.paused) {
      rafId = requestAnimationFrame(drawFrame);
    }
  };

  return new Promise<ExportVideoResult>((resolve, reject) => {
    const cleanup = () => {
      stopped = true;
      cancelAnimationFrame(rafId);
      signal.removeEventListener("abort", handleAbort);
      video.pause();
      video.removeAttribute("src");
      video.load();
      if (extAudio) {
        extAudio.pause();
        extAudio.removeAttribute("src");
        extAudio.load();
      }
      canvasStream.getTracks().forEach((t) => t.stop());
      destination.stream.getTracks().forEach((t) => t.stop());
      audioCtx.close().catch(() => {});
    };

    const handleAbort = () => {
      if (recorder.state !== "inactive") {
        try {
          recorder.stop();
        } catch {
          // ignore
        }
      }
      cleanup();
      reject(new DOMException("Avbrutt", "AbortError"));
    };

    signal.addEventListener("abort", handleAbort);

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunks.push(ev.data);
      }
    };

    recorder.onerror = () => {
      cleanup();
      reject(new Error("En feil oppstod under opptak av eksportert video."));
    };

    recorder.onstop = () => {
      if (signal.aborted) return;
      cleanup();
      const blob = new Blob(chunks, { type: format.mimeType });
      onProgress(100, clipDuration);
      resolve({ blob, extension: format.extension, mimeType: format.mimeType, aspect });
    };

    video.onended = () => {
      if (!stopped) {
        extAudio?.pause();
        drawFrame();
        window.setTimeout(() => {
          if (recorder.state !== "inactive") recorder.stop();
        }, 120);
      }
    };

    drawVideoCoverOrContain(
      ctx,
      video,
      video.videoWidth || width,
      video.videoHeight || height,
      targetWidth,
      targetHeight,
      aspect,
    );
    recorder.start(250);

    const startPlayback = async () => {
      if (extAudio) {
        await extAudio.play().catch(() => {});
      }
      await video.play();
    };

    startPlayback()
      .then(() => {
        rafId = requestAnimationFrame(drawFrame);
      })
      .catch(() => {
        cleanup();
        reject(new Error("Klarte ikke starte avspilling under videoeksport."));
      });
  });
}
