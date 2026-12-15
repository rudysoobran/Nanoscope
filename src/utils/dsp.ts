import {
  CalibrationConfig,
  ChannelConfig,
  DmmFunction,
  DmmStats,
  NanoPinTelemetry,
  ScopeMeasurements,
  TriggerConfig,
} from '../types/instrument';

/**
 * Convert raw 10-bit Arduino Nano ADC value (0..1023) to scaled Volts.
 */
export function adcToVolts(
  rawAdc: number,
  vRef: number,
  probeRatio: number,
  inverted = false
): number {
  const clamped = Math.max(0, Math.min(1023, rawAdc));
  const pinVolts = (clamped / 1023) * vRef;
  const scaled = pinVolts * probeRatio;
  return inverted ? -scaled : scaled;
}

/**
 * Apply AC coupling (removes DC mean component) to a voltage buffer.
 */
export function applyCoupling(samples: Float32Array, coupling: 'DC' | 'AC'): Float32Array {
  if (coupling === 'DC' || samples.length === 0) return samples;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i];
  }
  const mean = sum / samples.length;
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    out[i] = samples[i] - mean;
  }
  return out;
}

/**
 * Compute comprehensive waveform measurements on a voltage buffer.
 */
export function computeScopeMeasurements(
  samples: Float32Array,
  sampleRateHz: number
): ScopeMeasurements {
  const n = samples.length;
  if (n === 0 || sampleRateHz <= 0) {
    return {
      vpp: 0,
      vrms: 0,
      vavg: 0,
      vmin: 0,
      vmax: 0,
      freqHz: 0,
      periodMs: 0,
      dutyPct: 0,
      riseTimeUs: 0,
    };
  }

  let vmin = Infinity;
  let vmax = -Infinity;
  let sum = 0;
  let sumSq = 0;

  for (let i = 0; i < n; i++) {
    const v = samples[i];
    if (v < vmin) vmin = v;
    if (v > vmax) vmax = v;
    sum += v;
    sumSq += v * v;
  }

  const vavg = sum / n;
  const vrms = Math.sqrt(sumSq / n);
  const vpp = vmax - vmin;

  let freqHz = 0;
  let periodMs = 0;
  let dutyPct = 0;
  let riseTimeUs = 0;

  if (vpp > 0.04) {
    const mid = (vmax + vmin) * 0.5;
    const hyst = vpp * 0.08;
    const risingIndices: number[] = [];
    const fallingIndices: number[] = [];
    let state: 'high' | 'low' = samples[0] >= mid ? 'high' : 'low';

    for (let i = 1; i < n; i++) {
      const prev = samples[i - 1];
      const curr = samples[i];
      if (state === 'low' && curr >= mid + hyst) {
        const denom = curr - prev;
        const frac = denom !== 0 ? (mid - prev) / denom : 0;
        risingIndices.push(i - 1 + Math.max(0, Math.min(1, frac)));
        state = 'high';
      } else if (state === 'high' && curr <= mid - hyst) {
        const denom = prev - curr;
        const frac = denom !== 0 ? (prev - mid) / denom : 0;
        fallingIndices.push(i - 1 + Math.max(0, Math.min(1, frac)));
        state = 'low';
      }
    }

    if (risingIndices.length >= 2) {
      let totalPeriodSamples = 0;
      for (let k = 1; k < risingIndices.length; k++) {
        totalPeriodSamples += risingIndices[k] - risingIndices[k - 1];
      }
      const avgPeriodSamples = totalPeriodSamples / (risingIndices.length - 1);
      if (avgPeriodSamples > 0) {
        freqHz = sampleRateHz / avgPeriodSamples;
        periodMs = (avgPeriodSamples / sampleRateHz) * 1000;
      }

      let highSum = 0;
      let pairCount = 0;
      let fIdx = 0;
      for (let r = 0; r < risingIndices.length - 1; r++) {
        const rPos = risingIndices[r];
        const nextRPos = risingIndices[r + 1];
        while (fIdx < fallingIndices.length && fallingIndices[fIdx] <= rPos) {
          fIdx++;
        }
        if (fIdx < fallingIndices.length && fallingIndices[fIdx] < nextRPos) {
          highSum += (fallingIndices[fIdx] - rPos) / (nextRPos - rPos);
          pairCount++;
        }
      }
      if (pairCount > 0) {
        dutyPct = (highSum / pairCount) * 100;
      }
    }

    if (risingIndices.length >= 1) {
      const targetCenter = Math.floor(risingIndices[0]);
      const low10 = vmin + vpp * 0.1;
      const high90 = vmin + vpp * 0.9;
      let t10 = -1;
      let t90 = -1;
      const searchStart = Math.max(0, targetCenter - 20);
      const searchEnd = Math.min(n - 1, targetCenter + 20);
      for (let i = searchStart; i <= searchEnd; i++) {
        if (t10 < 0 && samples[i] >= low10) t10 = i;
        if (t10 >= 0 && samples[i] >= high90) {
          t90 = i;
          break;
        }
      }
      if (t10 >= 0 && t90 > t10) {
        riseTimeUs = ((t90 - t10) / sampleRateHz) * 1_000_000;
      }
    }
  }

  return {
    vpp,
    vrms,
    vavg,
    vmin,
    vmax,
    freqHz,
    periodMs,
    dutyPct,
    riseTimeUs,
  };
}

