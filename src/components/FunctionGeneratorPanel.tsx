import React, { useEffect, useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Power,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  Sliders,
  Square,
  Zap,
} from 'lucide-react';
import { ChannelConfig, FunctionGeneratorConfig, ProbeRatio, SignalSourceMode } from '../types/instrument';

interface FunctionGeneratorPanelProps {
  config: FunctionGeneratorConfig;
  onChangeConfig: (next: FunctionGeneratorConfig) => void;
  ch2: ChannelConfig;
  onChangeCh2: (next: ChannelConfig) => void;
  sourceMode: SignalSourceMode;
}

const FREQ_PRESETS = [60, 250, 490, 1000];
const STEP_PRESETS = [20, 100, 250, 400];
const SUPPLY_RAILS = [5, 9, 12, 15, 24];
const PULLUP_OPTIONS = [470, 1000, 2200, 4700];

const FULL_STEP_COILS: [boolean, boolean, boolean, boolean][] = [
  [true, true, false, false],
  [false, true, true, false],
  [false, false, true, true],
  [true, false, false, true],
];

const HALF_STEP_COILS: [boolean, boolean, boolean, boolean][] = [
  [true, false, false, false],
  [true, true, false, false],
  [false, true, false, false],
  [false, true, true, false],
  [false, false, true, false],
  [false, false, true, true],
  [false, false, false, true],
  [true, false, false, true],
];

