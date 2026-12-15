import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Crosshair,
  Download,
  Pause,
  Play,
  SlidersHorizontal,
  Sparkles,
  StepForward,
} from 'lucide-react';
import {
  CalibrationConfig,
  ChannelConfig,
  CursorState,
  MathMode,
  ScopeMeasurements,
  TriggerConfig,
  TriggerStatus,
} from '../types/instrument';
import {
  adcToVolts,
  applyCoupling,
  computeFFT,
  computeScopeMeasurements,
  findTriggerIndex,
  formatFrequency,
} from '../utils/dsp';

interface OscilloscopeCanvasProps {
  rawA0: Int16Array;
  rawA1: Int16Array;
  bufferRevision: number;
  running: boolean;
  onToggleRunning: () => void;
  onSingleCapture: () => void;
  onAutoset: () => void;
  onExportCsv: () => void;
  ch1: ChannelConfig;
  ch2: ChannelConfig;
  timebaseSecPerDiv: number;
  horizontalOffsetDiv: number;
  trigger: TriggerConfig;
  onChangeTriggerLevel: (level: number) => void;
  triggerStatus: TriggerStatus;
  mathMode: MathMode;
  onChangeMathMode: (mode: MathMode) => void;
  calibration: CalibrationConfig;
  showDots: boolean;
  onToggleDots: () => void;
  cursors: CursorState;
  onChangeCursors: (next: CursorState) => void;
  onOpenMobileControls?: () => void;
}

const DIV_X = 10;
const DIV_Y = 8;

type DragTarget = 'trigger' | 'x1' | 'x2' | 'y1' | 'y2' | null;