/**
 * Find trigger crossing sample index with sub-sample linear interpolation.
 */
export function findTriggerIndex(
  samples: Float32Array,
  trigger: TriggerConfig,
  minSearchIdx: number,
  maxSearchIdx: number
): { index: number; triggered: boolean } {
  const start = Math.max(1, minSearchIdx);
  const end = Math.min(samples.length - 2, maxSearchIdx);
  const lvl = trigger.levelVolts;

  for (let i = start; i <= end; i++) {
    const prev = samples[i - 1];
    const curr = samples[i];
    if (trigger.slope === 'rising') {
      if (prev < lvl && curr >= lvl) {
        const denom = curr - prev;
        const frac = denom !== 0 ? (lvl - prev) / denom : 0;
        return { index: i - 1 + frac, triggered: true };
      }
    } else {
      if (prev > lvl && curr <= lvl) {
        const denom = prev - curr;
        const frac = denom !== 0 ? (prev - lvl) / denom : 0;
        return { index: i - 1 + frac, triggered: true };
      }
    }
  }

  return { index: start, triggered: false };
}

const E24_BASE = [
  1.0, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2.0, 2.2, 2.4, 2.7, 3.0,
  3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1,
];

export function nearestE24Resistor(ohms: number): string {
  if (!isFinite(ohms) || ohms <= 0.5) return '--';
  const exp = Math.floor(Math.log10(ohms));
  const pow = Math.pow(10, exp);
  const norm = ohms / pow;
  let best = E24_BASE[0];
  let bestDiff = Infinity;
  for (const cand of [...E24_BASE, 10]) {
    const d = Math.abs(cand - norm);
    if (d < bestDiff) {
      bestDiff = d;
      best = cand;
    }
  }
  return formatResistance(best * pow);
}

/**
 * Compute Digital Multimeter readout from raw ADC buffer + active channel & calibration,
 * plus live Arduino Nano analog and digital pin telemetry.
 */
