import React, { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import {
  CalibrationConfig,
  ChannelConfig,
  DmmFunction,
  ProbeRatio,
  SignalSourceMode,
  SimWaveform,
  SimulatorConfig,
  TriggerConfig,
  TriggerMode,
  TriggerSlope,
} from '../types/instrument';
import { SerialProtocol } from '../hooks/useArduinoSerial';

interface ControlSidebarProps {
  sourceMode: SignalSourceMode;
  onChangeSourceMode: (mode: SignalSourceMode) => void;
  serialConnected: boolean;
  bleConnected: boolean;
  baudRate: number;
  onChangeBaudRate: (baud: number) => void;
  protocol: SerialProtocol;
  onChangeProtocol: (p: SerialProtocol) => void;
  measuredSampleRate: number;
  timebaseSecPerDiv: number;
  onChangeTimebase: (sec: number) => void;
  horizontalOffsetDiv: number;
  onChangeHorizontalOffset: (div: number) => void;
  ch1: ChannelConfig;
  onChangeCh1: (next: ChannelConfig) => void;
  ch2: ChannelConfig;
  onChangeCh2: (next: ChannelConfig) => void;
  trigger: TriggerConfig;
  onChangeTrigger: (next: TriggerConfig) => void;
  calibration: CalibrationConfig;
  onChangeCalibration: (next: CalibrationConfig) => void;
  simConfig: SimulatorConfig;
  onChangeSimConfig: (next: SimulatorConfig) => void;
  dmmFunc: DmmFunction;
}

const TIMEBASE_STEPS = [
  { label: '200 µs', value: 0.0002 },
  { label: '500 µs', value: 0.0005 },
  { label: '1 ms', value: 0.001 },
  { label: '2 ms', value: 0.002 },
  { label: '5 ms', value: 0.005 },
  { label: '10 ms', value: 0.01 },
  { label: '20 ms', value: 0.02 },
  { label: '50 ms', value: 0.05 },
  { label: '100 ms', value: 0.1 },
  { label: '200 ms', value: 0.2 },
];

const VOLTS_PER_DIV_STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10];

interface AccordionProps {
  title: string;
  accent?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}

const AccordionSection: React.FC<AccordionProps> = ({
  title,
  accent,
  defaultOpen = true,
  children,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-slate-800/90">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wider text-slate-300 hover:bg-slate-900/60 transition-colors"
      >
        <span className={accent ?? 'text-slate-200'}>{title}</span>
        {open ? (
          <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 text-slate-500" />
        )}
      </button>
      {open && <div className="space-y-3 px-4 pb-4 pt-1">{children}</div>}
    </div>
  );
};

