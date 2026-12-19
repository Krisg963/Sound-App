import type { AudioSettings, LoudnessTarget } from "../types";
import { LOUDNESS_TARGETS } from "./presets";

export interface AudioGraphNodes {
  input: GainNode;
  dryGain: GainNode;
  wetGain: GainNode;
  highPass: BiquadFilterNode;
  mudCut: BiquadFilterNode;
  voiceBoost: BiquadFilterNode;
  deEsser: BiquadFilterNode;
  lowPass: BiquadFilterNode;
  compressor: DynamicsCompressorNode;
  makeupGain: GainNode;
  output: GainNode;
  analyser: AnalyserNode;
}

function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

/**
 * Creates a reusable Web Audio mastering chain for speech clarity.
 * Includes high-pass, mud cut, voice boost, de-esser (6.5 kHz), low-pass, compressor,
 * and click-free A/B dry/wet routing.
 */
export function createAudioChain(ctx: BaseAudioContext, settings: AudioSettings): AudioGraphNodes {
  const input = ctx.createGain();
  const dryGain = ctx.createGain();
  const wetGain = ctx.createGain();

  const highPass = ctx.createBiquadFilter();
  highPass.type = "highpass";
  highPass.Q.value = 0.72;

  const mudCut = ctx.createBiquadFilter();
  mudCut.type = "peaking";
  mudCut.frequency.value = 280;
  mudCut.Q.value = 1.15;

  const voiceBoost = ctx.createBiquadFilter();
  voiceBoost.type = "peaking";
  voiceBoost.frequency.value = 3000;
  voiceBoost.Q.value = 0.95;

  const deEsser = ctx.createBiquadFilter();
  deEsser.type = "peaking";
  deEsser.frequency.value = 6500;
  deEsser.Q.value = 2.1;

  const lowPass = ctx.createBiquadFilter();
  lowPass.type = "lowpass";
  lowPass.Q.value = 0.7;

  const compressor = ctx.createDynamicsCompressor();
  compressor.attack.value = 0.008;
  compressor.release.value = 0.16;

  const makeupGain = ctx.createGain();
  const output = ctx.createGain();

  const analyser = ctx.createAnalyser();
  analyser.fftSize = 256;
  analyser.smoothingTimeConstant = 0.78;

  // Dry path (original)
  input.connect(dryGain);
  dryGain.connect(output);

  // Wet path (enhanced)
  input.connect(highPass);
  highPass.connect(mudCut);
  mudCut.connect(voiceBoost);
  voiceBoost.connect(deEsser);
  deEsser.connect(lowPass);
  lowPass.connect(compressor);
  compressor.connect(makeupGain);
  makeupGain.connect(wetGain);
  wetGain.connect(output);

  output.connect(analyser);

  const nodes: AudioGraphNodes = {
    input,
    dryGain,
    wetGain,
    highPass,
    mudCut,
    voiceBoost,
    deEsser,
    lowPass,
    compressor,
    makeupGain,
    output,
    analyser,
  };

  applyAudioSettings(ctx, nodes, settings);
  return nodes;
}

