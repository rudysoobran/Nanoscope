import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Volume2, VolumeX, RotateCcw, Pause, Zap } from 'lucide-react';
import {
  AcApproximationTopology,
  CalibrationConfig,
  ChannelConfig,
  ChannelId,
  CurrentSensorMode,
  DmmFunction,
  OhmRangePin,
  ProbeRatio,
  SignalSourceMode,
} from '../types/instrument';
import { computeDmmStats, formatFrequency } from '../utils/dsp';

interface MultimeterPanelProps {
  rawA0: Int16Array;
  rawA1: Int16Array;
  bufferRevision: number;
  dmmFunc: DmmFunction;
  onChangeDmmFunc: (fn: DmmFunction) => void;
  dmmChannel: ChannelId;
  onChangeDmmChannel: (ch: ChannelId) => void;
  ch1: ChannelConfig;
  ch2: ChannelConfig;
  onChangeActiveChannel: (next: ChannelConfig) => void;
  calibration: CalibrationConfig;
  onChangeCalibration: (next: CalibrationConfig) => void;
  hardwareD7Short: boolean | null;
  sourceMode: SignalSourceMode;
  simContinuityShort: boolean;
  onToggleSimContinuityShort: () => void;
  onSendNanoCommand?: (cmd: string) => void;
  compact?: boolean;
}

const DMM_FUNCTIONS: Array<{ id: DmmFunction; label: string; short: string }> = [
  { id: 'dc-volts', label: 'DC Volts', short: 'V DC' },
  { id: 'ac-volts', label: 'AC Approx', short: 'V AC~' },
  { id: 'ohms', label: 'Resistance', short: 'Ω' },
  { id: 'continuity', label: 'Continuity', short: 'BEEP' },
  { id: 'current', label: 'Current', short: 'mA / A' },
  { id: 'frequency', label: 'Freq & Duty', short: 'Hz %' },
];

