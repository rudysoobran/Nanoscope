import {
  CalibrationConfig,
  DmmFunction,
  FunctionGeneratorConfig,
  ProbeRatio,
  SimWaveform,
  SimulatorConfig,
} from '../types/instrument';

/**
 * Generates authentic 10-bit quantized Arduino Nano ADC frames (0..1023)
 * for immediate bench testing without physical hardware attached.
 * When Function Generator + routeToCh2Sim is enabled, CH2 (A1) renders
 * the live Sine/Square generator output (with ULN2003 amplification modeling).
 */
export function generateSimulatedAdcPair(
  sampleIndex: number,
  sampleRateHz: number,
  calibration: CalibrationConfig,
  config: SimulatorConfig,
  dmmFunc: DmmFunction,
  funcGen?: FunctionGeneratorConfig,
  ch2ProbeRatio: ProbeRatio = 1
): { rawA0: number; rawA1: number } {
  const t = sampleIndex / sampleRateHz;
  const vRef = calibration.vRefVolts;
  const activeRref =
    calibration.ohmRangePin === 'D5-100k' ? 100000 : calibration.refResistorOhms;

  let v1: number;
  if (dmmFunc === 'ohms') {
    v1 = vRef * (config.simResistanceOhms / (activeRref + config.simResistanceOhms));
    v1 += (Math.random() - 0.5) * (config.noiseMv / 1000) * 0.35;
  } else if (dmmFunc === 'continuity') {
    const rx = config.simContinuityShort ? 4.2 : 47000;
    v1 = vRef * (rx / (activeRref + rx));
    v1 += (Math.random() - 0.5) * (config.noiseMv / 1000) * 0.25;
  } else if (dmmFunc === 'ac-volts') {
    if (calibration.acTopology === 'rectified-diode') {
      const peakAfterDiode = Math.max(0.2, config.ch1AmpVolts * 0.5 - 0.65);
      const ripple = 0.08 * Math.sin(2 * Math.PI * 60 * t);
      v1 = peakAfterDiode + ripple;
    } else {
      const freq = config.ch1Waveform === 'sine' ? config.ch1FreqHz : 60;
      v1 = 2.5 + config.ch1AmpVolts * 0.5 * Math.sin(2 * Math.PI * freq * t);
    }
    v1 += (Math.random() - 0.5) * 2 * (config.noiseMv / 1000);
  } else {
    v1 = evaluateWaveform(
      t,
      config.ch1Waveform,
      config.ch1FreqHz,
      config.ch1AmpVolts,
      config.ch1OffsetVolts,
      config.ch1DutyPct
    );
    v1 += (Math.random() - 0.5) * 2 * (config.noiseMv / 1000);
  }

  let v2Pin: number;
  if (funcGen && funcGen.enabled && funcGen.routeToCh2Sim) {
    const outVolts = evaluateFuncGenWithUln2003(t, funcGen, vRef);
    // Scale down by external CH2 probe divider so e.g. 12V ULN2003 output fits into 0..5V A1 pin
    v2Pin = outVolts / ch2ProbeRatio;
    v2Pin += (Math.random() - 0.5) * (config.noiseMv / 1000) * 0.5;
  } else {
    v2Pin = evaluateWaveform(
      t,
      config.ch2Waveform,
      config.ch2FreqHz,
      config.ch2AmpVolts,
      config.ch2OffsetVolts,
      config.ch2DutyPct
    );
    v2Pin += (Math.random() - 0.5) * 2 * (config.noiseMv / 1000);
  }

  const rawA0 = Math.max(0, Math.min(1023, Math.round((v1 / vRef) * 1023)));
  const rawA1 = Math.max(0, Math.min(1023, Math.round((v2Pin / vRef) * 1023)));

  return { rawA0, rawA1 };
}

/**
 * Models the Arduino Nano Function Generator (D9 Square / D10 PWM-filtered Sine / D9-D12 Stepper)
 * driven through a ULN2003 Stepper Motor Driver Module (IN1-IN4 -> OUT1-OUT4 + JST-XH VCC).
 */
