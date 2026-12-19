import type { SubtitleSegment, SubtitleStyle } from "../types";
import { createSegmentId, formatTime } from "./presets";

function pad(num: number, len = 2): string {
  return String(Math.floor(Math.max(0, num))).padStart(len, "0");
}

function toSrtTimestamp(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const totalMs = Math.round(safe * 1000);
  const hrs = Math.floor(totalMs / 3600000);
  const mins = Math.floor((totalMs % 3600000) / 60000);
  const secs = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)},${pad(ms, 3)}`;
}

function toVttTimestamp(seconds: number): string {
  return toSrtTimestamp(seconds).replace(",", ".");
}

function formatLineWithSpeaker(
  seg: SubtitleSegment,
  includeSpeaker: boolean,
  includeBilingual: boolean,
): string {
  const txt = seg.text.trim();
  const primary = includeSpeaker && seg.speaker?.trim() ? `${seg.speaker.trim()}: ${txt}` : txt;
  if (includeBilingual && seg.secondaryText?.trim()) {
    return `${primary}\n${seg.secondaryText.trim()}`;
  }
  return primary;
}

export function buildSrt(
  segments: SubtitleSegment[],
  includeSpeakers = false,
  includeBilingual = false,
): string {
  return segments
    .filter((s) => s.text.trim().length > 0)
    .map(
      (s, idx) =>
        `${idx + 1}\n${toSrtTimestamp(s.start)} --> ${toSrtTimestamp(s.end)}\n${formatLineWithSpeaker(s, includeSpeakers, includeBilingual)}`,
    )
    .join("\n\n");
}

export function buildVtt(
  segments: SubtitleSegment[],
  includeSpeakers = false,
  includeBilingual = false,
): string {
  const cues = segments
    .filter((s) => s.text.trim().length > 0)
    .map(
      (s) =>
        `${toVttTimestamp(s.start)} --> ${toVttTimestamp(s.end)}\n${formatLineWithSpeaker(s, includeSpeakers, includeBilingual)}`,
    )
    .join("\n\n");
  return `WEBVTT\n\n${cues}\n`;
}

export function buildTxt(
  segments: SubtitleSegment[],
  includeTimestamps: boolean,
  includeSpeakers = false,
  includeBilingual = false,
): string {
  const filtered = segments.filter((s) => s.text.trim().length > 0);
  return filtered
    .map((s) => {
      const body = formatLineWithSpeaker(s, includeSpeakers, includeBilingual);
      return includeTimestamps ? `[${formatTime(s.start)} – ${formatTime(s.end)}] ${body}` : body;
    })
    .join("\n\n");
}

function parseTimestampToSeconds(raw: string): number {
  const clean = raw.trim().replace(",", ".");
  const parts = clean.split(":");
  if (parts.length === 3) {
    return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
  }
  if (parts.length === 2) {
    return Number(parts[0]) * 60 + Number(parts[1]);
  }
  return Number(clean) || 0;
}

export function parseSrtOrVtt(content: string): SubtitleSegment[] {
  const normalized = content.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const blocks = normalized.split(/\n{2,}/);
  const segments: SubtitleSegment[] = [];

  for (const block of blocks) {
    const lines = block
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;
    if (lines[0].toUpperCase().startsWith("WEBVTT") || lines[0].toUpperCase().startsWith("NOTE")) {
      continue;
    }

    const timingIdx = lines.findIndex((l) => l.includes("-->"));
    if (timingIdx === -1) continue;

    const timingLine = lines[timingIdx];
    const [startRaw, endRawWithSettings] = timingLine.split("-->");
    const endRaw = (endRawWithSettings || "").trim().split(/\s+/)[0];
    const start = parseTimestampToSeconds(startRaw);
    const end = parseTimestampToSeconds(endRaw);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;

    const textLines = lines
      .slice(timingIdx + 1)
      .join(" ")
      .replace(/<[^>]+>/g, "")
      .replace(/\s+/g, " ")
      .trim();

    if (!textLines) continue;

    let speaker: string | undefined;
    let text = textLines;
    const speakerMatch = /^([A-Za-zÆØÅæøå][A-Za-zÆØÅæøå0-9\s]{0,22}):\s+(.+)$/.exec(textLines);
    if (speakerMatch) {
      speaker = speakerMatch[1].trim();
      text = speakerMatch[2].trim();
    }

    segments.push({
      id: createSegmentId(),
      start: Math.round(start * 100) / 100,
      end: Math.round(end * 100) / 100,
      text,
      speaker,
    });
  }

  return segments.sort((a, b) => a.start - b.start);
}

const FILLER_RE =
  /(^|[\s,.;!?])(?:eh+|ehm+|øh+|øhm+|uh+|uhm+|um+|hmm+|mhm+|mm+|liksom)[,]?(?=$|[\s,.;!?])/gi;

export function cleanFillersAndSplitSegments(
  segments: SubtitleSegment[],
  maxCharsPerCue = 64,
): { segments: SubtitleSegment[]; fillersRemoved: number; linesSplit: number } {
  let fillersRemoved = 0;
  let linesSplit = 0;
  const output: SubtitleSegment[] = [];

  for (const seg of segments) {
    let text = seg.text;
    const matches = text.match(FILLER_RE);
    if (matches) {
      fillersRemoved += matches.length;
      text = text.replace(FILLER_RE, "$1");
    }
    text = text
      .replace(/\s{2,}/g, " ")
      .replace(/\s+([.,!?;:])/g, "$1")
      .replace(/^[,;:\s]+/, "")
      .trim();

    if (!text) continue;
    text = text.charAt(0).toUpperCase() + text.slice(1);

    if (text.length <= maxCharsPerCue) {
      output.push({ ...seg, text });
      continue;
    }

    const words = text.split(/\s+/);
    const chunkCount = Math.ceil(text.length / maxCharsPerCue);
    const targetWords = Math.ceil(words.length / chunkCount);
    const chunks: string[] = [];
    for (let i = 0; i < words.length; i += targetWords) {
      chunks.push(words.slice(i, i + targetWords).join(" "));
    }

    if (chunks.length <= 1) {
      output.push({ ...seg, text });
      continue;
    }

    linesSplit += chunks.length - 1;
    const duration = Math.max(0.8, seg.end - seg.start);
    const totalChars = chunks.reduce((sum, c) => sum + c.length, 0) || 1;
    let cursor = seg.start;

    chunks.forEach((chunk, idx) => {
      const share = (chunk.length / totalChars) * duration;
      const start = Math.round(cursor * 100) / 100;
      const end =
        idx === chunks.length - 1
          ? Math.round(seg.end * 100) / 100
          : Math.round((cursor + Math.max(0.6, share)) * 100) / 100;
      cursor = end;
      output.push({
        id: idx === 0 ? seg.id : createSegmentId(),
        start,
        end: Math.max(start + 0.4, end),
        text: chunk,
        speaker: seg.speaker,
        secondaryText: idx === 0 ? seg.secondaryText : undefined,
        keywords: seg.keywords,
      });
    });
  }

  return { segments: output, fillersRemoved, linesSplit };
}

const UNIFIED_LINE_RE = /^\[(\d{1,2}:)?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?\]\s*(.*)$/;
const UNIFIED_SPEAKER_RE = /^([A-Za-zÆØÅæøå][A-Za-zÆØÅæøå0-9\s]{0,22}):\s+(.+)$/;

function formatShortTimestamp(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const tenth = Math.floor((safe % 1) * 10);
  if (hrs > 0) {
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}.${tenth}`;
  }
  return `${pad(mins)}:${pad(secs)}.${tenth}`;
}

