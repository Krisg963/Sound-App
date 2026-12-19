/**
 * Real STFT spectral subtraction + Wiener-style voice isolation for extreme noisy recordings.
 * Uses a pure TypeScript radix-2 Cooley-Tukey FFT with Hann window and 75% overlap-add.
 */

function fftInPlace(re: Float32Array, im: Float32Array, inverse: boolean): void {
  const n = re.length;
  // Bit-reversal permutation
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const angle = ((inverse ? 2 : -2) * Math.PI) / len;
    const wLenRe = Math.cos(angle);
    const wLenIm = Math.sin(angle);

    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let j = 0; j < half; j += 1) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + half] * wRe - im[i + j + half] * wIm;
        const vIm = re[i + j + half] * wIm + im[i + j + half] * wRe;

        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;

        const nextWRe = wRe * wLenRe - wIm * wLenIm;
        wIm = wRe * wLenIm + wIm * wLenRe;
        wRe = nextWRe;
      }
    }
  }

  if (inverse) {
    const invN = 1 / n;
    for (let i = 0; i < n; i += 1) {
      re[i] *= invN;
      im[i] *= invN;
    }
  }
}

function createHannWindow(size: number): Float32Array {
  const win = new Float32Array(size);
  for (let i = 0; i < size; i += 1) {
    win[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (size - 1)));
  }
  return win;
}

export interface SpectralIsolationOptions {
  /** Isolation intensity 0..100 (higher = more aggressive noise suppression) */
  strength: number;
  /** Optional progress callback (0..100) */
  onProgress?: (pct: number) => void;
}

/**
 * Isolates spoken voice from extreme background noise (traffic, hum, wind, hiss, crowd babble)
 * using automatic noise-floor profiling, Wiener spectral gain, temporal smoothing to avoid
 * musical-noise artifacts, and vocal-band weighting.
 */