function evaluateFuncGenWithUln2003(
  t: number,
  fg: FunctionGeneratorConfig,
  vRef: number
): number {
  const freq = Math.max(1, fg.frequencyHz);
  const phase = (t * freq) % 1;
  const ampScale = Math.max(0.1, Math.min(1, fg.amplitudePct / 100));

  if (fg.waveform === 'stepper') {
    // 4-phase full-step (4 states) or half-step (8 states) coil waveform on OUT1 (JST Pin 1)
    const numStates = fg.stepperHalfStep ? 8 : 4;
    const rawStep = Math.floor((t * freq) % numStates);
    const step = fg.stepperDir === 'cw' ? rawStep : (numStates - 1 - rawStep);
    // In half-step, coil A (OUT1) is energized for 3 of 8 steps; in full-step, 2 of 4 steps
    const coilOn = fg.stepperHalfStep
      ? step === 0 || step === 1 || step === 7
      : step === 0 || step === 1;

    if (!fg.ulnEnabled) {
      return coilOn ? vRef : 0;
    }
    const vSat = 0.85;
    const vHigh = Math.max(vSat + 0.5, fg.ulnSupplyVolts);
    // ULN2003 stepper module pulls OUTx LOW (~0.85V) when coil/LED is energized, HIGH (+V_supply) when off
    return coilOn ? vSat : vHigh;
  }

  if (!fg.ulnEnabled) {
    // Direct 0..5V Nano pin output
    if (fg.waveform === 'sine') {
      // RC low-pass filtered PWM sine centered at vRef/2
      const mid = vRef * 0.5;
      const swing = vRef * 0.48 * ampScale;
      // Subtle 31.25kHz PWM residual ripple
      const ripple = 0.025 * Math.sin(2 * Math.PI * 16000 * t);
      return mid + swing * Math.sin(2 * Math.PI * freq * t) + ripple;
    } else {
      const duty = Math.max(0.05, Math.min(0.95, fg.dutyPct / 100));
      return phase < duty ? vRef * ampScale : 0;
    }
  }

  // ULN2003 Stepper Driver Module Stage:
  // Open-collector output swings from V_CE(sat) (~0.85V) up to V_supply (via JST Pin 5 / pull-up)
  const vSat = 0.85;
  const vHigh = Math.max(vSat + 0.5, fg.ulnSupplyVolts);
  const effectiveSwing = (vHigh - vSat) * ampScale;

  if (fg.waveform === 'sine') {
    // High-freq PWM -> Module IN2 -> OUT2 (+ 1k pull-up to JST Pin 5 + 100nF RC LPF)
    const sign = fg.ulnInvertCompensate ? 1 : -1;
    const mid = vSat + effectiveSwing * 0.5;
    const ripple = 0.04 * (vHigh / 12) * Math.sin(2 * Math.PI * 12000 * t);
    return mid + sign * (effectiveSwing * 0.48) * Math.sin(2 * Math.PI * freq * t) + ripple;
  } else {
    // Square wave -> Module IN1 -> OUT1 (+ pull-up to JST Pin 5)
    const duty = Math.max(0.05, Math.min(0.95, fg.dutyPct / 100));
    const pinHigh = phase < duty;
    const outHigh = fg.ulnInvertCompensate ? pinHigh : !pinHigh;
    return outHigh ? vSat + effectiveSwing : vSat;
  }
}

function evaluateWaveform(
  t: number,
  type: SimWaveform,
  freqHz: number,
  ampVolts: number,
  offsetVolts: number,
  dutyPct: number
): number {
  const phase = (t * freqHz) % 1;
  const duty = Math.max(0.02, Math.min(0.98, dutyPct / 100));

  switch (type) {
    case 'sine':
      return offsetVolts + ampVolts * 0.5 * Math.sin(2 * Math.PI * freqHz * t);

    case 'pwm':
      if (phase < duty) {
        const edgeRing =
          phase < 0.04 ? Math.sin(phase * Math.PI * 60) * 0.06 * ampVolts : 0;
        return Math.max(0, offsetVolts - ampVolts * 0.5) + ampVolts + edgeRing;
      }
      return Math.max(0, offsetVolts - ampVolts * 0.5);

    case 'square':
      return offsetVolts + (phase < duty ? ampVolts * 0.5 : -ampVolts * 0.5);

    case 'triangle': {
      const tri = phase < 0.5 ? 4 * phase - 1 : 3 - 4 * phase;
      return offsetVolts + ampVolts * 0.5 * tri;
    }

    case 'sawtooth':
      return offsetVolts + ampVolts * 0.5 * (2 * phase - 1);

    case 'rc-step': {
      const base = Math.max(0, offsetVolts - ampVolts * 0.5);
      const tau = 0.14;
      if (phase < 0.5) {
        return base + ampVolts * (1 - Math.exp(-phase / tau));
      }
      return base + ampVolts * Math.exp(-(phase - 0.5) / tau);
    }

    case 'noisy-sensor': {
      const slow = Math.sin(2 * Math.PI * freqHz * t) * ampVolts * 0.35;
      const hum = Math.sin(2 * Math.PI * 60 * t) * 0.14;
      const ripple = Math.sin(2 * Math.PI * freqHz * 7 * t) * 0.08;
      return offsetVolts + slow + hum + ripple;
    }
  }
}