export const MultimeterPanel: React.FC<MultimeterPanelProps> = ({
  rawA0,
  rawA1,
  bufferRevision,
  dmmFunc,
  onChangeDmmFunc,
  dmmChannel,
  onChangeDmmChannel,
  ch1,
  ch2,
  onChangeActiveChannel,
  calibration,
  onChangeCalibration,
  hardwareD7Short,
  sourceMode,
  simContinuityShort,
  onToggleSimContinuityShort,
  onSendNanoCommand,
  compact = false,
}) => {
  const [hold, setHold] = useState(false);
  const [relOffset, setRelOffset] = useState<number | null>(null);
  const [beepEnabled, setBeepEnabled] = useState(true);
  const [testBeepActive, setTestBeepActive] = useState(false);
  const [sessionMin, setSessionMin] = useState<number | null>(null);
  const [sessionMax, setSessionMax] = useState<number | null>(null);
  const [trendHistory, setTrendHistory] = useState<number[]>([]);

  const frozenStatsRef = useRef<ReturnType<typeof computeDmmStats> | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const oscRef = useRef<OscillatorNode | null>(null);
  const gainRef = useRef<GainNode | null>(null);

  const activeChannel = dmmChannel === 'CH1' ? ch1 : ch2;
  const activeRaw = dmmChannel === 'CH1' ? rawA0 : rawA1;
  const otherRaw = dmmChannel === 'CH1' ? rawA1 : rawA0;

  const liveStats = useMemo(() => {
    return computeDmmStats(
      activeRaw,
      otherRaw,
      dmmFunc,
      activeChannel,
      calibration,
      relOffset,
      hardwareD7Short,
      beepEnabled
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    bufferRevision,
    activeRaw,
    otherRaw,
    dmmFunc,
    activeChannel,
    calibration,
    relOffset,
    hardwareD7Short,
    beepEnabled,
  ]);

  if (!hold) {
    frozenStatsRef.current = liveStats;
  }
  const stats = hold && frozenStatsRef.current ? frozenStatsRef.current : liveStats;

  useEffect(() => {
    if (hold || !isFinite(stats.primaryValue)) return;
    setSessionMin((prev) =>
      prev === null ? stats.primaryValue : Math.min(prev, stats.primaryValue)
    );
    setSessionMax((prev) =>
      prev === null ? stats.primaryValue : Math.max(prev, stats.primaryValue)
    );
    setTrendHistory((prev) => {
      const next = [...prev, stats.primaryValue];
      return next.length > 64 ? next.slice(next.length - 64) : next;
    });
  }, [bufferRevision, hold, stats.primaryValue]);

  useEffect(() => {
    setSessionMin(null);
    setSessionMax(null);
    setRelOffset(null);
    setTrendHistory([]);
  }, [dmmFunc, dmmChannel]);

  // Continuity Piezo Buzzer via Web Audio API (2.35 kHz piezo tone)
  useEffect(() => {
    const shouldBeep =
      testBeepActive ||
      (beepEnabled && dmmFunc === 'continuity' && stats.continuityShort && !hold);

    if (shouldBeep) {
      if (!audioCtxRef.current) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        if (AudioCtx) {
          audioCtxRef.current = new AudioCtx();
        }
      }
      const ctx = audioCtxRef.current;
      if (ctx && !oscRef.current) {
        if (ctx.state === 'suspended') {
          void ctx.resume();
        }
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.value = 2350;
        gain.gain.value = 0.035;
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        oscRef.current = osc;
        gainRef.current = gain;
      }
    } else if (oscRef.current) {
      try {
        oscRef.current.stop();
        oscRef.current.disconnect();
        gainRef.current?.disconnect();
      } catch {
        // Ignore teardown errors
      }
      oscRef.current = null;
      gainRef.current = null;
    }
  }, [beepEnabled, dmmFunc, stats.continuityShort, hold, testBeepActive]);

  useEffect(() => {
    return () => {
      if (oscRef.current) {
        try {
          oscRef.current.stop();
          oscRef.current.disconnect();
        } catch {
          // Ignore
        }
      }
      if (audioCtxRef.current) {
        void audioCtxRef.current.close();
      }
    };
  }, []);

  const handleTestBuzzer = () => {
    setTestBeepActive(true);
    onSendNanoCommand?.('B:1');
    window.setTimeout(() => setTestBeepActive(false), 260);
  };

  const formatPrimaryDisplay = () => {
    if (stats.overload && dmmFunc === 'ohms') return 'O.L.';
    if (!isFinite(stats.primaryValue)) return 'O.L.';
    const abs = Math.abs(stats.primaryValue);
    if (abs >= 1000) return stats.primaryValue.toFixed(1);
    if (abs >= 100) return stats.primaryValue.toFixed(2);
    return stats.primaryValue.toFixed(3);
  };

  const sparklinePath = useMemo(() => {
    if (trendHistory.length < 2) return '';
    let min = Infinity;
    let max = -Infinity;
    for (const v of trendHistory) {
      if (v < min) min = v;
      if (v > max) max = v;
    }
    const span = Math.max(0.01, max - min);
    const w = 240;
    const h = 44;
    return trendHistory
      .map((v, i) => {
        const x = (i / (trendHistory.length - 1)) * w;
        const y = h - 4 - ((v - min) / span) * (h - 8);
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [trendHistory]);

  const segments = 32;
  const activeSegments = Math.round((stats.barPercent / 100) * segments);
  const pins = stats.pinTelemetry;

  return (
    <section className="flex flex-col border border-slate-800 bg-[#0B0E17] rounded-md overflow-hidden">
      {/* Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-[#0F1422] px-4 py-2">
        <div className="flex items-center gap-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Digital Multimeter
          </h2>
          <span className="text-slate-600">·</span>
          <div className="inline-flex rounded border border-slate-800 bg-slate-950 p-0.5">
            <button
              type="button"
              onClick={() => onChangeDmmChannel('CH1')}
              className={`rounded px-2 py-0.5 text-[11px] font-mono font-medium transition-colors ${
                dmmChannel === 'CH1'
                  ? 'bg-cyan-500/20 text-cyan-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              A0 (CH1)
            </button>
            <button
              type="button"
              onClick={() => onChangeDmmChannel('CH2')}
              className={`rounded px-2 py-0.5 text-[11px] font-mono font-medium transition-colors ${
                dmmChannel === 'CH2'
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              A1 (CH2)
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setHold((prev) => !prev)}
            className={`inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded border px-2.5 py-1 text-xs font-medium transition-colors ${
              hold
                ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Pause className="h-3 w-3" />
            <span>Hold</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (relOffset !== null) {
                setRelOffset(null);
              } else {
                const rawVal = stats.primaryValue;
                setRelOffset(isFinite(rawVal) ? rawVal : 0);
              }
            }}
            className={`whitespace-nowrap shrink-0 rounded border px-2.5 py-1 text-xs font-medium transition-colors ${
              relOffset !== null
                ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-300'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            REL Δ
          </button>

          <button
            type="button"
            onClick={() => {
              setSessionMin(null);
              setSessionMax(null);
              setTrendHistory([]);
            }}
            className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors"
            title="Reset Min/Max and trend buffer"
          >
            <RotateCcw className="h-3 w-3" />
          </button>

          {dmmFunc === 'continuity' && (
            <button
              type="button"
              onClick={() => {
                const next = !beepEnabled;
                setBeepEnabled(next);
                onSendNanoCommand?.(next ? 'B:1' : 'B:0');
              }}
              className={`inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded border px-2.5 py-1 text-xs font-medium transition-colors ${
                beepEnabled
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
              }`}
              title="Toggle D8 hardware & browser continuity buzzer"
            >
              {beepEnabled ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
              <span>{beepEnabled ? 'Buzzer On' : 'Muted'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Meter Body */}
      <div
        className={`grid gap-4 p-4 ${
          compact ? 'grid-cols-1 lg:grid-cols-12' : 'grid-cols-1 lg:grid-cols-12'
        }`}
      >
        {/* Primary Numeric LCD Readout + Bargraph */}
        <div className="lg:col-span-5 flex flex-col justify-between rounded border border-slate-800 bg-[#07090E] p-4">
          <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
            <span>
              {DMM_FUNCTIONS.find((f) => f.id === dmmFunc)?.label.toUpperCase()} ·{' '}
              {activeChannel.probeRatio}× PROBE
            </span>
            <span className="flex items-center gap-2">
              {dmmFunc === 'continuity' && (
                <span
                  className={`font-semibold ${
                    stats.continuityShort ? 'text-emerald-400' : 'text-slate-500'
                  }`}
                >
                  {stats.continuityShort ? '● SHORT · BEEP' : '○ OPEN'}
                </span>
              )}
              {hold && <span className="text-amber-400 font-semibold">HOLD</span>}
              {relOffset !== null && <span className="text-cyan-400 font-semibold">REL</span>}
              {stats.overload && <span className="text-rose-400 font-semibold">CLIP</span>}
            </span>
          </div>

          <div className="my-3 flex items-baseline justify-between gap-2">
            <div
              className={`font-mono font-bold tracking-tight tabular-nums ${
                compact ? 'text-4xl' : 'text-5xl'
              } ${
                dmmFunc === 'continuity' && stats.continuityShort
                  ? 'text-emerald-400'
                  : stats.overload
                  ? 'text-rose-400'
                  : dmmChannel === 'CH1'
                  ? 'text-cyan-300'
                  : 'text-amber-300'
              }`}
            >
              {formatPrimaryDisplay()}
            </div>
            <div className="font-mono text-sm font-semibold uppercase text-slate-400">
              {stats.unit}
            </div>
          </div>

          {/* 32-segment fast analog bargraph */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-0.5" aria-hidden="true">
              {Array.from({ length: segments }).map((_, i) => {
                const isLit = i < activeSegments;
                const isHigh = i >= segments - 4;
                return (
                  <div
                    key={i}
                    className={`h-2 flex-1 rounded-[1px] transition-colors ${
                      isLit
                        ? isHigh
                          ? 'bg-rose-500'
                          : dmmFunc === 'continuity' && stats.continuityShort
                          ? 'bg-emerald-400'
                          : dmmChannel === 'CH1'
                          ? 'bg-cyan-400'
                          : 'bg-amber-400'
                        : 'bg-slate-800/80'
                    }`}
                  />
                );
              })}
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
              <span className="truncate">{stats.secondaryLabel}</span>
              <span className="shrink-0 text-slate-500">
                AREF {calibration.vRefVolts.toFixed(2)}V
              </span>
            </div>
            {stats.tertiaryLabel && (
              <div className="text-[11px] font-mono text-slate-500 truncate">
                {stats.tertiaryLabel}
              </div>
            )}
          </div>
        </div>

        {/* Function Selector + Statistics + Mode Configuration */}
        <div className="lg:col-span-7 flex flex-col justify-between gap-3">
          {/* Function Switcher */}
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
            {DMM_FUNCTIONS.map((fn) => {
              const active = dmmFunc === fn.id;
              return (
                <button
                  key={fn.id}
                  type="button"
                  onClick={() => onChangeDmmFunc(fn.id)}
                  className={`flex flex-col items-start rounded border px-2.5 py-2 text-left transition-colors ${
                    active
                      ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-200'
                      : 'border-slate-800 bg-[#0F1422] text-slate-400 hover:border-slate-700 hover:text-slate-200'
                  }`}
                >
                  <span className="font-mono text-xs font-semibold whitespace-nowrap">
                    {fn.short}
                  </span>
                  <span className="mt-0.5 text-[11px] truncate w-full text-slate-400">
                    {fn.label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Min / Max / Avg / Trend Row */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            <div className="rounded border border-slate-800 bg-[#07090E] px-3 py-2">
              <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                Session Min
              </div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-slate-200">
                {sessionMin !== null && isFinite(sessionMin) ? sessionMin.toFixed(3) : '--'}
              </div>
            </div>
            <div className="rounded border border-slate-800 bg-[#07090E] px-3 py-2">
              <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                Session Max
              </div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-slate-200">
                {sessionMax !== null && isFinite(sessionMax) ? sessionMax.toFixed(3) : '--'}
              </div>
            </div>
            <div className="rounded border border-slate-800 bg-[#07090E] px-3 py-2">
              <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                Buffer Vpp
              </div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-slate-200">
                {stats.vpp.toFixed(3)} V
              </div>
            </div>
            <div className="rounded border border-slate-800 bg-[#07090E] px-3 py-2">
              <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                Frequency
              </div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-cyan-300">
                {formatFrequency(stats.freqHz)}
              </div>
            </div>
            <div className="col-span-2 sm:col-span-1 rounded border border-slate-800 bg-[#07090E] px-2 py-1 flex items-center justify-center">
              {sparklinePath ? (
                <svg viewBox="0 0 240 44" className="h-9 w-full overflow-visible">
                  <path
                    d={sparklinePath}
                    fill="none"
                    stroke={dmmChannel === 'CH1' ? '#06B6D4' : '#F59E0B'}
                    strokeWidth="1.75"
                  />
                </svg>
              ) : (
                <span className="text-[10px] font-mono text-slate-600">TREND</span>
              )}
            </div>
          </div>

          {/* Mode-Specific Hardware Configuration Strip */}
          <div className="flex flex-wrap items-center gap-3 rounded border border-slate-800 bg-[#0F1422] px-3 py-2 text-xs">
            {(dmmFunc === 'dc-volts' || dmmFunc === 'ac-volts') && (
              <label className="flex items-center gap-2 text-slate-300">
                <span className="text-slate-400">Input Divider:</span>
                <select
                  value={activeChannel.probeRatio}
                  onChange={(e) =>
                    onChangeActiveChannel({
                      ...activeChannel,
                      probeRatio: Number(e.target.value) as ProbeRatio,
                    })
                  }
                  className="rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100"
                >
                  <option value={1}>1× Direct (0–5V)</option>
                  <option value={5}>5× Divider (0–25V)</option>
                  <option value={11}>11× Divider (0–55V)</option>
                </select>
              </label>
            )}

            {dmmFunc === 'ac-volts' && (
              <label className="flex items-center gap-2 text-slate-300">
                <span className="text-slate-400">AC Approximation:</span>
                <select
                  value={calibration.acTopology}
                  onChange={(e) =>
                    onChangeCalibration({
                      ...calibration,
                      acTopology: e.target.value as AcApproximationTopology,
                    })
                  }
                  className="rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100"
                >
                  <option value="biased-rms">2.5V Mid-Rail True-RMS</option>
                  <option value="pp-sine">Peak-to-Peak Sine (Vpp / 2√2)</option>
                  <option value="rectified-diode">Half-Wave Diode (+0.65V Vf)</option>
                </select>
              </label>
            )}

            {dmmFunc === 'ohms' && (
              <>
                <label className="flex items-center gap-2 text-slate-300">
                  <span className="text-slate-400">Bridge Pin:</span>
                  <select
                    value={calibration.ohmRangePin}
                    onChange={(e) => {
                      const nextPin = e.target.value as OhmRangePin;
                      onChangeCalibration({
                        ...calibration,
                        ohmRangePin: nextPin,
                        refResistorOhms: nextPin === 'D5-100k' ? 100000 : 10000,
                      });
                      onSendNanoCommand?.(nextPin === 'D5-100k' ? 'R:100K' : 'R:10K');
                    }}
                    className="rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100"
                  >
                    <option value="D4-10k">D4 · 10 kΩ (Low/Mid Ω)</option>
                    <option value="D5-100k">D5 · 100 kΩ (High Ω)</option>
                  </select>
                </label>

                <label className="flex items-center gap-2 text-slate-300">
                  <span className="text-slate-400">Exact R_ref (Ω):</span>
                  <input
                    type="number"
                    min="100"
                    step="10"
                    value={calibration.refResistorOhms}
                    onChange={(e) =>
                      onChangeCalibration({
                        ...calibration,
                        refResistorOhms: Math.max(100, Number(e.target.value) || 10000),
                      })
                    }
                    className="w-24 rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100"
                  />
                </label>
              </>
            )}

            {dmmFunc === 'continuity' && (
              <>
                <label className="flex items-center gap-2 text-slate-300">
                  <span className="text-slate-400">Beep Threshold:</span>
                  <select
                    value={calibration.continuityThresholdOhms}
                    onChange={(e) =>
                      onChangeCalibration({
                        ...calibration,
                        continuityThresholdOhms: Number(e.target.value),
                      })
                    }
                    className="rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100"
                  >
                    <option value={10}>&lt; 10 Ω</option>
                    <option value={30}>&lt; 30 Ω</option>
                    <option value={50}>&lt; 50 Ω (Standard)</option>
                    <option value={100}>&lt; 100 Ω</option>
                  </select>
                </label>

                <button
                  type="button"
                  onClick={handleTestBuzzer}
                  className="inline-flex items-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800"
                >
                  <Volume2 className="h-3.5 w-3.5 text-cyan-400" />
                  <span>Test D8 Buzzer</span>
                </button>

                {sourceMode === 'simulator' && (
                  <button
                    type="button"
                    onClick={onToggleSimContinuityShort}
                    className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-medium transition-colors ${
                      simContinuityShort
                        ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-300'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <Zap className="h-3.5 w-3.5" />
                    <span>{simContinuityShort ? 'Probes Shorted (4.2 Ω)' : 'Touch Probes (Short)'}</span>
                  </button>
                )}
              </>
            )}

            {dmmFunc === 'current' && (
              <>
                <label className="flex items-center gap-2 text-slate-300">
                  <span className="text-slate-400">Sensor:</span>
                  <select
                    value={calibration.currentSensorMode}
                    onChange={(e) =>
                      onChangeCalibration({
                        ...calibration,
                        currentSensorMode: e.target.value as CurrentSensorMode,
                      })
                    }
                    className="rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100"
                  >
                    <option value="shunt">Low-Side Shunt Resistor</option>
                    <option value="acs712-5a">ACS712 5A (185 mV/A)</option>
                    <option value="acs712-20a">ACS712 20A (100 mV/A)</option>
                    <option value="acs712-30a">ACS712 30A (66 mV/A)</option>
                  </select>
                </label>
                {calibration.currentSensorMode === 'shunt' && (
                  <label className="flex items-center gap-2 text-slate-300">
                    <span className="text-slate-400">R_shunt (Ω):</span>
                    <input
                      type="number"
                      step="0.1"
                      min="0.01"
                      value={calibration.shuntResistorOhms}
                      onChange={(e) =>
                        onChangeCalibration({
                          ...calibration,
                          shuntResistorOhms: Math.max(0.01, Number(e.target.value) || 1),
                        })
                      }
                      className="w-20 rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100"
                    />
                  </label>
                )}
              </>
            )}

            {dmmFunc === 'frequency' && (
              <span className="text-slate-400 font-mono">
                Zero-crossing edge counter on {dmmChannel} ({dmmChannel === 'CH1' ? 'A0' : 'A1'}) ·
                Sample rate {(calibration.sampleRateHz / 1000).toFixed(1)} kS/s
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Live Arduino Nano Analog & Digital Pin Telemetry Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 bg-[#080B12] px-4 py-2 text-[11px] font-mono">
        <span className="text-slate-500 uppercase tracking-wider">Nano Pin Activity</span>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-slate-300">
          <span>
            <span className="text-cyan-400">A0:</span> {pins.a0Volts.toFixed(2)}V ({pins.a0Raw})
          </span>
          <span>
            <span className="text-amber-400">A1:</span> {pins.a1Volts.toFixed(2)}V ({pins.a1Raw})
          </span>
          <span>
            <span className="text-slate-400">D4 (10kΩ):</span>{' '}
            <span className={pins.d4State === 'HIGH (5V)' ? 'text-cyan-300' : 'text-slate-500'}>
              {pins.d4State}
            </span>
          </span>
          <span>
            <span className="text-slate-400">D5 (100kΩ):</span>{' '}
            <span className={pins.d5State === 'HIGH (5V)' ? 'text-cyan-300' : 'text-slate-500'}>
              {pins.d5State}
            </span>
          </span>
          <span>
            <span className="text-slate-400">D7 (Sense):</span>{' '}
            <span
              className={
                pins.d7Sense === 'LOW (SHORT)' ? 'text-emerald-400 font-semibold' : 'text-slate-400'
              }
            >
              {pins.d7Sense}
            </span>
          </span>
          <span>
            <span className="text-slate-400">D8 (Buzzer):</span>{' '}
            <span
              className={
                pins.d8Buzzer !== 'OFF' ? 'text-emerald-400 font-semibold' : 'text-slate-500'
              }
            >
              {pins.d8Buzzer}
            </span>
          </span>
          <span>
            <span className="text-slate-400">D13 (LED):</span>{' '}
            <span className={pins.d13Led === 'ON' ? 'text-amber-300 font-semibold' : 'text-slate-500'}>
              {pins.d13Led}
            </span>
          </span>
        </div>
      </div>
    </section>
  );
};