export async function runSpectralVoiceIsolation(
  sourceBuffer: AudioBuffer,
  options: SpectralIsolationOptions,
): Promise<AudioBuffer> {
  const strength = Math.max(0.1, Math.min(1, options.strength / 100));
  const sampleRate = sourceBuffer.sampleRate;
  const numChannels = sourceBuffer.numberOfChannels;
  const totalLen = sourceBuffer.length;

  const fftSize = 1024;
  const hopSize = 256; // 75% overlap for artifact-free reconstruction
  const numBins = fftSize / 2 + 1;
  const hannWindow = createHannWindow(fftSize);
  const frameCount = Math.max(1, Math.floor((totalLen - fftSize) / hopSize) + 1);

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const tmpCtx = new AudioCtx();
  const outBuffer = tmpCtx.createBuffer(numChannels, totalLen, sampleRate);
  tmpCtx.close().catch(() => {});

  // Precompute vocal-band emphasis weights per bin (boost speech survival 180 Hz – 4.4 kHz)
  const bandWeight = new Float32Array(numBins);
  for (let b = 0; b < numBins; b += 1) {
    const freq = (b * sampleRate) / fftSize;
    if (freq < 100) {
      bandWeight[b] = 1.65; // Aggressive rumble/wind suppression
    } else if (freq < 180) {
      bandWeight[b] = 1.25;
    } else if (freq <= 4400) {
      bandWeight[b] = 0.85; // Protect core speech formants & intelligibility
    } else if (freq <= 6800) {
      bandWeight[b] = 1.15;
    } else {
      bandWeight[b] = 1.5; // Suppress hiss cleanly
    }
  }

  const oversubtract = 1.1 + strength * 2.1; // 1.1x -> 3.2x
  const spectralFloor = 0.18 - strength * 0.15; // 0.18 -> 0.03 (~ -30 dB)

  const re = new Float32Array(fftSize);
  const im = new Float32Array(fftSize);

  for (let ch = 0; ch < numChannels; ch += 1) {
    const input = sourceBuffer.getChannelData(ch);
    const output = outBuffer.getChannelData(ch);
    const norm = new Float32Array(totalLen);

    // Pass 1: Sample frame energies to find the quietest 16% frames for noise profiling
    const sampleStep = Math.max(1, Math.floor(frameCount / 320));
    const sampledFrames: Array<{ frameIdx: number; energy: number }> = [];
    for (let f = 0; f < frameCount; f += sampleStep) {
      const offset = f * hopSize;
      let energy = 0;
      for (let i = 0; i < fftSize; i += 8) {
        const s = input[offset + i] || 0;
        energy += s * s;
      }
      sampledFrames.push({ frameIdx: f, energy });
    }
    sampledFrames.sort((a, b) => a.energy - b.energy);

    const noiseFramesCount = Math.max(3, Math.min(28, Math.floor(sampledFrames.length * 0.16)));
    const noiseMag = new Float32Array(numBins);

    for (let k = 0; k < noiseFramesCount; k += 1) {
      const offset = sampledFrames[k].frameIdx * hopSize;
      for (let i = 0; i < fftSize; i += 1) {
        re[i] = (input[offset + i] || 0) * hannWindow[i];
        im[i] = 0;
      }
      fftInPlace(re, im, false);
      for (let b = 0; b < numBins; b += 1) {
        noiseMag[b] += Math.hypot(re[b], im[b]);
      }
    }
    for (let b = 0; b < numBins; b += 1) {
      noiseMag[b] /= noiseFramesCount;
    }

    // Pass 2: Spectral Wiener gain with temporal smoothing + overlap-add synthesis
    const prevGain = new Float32Array(numBins);
    prevGain.fill(1);
    const yieldEvery = 140;

    for (let f = 0; f < frameCount; f += 1) {
      const offset = f * hopSize;
      for (let i = 0; i < fftSize; i += 1) {
        re[i] = (input[offset + i] || 0) * hannWindow[i];
        im[i] = 0;
      }

      fftInPlace(re, im, false);

      for (let b = 0; b < numBins; b += 1) {
        const mag = Math.hypot(re[b], im[b]);
        const noiseEst = noiseMag[b] * oversubtract * bandWeight[b];
        const ratio = mag > 1e-8 ? noiseEst / mag : 1;
        const targetGain = Math.max(spectralFloor, 1 - ratio * ratio);
        // Smooth gain over time (faster attack than release to preserve crisp consonants)
        const coeff = targetGain > prevGain[b] ? 0.55 : 0.78;
        const smoothGain = coeff * prevGain[b] + (1 - coeff) * targetGain;
        prevGain[b] = smoothGain;

        re[b] *= smoothGain;
        im[b] *= smoothGain;
        if (b > 0 && b < numBins - 1) {
          const mirror = fftSize - b;
          re[mirror] *= smoothGain;
          im[mirror] *= smoothGain;
        }
      }

      fftInPlace(re, im, true);

      for (let i = 0; i < fftSize; i += 1) {
        const outIdx = offset + i;
        if (outIdx < totalLen) {
          const w = hannWindow[i];
          output[outIdx] += re[i] * w;
          norm[outIdx] += w * w;
        }
      }

      if (f % yieldEvery === 0) {
        const chBase = (ch / numChannels) * 100;
        const chPct = (f / frameCount) * (100 / numChannels);
        options.onProgress?.(Math.min(98, chBase + chPct));
        // Yield briefly to keep UI responsive during heavy denoising
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }

    // Normalize overlap-add energy
    for (let i = 0; i < totalLen; i += 1) {
      if (norm[i] > 1e-4) {
        output[i] /= norm[i];
      }
    }
  }

  // Gentle soft normalization to recover healthy speech level after noise removal
  let maxPeak = 0;
  for (let ch = 0; ch < numChannels; ch += 1) {
    const data = outBuffer.getChannelData(ch);
    for (let i = 0; i < totalLen; i += 1) {
      const abs = Math.abs(data[i]);
      if (abs > maxPeak) maxPeak = abs;
    }
  }
  if (maxPeak > 0.01 && maxPeak < 0.72) {
    const gain = Math.min(2.8, 0.88 / maxPeak);
    for (let ch = 0; ch < numChannels; ch += 1) {
      const data = outBuffer.getChannelData(ch);
      for (let i = 0; i < totalLen; i += 1) {
        data[i] = Math.max(-0.98, Math.min(0.98, data[i] * gain));
      }
    }
  }

  options.onProgress?.(100);
  return outBuffer;
}