export const ControlSidebar: React.FC<ControlSidebarProps> = ({
  sourceMode,
  onChangeSourceMode,
  serialConnected,
  bleConnected,
  baudRate,
  onChangeBaudRate,
  protocol,
  onChangeProtocol,
  measuredSampleRate,
  timebaseSecPerDiv,
  onChangeTimebase,
  horizontalOffsetDiv,
  onChangeHorizontalOffset,
  ch1,
  onChangeCh1,
  ch2,
  onChangeCh2,
  trigger,
  onChangeTrigger,
  calibration,
  onChangeCalibration,
  simConfig,
  onChangeSimConfig,
  dmmFunc,
}) => {
  const renderChannelControls = (
    ch: ChannelConfig,
    onChange: (next: ChannelConfig) => void,
    sliderClass: string
  ) => (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onChange({ ...ch, enabled: !ch.enabled })}
          className={`rounded border px-2.5 py-1 text-xs font-mono font-medium transition-colors ${
            ch.enabled
              ? ch.id === 'CH1'
                ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-300'
                : 'border-amber-500/50 bg-amber-500/15 text-amber-300'
              : 'border-slate-700 bg-slate-900 text-slate-500'
          }`}
        >
          {ch.enabled ? 'Enabled' : 'Disabled'}
        </button>

        <div className="inline-flex rounded border border-slate-800 bg-slate-950 p-0.5">
          {(['DC', 'AC'] as const).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => onChange({ ...ch, coupling: c })}
              className={`rounded px-2 py-0.5 text-[11px] font-mono ${
                ch.coupling === c ? 'bg-slate-800 text-slate-100' : 'text-slate-500'
              }`}
            >
              {c}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => onChange({ ...ch, inverted: !ch.inverted })}
          className={`rounded border px-2 py-0.5 text-[11px] font-mono ${
            ch.inverted
              ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
              : 'border-slate-800 bg-slate-950 text-slate-400'
          }`}
        >
          INV
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="text-[11px] text-slate-400">Volts / Div</span>
          <select
            value={ch.voltsPerDiv}
            onChange={(e) => onChange({ ...ch, voltsPerDiv: Number(e.target.value) })}
            className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono text-xs text-slate-100"
          >
            {VOLTS_PER_DIV_STEPS.map((v) => (
              <option key={v} value={v}>
                {v >= 1 ? `${v.toFixed(1)} V/div` : `${v * 1000} mV/div`}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="text-[11px] text-slate-400">Probe / Divider</span>
          <select
            value={ch.probeRatio}
            onChange={(e) => onChange({ ...ch, probeRatio: Number(e.target.value) as ProbeRatio })}
            className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono text-xs text-slate-100"
          >
            <option value={1}>1× (0–5V Direct)</option>
            <option value={5}>5× (0–25V Div)</option>
            <option value={11}>11× (0–55V Div)</option>
          </select>
        </label>
      </div>

      <div>
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-slate-400">Vertical Offset</span>
          <span className="font-mono text-slate-200">{ch.offsetVolts.toFixed(2)} V</span>
        </div>
        <input
          type="range"
          min={-10}
          max={10}
          step={0.1}
          value={ch.offsetVolts}
          onChange={(e) => onChange({ ...ch, offsetVolts: Number(e.target.value) })}
          className={`instrument-slider mt-1 w-full ${sliderClass}`}
        />
      </div>
    </div>
  );

  return (
    <aside className="w-full lg:w-[320px] xl:w-[340px] shrink-0 border border-slate-800 bg-[#0B0E17] rounded-md overflow-y-auto">
      {/* 1. Hardware Input Source & Calibration */}
      <AccordionSection title="Input & Nano Calibration" defaultOpen={true}>
        <div className="grid grid-cols-3 gap-1 rounded border border-slate-800 bg-slate-950 p-1">
          <button
            type="button"
            onClick={() => onChangeSourceMode('simulator')}
            className={`rounded py-1.5 text-xs font-medium transition-colors ${
              sourceMode === 'simulator'
                ? 'bg-slate-800 text-slate-100'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Bench Gen
          </button>
          <button
            type="button"
            onClick={() => onChangeSourceMode('serial')}
            className={`rounded py-1.5 text-xs font-medium transition-colors ${
              sourceMode === 'serial'
                ? 'bg-cyan-500/20 text-cyan-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            USB-C
          </button>
          <button
            type="button"
            onClick={() => onChangeSourceMode('bluetooth')}
            className={`rounded py-1.5 text-xs font-medium transition-colors ${
              sourceMode === 'bluetooth'
                ? 'bg-sky-500/20 text-sky-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Bluetooth
          </button>
        </div>

        <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
          <span>
            {serialConnected
              ? `● USB Live · ${(measuredSampleRate / 1000).toFixed(1)} kS/s`
              : bleConnected
              ? `● BLE Live · ${measuredSampleRate} S/s`
              : sourceMode === 'serial'
              ? '○ Waiting for USB-C port'
              : sourceMode === 'bluetooth'
              ? '○ Waiting for BLE link'
              : `● Simulated 10-bit ADC`}
          </span>
          <span>1024 levels</span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="text-[11px] text-slate-400">Baud Rate</span>
            <select
              value={baudRate}
              disabled={serialConnected}
              onChange={(e) => onChangeBaudRate(Number(e.target.value))}
              className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono text-xs text-slate-100 disabled:opacity-50"
            >
              <option value={115200}>115200</option>
              <option value={230400}>230400</option>
              <option value={500000}>500000</option>
              <option value={1000000}>1000000</option>
            </select>
          </label>

          <label className="block">
            <span className="text-[11px] text-slate-400">Serial Format</span>
            <select
              value={protocol}
              onChange={(e) => onChangeProtocol(e.target.value as SerialProtocol)}
              className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono text-xs text-slate-100"
            >
              <option value="auto">Auto Detect</option>
              <option value="binary">Fast Binary</option>
              <option value="csv">ASCII CSV</option>
            </select>
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="text-[11px] text-slate-400">AREF Voltage (V)</span>
            <input
              type="number"
              step="0.01"
              min="1.0"
              max="5.5"
              value={calibration.vRefVolts}
              onChange={(e) =>
                onChangeCalibration({
                  ...calibration,
                  vRefVolts: Math.max(0.5, Math.min(5.5, Number(e.target.value) || 5.0)),
                })
              }
              className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono text-xs text-slate-100"
            />
          </label>

          <label className="block">
            <span className="text-[11px] text-slate-400">AREF Preset</span>
            <select
              value={
                calibration.vRefVolts === 5.0
                  ? '5.0'
                  : calibration.vRefVolts === 1.1
                  ? '1.1'
                  : 'custom'
              }
              onChange={(e) => {
                if (e.target.value !== 'custom') {
                  onChangeCalibration({
                    ...calibration,
                    vRefVolts: Number(e.target.value),
                  });
                }
              }}
              className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono text-xs text-slate-100"
            >
              <option value="5.0">5.00V AVcc</option>
              <option value="1.1">1.10V Internal</option>
              <option value="custom">Custom Cal</option>
            </select>
          </label>
        </div>
      </AccordionSection>

      {/* 2. Timebase & Trigger */}
      <AccordionSection title="Horizontal & Trigger" defaultOpen={true}>
        <div>
          <span className="text-[11px] text-slate-400">Timebase (Sec / Div)</span>
          <div className="mt-1.5 grid grid-cols-5 gap-1">
            {TIMEBASE_STEPS.map((tb) => {
              const active = Math.abs(timebaseSecPerDiv - tb.value) < 1e-7;
              return (
                <button
                  key={tb.label}
                  type="button"
                  onClick={() => onChangeTimebase(tb.value)}
                  className={`rounded border py-1 text-[11px] font-mono transition-colors ${
                    active
                      ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-200'
                      : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tb.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-400">Horizontal Trigger Pos</span>
            <span className="font-mono text-slate-200">
              {horizontalOffsetDiv >= 0 ? '+' : ''}
              {horizontalOffsetDiv.toFixed(1)} div
            </span>
          </div>
          <input
            type="range"
            min={-4}
            max={4}
            step={0.2}
            value={horizontalOffsetDiv}
            onChange={(e) => onChangeHorizontalOffset(Number(e.target.value))}
            className="instrument-slider mt-1 w-full"
          />
        </div>

        <div className="grid grid-cols-3 gap-2">
          <label className="block">
            <span className="text-[11px] text-slate-400">Source</span>
            <select
              value={trigger.source}
              onChange={(e) =>
                onChangeTrigger({ ...trigger, source: e.target.value as 'CH1' | 'CH2' })
              }
              className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100"
            >
              <option value="CH1">CH1 (A0)</option>
              <option value="CH2">CH2 (A1)</option>
            </select>
          </label>

          <label className="block">
            <span className="text-[11px] text-slate-400">Mode</span>
            <select
              value={trigger.mode}
              onChange={(e) =>
                onChangeTrigger({ ...trigger, mode: e.target.value as TriggerMode })
              }
              className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100"
            >
              <option value="auto">Auto</option>
              <option value="normal">Normal</option>
              <option value="single">Single</option>
            </select>
          </label>

          <label className="block">
            <span className="text-[11px] text-slate-400">Slope</span>
            <select
              value={trigger.slope}
              onChange={(e) =>
                onChangeTrigger({ ...trigger, slope: e.target.value as TriggerSlope })
              }
              className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100"
            >
              <option value="rising">Rising ↗</option>
              <option value="falling">Falling ↘</option>
            </select>
          </label>
        </div>

        <div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-400">Trigger Level</span>
            <span className="font-mono text-rose-400">{trigger.levelVolts.toFixed(2)} V</span>
          </div>
          <input
            type="range"
            min={-5}
            max={15}
            step={0.05}
            value={trigger.levelVolts}
            onChange={(e) => onChangeTrigger({ ...trigger, levelVolts: Number(e.target.value) })}
            className="instrument-slider mt-1 w-full"
          />
        </div>
      </AccordionSection>

      {/* 3. Channel 1 (A0) */}
      <AccordionSection title="Channel 1 · Pin A0" accent="text-cyan-400" defaultOpen={true}>
        {renderChannelControls(ch1, onChangeCh1, '')}
      </AccordionSection>

      {/* 4. Channel 2 (A1) */}
      <AccordionSection title="Channel 2 · Pin A1" accent="text-amber-400" defaultOpen={false}>
        {renderChannelControls(ch2, onChangeCh2, 'amber-slider')}
      </AccordionSection>

      {/* 5. Bench Signal Generator (when Simulator active) */}
      {sourceMode === 'simulator' && (
        <AccordionSection title="Bench Signal Generator" defaultOpen={true}>
          {dmmFunc === 'ohms' && (
            <div className="rounded border border-slate-800 bg-slate-950 p-2.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-300">Test Resistor (R_x)</span>
                <span className="font-mono text-cyan-300">{simConfig.simResistanceOhms} Ω</span>
              </div>
              <input
                type="range"
                min={5}
                max={220000}
                step={5}
                value={simConfig.simResistanceOhms}
                onChange={(e) =>
                  onChangeSimConfig({
                    ...simConfig,
                    simResistanceOhms: Number(e.target.value),
                  })
                }
                className="instrument-slider mt-1.5 w-full"
              />
            </div>
          )}

          {dmmFunc === 'continuity' && (
            <div className="flex items-center justify-between rounded border border-slate-800 bg-slate-950 p-2.5 text-xs">
              <span className="text-slate-300">Simulated Probe State</span>
              <button
                type="button"
                onClick={() =>
                  onChangeSimConfig({
                    ...simConfig,
                    simContinuityShort: !simConfig.simContinuityShort,
                  })
                }
                className={`rounded border px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                  simConfig.simContinuityShort
                    ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-300'
                    : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {simConfig.simContinuityShort ? 'SHORT (4.2 Ω)' : 'OPEN (OL)'}
              </button>
            </div>
          )}

          <div className="space-y-2.5">
            <div className="text-[11px] font-mono font-semibold text-cyan-400">
              CH1 Test Signal (A0)
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={simConfig.ch1Waveform}
                onChange={(e) =>
                  onChangeSimConfig({
                    ...simConfig,
                    ch1Waveform: e.target.value as SimWaveform,
                  })
                }
                className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
              >
                <option value="pwm">Nano 490Hz PWM</option>
                <option value="sine">Sine Wave</option>
                <option value="square">Square Wave</option>
                <option value="triangle">Triangle</option>
                <option value="sawtooth">Sawtooth</option>
                <option value="rc-step">RC Charge/Disch</option>
                <option value="noisy-sensor">Noisy Sensor + 60Hz</option>
              </select>

              <div className="flex items-center gap-1 rounded border border-slate-700 bg-slate-950 px-2">
                <input
                  type="number"
                  min={1}
                  max={2500}
                  value={simConfig.ch1FreqHz}
                  onChange={(e) =>
                    onChangeSimConfig({
                      ...simConfig,
                      ch1FreqHz: Math.max(1, Number(e.target.value) || 100),
                    })
                  }
                  className="w-full bg-transparent py-1 font-mono text-xs text-slate-100 focus:outline-none"
                />
                <span className="font-mono text-[10px] text-slate-500">Hz</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div>
                <div className="flex justify-between text-slate-400">
                  <span>Amplitude</span>
                  <span className="font-mono text-slate-200">
                    {simConfig.ch1AmpVolts.toFixed(1)}V
                  </span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={5}
                  step={0.1}
                  value={simConfig.ch1AmpVolts}
                  onChange={(e) =>
                    onChangeSimConfig({ ...simConfig, ch1AmpVolts: Number(e.target.value) })
                  }
                  className="instrument-slider mt-1 w-full"
                />
              </div>
              <div>
                <div className="flex justify-between text-slate-400">
                  <span>Duty / Bias</span>
                  <span className="font-mono text-slate-200">
                    {simConfig.ch1Waveform === 'pwm' || simConfig.ch1Waveform === 'square'
                      ? `${simConfig.ch1DutyPct}%`
                      : `${simConfig.ch1OffsetVolts.toFixed(1)}V`}
                  </span>
                </div>
                {simConfig.ch1Waveform === 'pwm' || simConfig.ch1Waveform === 'square' ? (
                  <input
                    type="range"
                    min={5}
                    max={95}
                    step={1}
                    value={simConfig.ch1DutyPct}
                    onChange={(e) =>
                      onChangeSimConfig({ ...simConfig, ch1DutyPct: Number(e.target.value) })
                    }
                    className="instrument-slider mt-1 w-full"
                  />
                ) : (
                  <input
                    type="range"
                    min={0.5}
                    max={4.5}
                    step={0.1}
                    value={simConfig.ch1OffsetVolts}
                    onChange={(e) =>
                      onChangeSimConfig({
                        ...simConfig,
                        ch1OffsetVolts: Number(e.target.value),
                      })
                    }
                    className="instrument-slider mt-1 w-full"
                  />
                )}
              </div>
            </div>
          </div>

          <div className="space-y-2 border-t border-slate-800/80 pt-3">
            <div className="text-[11px] font-mono font-semibold text-amber-400">
              CH2 Test Signal (A1)
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={simConfig.ch2Waveform}
                onChange={(e) =>
                  onChangeSimConfig({
                    ...simConfig,
                    ch2Waveform: e.target.value as SimWaveform,
                  })
                }
                className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
              >
                <option value="sine">Sine Wave</option>
                <option value="rc-step">RC Charge/Disch</option>
                <option value="triangle">Triangle</option>
                <option value="pwm">PWM</option>
                <option value="square">Square Wave</option>
                <option value="sawtooth">Sawtooth</option>
              </select>

              <div className="flex items-center gap-1 rounded border border-slate-700 bg-slate-950 px-2">
                <input
                  type="number"
                  min={1}
                  max={2500}
                  value={simConfig.ch2FreqHz}
                  onChange={(e) =>
                    onChangeSimConfig({
                      ...simConfig,
                      ch2FreqHz: Math.max(1, Number(e.target.value) || 100),
                    })
                  }
                  className="w-full bg-transparent py-1 font-mono text-xs text-slate-100 focus:outline-none"
                />
                <span className="font-mono text-[10px] text-slate-500">Hz</span>
              </div>
            </div>
          </div>
        </AccordionSection>
      )}
    </aside>
  );
};