export function applyAudioSettings(
  ctx: BaseAudioContext,
  nodes: AudioGraphNodes,
  settings: AudioSettings,
): void {
  const now = ctx.currentTime;
  const smooth = ctx instanceof AudioContext ? 0.04 : 0;
  const safeDeEsser = Math.max(-12, Math.min(0, settings.deEsserDb ?? -3));

  if (smooth > 0) {
    nodes.highPass.frequency.setTargetAtTime(Math.max(20, Math.min(350, settings.highPassHz)), now, smooth);
    nodes.mudCut.gain.setTargetAtTime(Math.max(-12, Math.min(4, settings.mudCutDb)), now, smooth);
    nodes.voiceBoost.gain.setTargetAtTime(Math.max(-4, Math.min(12, settings.voiceBoostDb)), now, smooth);
    nodes.deEsser.gain.setTargetAtTime(safeDeEsser, now, smooth);
    nodes.lowPass.frequency.setTargetAtTime(Math.max(3000, Math.min(18000, settings.lowPassHz)), now, smooth);
    nodes.makeupGain.gain.setTargetAtTime(dbToLinear(settings.outputGainDb), now, smooth);
    nodes.dryGain.gain.setTargetAtTime(settings.enabled ? 0 : 1, now, smooth);
    nodes.wetGain.gain.setTargetAtTime(settings.enabled ? 1 : 0, now, smooth);
  } else {
    nodes.highPass.frequency.value = Math.max(20, Math.min(350, settings.highPassHz));
    nodes.mudCut.gain.value = Math.max(-12, Math.min(4, settings.mudCutDb));
    nodes.voiceBoost.gain.value = Math.max(-4, Math.min(12, settings.voiceBoostDb));
    nodes.deEsser.gain.value = safeDeEsser;
    nodes.lowPass.frequency.value = Math.max(3000, Math.min(18000, settings.lowPassHz));
    nodes.makeupGain.gain.value = dbToLinear(settings.outputGainDb);
    nodes.dryGain.gain.value = settings.enabled ? 0 : 1;
    nodes.wetGain.gain.value = settings.enabled ? 1 : 0;
  }

  const strength = Math.max(0, Math.min(100, settings.compression)) / 100;
  const threshold = -6 - strength * 30;
  const ratio = 1.2 + strength * 7.8;
  const knee = 24 - strength * 12;

  if (smooth > 0) {
    nodes.compressor.threshold.setTargetAtTime(threshold, now, smooth);
    nodes.compressor.ratio.setTargetAtTime(ratio, now, smooth);
    nodes.compressor.knee.setTargetAtTime(knee, now, smooth);
  } else {
    nodes.compressor.threshold.value = threshold;
    nodes.compressor.ratio.value = ratio;
    nodes.compressor.knee.value = knee;
  }
}

function applyNoiseGateInPlace(buffer: AudioBuffer, thresholdDb: number): void {
  if (thresholdDb <= -68) return;

  const sampleRate = buffer.sampleRate;
  const length = buffer.length;
  const channels = buffer.numberOfChannels;
  const channelData: Float32Array[] = [];
  for (let c = 0; c < channels; c += 1) {
    channelData.push(buffer.getChannelData(c));
  }

  const thresholdLin = dbToLinear(thresholdDb);
  const floorGain = 0.14;
  const attackCoeff = Math.exp(-1 / (sampleRate * 0.008));
  const releaseCoeff = Math.exp(-1 / (sampleRate * 0.16));
  const envCoeff = Math.exp(-1 / (sampleRate * 0.015));

  let envelope = 0;
  let gain = 1;

  for (let i = 0; i < length; i += 1) {
    let peak = 0;
    for (let c = 0; c < channels; c += 1) {
      const abs = Math.abs(channelData[c][i]);
      if (abs > peak) peak = abs;
    }
    envelope = envCoeff * envelope + (1 - envCoeff) * peak;

    const targetGain =
      envelope >= thresholdLin
        ? 1
        : floorGain + (1 - floorGain) * Math.pow(envelope / thresholdLin, 1.8);
    if (targetGain > gain) {
      gain = attackCoeff * gain + (1 - attackCoeff) * targetGain;
    } else {
      gain = releaseCoeff * gain + (1 - releaseCoeff) * targetGain;
    }

    for (let c = 0; c < channels; c += 1) {
      channelData[c][i] *= gain;
    }
  }
}

/**
 * Applies smooth linear fade-in and fade-out envelopes to prevent abrupt cuts.
 */
function applyFadesInPlace(buffer: AudioBuffer, fadeInSec: number, fadeOutSec: number): void {
  const sampleRate = buffer.sampleRate;
  const length = buffer.length;
  const channels = buffer.numberOfChannels;
  const fadeInSamples = Math.min(Math.floor(length / 2), Math.max(0, Math.round(fadeInSec * sampleRate)));
  const fadeOutSamples = Math.min(Math.floor(length / 2), Math.max(0, Math.round(fadeOutSec * sampleRate)));

  if (fadeInSamples <= 0 && fadeOutSamples <= 0) return;

  for (let c = 0; c < channels; c += 1) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < fadeInSamples; i += 1) {
      // Smooth sine-quarter curve
      data[i] *= Math.sin((i / fadeInSamples) * (Math.PI / 2));
    }
    for (let i = 0; i < fadeOutSamples; i += 1) {
      const idx = length - 1 - i;
      data[idx] *= Math.sin((i / fadeOutSamples) * (Math.PI / 2));
    }
  }
}