export function computeDmmStats(
  rawSamples: Int16Array,
  otherRawSamples: Int16Array,
  dmmFunc: DmmFunction,
  channel: ChannelConfig,
  calibration: CalibrationConfig,
  relOffset: number | null,
  hardwareD7Short?: boolean | null,
  beepEnabled = true
): DmmStats {
  const n = rawSamples.length;
  const emptyPins: NanoPinTelemetry = {
    a0Raw: 0,
    a0Volts: 0,
    a1Raw: 0,
    a1Volts: 0,
    d4State: 'HIGH-Z',
    d5State: 'HIGH-Z',
    d7Sense: 'HIGH (OPEN)',
    d8Buzzer: 'OFF',
    d13Led: 'OFF',
  };

  if (n === 0) {
    return {
      primaryValue: 0,
      unit: 'V DC',
      secondaryLabel: 'No signal',
      tertiaryLabel: '',
      min: 0,
      max: 0,
      avg: 0,
      vpp: 0,
      vrms: 0,
      freqHz: 0,
      dutyPct: 0,
      continuityShort: false,
      overload: false,
      rawAdc: 0,
      barPercent: 0,
      pinTelemetry: emptyPins,
    };
  }

  const volts = new Float32Array(n);
  let rawSum = 0;
  for (let i = 0; i < n; i++) {
    rawSum += rawSamples[i];
    volts[i] = adcToVolts(rawSamples[i], calibration.vRefVolts, channel.probeRatio, false);
  }
  const latestRaw = rawSamples[n - 1];
  const otherLatestRaw = otherRawSamples.length > 0 ? otherRawSamples[otherRawSamples.length - 1] : 0;
  const avgRaw = rawSum / n;
  const scopeMeas = computeScopeMeasurements(volts, calibration.sampleRateHz);

  // AC True-RMS (remove DC offset first)
  let acSumSq = 0;
  for (let i = 0; i < n; i++) {
    const ac = volts[i] - scopeMeas.vavg;
    acSumSq += ac * ac;
  }
  const acRms = Math.sqrt(acSumSq / n);

  const offset = relOffset ?? 0;
  let primaryValue = scopeMeas.vavg;
  let unit = 'V DC';
  let secondaryLabel = `ADC ${Math.round(avgRaw)} / 1023`;
  let tertiaryLabel = `Step ${(calibration.vRefVolts * 1000 / 1023).toFixed(2)} mV/LSB`;
  let continuityShort = false;
  let overload = latestRaw >= 1022;
  let barPercent = 0;

  const maxSpanVolts = calibration.vRefVolts * channel.probeRatio;
  const activeRefOhms =
    calibration.ohmRangePin === 'D5-100k' ? 100000 : calibration.refResistorOhms;

  switch (dmmFunc) {
    case 'dc-volts': {
      primaryValue = scopeMeas.vavg - offset;
      unit = Math.abs(primaryValue) < 1 && maxSpanVolts <= 5 ? 'mV DC' : 'V DC';
      if (unit === 'mV DC') {
        primaryValue *= 1000;
      }
      secondaryLabel = `True-RMS ${scopeMeas.vrms.toFixed(3)} V · Raw ${Math.round(avgRaw)}`;
      tertiaryLabel = `${channel.probeRatio}× Divider · ${(
        (calibration.vRefVolts * channel.probeRatio * 1000) /
        1023
      ).toFixed(1)} mV/step`;
      barPercent = Math.min(100, Math.max(0, (scopeMeas.vavg / maxSpanVolts) * 100));
      break;
    }

    case 'ac-volts': {
      let acApprox = acRms;
      if (calibration.acTopology === 'pp-sine') {
        // Peak-to-peak sinusoidal approximation: Vrms = Vpp / (2 * sqrt(2))
        acApprox = scopeMeas.vpp / (2 * Math.SQRT2);
        tertiaryLabel = `Sine Approx (Vpp/2√2) · Vpp ${scopeMeas.vpp.toFixed(2)} V`;
      } else if (calibration.acTopology === 'rectified-diode') {
        // Half-wave diode rectifier + smoothing capacitor approximation (+0.65V Vf compensation)
        const vPeak = scopeMeas.vmax > 0.05 ? scopeMeas.vmax + 0.65 * channel.probeRatio : 0;
        acApprox = vPeak / Math.SQRT2;
        tertiaryLabel = `Diode-Rectified (+0.65V Vf) · Vpk ${vPeak.toFixed(2)} V`;
      } else {
        // Mid-rail DC biased True-RMS
        tertiaryLabel = `Biased True-RMS · DC Bias ${scopeMeas.vavg.toFixed(2)} V`;
      }

      primaryValue = acApprox - offset;
      unit = Math.abs(primaryValue) < 1 ? 'mV AC' : 'V AC';
      if (unit === 'mV AC') {
        primaryValue *= 1000;
      }
      secondaryLabel = `Vpp ${scopeMeas.vpp.toFixed(3)} V · Freq ${formatFrequency(scopeMeas.freqHz)}`;
      barPercent = Math.min(100, Math.max(0, (acApprox / (maxSpanVolts * 0.5)) * 100));
      break;
    }

    case 'ohms': {
      // Voltage divider energized by D4 (10k) or D5 (100k): D_pin -- R_ref -- A0 -- R_x -- GND
      const vPin = (avgRaw / 1023) * calibration.vRefVolts;
      const denom = calibration.vRefVolts - vPin;
      if (denom <= 0.008 || avgRaw >= 1018) {
        primaryValue = Infinity;
        unit = 'Ω';
        overload = true;
        secondaryLabel = `Open circuit (OL) · ${calibration.ohmRangePin} (${formatResistance(activeRefOhms)})`;
        tertiaryLabel = 'Nearest E24: --';
        barPercent = 100;
      } else {
        const rx = (activeRefOhms * vPin) / denom - offset;
        const clampedRx = Math.max(0, rx);
        if (clampedRx >= 1_000_000) {
          primaryValue = clampedRx / 1_000_000;
          unit = 'MΩ';
        } else if (clampedRx >= 1000) {
          primaryValue = clampedRx / 1000;
          unit = 'kΩ';
        } else {
          primaryValue = clampedRx;
          unit = 'Ω';
        }
        overload = false;
        secondaryLabel = `V_A0 ${vPin.toFixed(3)} V · ${calibration.ohmRangePin} (${formatResistance(activeRefOhms)})`;
        tertiaryLabel = `Nearest E24: ${nearestE24Resistor(clampedRx)}`;
        barPercent = Math.min(100, (vPin / calibration.vRefVolts) * 100);
      }
      break;
    }

    case 'continuity': {
      const vPin = (avgRaw / 1023) * calibration.vRefVolts;
      const denom = calibration.vRefVolts - vPin;
      const rx = denom > 0.005 ? (activeRefOhms * vPin) / denom : Infinity;
      const analogShort = rx <= calibration.continuityThresholdOhms;
      continuityShort = hardwareD7Short === true || analogShort;

      if (rx < 2000) {
        primaryValue = rx;
        unit = 'Ω';
        overload = false;
      } else {
        primaryValue = vPin;
        unit = 'V Vf';
        overload = vPin >= calibration.vRefVolts * 0.98;
      }
      secondaryLabel = continuityShort
        ? `SHORT (< ${calibration.continuityThresholdOhms} Ω) · D8 Buzzer Active`
        : `OPEN · Threshold < ${calibration.continuityThresholdOhms} Ω`;
      tertiaryLabel = `D7 Pullup: ${continuityShort ? 'LOW (0V)' : 'HIGH (5V)'} · Diode Vf: ${vPin.toFixed(3)} V`;
      barPercent = continuityShort ? 100 : Math.min(100, (vPin / calibration.vRefVolts) * 100);
      break;
    }

    case 'current': {
      const vPin = (avgRaw / 1023) * calibration.vRefVolts;
      let amps = 0;
      if (calibration.currentSensorMode === 'shunt') {
        amps = vPin / Math.max(0.001, calibration.shuntResistorOhms);
        secondaryLabel = `Shunt ${calibration.shuntResistorOhms} Ω · Drop ${(vPin * 1000).toFixed(1)} mV`;
      } else {
        const zeroPoint = calibration.vRefVolts * 0.5;
        const mvPerAmp =
          calibration.currentSensorMode === 'acs712-5a'
            ? 0.185
            : calibration.currentSensorMode === 'acs712-20a'
            ? 0.1
            : 0.066;
        amps = (vPin - zeroPoint) / mvPerAmp;
        secondaryLabel = `${calibration.currentSensorMode.toUpperCase()} · Zero ${zeroPoint.toFixed(2)} V`;
      }
      const adjustedAmps = amps - offset;
      if (Math.abs(adjustedAmps) < 1) {
        primaryValue = adjustedAmps * 1000;
        unit = 'mA';
      } else {
        primaryValue = adjustedAmps;
        unit = 'A';
      }
      overload = latestRaw >= 1022;
      tertiaryLabel = `Pin A0 ${vPin.toFixed(3)} V · Power ${(vPin * Math.abs(amps) * 1000).toFixed(1)} mW`;
      barPercent = Math.min(100, Math.abs(vPin / calibration.vRefVolts) * 100);
      break;
    }

    case 'frequency': {
      const f = scopeMeas.freqHz - offset;
      if (f >= 1000) {
        primaryValue = f / 1000;
        unit = 'kHz';
      } else {
        primaryValue = Math.max(0, f);
        unit = 'Hz';
      }
      overload = false;
      secondaryLabel = `Duty ${scopeMeas.dutyPct.toFixed(1)}% · Period ${
        scopeMeas.periodMs > 0 ? `${scopeMeas.periodMs.toFixed(2)} ms` : '--'
      }`;
      tertiaryLabel = `Rise ${scopeMeas.riseTimeUs > 0 ? `${scopeMeas.riseTimeUs.toFixed(0)} µs` : '--'} · Vpp ${scopeMeas.vpp.toFixed(2)} V`;
      barPercent = Math.min(100, Math.max(0, scopeMeas.dutyPct));
      break;
    }
  }

  const a0RawVal = channel.id === 'CH1' ? Math.round(avgRaw) : otherLatestRaw;
  const a1RawVal = channel.id === 'CH2' ? Math.round(avgRaw) : otherLatestRaw;

  const pinTelemetry: NanoPinTelemetry = {
    a0Raw: a0RawVal,
    a0Volts: (a0RawVal / 1023) * calibration.vRefVolts,
    a1Raw: a1RawVal,
    a1Volts: (a1RawVal / 1023) * calibration.vRefVolts,
    d4State:
      (dmmFunc === 'ohms' || dmmFunc === 'continuity') && calibration.ohmRangePin === 'D4-10k'
        ? 'HIGH (5V)'
        : 'HIGH-Z',
    d5State:
      (dmmFunc === 'ohms' || dmmFunc === 'continuity') && calibration.ohmRangePin === 'D5-100k'
        ? 'HIGH (5V)'
        : 'HIGH-Z',
    d7Sense: continuityShort ? 'LOW (SHORT)' : 'HIGH (OPEN)',
    d8Buzzer:
      dmmFunc === 'continuity' && continuityShort && beepEnabled ? 'TONE 2.35kHz' : 'OFF',
    d13Led: dmmFunc === 'continuity' && continuityShort ? 'ON' : 'OFF',
  };

  return {
    primaryValue,
    unit,
    secondaryLabel,
    tertiaryLabel,
    min: scopeMeas.vmin,
    max: scopeMeas.vmax,
    avg: scopeMeas.vavg,
    vpp: scopeMeas.vpp,
    vrms: scopeMeas.vrms,
    freqHz: scopeMeas.freqHz,
    dutyPct: scopeMeas.dutyPct,
    continuityShort,
    overload,
    rawAdc: Math.round(avgRaw),
    barPercent,
    pinTelemetry,
  };
}