export const OscilloscopeCanvas: React.FC<OscilloscopeCanvasProps> = ({
  rawA0,
  rawA1,
  bufferRevision,
  running,
  onToggleRunning,
  onSingleCapture,
  onAutoset,
  onExportCsv,
  ch1,
  ch2,
  timebaseSecPerDiv,
  horizontalOffsetDiv,
  trigger,
  onChangeTriggerLevel,
  triggerStatus,
  mathMode,
  onChangeMathMode,
  calibration,
  showDots,
  onToggleDots,
  cursors,
  onChangeCursors,
  onOpenMobileControls,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fftCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [canvasSize, setCanvasSize] = useState({ width: 800, height: 420 });
  const [hoverProbe, setHoverProbe] = useState<{
    x: number;
    y: number;
    tSec: number;
    vCh1: number;
    vCh2: number;
  } | null>(null);
  const [dragTarget, setDragTarget] = useState<DragTarget>(null);
  const [measureChannel, setMeasureChannel] = useState<'CH1' | 'CH2'>('CH1');

  // Observe container dimensions for crisp high-DPI canvas sizing
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(320, Math.floor(entry.contentRect.width));
        const h = Math.max(260, Math.floor(entry.contentRect.height));
        setCanvasSize({ width: w, height: h });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Process scaled & coupled voltage buffers
  const processed = useMemo(() => {
    const n = rawA0.length;
    const v1Raw = new Float32Array(n);
    const v2Raw = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      v1Raw[i] = adcToVolts(rawA0[i], calibration.vRefVolts, ch1.probeRatio, ch1.inverted);
      v2Raw[i] = adcToVolts(rawA1[i], calibration.vRefVolts, ch2.probeRatio, ch2.inverted);
    }
    const v1 = applyCoupling(v1Raw, ch1.coupling);
    const v2 = applyCoupling(v2Raw, ch2.coupling);

    const totalTimeSec = timebaseSecPerDiv * DIV_X;
    const samplesInWindow = Math.max(
      24,
      Math.min(n - 2, Math.round(totalTimeSec * calibration.sampleRateHz))
    );

    // Find stable trigger anchor within the buffer
    const trigBuf = trigger.source === 'CH1' ? v1 : v2;
    const searchStart = Math.max(1, Math.floor(samplesInWindow * 0.1));
    const searchEnd = Math.max(searchStart + 4, n - samplesInWindow);
    const trigResult = findTriggerIndex(trigBuf, trigger, searchStart, searchEnd);

    let startSample = Math.max(
      0,
      trigResult.triggered
        ? trigResult.index - samplesInWindow * (0.5 - horizontalOffsetDiv / DIV_X)
        : n - samplesInWindow
    );
    startSample = Math.max(0, Math.min(n - samplesInWindow - 1, startSample));

    const measCh1: ScopeMeasurements = computeScopeMeasurements(v1, calibration.sampleRateHz);
    const measCh2: ScopeMeasurements = computeScopeMeasurements(v2, calibration.sampleRateHz);

    return {
      v1,
      v2,
      samplesInWindow,
      startSample,
      triggered: trigResult.triggered,
      measCh1,
      measCh2,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    bufferRevision,
    rawA0,
    rawA1,
    calibration.vRefVolts,
    calibration.sampleRateHz,
    ch1.probeRatio,
    ch1.inverted,
    ch1.coupling,
    ch2.probeRatio,
    ch2.inverted,
    ch2.coupling,
    timebaseSecPerDiv,
    horizontalOffsetDiv,
    trigger,
  ]);

  const showFft = mathMode === 'fft-ch1' || mathMode === 'fft-ch2';

  const fftData = useMemo(() => {
    if (!showFft) return null;
    const src = mathMode === 'fft-ch1' ? processed.v1 : processed.v2;
    return computeFFT(src, calibration.sampleRateHz, 512);
  }, [showFft, mathMode, processed.v1, processed.v2, calibration.sampleRateHz]);

  // Draw main Oscilloscope Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const w = canvasSize.width;
    const h = canvasSize.height;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Obsidian background
    ctx.fillStyle = '#05070B';
    ctx.fillRect(0, 0, w, h);

    // Graticule grid (10x8)
    const divW = w / DIV_X;
    const divH = h / DIV_Y;
    const midX = w * 0.5;
    const midY = h * 0.5;

    ctx.lineWidth = 1;
    for (let i = 1; i < DIV_X; i++) {
      const x = Math.round(i * divW) + 0.5;
      ctx.strokeStyle = i === DIV_X / 2 ? '#273549' : '#131C2B';
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let j = 1; j < DIV_Y; j++) {
      const y = Math.round(j * divH) + 0.5;
      ctx.strokeStyle = j === DIV_Y / 2 ? '#273549' : '#131C2B';
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Center axis sub-ticks (5 sub-divisions per div)
    ctx.strokeStyle = '#334155';
    const subX = divW / 5;
    const subY = divH / 5;
    ctx.beginPath();
    for (let i = 0; i <= DIV_X * 5; i++) {
      const x = i * subX;
      ctx.moveTo(x, midY - 3);
      ctx.lineTo(x, midY + 3);
    }
    for (let j = 0; j <= DIV_Y * 5; j++) {
      const y = j * subY;
      ctx.moveTo(midX - 3, y);
      ctx.lineTo(midX + 3, y);
    }
    ctx.stroke();

    // Helper: volts -> canvas Y
    const voltsToY = (volts: number, ch: ChannelConfig) => {
      const divsFromCenter = (volts + ch.offsetVolts) / ch.voltsPerDiv;
      return midY - divsFromCenter * divH;
    };

    // Helper: draw trace
    const drawTrace = (buf: Float32Array, ch: ChannelConfig, glowColor: string) => {
      const { startSample, samplesInWindow } = processed;
      ctx.save();
      ctx.strokeStyle = ch.color;
      ctx.lineWidth = 1.8;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.shadowColor = glowColor;
      ctx.shadowBlur = 4;

      ctx.beginPath();
      const step = Math.max(1, samplesInWindow / (w * 1.5));
      let started = false;
      for (let s = 0; s <= samplesInWindow; s += step) {
        const rawIdx = startSample + s;
        const i0 = Math.floor(rawIdx);
        const i1 = Math.min(buf.length - 1, i0 + 1);
        const frac = rawIdx - i0;
        const val = buf[i0] * (1 - frac) + buf[i1] * frac;
        const x = (s / samplesInWindow) * w;
        const y = voltsToY(val, ch);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
      ctx.restore();

      // Optional sample dots when zoomed in
      if (showDots && samplesInWindow <= 260) {
        ctx.fillStyle = ch.color;
        const firstIdx = Math.ceil(startSample);
        const lastIdx = Math.min(buf.length - 1, Math.floor(startSample + samplesInWindow));
        for (let idx = firstIdx; idx <= lastIdx; idx++) {
          const x = ((idx - startSample) / samplesInWindow) * w;
          const y = voltsToY(buf[idx], ch);
          ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
        }
      }

      // Ground / 0V reference marker on left margin
      const gndY = Math.max(10, Math.min(h - 10, voltsToY(0, ch)));
      ctx.fillStyle = ch.color;
      ctx.beginPath();
      ctx.moveTo(0, gndY - 5);
      ctx.lineTo(10, gndY);
      ctx.lineTo(0, gndY + 5);
      ctx.closePath();
      ctx.fill();
    };

    if (ch2.enabled) {
      drawTrace(processed.v2, ch2, 'rgba(245, 158, 11, 0.35)');
    }
    if (ch1.enabled) {
      drawTrace(processed.v1, ch1, 'rgba(6, 182, 212, 0.4)');
    }

    // Optional Math trace (CH1 - CH2 or CH1 + CH2)
    if (mathMode === 'sub' || mathMode === 'add') {
      const mathBuf = new Float32Array(processed.v1.length);
      for (let i = 0; i < mathBuf.length; i++) {
        mathBuf[i] =
          mathMode === 'sub'
            ? processed.v1[i] - processed.v2[i]
            : processed.v1[i] + processed.v2[i];
      }
      const mathCh: ChannelConfig = {
        ...ch1,
        id: 'CH1',
        color: '#A78BFA',
      };
      drawTrace(mathBuf, mathCh, 'rgba(167, 139, 250, 0.3)');
    }

    // Draw Trigger level indicator on right edge + horizontal guide line
    const trigCh = trigger.source === 'CH1' ? ch1 : ch2;
    const trigY = Math.max(8, Math.min(h - 8, voltsToY(trigger.levelVolts, trigCh)));
    const trigX = w * (0.5 - horizontalOffsetDiv / DIV_X);

    // Subtle trigger horizontal dashed line when dragging or always subtle
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle =
      dragTarget === 'trigger' ? 'rgba(244, 63, 94, 0.85)' : 'rgba(244, 63, 94, 0.32)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, trigY);
    ctx.lineTo(w, trigY);
    ctx.stroke();

    // Vertical trigger time marker at top
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.28)';
    ctx.beginPath();
    ctx.moveTo(trigX, 0);
    ctx.lineTo(trigX, h);
    ctx.stroke();
    ctx.restore();

    // Trigger badge on right margin
    ctx.fillStyle = '#F43F5E';
    ctx.beginPath();
    ctx.moveTo(w, trigY - 6);
    ctx.lineTo(w - 14, trigY);
    ctx.lineTo(w, trigY + 6);
    ctx.closePath();
    ctx.fill();

    // Draw Time & Voltage Cursors if enabled
    if (cursors.enabled) {
      const x1 = cursors.x1Norm * w;
      const x2 = cursors.x2Norm * w;
      const y1 = cursors.y1Norm * h;
      const y2 = cursors.y2Norm * h;

      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1;

      // X1, X2 vertical cursors
      ctx.strokeStyle = '#38BDF8';
      ctx.beginPath();
      ctx.moveTo(x1, 0);
      ctx.lineTo(x1, h);
      ctx.moveTo(x2, 0);
      ctx.lineTo(x2, h);
      ctx.stroke();

      // Y1, Y2 horizontal cursors
      ctx.strokeStyle = '#FBBF24';
      ctx.beginPath();
      ctx.moveTo(0, y1);
      ctx.lineTo(w, y1);
      ctx.moveTo(0, y2);
      ctx.lineTo(w, y2);
      ctx.stroke();
      ctx.restore();

      // Small handle tabs
      ctx.fillStyle = '#38BDF8';
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.fillText('X1', Math.min(w - 20, x1 + 4), 14);
      ctx.fillText('X2', Math.min(w - 20, x2 + 4), 14);

      ctx.fillStyle = '#FBBF24';
      ctx.fillText('Y1', 16, Math.max(12, y1 - 4));
      ctx.fillText('Y2', 16, Math.max(12, y2 - 4));
    }

    // Hover crosshair guide
    if (hoverProbe && !dragTarget) {
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.3)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hoverProbe.x, 0);
      ctx.lineTo(hoverProbe.x, h);
      ctx.moveTo(0, hoverProbe.y);
      ctx.lineTo(w, hoverProbe.y);
      ctx.stroke();
      ctx.restore();
    }
  }, [
    canvasSize,
    processed,
    ch1,
    ch2,
    trigger,
    horizontalOffsetDiv,
    mathMode,
    showDots,
    cursors,
    hoverProbe,
    dragTarget,
  ]);

  // Draw FFT Spectrum Canvas when active
  useEffect(() => {
    if (!showFft || !fftData) return;
    const canvas = fftCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const w = canvasSize.width;
    const h = 136;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#06080D';
    ctx.fillRect(0, 0, w, h);

    // Horizontal dB grid (-80 to +20 dBV)
    ctx.strokeStyle = '#141C2B';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const y = (h / 4) * i;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    const { magnitudesDb } = fftData;
    const minDb = -80;
    const maxDb = 20;
    const spanDb = maxDb - minDb;

    ctx.strokeStyle = mathMode === 'fft-ch1' ? '#06B6D4' : '#F59E0B';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 1; i < magnitudesDb.length; i++) {
      const x = (i / (magnitudesDb.length - 1)) * w;
      const norm = Math.max(0, Math.min(1, (magnitudesDb[i] - minDb) / spanDb));
      const y = h - norm * (h - 14) - 6;
      if (i === 1) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Fill subtly under FFT curve
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fillStyle =
      mathMode === 'fft-ch1' ? 'rgba(6, 182, 212, 0.12)' : 'rgba(245, 158, 11, 0.12)';
    ctx.fill();
  }, [showFft, fftData, canvasSize.width, mathMode]);

  // Pointer interactions: draggable Trigger level, Cursors, and Hover Probe
  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const w = rect.width;
      const h = rect.height;

      const trigCh = trigger.source === 'CH1' ? ch1 : ch2;
      const divH = h / DIV_Y;
      const midY = h * 0.5;
      const trigY = midY - ((trigger.levelVolts + trigCh.offsetVolts) / trigCh.voltsPerDiv) * divH;

      if (x >= w - 28 && Math.abs(y - trigY) <= 18) {
        setDragTarget('trigger');
        canvas.setPointerCapture(e.pointerId);
        return;
      }

      if (cursors.enabled) {
        const x1 = cursors.x1Norm * w;
        const x2 = cursors.x2Norm * w;
        const y1 = cursors.y1Norm * h;
        const y2 = cursors.y2Norm * h;
        if (Math.abs(x - x1) <= 10) {
          setDragTarget('x1');
          canvas.setPointerCapture(e.pointerId);
          return;
        }
        if (Math.abs(x - x2) <= 10) {
          setDragTarget('x2');
          canvas.setPointerCapture(e.pointerId);
          return;
        }
        if (Math.abs(y - y1) <= 10) {
          setDragTarget('y1');
          canvas.setPointerCapture(e.pointerId);
          return;
        }
        if (Math.abs(y - y2) <= 10) {
          setDragTarget('y2');
          canvas.setPointerCapture(e.pointerId);
          return;
        }
      }
    },
    [ch1, ch2, cursors, trigger.levelVolts, trigger.source]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
      const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
      const w = rect.width;
      const h = rect.height;
      const divH = h / DIV_Y;
      const midY = h * 0.5;

      if (dragTarget === 'trigger') {
        const trigCh = trigger.source === 'CH1' ? ch1 : ch2;
        const volts = ((midY - y) / divH) * trigCh.voltsPerDiv - trigCh.offsetVolts;
        onChangeTriggerLevel(Number(volts.toFixed(2)));
        return;
      }
      if (dragTarget === 'x1') {
        onChangeCursors({ ...cursors, x1Norm: x / w });
        return;
      }
      if (dragTarget === 'x2') {
        onChangeCursors({ ...cursors, x2Norm: x / w });
        return;
      }
      if (dragTarget === 'y1') {
        onChangeCursors({ ...cursors, y1Norm: y / h });
        return;
      }
      if (dragTarget === 'y2') {
        onChangeCursors({ ...cursors, y2Norm: y / h });
        return;
      }

      // Compute hover probe readout
      const tSec = (x / w) * (timebaseSecPerDiv * DIV_X);
      const vCh1 = ((midY - y) / divH) * ch1.voltsPerDiv - ch1.offsetVolts;
      const vCh2 = ((midY - y) / divH) * ch2.voltsPerDiv - ch2.offsetVolts;
      setHoverProbe({ x, y, tSec, vCh1, vCh2 });
    },
    [
      dragTarget,
      timebaseSecPerDiv,
      ch1,
      ch2,
      trigger.source,
      onChangeTriggerLevel,
      cursors,
      onChangeCursors,
    ]
  );

  const handlePointerUp = useCallback(() => {
    setDragTarget(null);
  }, []);

  const handleSavePng = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `nanoscope-capture-${Date.now()}.png`;
    a.click();
  }, []);

  // Cursor delta calculations
  const cursorDeltas = useMemo(() => {
    const totalTime = timebaseSecPerDiv * DIV_X;
    const t1 = cursors.x1Norm * totalTime;
    const t2 = cursors.x2Norm * totalTime;
    const dt = Math.abs(t2 - t1);
    const invDt = dt > 1e-9 ? 1 / dt : 0;

    const activeCh = measureChannel === 'CH1' ? ch1 : ch2;
    const yToVolts = (yNorm: number) =>
      (0.5 - yNorm) * DIV_Y * activeCh.voltsPerDiv - activeCh.offsetVolts;
    const v1 = yToVolts(cursors.y1Norm);
    const v2 = yToVolts(cursors.y2Norm);
    const dv = Math.abs(v2 - v1);

    return { dt, invDt, v1, v2, dv };
  }, [cursors, timebaseSecPerDiv, measureChannel, ch1, ch2]);

  const activeMeas = measureChannel === 'CH1' ? processed.measCh1 : processed.measCh2;

  const formatTimebase = (sec: number) => {
    if (sec < 0.001) return `${Math.round(sec * 1_000_000)} µs/div`;
    if (sec < 1) return `${(sec * 1000).toFixed(sec * 1000 < 10 ? 1 : 0)} ms/div`;
    return `${sec.toFixed(1)} s/div`;
  };

  const formatDeltaTime = (sec: number) => {
    if (sec < 0.001) return `${(sec * 1_000_000).toFixed(1)} µs`;
    if (sec < 1) return `${(sec * 1000).toFixed(2)} ms`;
    return `${sec.toFixed(3)} s`;
  };

  return (
    <section className="flex min-h-0 flex-1 flex-col border border-slate-800 bg-[#0B0E17] rounded-md overflow-hidden">
      {/* Scope Action & Telemetry Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-[#0F1422] px-4 py-2">
        <div className="flex items-center gap-4 text-xs font-mono">
          <span
            className={`font-semibold ${
              triggerStatus === 'TRIG'
                ? 'text-emerald-400'
                : triggerStatus === 'AUTO'
                ? 'text-cyan-400'
                : triggerStatus === 'WAIT'
                ? 'text-amber-400'
                : 'text-rose-400'
            }`}
          >
            {triggerStatus === 'TRIG'
              ? '● TRIG'
              : triggerStatus === 'AUTO'
              ? '● AUTO'
              : triggerStatus === 'WAIT'
              ? '▲ WAIT'
              : '■ STOP'}
          </span>
          <span className="text-slate-500">·</span>
          <span className="text-slate-200">{formatTimebase(timebaseSecPerDiv)}</span>
          <span className="text-slate-500">·</span>
          <span className="text-slate-400">
            {(calibration.sampleRateHz / 1000).toFixed(1)} kS/s
          </span>
          <span className="hidden sm:inline text-slate-500">·</span>
          <span className="hidden sm:inline text-cyan-400">
            CH1 {ch1.voltsPerDiv}V/{ch1.coupling}
          </span>
          {ch2.enabled && (
            <>
              <span className="hidden sm:inline text-slate-500">/</span>
              <span className="hidden sm:inline text-amber-400">
                CH2 {ch2.voltsPerDiv}V/{ch2.coupling}
              </span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {onOpenMobileControls && (
            <button
              type="button"
              onClick={onOpenMobileControls}
              className="lg:hidden inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 text-xs font-semibold text-cyan-300"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Controls</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleRunning}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded px-2.5 py-1 text-xs font-medium transition-colors ${
              running
                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25'
                : 'bg-rose-500/15 text-rose-300 border border-rose-500/30 hover:bg-rose-500/25'
            }`}
          >
            {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{running ? 'Run' : 'Stop'}</span>
          </button>

          <button
            type="button"
            onClick={onSingleCapture}
            className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors"
            title="Capture a single triggered frame"
          >
            <StepForward className="h-3.5 w-3.5" />
            <span>Single</span>
          </button>

          <button
            type="button"
            onClick={onAutoset}
            className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors"
            title="Auto-range vertical scale, timebase, and trigger level"
          >
            <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
            <span>Autoset</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeCursors({ ...cursors, enabled: !cursors.enabled })}
            className={`inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded border px-2.5 py-1 text-xs font-medium transition-colors ${
              cursors.enabled
                ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-300'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" />
            <span>Cursors</span>
          </button>

          <button
            type="button"
            onClick={onToggleDots}
            className={`hidden md:inline-flex items-center whitespace-nowrap shrink-0 rounded border px-2.5 py-1 text-xs font-medium transition-colors ${
              showDots
                ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-300'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            Dots
          </button>

          <select
            aria-label="Math and FFT mode"
            value={mathMode}
            onChange={(e) => onChangeMathMode(e.target.value as MathMode)}
            className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-medium text-slate-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-500"
          >
            <option value="off">Math: Off</option>
            <option value="fft-ch1">FFT: CH1</option>
            <option value="fft-ch2">FFT: CH2</option>
            <option value="sub">CH1 − CH2</option>
            <option value="add">CH1 + CH2</option>
          </select>

          <button
            type="button"
            onClick={handleSavePng}
            className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors"
            title="Save scope graticule as PNG"
          >
            <Camera className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors"
            title="Export visible sample buffer to CSV"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Main Graticule Stage */}
      <div ref={containerRef} className="relative min-h-[280px] flex-1 bg-[#05070B]">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => {
            setHoverProbe(null);
            setDragTarget(null);
          }}
          className="block h-full w-full cursor-crosshair touch-none"
        />

        {/* Trigger Level & Hover Probe Floating Corner HUD */}
        <div className="pointer-events-none absolute top-2.5 left-3 flex flex-col gap-1 text-[11px] font-mono">
          <div className="rounded bg-slate-950/80 px-2 py-0.5 text-slate-300 border border-slate-800/80">
            TRIG {trigger.source} {trigger.slope === 'rising' ? '↗' : '↘'}{' '}
            <span className="text-rose-400">{trigger.levelVolts.toFixed(2)} V</span>
          </div>
          {hoverProbe && (
            <div className="rounded bg-slate-950/85 px-2 py-0.5 text-slate-300 border border-slate-800/80">
              t: {formatDeltaTime(hoverProbe.tSec)} · CH1: {hoverProbe.vCh1.toFixed(2)} V
              {ch2.enabled ? ` · CH2: ${hoverProbe.vCh2.toFixed(2)} V` : ''}
            </div>
          )}
        </div>

        {/* Cursor Delta HUD */}
        {cursors.enabled && (
          <div className="pointer-events-none absolute top-2.5 right-5 rounded border border-slate-700/80 bg-slate-950/90 px-3 py-2 text-[11px] font-mono text-slate-200">
            <div className="flex items-center justify-between gap-4">
              <span className="text-sky-400">ΔT: {formatDeltaTime(cursorDeltas.dt)}</span>
              <span className="text-slate-400">
                1/ΔT: {formatFrequency(cursorDeltas.invDt)}
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between gap-4">
              <span className="text-amber-300">ΔV: {cursorDeltas.dv.toFixed(3)} V</span>
              <span className="text-slate-400">
                Y1 {cursorDeltas.v1.toFixed(2)}V / Y2 {cursorDeltas.v2.toFixed(2)}V
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Optional FFT Spectrum Sub-Viewport */}
      {showFft && fftData && (
        <div className="border-t border-slate-800 bg-[#06080D]">
          <div className="flex items-center justify-between px-4 py-1 text-[11px] font-mono text-slate-400 border-b border-slate-800/70">
            <span>
              FFT SPECTRUM ({mathMode === 'fft-ch1' ? 'CH1 · A0' : 'CH2 · A1'}) · Hann Window
              (512-pt)
            </span>
            <span className="text-cyan-300">
              Peak: {formatFrequency(fftData.peakFreqHz)} ({fftData.peakDb.toFixed(1)} dBV)
            </span>
          </div>
          <canvas ref={fftCanvasRef} className="block h-[136px] w-full" />
        </div>
      )}

      {/* Hardware Measurements Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-800 bg-[#0D111A] px-4 py-2">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Measure
          </span>
          <div className="inline-flex rounded border border-slate-800 bg-slate-950 p-0.5">
            <button
              type="button"
              onClick={() => setMeasureChannel('CH1')}
              className={`rounded px-2 py-0.5 text-[11px] font-mono font-medium transition-colors ${
                measureChannel === 'CH1'
                  ? 'bg-cyan-500/20 text-cyan-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              CH1
            </button>
            <button
              type="button"
              onClick={() => setMeasureChannel('CH2')}
              className={`rounded px-2 py-0.5 text-[11px] font-mono font-medium transition-colors ${
                measureChannel === 'CH2'
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              CH2
            </button>
          </div>
        </div>

        <div className="grid flex-1 grid-cols-4 gap-3 sm:grid-cols-8 text-xs font-mono">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Vpp</div>
            <div className="text-slate-100">{activeMeas.vpp.toFixed(3)} V</div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Vrms</div>
            <div className="text-slate-100">{activeMeas.vrms.toFixed(3)} V</div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Vavg</div>
            <div className="text-slate-100">{activeMeas.vavg.toFixed(3)} V</div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Vmin</div>
            <div className="text-slate-300">{activeMeas.vmin.toFixed(2)} V</div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Vmax</div>
            <div className="text-slate-300">{activeMeas.vmax.toFixed(2)} V</div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Freq</div>
            <div className="text-cyan-300">{formatFrequency(activeMeas.freqHz)}</div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Duty</div>
            <div className="text-slate-100">
              {activeMeas.freqHz > 0 ? `${activeMeas.dutyPct.toFixed(1)}%` : '--'}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Rise</div>
            <div className="text-slate-300">
              {activeMeas.riseTimeUs > 0 ? `${activeMeas.riseTimeUs.toFixed(0)} µs` : '--'}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