/**
 * Normalizes audio buffer loudness toward the chosen target LUFS using gated RMS measurement.
 */
function normalizeLoudnessInPlace(buffer: AudioBuffer, target: LoudnessTarget): void {
  const info = LOUDNESS_TARGETS.find((t) => t.id === target);
  if (!info || info.targetDb === null) return;

  const channels = buffer.numberOfChannels;
  const length = buffer.length;
  const blockSize = Math.max(1, Math.floor(buffer.sampleRate * 0.2));
  const blockPowers: number[] = [];

  for (let start = 0; start < length; start += blockSize) {
    const end = Math.min(length, start + blockSize);
    let sumSq = 0;
    let count = 0;
    for (let c = 0; c < channels; c += 1) {
      const data = buffer.getChannelData(c);
      for (let i = start; i < end; i += 1) {
        sumSq += data[i] * data[i];
        count += 1;
      }
    }
    const meanSq = count > 0 ? sumSq / count : 0;
    // Absolute gate around -60 dBFS ignores digital silence
    if (meanSq > 1e-6) {
      blockPowers.push(meanSq);
    }
  }

  if (blockPowers.length === 0) return;
  const avgPower = blockPowers.reduce((a, b) => a + b, 0) / blockPowers.length;
  const currentDb = 10 * Math.log10(avgPower);
  const deltaDb = Math.max(-18, Math.min(18, info.targetDb - currentDb));
  const gain = dbToLinear(deltaDb);

  for (let c = 0; c < channels; c += 1) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < length; i += 1) {
      data[i] *= gain;
    }
  }
}

function applySoftLimiterInPlace(buffer: AudioBuffer, ceiling = 0.96): void {
  const channels = buffer.numberOfChannels;
  const length = buffer.length;
  let maxPeak = 0;

  for (let c = 0; c < channels; c += 1) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < length; i += 1) {
      const abs = Math.abs(data[i]);
      if (abs > maxPeak) maxPeak = abs;
    }
  }

  if (maxPeak > ceiling) {
    const scale = ceiling / maxPeak;
    for (let c = 0; c < channels; c += 1) {
      const data = buffer.getChannelData(c);
      for (let i = 0; i < length; i += 1) {
        data[i] *= scale;
      }
    }
  }
}

export async function decodeMediaAudio(file: File): Promise<AudioBuffer> {
  const arrayBuffer = await file.arrayBuffer();
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    return await ctx.decodeAudioData(arrayBuffer);
  } finally {
    await ctx.close().catch(() => {});
  }
}

export async function renderEnhancedAudioBuffer(
  sourceBuffer: AudioBuffer,
  settings: AudioSettings,
  targetSampleRate?: number,
  mono = false,
  applyTrim = true,
): Promise<AudioBuffer> {
  const outChannels = mono ? 1 : sourceBuffer.numberOfChannels;
  const sampleRate = targetSampleRate ?? sourceBuffer.sampleRate;

  const startSec = applyTrim ? Math.max(0, Math.min(sourceBuffer.duration - 0.1, settings.trimStart || 0)) : 0;
  const endSec =
    applyTrim && settings.trimEnd > startSec
      ? Math.min(sourceBuffer.duration, settings.trimEnd)
      : sourceBuffer.duration;
  const clipDuration = Math.max(0.2, endSec - startSec);
  const length = Math.max(1, Math.ceil(clipDuration * sampleRate));

  const offlineCtx = new OfflineAudioContext(outChannels, length, sampleRate);
  const src = offlineCtx.createBufferSource();
  src.buffer = sourceBuffer;

  if (settings.enabled) {
    const chain = createAudioChain(offlineCtx, settings);
    src.connect(chain.input);
    chain.output.connect(offlineCtx.destination);
  } else {
    src.connect(offlineCtx.destination);
  }

  src.start(0, startSec, clipDuration);
  const rendered = await offlineCtx.startRendering();

  if (settings.enabled) {
    applyNoiseGateInPlace(rendered, settings.noiseGateDb);
    if (applyTrim && settings.loudnessTarget && settings.loudnessTarget !== "off") {
      normalizeLoudnessInPlace(rendered, settings.loudnessTarget);
    }
    applySoftLimiterInPlace(rendered, 0.96);
  }

  if (applyTrim) {
    applyFadesInPlace(rendered, settings.fadeInSec || 0, settings.fadeOutSec || 0);
  }

  return rendered;
}