export function segmentsToUnifiedText(
  segments: SubtitleSegment[],
  includeTimestamps: boolean,
  includeSpeakers = true,
): string {
  return segments
    .map((seg) => {
      const speakerPart =
        includeSpeakers && seg.speaker?.trim() ? `${seg.speaker.trim()}: ` : "";
      const body = `${speakerPart}${seg.text.replace(/\s+/g, " ").trim()}`;
      return includeTimestamps ? `[${formatShortTimestamp(seg.start)}] ${body}` : body;
    })
    .join("\n");
}

export function unifiedTextToSegments(
  rawText: string,
  existingSegments: SubtitleSegment[],
  durationSec: number,
  preserveSpeakersFromExisting = true,
): SubtitleSegment[] {
  const lines = rawText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) return [];

  const totalDur = durationSec > 0 ? durationSec : Math.max(lines.length * 3, 6);
  const parsed: Array<{ explicitStart: number | null; text: string; speaker?: string }> = [];

  for (const line of lines) {
    let explicitStart: number | null = null;
    let body = line;

    const tsMatch = UNIFIED_LINE_RE.exec(line);
    if (tsMatch) {
      const hrs = tsMatch[1] ? Number(tsMatch[1].replace(":", "")) : 0;
      const mins = Number(tsMatch[2]) || 0;
      const secs = Number(tsMatch[3]) || 0;
      const fracRaw = tsMatch[4] || "0";
      const frac = Number(`0.${fracRaw}`);
      explicitStart = hrs * 3600 + mins * 60 + secs + frac;
      body = tsMatch[5].trim();
    }

    if (!body) continue;

    let speaker: string | undefined;
    let text = body;
    const spMatch = UNIFIED_SPEAKER_RE.exec(body);
    if (spMatch) {
      speaker = spMatch[1].trim();
      text = spMatch[2].trim();
    }

    parsed.push({ explicitStart, text, speaker });
  }

  if (parsed.length === 0) return [];

  const sameCount = parsed.length === existingSegments.length;
  const result: SubtitleSegment[] = [];

  for (let i = 0; i < parsed.length; i += 1) {
    const entry = parsed[i];
    const prevSeg = existingSegments[i];

    let start: number;
    if (entry.explicitStart !== null) {
      start = Math.max(0, Math.min(totalDur - 0.2, entry.explicitStart));
    } else if (sameCount && prevSeg) {
      start = prevSeg.start;
    } else {
      start = (i / parsed.length) * totalDur;
    }

    let end: number;
    if (i < parsed.length - 1 && parsed[i + 1].explicitStart !== null) {
      end = Math.max(start + 0.4, parsed[i + 1].explicitStart!);
    } else if (sameCount && prevSeg && entry.explicitStart === null) {
      end = Math.max(start + 0.4, prevSeg.end);
    } else {
      const nextStart = i < parsed.length - 1 ? ((i + 1) / parsed.length) * totalDur : totalDur;
      end = Math.max(start + 0.5, nextStart);
    }

    const speaker =
      entry.speaker !== undefined
        ? entry.speaker
        : preserveSpeakersFromExisting && sameCount && prevSeg?.speaker
          ? prevSeg.speaker
          : undefined;

    result.push({
      id: sameCount && prevSeg ? prevSeg.id : createSegmentId(),
      start: Math.round(start * 100) / 100,
      end: Math.round(Math.min(totalDur, end) * 100) / 100,
      text: entry.text,
      speaker,
      secondaryText: sameCount && prevSeg ? prevSeg.secondaryText : undefined,
      keywords: sameCount && prevSeg ? prevSeg.keywords : undefined,
    });
  }

  return result;
}