export const FunctionGeneratorPanel: React.FC<FunctionGeneratorPanelProps> = ({
  config,
  onChangeConfig,
  ch2,
  onChangeCh2,
  sourceMode,
}) => {
  const [expanded, setExpanded] = useState(true);
  const [stepPhaseIdx, setStepPhaseIdx] = useState(0);

  // Visual phase stepper for the ULN2003 module's A/B/C/D onboard LEDs when in stepper mode
  useEffect(() => {
    if (!config.enabled || config.waveform !== 'stepper') return;
    const numStates = config.stepperHalfStep ? 8 : 4;
    const intervalMs = Math.max(40, Math.min(350, Math.round(1000 / Math.max(4, config.frequencyHz))));
    const timer = window.setInterval(() => {
      setStepPhaseIdx((prev) =>
        config.stepperDir === 'cw'
          ? (prev + 1) % numStates
          : (prev - 1 + numStates) % numStates
      );
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [config.enabled, config.waveform, config.frequencyHz, config.stepperDir, config.stepperHalfStep]);

  const vSat = 0.85;
  const ampScale =
    config.waveform === 'stepper'
      ? 1
      : Math.max(0.1, Math.min(1, config.amplitudePct / 100));
  const vLow = config.ulnEnabled ? vSat : 0;
  const vHighRaw = config.ulnEnabled
    ? Math.max(vSat + 0.5, config.ulnSupplyVolts)
    : 5.0;
  const vHigh = vLow + (vHighRaw - vLow) * ampScale;
  const sinkMa = config.ulnEnabled
    ? ((config.ulnSupplyVolts - vSat) / config.ulnPullupOhms) * 1000
    : 5.0;

  const recommendedProbeRatio: ProbeRatio =
    !config.ulnEnabled || config.ulnSupplyVolts <= 5
      ? 1
      : config.ulnSupplyVolts <= 22
      ? 5
      : 11;

  const ch2NeedsDivider =
    config.enabled &&
    config.ulnEnabled &&
    vHigh > 5.0 &&
    ch2.probeRatio < recommendedProbeRatio;

  const applyProbeSafeScale = (ratio: ProbeRatio, supplyV: number) => {
    const vDiv = supplyV <= 5 ? 1 : supplyV <= 15 ? 2 : 5;
    onChangeCh2({
      ...ch2,
      enabled: true,
      probeRatio: ratio,
      voltsPerDiv: vDiv,
      offsetVolts: Number((-supplyV * 0.5).toFixed(1)),
    });
  };

  const handleToggleUln = () => {
    const nextUln = !config.ulnEnabled;
    onChangeConfig({ ...config, ulnEnabled: nextUln });
    if (sourceMode === 'simulator' && config.routeToCh2Sim) {
      const nextSupply = nextUln ? config.ulnSupplyVolts : 5;
      const nextRatio: ProbeRatio =
        !nextUln || nextSupply <= 5 ? 1 : nextSupply <= 22 ? 5 : 11;
      applyProbeSafeScale(nextRatio, nextSupply);
    }
  };

  const handleSelectSupply = (railV: number) => {
    onChangeConfig({ ...config, ulnSupplyVolts: railV, ulnEnabled: true });
    if (sourceMode === 'simulator' && config.routeToCh2Sim) {
      const nextRatio: ProbeRatio = railV <= 5 ? 1 : railV <= 22 ? 5 : 11;
      applyProbeSafeScale(nextRatio, railV);
    }
  };

  // Compute active LED state for the ULN2003 Stepper Driver Board's A, B, C, D LEDs
  const ledStates: [boolean, boolean, boolean, boolean] = !config.enabled
    ? [false, false, false, false]
    : config.waveform === 'square'
    ? [true, false, false, false]
    : config.waveform === 'sine'
    ? [false, true, false, false]
    : (config.stepperHalfStep ? HALF_STEP_COILS : FULL_STEP_COILS)[
        stepPhaseIdx % (config.stepperHalfStep ? 8 : 4)
      ];

  return (
    <section
      className="border border-slate-800 bg-[#0B0E17] rounded-xl md:rounded-md overflow-hidden"
      aria-label="Function Generator and ULN2003 Stepper Motor Driver Module"
    >
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#0F1422] px-3 sm:px-4 py-2.5">
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className="flex items-center gap-2 text-left min-h-[36px]"
        >
          {expanded ? (
            <ChevronUp className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
          <span className="text-xs sm:text-sm font-semibold tracking-tight text-slate-100">
            Function Generator · ULN2003 Stepper Driver Module
          </span>
        </button>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="font-mono text-[11px] tabular-nums text-slate-300">
            {config.enabled ? (
              <span>
                <span className="text-amber-300 font-semibold">
                  {config.waveform === 'sine'
                    ? 'SINE (IN2)'
                    : config.waveform === 'square'
                    ? 'SQR (IN1)'
                    : `STEP (${config.stepperDir.toUpperCase()})`}
                </span>
                {' · '}
                {config.frequencyHz} Hz
                {' · '}
                <span className="text-cyan-300">
                  {vLow.toFixed(2)}–{vHigh.toFixed(1)}V
                </span>
                {config.ulnEnabled ? ' · ULN2003 PCB' : ' · Nano 5V'}
              </span>
            ) : (
              <span className="text-slate-500">MODULE STANDBY</span>
            )}
          </div>

          <button
            type="button"
            onClick={() => onChangeConfig({ ...config, enabled: !config.enabled })}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg md:rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              config.enabled
                ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Power className="h-3.5 w-3.5" />
            <span>{config.enabled ? 'Output ON' : 'Output OFF'}</span>
          </button>
        </div>
      </div>

      {expanded && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3 sm:p-4">
          {/* Column 1: Waveform / Stepper & Timing */}
          <div className="rounded-lg border border-slate-800 bg-[#07090E] p-3 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                1. Mode &amp; Frequency
              </span>
              <span className="font-mono text-[11px] text-amber-300">
                {config.waveform === 'sine'
                  ? 'D10 → IN2'
                  : config.waveform === 'square'
                  ? 'D9 → IN1'
                  : 'D9–D12 → IN1–4'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={() => onChangeConfig({ ...config, waveform: 'sine' })}
                className={`flex min-h-[38px] items-center justify-center gap-1 rounded-md border text-xs font-medium transition-colors ${
                  config.waveform === 'sine'
                    ? 'border-amber-500/60 bg-amber-500/20 text-amber-300'
                    : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
                }`}
              >
                <Activity className="h-3.5 w-3.5" />
                <span>Sine</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeConfig({ ...config, waveform: 'square' })}
                className={`flex min-h-[38px] items-center justify-center gap-1 rounded-md border text-xs font-medium transition-colors ${
                  config.waveform === 'square'
                    ? 'border-amber-500/60 bg-amber-500/20 text-amber-300'
                    : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
                }`}
              >
                <Square className="h-3.5 w-3.5" />
                <span>Square</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangeConfig({
                    ...config,
                    waveform: 'stepper',
                    frequencyHz: Math.min(500, config.frequencyHz),
                  })
                }
                className={`flex min-h-[38px] items-center justify-center gap-1 rounded-md border text-xs font-medium transition-colors ${
                  config.waveform === 'stepper'
                    ? 'border-cyan-500/60 bg-cyan-500/20 text-cyan-300'
                    : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
                }`}
              >
                <RotateCw className="h-3.5 w-3.5" />
                <span>Stepper</span>
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">
                  {config.waveform === 'stepper' ? 'Step Rate (Hz)' : 'Frequency (Hz)'}
                </span>
                <input
                  type="number"
                  min={1}
                  max={config.waveform === 'stepper' ? 800 : 5000}
                  value={config.frequencyHz}
                  onChange={(e) => {
                    const maxFreq = config.waveform === 'stepper' ? 800 : 5000;
                    const val = Math.max(1, Math.min(maxFreq, Number(e.target.value) || 1));
                    onChangeConfig({ ...config, frequencyHz: val });
                  }}
                  className="w-20 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-right font-mono text-xs tabular-nums text-amber-300 focus:border-amber-500 focus:outline-none"
                  aria-label="Function generator frequency in Hertz"
                />
              </div>
              <input
                type="range"
                min={1}
                max={config.waveform === 'stepper' ? 500 : 2000}
                step={1}
                value={Math.min(config.waveform === 'stepper' ? 500 : 2000, config.frequencyHz)}
                onChange={(e) =>
                  onChangeConfig({ ...config, frequencyHz: Number(e.target.value) })
                }
                className="w-full accent-amber-400"
                aria-label="Function generator frequency slider"
              />
              <div className="grid grid-cols-4 gap-1">
                {(config.waveform === 'stepper' ? STEP_PRESETS : FREQ_PRESETS).map((hz) => (
                  <button
                    key={hz}
                    type="button"
                    onClick={() => onChangeConfig({ ...config, frequencyHz: hz })}
                    className={`min-h-[32px] rounded border font-mono text-[11px] tabular-nums transition-colors ${
                      config.frequencyHz === hz
                        ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                        : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {hz >= 1000 ? `${hz / 1000}k` : `${hz}Hz`}
                  </button>
                ))}
              </div>
            </div>

            {config.waveform === 'stepper' ? (
              <div className="grid grid-cols-2 gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() =>
                    onChangeConfig({
                      ...config,
                      stepperDir: config.stepperDir === 'cw' ? 'ccw' : 'cw',
                    })
                  }
                  className="flex min-h-[36px] items-center justify-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
                >
                  {config.stepperDir === 'cw' ? (
                    <RotateCw className="h-3.5 w-3.5 text-cyan-300" />
                  ) : (
                    <RotateCcw className="h-3.5 w-3.5 text-amber-300" />
                  )}
                  <span>Dir: {config.stepperDir.toUpperCase()}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeConfig({
                      ...config,
                      stepperHalfStep: !config.stepperHalfStep,
                    })
                  }
                  className="flex min-h-[36px] items-center justify-center rounded border border-slate-700 bg-slate-900 px-2 text-xs font-mono text-slate-200 hover:bg-slate-800"
                >
                  {config.stepperHalfStep ? 'Half-Step (8φ)' : 'Full-Step (4φ)'}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 pt-0.5">
                <div>
                  <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                    <span>Amplitude</span>
                    <span className="font-mono tabular-nums text-slate-200">
                      {config.amplitudePct}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    step={5}
                    value={config.amplitudePct}
                    onChange={(e) =>
                      onChangeConfig({ ...config, amplitudePct: Number(e.target.value) })
                    }
                    className="w-full accent-amber-400"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                    <span>{config.waveform === 'square' ? 'Duty Cycle' : 'RC LPF'}</span>
                    <span className="font-mono tabular-nums text-slate-200">
                      {config.waveform === 'square' ? `${config.dutyPct}%` : '1kΩ+100nF'}
                    </span>
                  </div>
                  {config.waveform === 'square' ? (
                    <input
                      type="range"
                      min={5}
                      max={95}
                      step={5}
                      value={config.dutyPct}
                      onChange={(e) =>
                        onChangeConfig({ ...config, dutyPct: Number(e.target.value) })
                      }
                      className="w-full accent-amber-400"
                    />
                  ) : (
                    <div className="font-mono text-[10px] text-slate-500 leading-tight pt-1">
                      100nF on JST Pin 2 (OUT2)
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Column 2: ULN2003 Stepper Motor Driver Module PCB */}
          <div className="rounded-lg border border-slate-800 bg-[#07090E] p-3 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                2. ULN2003 Stepper Board
              </span>
              <button
                type="button"
                onClick={handleToggleUln}
                className={`inline-flex min-h-[30px] items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                  config.ulnEnabled
                    ? 'border-cyan-500/50 bg-cyan-500/20 text-cyan-300'
                    : 'border-slate-700 bg-slate-900 text-slate-400'
                }`}
              >
                <Zap className="h-3 w-3" />
                <span>{config.ulnEnabled ? 'Module Active' : 'Bypass (5V)'}</span>
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">5–12V Header (+VCC / Jumper)</span>
                <span className="font-mono text-cyan-300 tabular-nums">
                  {config.ulnEnabled ? `${config.ulnSupplyVolts.toFixed(1)} V` : '5.0 V Nano'}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1">
                {SUPPLY_RAILS.map((rail) => (
                  <button
                    key={rail}
                    type="button"
                    disabled={!config.ulnEnabled}
                    onClick={() => handleSelectSupply(rail)}
                    className={`min-h-[34px] rounded border font-mono text-xs tabular-nums transition-colors disabled:opacity-40 ${
                      config.ulnEnabled && config.ulnSupplyVolts === rail
                        ? 'border-cyan-500/60 bg-cyan-500/20 text-cyan-300'
                        : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {rail}V
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">JST Pin 5 (+VCC) Pull-Up</span>
                <span className="font-mono text-slate-200 tabular-nums">
                  {config.ulnPullupOhms >= 1000
                    ? `${(config.ulnPullupOhms / 1000).toFixed(1)} kΩ`
                    : `${config.ulnPullupOhms} Ω`}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {PULLUP_OPTIONS.map((ohms) => (
                  <button
                    key={ohms}
                    type="button"
                    disabled={!config.ulnEnabled || config.waveform === 'stepper'}
                    onClick={() => onChangeConfig({ ...config, ulnPullupOhms: ohms })}
                    className={`min-h-[32px] rounded border font-mono text-[11px] tabular-nums transition-colors disabled:opacity-40 ${
                      config.ulnPullupOhms === ohms
                        ? 'border-slate-600 bg-slate-800 text-slate-100'
                        : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {ohms >= 1000 ? `${ohms / 1000}k` : `${ohms}Ω`}
                  </button>
                ))}
              </div>
            </div>

            {/* Module Onboard LED A/B/C/D Indicators + Phase Comp */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-slate-400">Board LEDs:</span>
                <div className="flex items-center gap-1 font-mono text-[10px]">
                  {(['A', 'B', 'C', 'D'] as const).map((lbl, idx) => (
                    <span
                      key={lbl}
                      className={`inline-flex h-5 w-5 items-center justify-center rounded border ${
                        ledStates[idx]
                          ? 'border-rose-400 bg-rose-500/25 text-rose-300 font-semibold'
                          : 'border-slate-800 bg-slate-950 text-slate-600'
                      }`}
                    >
                      {lbl}
                    </span>
                  ))}
                </div>
              </div>

              {config.waveform !== 'stepper' && (
                <button
                  type="button"
                  disabled={!config.ulnEnabled}
                  onClick={() =>
                    onChangeConfig({
                      ...config,
                      ulnInvertCompensate: !config.ulnInvertCompensate,
                    })
                  }
                  className={`min-h-[32px] shrink-0 rounded border px-2 text-[11px] font-mono transition-colors disabled:opacity-40 ${
                    config.ulnInvertCompensate
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                      : 'border-slate-700 bg-slate-900 text-slate-400'
                  }`}
                >
                  {config.ulnInvertCompensate ? 'In-Phase' : 'Inverted'}
                </button>
              )}
            </div>
          </div>

          {/* Column 3: JST-XH 5-Pin Output & Probe */}
          <div className="rounded-lg border border-slate-800 bg-[#07090E] p-3 flex flex-col justify-between gap-2.5">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  3. JST-XH Output &amp; Probe
                </span>
                <Sliders className="h-3.5 w-3.5 text-slate-500" />
              </div>

              <div className="grid grid-cols-2 gap-2 font-mono text-xs tabular-nums">
                <div className="rounded border border-slate-800 bg-[#0B0E17] p-2">
                  <div className="text-[10px] text-slate-500 uppercase">OUT Swing</div>
                  <div className="text-amber-300 font-semibold">
                    {vLow.toFixed(2)} – {vHigh.toFixed(1)} V
                  </div>
                </div>
                <div className="rounded border border-slate-800 bg-[#0B0E17] p-2">
                  <div className="text-[10px] text-slate-500 uppercase">Channel Sink</div>
                  <div className="text-cyan-300 font-semibold">
                    {config.waveform === 'stepper' ? 'Coil Load' : `${sinkMa.toFixed(1)} / 500 mA`}
                  </div>
                </div>
              </div>

              <div className="text-[11px] text-slate-400 leading-relaxed font-mono">
                {config.waveform === 'stepper'
                  ? 'D9–D12 → IN1–IN4 · 28BYJ-48 into 5-pin JST-XH'
                  : config.ulnEnabled
                  ? config.waveform === 'sine'
                    ? 'D10 → IN2 · JST Pin2 (OUT2) + 1kΩ to Pin5 + 100nF'
                    : 'D9 → IN1 · JST Pin1 (OUT1) + 1kΩ pull-up to Pin5'
                  : config.waveform === 'sine'
                  ? 'Nano D10 → 1kΩ + 100nF RC Filter (0–5V)'
                  : 'Nano D9 Direct Square Output (0–5V)'}
              </div>
            </div>

            <div className="space-y-2 border-t border-slate-800/80 pt-2">
              {sourceMode === 'simulator' && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-300">Preview on Scope CH2 (A1)</span>
                  <button
                    type="button"
                    onClick={() => {
                      const nextRoute = !config.routeToCh2Sim;
                      onChangeConfig({ ...config, routeToCh2Sim: nextRoute });
                      if (nextRoute && config.ulnEnabled) {
                        applyProbeSafeScale(recommendedProbeRatio, config.ulnSupplyVolts);
                      }
                    }}
                    className={`min-h-[34px] rounded border px-2.5 text-xs font-semibold transition-colors ${
                      config.routeToCh2Sim
                        ? 'border-amber-500/50 bg-amber-500/20 text-amber-300'
                        : 'border-slate-700 bg-slate-900 text-slate-400'
                    }`}
                  >
                    {config.routeToCh2Sim ? 'CH2 Linked' : 'CH2 Independent'}
                  </button>
                </div>
              )}

              {ch2NeedsDivider ? (
                <div className="flex items-center justify-between gap-2 rounded border border-rose-500/40 bg-rose-950/30 px-2.5 py-1.5 text-[11px] text-rose-200">
                  <span>
                    {vHigh.toFixed(0)}V output exceeds 5V A1 pin. Wire {recommendedProbeRatio}× divider!
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      applyProbeSafeScale(recommendedProbeRatio, config.ulnSupplyVolts)
                    }
                    className="shrink-0 rounded bg-rose-500 px-2 py-1 text-[10px] font-semibold text-slate-950 hover:bg-rose-400"
                  >
                    Set {recommendedProbeRatio}×
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 text-[11px] text-emerald-300/90">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    CH2 Probe: {ch2.probeRatio}× ({(5 * ch2.probeRatio).toFixed(0)}V max on A1)
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