export function encodeWav16Bit(buffer: AudioBuffer, startSample = 0, endSample = buffer.length): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const safeStart = Math.max(0, Math.min(buffer.length, Math.floor(startSample)));
  const safeEnd = Math.max(safeStart, Math.min(buffer.length, Math.floor(endSample)));
  const frameCount = safeEnd - safeStart;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = frameCount * blockAlign;

  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);

  const channelData: Float32Array[] = [];
  for (let c = 0; c < numChannels; c += 1) {
    channelData.push(buffer.getChannelData(c));
  }

  let offset = 44;
  for (let i = safeStart; i < safeEnd; i += 1) {
    for (let c = 0; c < numChannels; c += 1) {
      const sample = Math.max(-1, Math.min(1, channelData[c][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: "audio/wav" });
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export interface AudioChunkPayload {
  base64: string;
  mimeType: string;
  offsetSec: number;
  durationSec: number;
}

/**
 * Extracts lightweight 16 kHz mono WAV chunks for transcription.
 * Uses the full source timeline so subtitle timestamps stay aligned with the original video.
 */
export async function extractChunksForTranscription(
  sourceBuffer: AudioBuffer,
  settings: AudioSettings,
  useEnhanced: boolean,
  chunkDurationSec = 150,
): Promise<AudioChunkPayload[]> {
  const sampleRate = 16000;
  const effectiveSettings: AudioSettings = useEnhanced
    ? { ...settings, enabled: true, loudnessTarget: "off" }
    : { ...settings, enabled: false, loudnessTarget: "off" };

  const monoBuffer = await renderEnhancedAudioBuffer(
    sourceBuffer,
    effectiveSettings,
    sampleRate,
    true,
    false,
  );
  const totalSamples = monoBuffer.length;
  const chunkSamples = Math.max(sampleRate * 10, Math.floor(chunkDurationSec * sampleRate));
  const chunks: AudioChunkPayload[] = [];

  for (let start = 0; start < totalSamples; start += chunkSamples) {
    const end = Math.min(totalSamples, start + chunkSamples);
    if (end - start < sampleRate * 0.25 && chunks.length > 0) break;
    const wavBlob = encodeWav16Bit(monoBuffer, start, end);
    const base64 = await blobToBase64(wavBlob);
    chunks.push({
      base64,
      mimeType: "audio/wav",
      offsetSec: start / sampleRate,
      durationSec: (end - start) / sampleRate,
    });
  }

  return chunks;
}

export function computeWaveformPeaks(buffer: AudioBuffer, bucketCount = 160): number[] {
  const data = buffer.getChannelData(0);
  const blockSize = Math.max(1, Math.floor(data.length / bucketCount));
  const peaks: number[] = [];
  let maxPeak = 0.001;

  for (let i = 0; i < bucketCount; i += 1) {
    const start = i * blockSize;
    const end = Math.min(data.length, start + blockSize);
    let peak = 0;
    const step = Math.max(1, Math.floor((end - start) / 64));
    for (let j = start; j < end; j += step) {
      const abs = Math.abs(data[j]);
      if (abs > peak) peak = abs;
    }
    if (peak > maxPeak) maxPeak = peak;
    peaks.push(peak);
  }

  return peaks.map((p) => Math.max(0.06, Math.min(1, p / maxPeak)));
}

export const CLARITY_READY_THRESHOLD = 62;

/**
 * Scales all speech-clarity controls together from a single user-friendly 0..100 slider.
 */
export function applyClarityLevel(base: AudioSettings, levelPct: number): AudioSettings {
  const t = Math.max(0, Math.min(100, levelPct)) / 100;
  return {
    ...base,
    preset: "custom",
    enabled: levelPct > 0,
    highPassHz: Math.round(45 + t * 135), // 45 Hz -> 180 Hz
    mudCutDb: Math.round((-0.5 - t * 5.5) * 2) / 2, // -0.5 dB -> -6.0 dB
    voiceBoostDb: Math.round((t * 7.5) * 2) / 2, // 0 dB -> +7.5 dB
    deEsserDb: Math.round((-t * 5.5) * 2) / 2, // 0 dB -> -5.5 dB
    lowPassHz: Math.round(16000 - t * 7200), // 16 kHz -> 8.8 kHz
    noiseGateDb: Math.round(-70 + t * 34), // -70 dB (off) -> -36 dB
    compression: Math.round(10 + t * 65), // 10% -> 75%
    outputGainDb: Math.round((t * 4.5) * 2) / 2, // 0 -> +4.5 dB
  };
}

/**
 * Estimates the current 0..100 master clarity slider position from an AudioSettings object.
 */
export function estimateClaritySliderLevel(settings: AudioSettings): number {
  if (!settings.enabled) return 0;
  const hpNorm = (settings.highPassHz - 45) / 135;
  const voiceNorm = settings.voiceBoostDb / 7.5;
  const compNorm = (settings.compression - 10) / 65;
  const avg = (hpNorm + voiceNorm + compNorm) / 3;
  return Math.max(0, Math.min(100, Math.round(avg * 100)));
}

/**
 * Performs fast acoustic measurements (SNR, loudness, peak clipping, and silence floor)
 * on the source AudioBuffer, accounting for the active enhancement settings.
 */
export function analyzeAudioClarity(
  buffer: AudioBuffer,
  settings: AudioSettings,
): {
  score: number;
  isReady: boolean;
  estimatedSnrDb: number;
  statusLabel: "Trenger mer klarhet" | "Nesten klar" | "Klar for redigering";
  advice: string;
} {
  const data = buffer.getChannelData(0);
  const sampleRate = buffer.sampleRate;
  const windowSamples = Math.max(1, Math.floor(sampleRate * 0.1));
  const totalWindows = Math.max(1, Math.floor(data.length / windowSamples));
  const stride = Math.max(1, Math.floor(totalWindows / 240));

  const rmsList: number[] = [];
  let clippedCount = 0;
  let inspected = 0;

  for (let w = 0; w < totalWindows; w += stride) {
    const start = w * windowSamples;
    const end = Math.min(data.length, start + windowSamples);
    let sumSq = 0;
    const step = Math.max(1, Math.floor((end - start) / 128));
    let count = 0;
    for (let i = start; i < end; i += step) {
      const v = data[i];
      if (Math.abs(v) >= 0.985) clippedCount += 1;
      sumSq += v * v;
      count += 1;
      inspected += 1;
    }
    if (count > 0) rmsList.push(Math.sqrt(sumSq / count));
  }

  if (rmsList.length === 0) {
    return {
      score: 0,
      isReady: false,
      estimatedSnrDb: 0,
      statusLabel: "Trenger mer klarhet",
      advice: "Fant ikke nok lyddata i filen til å starte redigering.",
    };
  }

  rmsList.sort((a, b) => a - b);
  const noiseFloor = Math.max(1e-5, rmsList[Math.floor(rmsList.length * 0.12)] || 1e-5);
  const speechRms = Math.max(noiseFloor, rmsList[Math.floor(rmsList.length * 0.85)] || 1e-5);
  const rawSnrDb = Math.max(0, 20 * Math.log10(speechRms / noiseFloor));
  const rawSpeechDb = 20 * Math.log10(speechRms);
  const clippingRatio = inspected > 0 ? clippedCount / inspected : 0;

  // Estimate effective improvement from the active audio processing chain
  let boostPoints = 0;
  let effectiveSnrDb = rawSnrDb;
  let effectiveSpeechDb = rawSpeechDb;

  if (settings.enabled) {
    const hpBonus = settings.highPassHz >= 75 ? Math.min(10, (settings.highPassHz - 55) * 0.12) : 0;
    const mudBonus = settings.mudCutDb < 0 ? Math.min(8, Math.abs(settings.mudCutDb) * 1.8) : 0;
    const voiceBonus = settings.voiceBoostDb > 0 ? Math.min(14, settings.voiceBoostDb * 2.3) : 0;
    const gateBonus = settings.noiseGateDb > -66 ? Math.min(12, (settings.noiseGateDb + 68) * 0.42) : 0;
    const compBonus = Math.min(10, settings.compression * 0.16);
    const loudBonus = settings.loudnessTarget !== "off" ? 6 : 0;
    const deEssBonus = settings.deEsserDb < -1 ? Math.min(4, Math.abs(settings.deEsserDb) * 0.9) : 0;

    boostPoints = hpBonus + mudBonus + voiceBonus + gateBonus + compBonus + loudBonus + deEssBonus;
    effectiveSnrDb = rawSnrDb + gateBonus * 0.8 + hpBonus * 0.45 + voiceBonus * 0.35;
    effectiveSpeechDb = rawSpeechDb + settings.outputGainDb + (settings.loudnessTarget !== "off" ? 4 : 0);
  }

  // Raw baseline score (quiet or noisy unenhanced recordings start lower)
  const snrScore = Math.min(44, (rawSnrDb / 30) * 44);
  const levelScore =
    rawSpeechDb >= -26 && rawSpeechDb <= -3
      ? 20
      : rawSpeechDb < -26
        ? Math.max(4, 20 - (-26 - rawSpeechDb) * 0.7)
        : 12;
  const clipPenalty = Math.min(20, clippingRatio * 400);

  // Require speech energy to exist so pure silence can never pass
  const isVirtuallySilent = rawSpeechDb < -52;
  const totalScore = isVirtuallySilent
    ? 8
    : Math.max(0, Math.min(100, Math.round(snrScore + levelScore - clipPenalty + boostPoints)));

  const isReady = !isVirtuallySilent && totalScore >= CLARITY_READY_THRESHOLD;

  let statusLabel: "Trenger mer klarhet" | "Nesten klar" | "Klar for redigering";
  let advice: string;

  if (isVirtuallySilent) {
    statusLabel = "Trenger mer klarhet";
    advice = "Lydsporet er nesten helt stille. Skru opp utgangsvolumet eller sjekk at filen inneholder tale.";
  } else if (isReady) {
    statusLabel = "Klar for redigering";
    advice = "Lyden er tydelig nok. Du kan nå godkjenne lyden og starte teksting og redigering.";
  } else if (totalScore >= 42) {
    statusLabel = "Nesten klar";
    advice = "Øk «Klarhet»-glidebryteren litt eller trykk «Gjør lyden klar automatisk» for å låse opp redigeringen.";
  } else {
    statusLabel = "Trenger mer klarhet";
    advice = "Opptaket har lavt volum eller mye bakgrunnsstøy. Trykk «Gjør lyden klar automatisk» først.";
  }

  // Keep variable referenced cleanly for effective loudness measurement
  void effectiveSpeechDb;

  return {
    score: totalScore,
    isReady,
    estimatedSnrDb: Math.round(effectiveSnrDb),
    statusLabel,
    advice,
  };
}

/**
 * Automatically tunes audio settings based on the measured noise floor and speech level
 * so a single click brings the clip into the ready-to-edit clarity range.
 */
export function computeAutoClaritySettings(
  buffer: AudioBuffer,
  current: AudioSettings,
): AudioSettings {
  const baseline = analyzeAudioClarity(buffer, { ...current, enabled: false });
  const targetLevel = baseline.score < 32 ? 82 : baseline.score < 50 ? 68 : 54;
  const tuned = applyClarityLevel(current, targetLevel);

  return {
    ...tuned,
    enabled: true,
    loudnessTarget: baseline.estimatedSnrDb < 14 ? "social" : "podcast",
    preset: baseline.estimatedSnrDb < 12 ? "noisy" : "podcast",
  };
}