/**
 * Splits a subtitle segment into two cues at a character offset inside `seg.text`.
 * Falls back to splitting near the middle word boundary if offset is at either edge.
 */
export function splitSegmentAtCursor(
  segments: SubtitleSegment[],
  lineIndex: number,
  charOffsetInText: number,
): { segments: SubtitleSegment[]; newSegmentIndex: number } | null {
  const seg = segments[lineIndex];
  if (!seg) return null;

  const trimmed = seg.text.replace(/\s+/g, " ").trim();
  const words = trimmed.split(" ").filter(Boolean);
  if (words.length < 2) return null;

  let splitIdx = -1;
  if (charOffsetInText > 0 && charOffsetInText < trimmed.length) {
    // Snap split offset to nearest space boundary
    const before = trimmed.slice(0, charOffsetInText).trim();
    const after = trimmed.slice(charOffsetInText).trim();
    if (before.length > 0 && after.length > 0) {
      // Find word boundary closest to charOffsetInText
      let bestDist = Infinity;
      let cursor = 0;
      for (let i = 0; i < words.length - 1; i += 1) {
        cursor += words[i].length;
        const dist = Math.abs(cursor - charOffsetInText);
        if (dist < bestDist) {
          bestDist = dist;
          splitIdx = cursor;
        }
        cursor += 1; // space
      }
    }
  }

  let firstText: string;
  let secondText: string;
  if (splitIdx > 0 && splitIdx < trimmed.length) {
    firstText = trimmed.slice(0, splitIdx).trim();
    secondText = trimmed.slice(splitIdx).trim();
  } else {
    const midWord = Math.max(1, Math.floor(words.length / 2));
    firstText = words.slice(0, midWord).join(" ").trim();
    secondText = words.slice(midWord).join(" ").trim();
  }

  if (!firstText || !secondText) return null;

  const totalDur = Math.max(0.4, seg.end - seg.start);
  const ratio = Math.max(0.2, Math.min(0.8, firstText.length / (firstText.length + secondText.length)));
  const minHalf = Math.min(0.35, totalDur * 0.4);
  const rawMid = seg.start + totalDur * ratio;
  const midTime = Math.round(Math.max(seg.start + minHalf, Math.min(seg.end - minHalf, rawMid)) * 100) / 100;

  const firstLower = firstText.toLowerCase();
  const secondLower = secondText.toLowerCase();
  const firstKeywords = seg.keywords?.filter((k) => firstLower.includes(k.toLowerCase()));
  const secondKeywords = seg.keywords?.filter((k) => secondLower.includes(k.toLowerCase()));

  const firstSeg: SubtitleSegment = {
    id: seg.id,
    start: seg.start,
    end: midTime,
    text: firstText,
    speaker: seg.speaker,
    secondaryText: seg.secondaryText,
    keywords: firstKeywords && firstKeywords.length > 0 ? firstKeywords : undefined,
  };

  const secondSeg: SubtitleSegment = {
    id: createSegmentId(),
    start: midTime,
    end: seg.end,
    text: secondText,
    speaker: seg.speaker,
    secondaryText: undefined,
    keywords: secondKeywords && secondKeywords.length > 0 ? secondKeywords : undefined,
  };

  const next = [...segments];
  next.splice(lineIndex, 1, firstSeg, secondSeg);
  return { segments: next, newSegmentIndex: lineIndex + 1 };
}

