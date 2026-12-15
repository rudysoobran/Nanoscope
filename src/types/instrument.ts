export type WorkspaceTab = 'bench' | 'oscilloscope' | 'multimeter' | 'setup' | 'guide';

export type SignalSourceMode = 'simulator' | 'serial' | 'bluetooth';

export type BleProfileId = 'auto' | 'hm10' | 'nus' | 'microchip' | 'custom';

export interface BleProfileConfig {
  profile: BleProfileId;
  customServiceUuid: string;
  customTxUuid: string;
  customRxUuid: string;
}

export type ChannelId = 'CH1' | 'CH2';

export type CouplingMode = 'DC' | 'AC';

export type ProbeRatio = 1 | 5 | 11;

export interface ChannelConfig {
  id: ChannelId;
  pin: 'A0' | 'A1';
  enabled: boolean;
  voltsPerDiv: number; // e.g., 0.1, 0.2, 0.5, 1, 2, 5
  offsetVolts: number; // vertical screen offset in Volts
  coupling: CouplingMode;
  probeRatio: ProbeRatio;
  inverted: boolean;
  color: string;
}

export type TriggerMode = 'auto' | 'normal' | 'single';
export type TriggerSlope = 'rising' | 'falling';
export type TriggerStatus = 'TRIG' | 'AUTO' | 'WAIT' | 'STOP';

export interface TriggerConfig {
  source: ChannelId;
  mode: TriggerMode;
  slope: TriggerSlope;
  levelVolts: number;
  holdoffMs: number;
}

export type MathMode = 'off' | 'sub' | 'add' | 'fft-ch1' | 'fft-ch2';

export type DmmFunction =
  | 'dc-volts'
  | 'ac-volts'
  | 'ohms'
  | 'continuity'
  | 'current'
  | 'frequency';

export type AcApproximationTopology = 'biased-rms' | 'pp-sine' | 'rectified-diode';

export type OhmRangePin = 'D4-10k' | 'D5-100k';

export type CurrentSensorMode = 'shunt' | 'acs712-5a' | 'acs712-20a' | 'acs712-30a';

export interface CalibrationConfig {
  vRefVolts: number;
  refResistorOhms: number;
  ohmRangePin: OhmRangePin;
  acTopology: AcApproximationTopology;
  continuityThresholdOhms: number;
  shuntResistorOhms: number;
  currentSensorMode: CurrentSensorMode;
  sampleRateHz: number;
}

export type FuncGenWaveform = 'sine' | 'square' | 'stepper';

export interface FunctionGeneratorConfig {
  enabled: boolean;
  waveform: FuncGenWaveform;
  frequencyHz: number;
  dutyPct: number;
  amplitudePct: number;
  ulnEnabled: boolean;
  ulnSupplyVolts: number; // 5, 9, 12, 15, 24 V (5-12V typical on ULN2003 stepper module)
  ulnInvertCompensate: boolean;
  ulnPullupOhms: number;
  stepperDir: 'cw' | 'ccw';
  stepperHalfStep: boolean;
  routeToCh2Sim: boolean;
}

export interface NanoPinTelemetry {
  a0Raw: number;
  a0Volts: number;
  a1Raw: number;
  a1Volts: number;
  d4State: 'HIGH (5V)' | 'HIGH-Z';
  d5State: 'HIGH (5V)' | 'HIGH-Z';
  d7Sense: 'LOW (SHORT)' | 'HIGH (OPEN)';
  d8Buzzer: 'TONE 2.35kHz' | 'OFF';
  d13Led: 'ON' | 'OFF';
}

export interface DmmStats {
  primaryValue: number;
  unit: string;
  secondaryLabel: string;
  tertiaryLabel: string;
  min: number;
  max: number;
  avg: number;
  vpp: number;
  vrms: number;
  freqHz: number;
  dutyPct: number;
  continuityShort: boolean;
  overload: boolean;
  rawAdc: number;
  barPercent: number;
  pinTelemetry: NanoPinTelemetry;
}

export interface ScopeMeasurements {
  vpp: number;
  vrms: number;
  vavg: number;
  vmin: number;
  vmax: number;
  freqHz: number;
  periodMs: number;
  dutyPct: number;
  riseTimeUs: number;
}

export type SimWaveform =
  | 'sine'
  | 'pwm'
  | 'square'
  | 'triangle'
  | 'sawtooth'
  | 'rc-step'
  | 'noisy-sensor';

export interface SimulatorConfig {
  ch1Waveform: SimWaveform;
  ch1FreqHz: number;
  ch1AmpVolts: number;
  ch1OffsetVolts: number;
  ch1DutyPct: number;
  ch2Waveform: SimWaveform;
  ch2FreqHz: number;
  ch2AmpVolts: number;
  ch2OffsetVolts: number;
  ch2DutyPct: number;
  noiseMv: number;
  simResistanceOhms: number;
  simContinuityShort: boolean;
}

export interface CursorState {
  enabled: boolean;
  x1Norm: number;
  x2Norm: number;
  y1Norm: number;
  y2Norm: number;
}

export interface SerialLogEntry {
  id: number;
  timestamp: string;
  rawA0: number;
  rawA1: number;
  vA0: number;
  vA1: number;
}

export interface RecordedSample {
  tMs: number;
  rawA0: number;
  rawA1: number;
  vA0: number;
  vA1: number;
}