export function formatResistance(ohms: number): string {
  if (!isFinite(ohms)) return 'OL';
  if (ohms >= 1_000_000) return `${(ohms / 1_000_000).toFixed(2)} MΩ`;
  if (ohms >= 1000) return `${(ohms / 1000).toFixed(1)} kΩ`;
  return `${ohms.toFixed(1)} Ω`;
}

export function formatFrequency(hz: number): string {
  if (hz <= 0 || !isFinite(hz)) return '-- Hz';
  if (hz >= 1000) return `${(hz / 1000).toFixed(2)} kHz`;
  return `${hz.toFixed(1)} Hz`;
}

/**
 * Radix-2 Cooley-Tukey FFT with Hann windowing.
 */
export function computeFFT(
  samples: Float32Array,
  sampleRateHz: number,
  fftSize = 512
): { magnitudesDb: Float32Array; freqsHz: Float32Array; peakFreqHz: number; peakDb: number } {
  const N = fftSize;
  const real = new Float32Array(N);
  const imag = new Float32Array(N);

  const len = Math.min(samples.length, N);
  const offset = Math.max(0, samples.length - N);

  let mean = 0;
  for (let i = 0; i < len; i++) {
    mean += samples[offset + i];
  }
  mean = len > 0 ? mean / len : 0;

  for (let i = 0; i < len; i++) {
    const win = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (len - 1)));
    real[i] = (samples[offset + i] - mean) * win;
  }

  let j = 0;
  for (let i = 0; i < N; i++) {
    if (i < j) {
      const tr = real[i];
      real[i] = real[j];
      real[j] = tr;
      const ti = imag[i];
      imag[i] = imag[j];
      imag[j] = ti;
    }
    let m = N >> 1;
    while (m >= 1 && j >= m) {
      j -= m;
      m >>= 1;
    }
    j += m;
  }

  for (let size = 2; size <= N; size <<= 1) {
    const half = size >> 1;
    const angleStep = (-2 * Math.PI) / size;
    for (let i = 0; i < N; i += size) {
      for (let k = 0; k < half; k++) {
        const angle = k * angleStep;
        const wr = Math.cos(angle);
        const wi = Math.sin(angle);
        const idx1 = i + k;
        const idx2 = idx1 + half;
        const tr = wr * real[idx2] - wi * imag[idx2];
        const ti = wr * imag[idx2] + wi * real[idx2];
        real[idx2] = real[idx1] - tr;
        imag[idx2] = imag[idx1] - ti;
        real[idx1] += tr;
        imag[idx1] += ti;
      }
    }
  }

  const bins = N >> 1;
  const magnitudesDb = new Float32Array(bins);
  const freqsHz = new Float32Array(bins);
  let peakFreqHz = 0;
  let peakDb = -120;

  for (let k = 0; k < bins; k++) {
    const mag = (2 * Math.sqrt(real[k] * real[k] + imag[k] * imag[k])) / N;
    const db = 20 * Math.log10(Math.max(mag, 1e-5));
    magnitudesDb[k] = db;
    freqsHz[k] = (k * sampleRateHz) / N;
    if (k > 1 && db > peakDb) {
      peakDb = db;
      peakFreqHz = freqsHz[k];
    }
  }

  return { magnitudesDb, freqsHz, peakFreqHz, peakDb };
}