/**
 * Merges `segments[lineIndex]` with `segments[lineIndex + 1]`, combining timestamps,
 * primary text, bilingual secondary text, and keywords cleanly.
 */
export function mergeSegmentWithNext(
  segments: SubtitleSegment[],
  lineIndex: number,
): { segments: SubtitleSegment[]; mergedIndex: number } | null {
  if (lineIndex < 0 || lineIndex >= segments.length - 1) return null;
  const current = segments[lineIndex];
  const nextSeg = segments[lineIndex + 1];

  const mergedText = `${current.text.trim()} ${nextSeg.text.trim()}`.replace(/\s+/g, " ").trim();
  const secondaryParts = [current.secondaryText?.trim(), nextSeg.secondaryText?.trim()].filter(
    Boolean,
  ) as string[];
  const mergedSecondary = secondaryParts.length > 0 ? secondaryParts.join(" ") : undefined;

  const kwSet = new Map<string, string>();
  for (const kw of [...(current.keywords || []), ...(nextSeg.keywords || [])]) {
    const clean = kw.trim();
    if (clean && !kwSet.has(clean.toLowerCase())) {
      kwSet.set(clean.toLowerCase(), clean);
    }
  }
  const mergedKeywords = kwSet.size > 0 ? Array.from(kwSet.values()) : undefined;

  const merged: SubtitleSegment = {
    id: current.id,
    start: current.start,
    end: Math.max(current.end, nextSeg.end),
    text: mergedText,
    speaker: current.speaker || nextSeg.speaker,
    secondaryText: mergedSecondary,
    keywords: mergedKeywords,
  };

  const updated = [...segments];
  updated.splice(lineIndex, 2, merged);
  return { segments: updated, mergedIndex: lineIndex };
}

export function triggerDownload(
  content: Blob | string,
  filename: string,
  mimeType = "text/plain;charset=utf-8",
): void {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function hexToRgba(hex: string, opacityPct: number): string {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.padEnd(6, "0").slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  const a = Math.max(0, Math.min(1, opacityPct / 100));
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

interface WordToken {
  word: string;
  globalIdx: number;
}

function normalizeWordForMatch(word: string): string {
  return word
    .toLowerCase()
    .replace(/^[^a-zæøå0-9]+|[^a-zæøå0-9]+$/gi, "");
}

function wrapWordLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): WordToken[][] {
  const paragraphs = text.split("\n");
  const lines: WordToken[][] = [];
  let globalIdx = 0;

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;

    let currentTokens: WordToken[] = [{ word: words[0], globalIdx }];
    globalIdx += 1;

    for (let i = 1; i < words.length; i += 1) {
      const candidateText = [...currentTokens.map((t) => t.word), words[i]].join(" ");
      if (ctx.measureText(candidateText).width <= maxWidth) {
        currentTokens.push({ word: words[i], globalIdx });
      } else {
        lines.push(currentTokens);
        currentTokens = [{ word: words[i], globalIdx }];
      }
      globalIdx += 1;
    }
    lines.push(currentTokens);
  }

  return lines;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

export interface SubtitleDrawOptions {
  speaker?: string;
  secondaryText?: string;
  keywords?: string[];
  currentTime?: number;
  segmentStart?: number;
  segmentEnd?: number;
}

export interface SubtitleRenderBox {
  x: number;
  y: number;
  width: number;
  height: number;
  centerY: number;
}

/**
 * Shared canvas subtitle renderer supporting:
 * - Speaker labels
 * - Word-by-word active karaoke highlight
 * - Automatic keyword color + animation (pop / pulse / glow)
 * - Bilingual dual-language subtitles stacked cleanly
 * - Drag-to-reposition custom Y percentage
 */
export function drawSubtitleOnCanvas(
  ctx: CanvasRenderingContext2D,
  text: string,
  canvasWidth: number,
  canvasHeight: number,
  style: SubtitleStyle,
  options?: SubtitleDrawOptions,
): SubtitleRenderBox | null {
  const baseText = text.trim();
  if (!baseText) return null;

  const speakerPrefix =
    style.showSpeakers && options?.speaker?.trim() ? `${options.speaker.trim()}: ` : "";
  const fullText = `${speakerPrefix}${baseText}`;
  const speakerWordCount = speakerPrefix ? speakerPrefix.trim().split(/\s+/).length : 0;

  const scale = Math.min(canvasWidth / 1920, canvasHeight / 1080);
  const adaptiveScale = Math.max(0.42, canvasWidth < canvasHeight ? canvasWidth / 1080 : scale);
  const fontSize = Math.max(16, Math.round(style.fontSizePx * adaptiveScale));
  const lineHeight = fontSize * 1.28;
  const maxWidth = canvasWidth * (style.maxWidthPct / 100);

  const keywordSet = new Set(
    style.highlightKeywords && Array.isArray(options?.keywords)
      ? options.keywords.map((k) => normalizeWordForMatch(k)).filter(Boolean)
      : [],
  );

  const hasSecondary = Boolean(style.bilingualEnabled && options?.secondaryText?.trim());
  const secFontSize = Math.max(13, Math.round(fontSize * ((style.secondaryScalePct || 80) / 100)));
  const secLineHeight = secFontSize * 1.26;

  ctx.save();
  ctx.font = `${style.fontWeight} ${fontSize}px "Manrope", system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";

  const lines = wrapWordLines(ctx, fullText, maxWidth);
  if (lines.length === 0) {
    ctx.restore();
    return null;
  }

  const spaceWidth = ctx.measureText(" ").width;
  const lineWidths = lines.map((line) => ctx.measureText(line.map((t) => t.word).join(" ")).width);

  // Measure secondary bilingual lines if enabled
  let secLines: WordToken[][] = [];
  let secLineWidths: number[] = [];
  let secSpaceWidth = 0;
  let secBlockHeight = 0;
  const secGap = hasSecondary ? fontSize * 0.22 : 0;

  if (hasSecondary && options?.secondaryText) {
    ctx.font = `500 ${secFontSize}px "Manrope", system-ui, -apple-system, sans-serif`;
    secLines = wrapWordLines(ctx, options.secondaryText.trim(), maxWidth);
    secSpaceWidth = ctx.measureText(" ").width;
    secLineWidths = secLines.map((line) =>
      ctx.measureText(line.map((t) => t.word).join(" ")).width,
    );
    secBlockHeight = secLines.length * secLineHeight;
  }

  const totalSpokenWords = Math.max(
    1,
    lines.reduce((acc, l) => acc + l.length, 0) - speakerWordCount,
  );

  const elapsed =
    typeof options?.currentTime === "number" && typeof options?.segmentStart === "number"
      ? Math.max(0, options.currentTime - options.segmentStart)
      : 0;

  let activeWordIdx = -1;
  if (
    style.highlightActiveWord &&
    typeof options?.currentTime === "number" &&
    typeof options?.segmentStart === "number" &&
    typeof options?.segmentEnd === "number" &&
    options.segmentEnd > options.segmentStart
  ) {
    const progress = Math.max(
      0,
      Math.min(
        0.9999,
        (options.currentTime - options.segmentStart) / (options.segmentEnd - options.segmentStart),
      ),
    );
    activeWordIdx = speakerWordCount + Math.floor(progress * totalSpokenWords);
  }

  const primaryBlockHeight = lines.length * lineHeight;
  const totalBlockHeight = primaryBlockHeight + secGap + secBlockHeight;
  const maxLineWidth = Math.max(...lineWidths, ...(secLineWidths.length > 0 ? secLineWidths : [0]));
  const padX = fontSize * 0.48;
  const padY = fontSize * 0.26;
  const boxWidth = maxLineWidth + padX * 2;
  const boxHeight = totalBlockHeight + padY * 2;

  const centerX = canvasWidth / 2;
  let centerY = canvasHeight / 2;

  if (typeof style.customYPercent === "number" && Number.isFinite(style.customYPercent)) {
    const clampedPct = Math.max(6, Math.min(94, style.customYPercent));
    centerY = canvasHeight * (clampedPct / 100);
  } else {
    const offsetPx = canvasHeight * (style.verticalOffsetPct / 100);
    if (style.position === "bottom") {
      centerY = canvasHeight - offsetPx - boxHeight / 2;
    } else if (style.position === "top") {
      centerY = offsetPx + boxHeight / 2;
    }
  }

  const halfH = boxHeight / 2 + 4;
  centerY = Math.max(halfH, Math.min(canvasHeight - halfH, centerY));

  const boxX = centerX - boxWidth / 2;
  const boxY = centerY - boxHeight / 2;

  if (style.bgStyle === "box") {
    ctx.fillStyle = hexToRgba(style.bgColor, style.bgOpacity);
    roundRectPath(ctx, boxX, boxY, boxWidth, boxHeight, fontSize * 0.22);
    ctx.fill();
  } else if (style.bgStyle === "solid") {
    ctx.fillStyle = style.bgColor;
    roundRectPath(ctx, boxX, boxY, boxWidth, boxHeight, fontSize * 0.14);
    ctx.fill();
  }

  // Draw primary subtitle lines with keyword emphasis + karaoke highlight
  ctx.font = `${style.fontWeight} ${fontSize}px "Manrope", system-ui, -apple-system, sans-serif`;
  const firstLineY = boxY + padY + lineHeight / 2;

  lines.forEach((line, lineIdx) => {
    const y = firstLineY + lineIdx * lineHeight;
    let x = centerX - lineWidths[lineIdx] / 2;

    line.forEach((token, wordIdxInLine) => {
      const tokenWidth = ctx.measureText(token.word).width;
      const isSpeakerWord = token.globalIdx < speakerWordCount;
      const isActiveWord = !isSpeakerWord && token.globalIdx === activeWordIdx;
      const isKeyword =
        !isSpeakerWord &&
        keywordSet.size > 0 &&
        keywordSet.has(normalizeWordForMatch(token.word));

      let wordScale = 1;
      let liftY = 0;

      if (isKeyword && style.keywordAnimation === "pop") {
        // Crisp spring pop during the first 0.28s of cue or when word is active
        const popWindow = Math.min(1, elapsed / 0.28);
        const popBoost = isActiveWord
          ? 0.14
          : popWindow < 1
            ? Math.sin(popWindow * Math.PI) * 0.15 + 0.04
            : 0.04;
        wordScale = 1 + popBoost;
        liftY = -fontSize * 0.05 * popBoost * 6;
      } else if (isKeyword && style.keywordAnimation === "pulse") {
        wordScale = 1 + (Math.sin(elapsed * 5.2) * 0.5 + 0.5) * 0.09;
      }

      ctx.save();
      const wordCenterX = x + tokenWidth / 2;
      ctx.translate(wordCenterX, y + liftY);
      if (wordScale !== 1) {
        ctx.scale(wordScale, wordScale);
      }

      if (isKeyword && style.keywordAnimation === "glow") {
        const pulseBlur = 8 + (Math.sin(elapsed * 4.5) * 0.5 + 0.5) * 10;
        ctx.shadowColor = style.keywordColor || "#FB7185";
        ctx.shadowBlur = pulseBlur;
        ctx.shadowOffsetY = 0;
      } else if (style.bgStyle === "outline") {
        ctx.lineJoin = "round";
        ctx.miterLimit = 2;
        ctx.strokeStyle = hexToRgba("#000000", Math.max(70, style.bgOpacity));
        ctx.lineWidth = Math.max(3, fontSize * 0.13);
        ctx.strokeText(token.word, -tokenWidth / 2, 0);
        ctx.shadowColor = "rgba(0,0,0,0.65)";
        ctx.shadowBlur = Math.max(4, fontSize * 0.18);
        ctx.shadowOffsetY = Math.max(1, fontSize * 0.05);
      } else if (style.bgStyle === "none") {
        ctx.shadowColor = "rgba(0,0,0,0.55)";
        ctx.shadowBlur = Math.max(3, fontSize * 0.12);
        ctx.shadowOffsetY = 1;
      }

      if (isActiveWord) {
        ctx.fillStyle = style.highlightColor || "#FACC15";
      } else if (isKeyword) {
        ctx.fillStyle = style.keywordColor || "#FB7185";
      } else if (isSpeakerWord) {
        ctx.fillStyle = style.highlightColor || "#7DD3FC";
      } else {
        ctx.fillStyle = style.textColor;
      }

      ctx.fillText(token.word, -tokenWidth / 2, 0);
      ctx.restore();

      x += tokenWidth + (wordIdxInLine < line.length - 1 ? spaceWidth : 0);
    });
  });

  // Draw secondary bilingual subtitle lines cleanly underneath
  if (secLines.length > 0) {
    ctx.font = `500 ${secFontSize}px "Manrope", system-ui, -apple-system, sans-serif`;
    const firstSecY = boxY + padY + primaryBlockHeight + secGap + secLineHeight / 2;

    secLines.forEach((line, lineIdx) => {
      const y = firstSecY + lineIdx * secLineHeight;
      let x = centerX - secLineWidths[lineIdx] / 2;
      line.forEach((token, wordIdxInLine) => {
        const w = ctx.measureText(token.word).width;
        if (style.bgStyle === "outline") {
          ctx.lineJoin = "round";
          ctx.miterLimit = 2;
          ctx.strokeStyle = hexToRgba("#000000", Math.max(70, style.bgOpacity));
          ctx.lineWidth = Math.max(2.5, secFontSize * 0.12);
          ctx.strokeText(token.word, x, y);
        } else if (style.bgStyle === "none") {
          ctx.shadowColor = "rgba(0,0,0,0.55)";
          ctx.shadowBlur = Math.max(3, secFontSize * 0.12);
          ctx.shadowOffsetY = 1;
        }
        ctx.fillStyle = style.secondaryTextColor || "#CBD5E1";
        ctx.fillText(token.word, x, y);
        ctx.shadowColor = "transparent";
        x += w + (wordIdxInLine < line.length - 1 ? secSpaceWidth : 0);
      });
    });
  }

  ctx.restore();

  return { x: boxX, y: boxY, width: boxWidth, height: boxHeight, centerY };
}
