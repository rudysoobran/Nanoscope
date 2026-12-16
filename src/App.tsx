import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, SlidersHorizontal, X } from 'lucide-react';
import { TopBar } from './components/TopBar';
import { MobileBottomNav } from './components/MobileBottomNav';
import { ConnectModal } from './components/ConnectModal';
import { ControlSidebar } from './components/ControlSidebar';
import { OscilloscopeCanvas } from './components/OscilloscopeCanvas';
import { MultimeterPanel } from './components/MultimeterPanel';
import { NanoSetupView } from './components/NanoSetupView';
import { UsersGuideView } from './components/UsersGuideView';
import { SerialConsoleDrawer } from './components/SerialConsoleDrawer';
import { FunctionGeneratorPanel } from './components/FunctionGeneratorPanel';
import { QrInstallSection } from './components/QrInstallSection';
import { useArduinoSerial } from './hooks/useArduinoSerial';
import { useArduinoBluetooth } from './hooks/useArduinoBluetooth';
import {
  CalibrationConfig,
  ChannelConfig,
  ChannelId,
  CursorState,
  DmmFunction,
  FunctionGeneratorConfig,
  MathMode,
  RecordedSample,
  SerialLogEntry,
  SignalSourceMode,
  SimulatorConfig,
  TriggerConfig,
  TriggerStatus,
  WorkspaceTab,
} from './types/instrument';
import { adcToVolts, computeScopeMeasurements, findTriggerIndex } from './utils/dsp';
import { generateSimulatedAdcPair } from './utils/signalGenerator';

const BUFFER_SIZE = 4096;

const DMM_SERIAL_MODE_CMD: Record<DmmFunction, string> = {
  'dc-volts': 'M:DC',
  'ac-volts': 'M:AC',
  ohms: 'M:RES',
  continuity: 'M:CONT',
  current: 'M:DC',
  frequency: 'M:DC',
};

function formatFuncGenCommand(fg: FunctionGeneratorConfig): string {
  if (!fg.enabled) return 'FG:OFF';
  if (fg.waveform === 'stepper') {
    return `FG:STEP,${fg.frequencyHz},${fg.stepperHalfStep ? 1 : 0},${fg.stepperDir === 'cw' ? 1 : 0}`;
  }
  const invFlag = fg.ulnEnabled && fg.ulnInvertCompensate ? 1 : 0;
  if (fg.waveform === 'sine') {
    return `FG:SINE,${fg.frequencyHz},${fg.amplitudePct},${invFlag}`;
  }
  return `FG:SQR,${fg.frequencyHz},${fg.dutyPct},${invFlag}`;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('bench');
  const [sourceMode, setSourceMode] = useState<SignalSourceMode>('simulator');
  const [running, setRunning] = useState(true);
  const [singleArmed, setSingleArmed] = useState(false);
  const [mobileControlsOpen, setMobileControlsOpen] = useState(false);
  const [connectModalOpen, setConnectModalOpen] = useState(false);

  const [ch1, setCh1] = useState<ChannelConfig>({
    id: 'CH1',
    pin: 'A0',
    enabled: true,
    voltsPerDiv: 1,
    offsetVolts: -2.5,
    coupling: 'DC',
    probeRatio: 1,
    inverted: false,
    color: '#06B6D4',
  });

  const [ch2, setCh2] = useState<ChannelConfig>({
    id: 'CH2',
    pin: 'A1',
    enabled: true,
    voltsPerDiv: 2,
    offsetVolts: -6,
    coupling: 'DC',
    probeRatio: 5,
    inverted: false,
    color: '#F59E0B',
  });

  const [funcGen, setFuncGen] = useState<FunctionGeneratorConfig>({
    enabled: true,
    waveform: 'sine',
    frequencyHz: 250,
    dutyPct: 50,
    amplitudePct: 100,
    ulnEnabled: true,
    ulnSupplyVolts: 12,
    ulnInvertCompensate: true,
    ulnPullupOhms: 1000,
    stepperDir: 'cw',
    stepperHalfStep: true,
    routeToCh2Sim: true,
  });

  const [timebaseSecPerDiv, setTimebaseSecPerDiv] = useState<number>(0.002);
  const [horizontalOffsetDiv, setHorizontalOffsetDiv] = useState<number>(0);

  const [trigger, setTrigger] = useState<TriggerConfig>({
    source: 'CH1',
    mode: 'auto',
    slope: 'rising',
    levelVolts: 2.5,
    holdoffMs: 10,
  });
  const [triggerStatus, setTriggerStatus] = useState<TriggerStatus>('AUTO');

  const [mathMode, setMathMode] = useState<MathMode>('off');
  const [showDots, setShowDots] = useState(false);
  const [cursors, setCursors] = useState<CursorState>({
    enabled: false,
    x1Norm: 0.28,
    x2Norm: 0.72,
    y1Norm: 0.25,
    y2Norm: 0.75,
  });

  const [dmmFunc, setDmmFunc] = useState<DmmFunction>('dc-volts');
  const [dmmChannel, setDmmChannel] = useState<ChannelId>('CH1');
  const [hardwareD7Short, setHardwareD7Short] = useState<boolean | null>(null);

  const [calibration, setCalibration] = useState<CalibrationConfig>({
    vRefVolts: 5.0,
    refResistorOhms: 10000,
    ohmRangePin: 'D4-10k',
    acTopology: 'biased-rms',
    continuityThresholdOhms: 50,
    shuntResistorOhms: 1.0,
    currentSensorMode: 'shunt',
    sampleRateHz: 10000,
  });

  const [simConfig, setSimConfig] = useState<SimulatorConfig>({
    ch1Waveform: 'pwm',
    ch1FreqHz: 490,
    ch1AmpVolts: 4.8,
    ch1OffsetVolts: 2.4,
    ch1DutyPct: 38,
    ch2Waveform: 'sine',
    ch2FreqHz: 160,
    ch2AmpVolts: 2.6,
    ch2OffsetVolts: 2.5,
    ch2DutyPct: 50,
    noiseMv: 18,
    simResistanceOhms: 4700,
    simContinuityShort: false,
  });

  const rawA0Ref = useRef<Int16Array>(new Int16Array(BUFFER_SIZE));
  const rawA1Ref = useRef<Int16Array>(new Int16Array(BUFFER_SIZE));
  const [bufferRevision, setBufferRevision] = useState(0);

  const [logs, setLogs] = useState<SerialLogEntry[]>([]);
  const logIdRef = useRef(1);
  const lastLogPushRef = useRef(0);
  const [recording, setRecording] = useState(false);
  const recordedSamplesRef = useRef<RecordedSample[]>([]);
  const [recordedCount, setRecordedCount] = useState(0);
  const recordStartRef = useRef(performance.now());

  const pushSamples = useCallback(
    (batchA0: number[], batchA1: number[], d7Short?: boolean | null) => {
      if (!running && !singleArmed) return;
      const count = Math.min(batchA0.length, BUFFER_SIZE);
      if (count <= 0) return;

      if (typeof d7Short === 'boolean') {
        setHardwareD7Short(d7Short);
      }

      const buf0 = rawA0Ref.current;
      const buf1 = rawA1Ref.current;

      if (count >= BUFFER_SIZE) {
        for (let i = 0; i < BUFFER_SIZE; i++) {
          buf0[i] = batchA0[batchA0.length - BUFFER_SIZE + i];
          buf1[i] = batchA1[batchA1.length - BUFFER_SIZE + i];
        }
      } else {
        buf0.copyWithin(0, count);
        buf1.copyWithin(0, count);
        const start = BUFFER_SIZE - count;
        for (let i = 0; i < count; i++) {
          buf0[start + i] = batchA0[i];
          buf1[start + i] = batchA1[i];
        }
      }

      const trigCh = trigger.source === 'CH1' ? ch1 : ch2;
      const trigBufRaw = trigger.source === 'CH1' ? buf0 : buf1;
      const trigVolts = new Float32Array(512);
      const offsetStart = BUFFER_SIZE - 512;
      for (let i = 0; i < 512; i++) {
        trigVolts[i] = adcToVolts(
          trigBufRaw[offsetStart + i],
          calibration.vRefVolts,
          trigCh.probeRatio,
          trigCh.inverted
        );
      }
      const trigCheck = findTriggerIndex(trigVolts, trigger, 16, 480);

      if (singleArmed) {
        if (trigCheck.triggered) {
          setSingleArmed(false);
          setRunning(false);
          setTriggerStatus('STOP');
        } else {
          setTriggerStatus('WAIT');
        }
      } else {
        setTriggerStatus(
          trigCheck.triggered ? 'TRIG' : trigger.mode === 'normal' ? 'WAIT' : 'AUTO'
        );
      }

      if (recording) {
        const nowMs = performance.now() - recordStartRef.current;
        for (let i = 0; i < batchA0.length; i++) {
          recordedSamplesRef.current.push({
            tMs: Number(nowMs.toFixed(2)),
            rawA0: batchA0[i],
            rawA1: batchA1[i],
            vA0: adcToVolts(batchA0[i], calibration.vRefVolts, ch1.probeRatio, ch1.inverted),
            vA1: adcToVolts(batchA1[i], calibration.vRefVolts, ch2.probeRatio, ch2.inverted),
          });
        }
        setRecordedCount(recordedSamplesRef.current.length);
      }

      const nowPerf = performance.now();
      if (nowPerf - lastLogPushRef.current > 120) {
        lastLogPushRef.current = nowPerf;
        const latest0 = batchA0[batchA0.length - 1];
        const latest1 = batchA1[batchA1.length - 1];
        const nowStr = new Date().toLocaleTimeString('en-US', {
          hour12: false,
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });
        const entry: SerialLogEntry = {
          id: logIdRef.current++,
          timestamp: nowStr,
          rawA0: latest0,
          rawA1: latest1,
          vA0: adcToVolts(latest0, calibration.vRefVolts, ch1.probeRatio, ch1.inverted),
          vA1: adcToVolts(latest1, calibration.vRefVolts, ch2.probeRatio, ch2.inverted),
        };
        setLogs((prev) => [entry, ...prev.slice(0, 49)]);
      }

      setBufferRevision((r) => (r + 1) % 100000);
    },
    [running, singleArmed, trigger, ch1, ch2, calibration.vRefVolts, recording]
  );

  const serial = useArduinoSerial({
    onSamplesBatch: useCallback(
      (a0, a1, d7Short) => {
        if (sourceMode === 'serial') {
          pushSamples(a0, a1, d7Short);
        }
      },
      [sourceMode, pushSamples]
    ),
  });

  const ble = useArduinoBluetooth({
    onSamplesBatch: useCallback(
      (a0, a1, d7Short) => {
        if (sourceMode === 'bluetooth') {
          pushSamples(a0, a1, d7Short);
        }
      },
      [sourceMode, pushSamples]
    ),
  });

  useEffect(() => {
    if (sourceMode === 'serial' && !serial.connected) {
      setSourceMode('simulator');
      setHardwareD7Short(null);
    } else if (sourceMode === 'bluetooth' && !ble.connected) {
      setSourceMode('simulator');
      setHardwareD7Short(null);
    }
  }, [sourceMode, serial.connected, ble.connected]);

  const sendHardwareCommand = useCallback(
    (cmd: string) => {
      if (sourceMode === 'serial' && serial.connected) {
        void serial.sendCommand(cmd);
      } else if (sourceMode === 'bluetooth' && ble.connected) {
        void ble.sendCommand(cmd);
      }
    },
    [sourceMode, serial, ble]
  );

  const handleChangeDmmFunc = useCallback(
    (nextFunc: DmmFunction) => {
      setDmmFunc(nextFunc);
      sendHardwareCommand(DMM_SERIAL_MODE_CMD[nextFunc]);
    },
    [sendHardwareCommand]
  );

  const handleChangeFuncGen = useCallback(
    (nextFg: FunctionGeneratorConfig) => {
      setFuncGen(nextFg);
      sendHardwareCommand(formatFuncGenCommand(nextFg));
    },
    [sendHardwareCommand]
  );

  useEffect(() => {
    if (serial.connected && sourceMode === 'serial' && serial.measuredSampleRate > 50) {
      setCalibration((prev) => ({
        ...prev,
        sampleRateHz: serial.measuredSampleRate,
      }));
    } else if (ble.connected && sourceMode === 'bluetooth' && ble.measuredSampleRate > 20) {
      setCalibration((prev) => ({
        ...prev,
        sampleRateHz: ble.measuredSampleRate,
      }));
    } else if (sourceMode === 'simulator') {
      setHardwareD7Short(null);
      setCalibration((prev) =>
        prev.sampleRateHz !== 10000 ? { ...prev, sampleRateHz: 10000 } : prev
      );
    }
  }, [
    serial.connected,
    serial.measuredSampleRate,
    ble.connected,
    ble.measuredSampleRate,
    sourceMode,
  ]);

  const seededRef = useRef(false);
  if (!seededRef.current) {
    seededRef.current = true;
    for (let i = 0; i < BUFFER_SIZE; i++) {
      const { rawA0, rawA1 } = generateSimulatedAdcPair(
        i,
        10000,
        calibration,
        simConfig,
        dmmFunc,
        funcGen,
        ch2.probeRatio
      );
      rawA0Ref.current[i] = rawA0;
      rawA1Ref.current[i] = rawA1;
    }
  }

  const simPhaseIdxRef = useRef(BUFFER_SIZE);
  useEffect(() => {
    if (sourceMode !== 'simulator' || (!running && !singleArmed)) {
      if (!running && !singleArmed) {
        setTriggerStatus('STOP');
      }
      return;
    }

    const intervalMs = 33;
    const samplesPerTick = Math.round((calibration.sampleRateHz * intervalMs) / 1000);

    const timer = window.setInterval(() => {
      const a0Batch: number[] = new Array(samplesPerTick);
      const a1Batch: number[] = new Array(samplesPerTick);
      for (let i = 0; i < samplesPerTick; i++) {
        const pair = generateSimulatedAdcPair(
          simPhaseIdxRef.current++,
          calibration.sampleRateHz,
          calibration,
          simConfig,
          dmmFunc,
          funcGen,
          ch2.probeRatio
        );
        a0Batch[i] = pair.rawA0;
        a1Batch[i] = pair.rawA1;
      }
      pushSamples(a0Batch, a1Batch, null);
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [
    sourceMode,
    running,
    singleArmed,
    calibration,
    simConfig,
    dmmFunc,
    funcGen,
    ch2.probeRatio,
    pushSamples,
  ]);

  const handleToggleSerial = useCallback(async () => {
    if (serial.connected) {
      await serial.disconnect();
      setSourceMode(ble.connected ? 'bluetooth' : 'simulator');
      setHardwareD7Short(null);
    } else {
      if (ble.connected) await ble.disconnect();
      const ok = await serial.connect();
      if (ok) {
        setSourceMode('serial');
        setRunning(true);
        setConnectModalOpen(false);
        void serial.sendCommand(DMM_SERIAL_MODE_CMD[dmmFunc]);
        void serial.sendCommand(calibration.ohmRangePin === 'D5-100k' ? 'R:100K' : 'R:10K');
        void serial.sendCommand(formatFuncGenCommand(funcGen));
      }
    }
  }, [serial, ble, dmmFunc, calibration.ohmRangePin, funcGen]);

  const handleToggleBluetooth = useCallback(async () => {
    if (ble.connected) {
      await ble.disconnect();
      setSourceMode(serial.connected ? 'serial' : 'simulator');
      setHardwareD7Short(null);
    } else {
      if (serial.connected) await serial.disconnect();
      const ok = await ble.connect();
      if (ok) {
        setSourceMode('bluetooth');
        setRunning(true);
        setConnectModalOpen(false);
        void ble.sendCommand(DMM_SERIAL_MODE_CMD[dmmFunc]);
        void ble.sendCommand(calibration.ohmRangePin === 'D5-100k' ? 'R:100K' : 'R:10K');
        void ble.sendCommand(formatFuncGenCommand(funcGen));
      }
    }
  }, [ble, serial, dmmFunc, calibration.ohmRangePin, funcGen]);

  const handleDisconnectAll = useCallback(async () => {
    if (serial.connected) await serial.disconnect();
    if (ble.connected) await ble.disconnect();
    setSourceMode('simulator');
    setHardwareD7Short(null);
  }, [serial, ble]);

  const handleToggleRunning = useCallback(() => {
    setSingleArmed(false);
    setRunning((r) => !r);
  }, []);

  const handleSingleCapture = useCallback(() => {
    setRunning(false);
    setSingleArmed(true);
    setTrigger((t) => ({ ...t, mode: 'single' }));
  }, []);

  const handleAutoset = useCallback(() => {
    const buf = trigger.source === 'CH1' ? rawA0Ref.current : rawA1Ref.current;
    const ch = trigger.source === 'CH1' ? ch1 : ch2;
    const setCh = trigger.source === 'CH1' ? setCh1 : setCh2;

    const volts = new Float32Array(buf.length);
    for (let i = 0; i < buf.length; i++) {
      volts[i] = adcToVolts(buf[i], calibration.vRefVolts, ch.probeRatio, ch.inverted);
    }
    const meas = computeScopeMeasurements(volts, calibration.sampleRateHz);

    const desiredVDiv = Math.max(0.1, meas.vpp / 4.2);
    const steps = [0.1, 0.2, 0.5, 1, 2, 5, 10];
    const pickedVDiv = steps.find((s) => s >= desiredVDiv) ?? 10;
    const centerOffset = -((meas.vmin + meas.vmax) * 0.5);

    setCh({
      ...ch,
      voltsPerDiv: pickedVDiv,
      offsetVolts: Number(centerOffset.toFixed(2)),
    });

    if (meas.freqHz > 1) {
      const targetTotalSec = 2.5 / meas.freqHz;
      const desiredSecPerDiv = targetTotalSec / 10;
      const tbSteps = [0.0002, 0.0005, 0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2];
      const pickedTb = tbSteps.find((s) => s >= desiredSecPerDiv) ?? 0.2;
      setTimebaseSecPerDiv(pickedTb);
    }

    setTrigger((t) => ({
      ...t,
      levelVolts: Number(((meas.vmin + meas.vmax) * 0.5).toFixed(2)),
    }));
  }, [trigger.source, ch1, ch2, calibration.vRefVolts, calibration.sampleRateHz]);

  const handleExportBufferCsv = useCallback(() => {
    const lines = ['sample_index,time_ms,A0_raw,CH1_volts,A1_raw,CH2_volts'];
    const buf0 = rawA0Ref.current;
    const buf1 = rawA1Ref.current;
    for (let i = 0; i < buf0.length; i++) {
      const tMs = ((i / calibration.sampleRateHz) * 1000).toFixed(4);
      const v1 = adcToVolts(buf0[i], calibration.vRefVolts, ch1.probeRatio, ch1.inverted).toFixed(4);
      const v2 = adcToVolts(buf1[i], calibration.vRefVolts, ch2.probeRatio, ch2.inverted).toFixed(4);
      lines.push(`${i},${tMs},${buf0[i]},${v1},${buf1[i]},${v2}`);
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nanoscope-buffer-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [calibration.sampleRateHz, calibration.vRefVolts, ch1, ch2]);

  const handleToggleRecording = useCallback(() => {
    if (!recording) {
      recordedSamplesRef.current = [];
      setRecordedCount(0);
      recordStartRef.current = performance.now();
      setRecording(true);
    } else {
      setRecording(false);
    }
  }, [recording]);

  const handleDownloadRecordedCsv = useCallback(() => {
    const rows = recordedSamplesRef.current;
    if (rows.length === 0) return;
    const lines = ['time_ms,A0_raw,CH1_volts,A1_raw,CH2_volts'];
    for (const r of rows) {
      lines.push(`${r.tMs},${r.rawA0},${r.vA0.toFixed(4)},${r.rawA1},${r.vA1.toFixed(4)}`);
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nanoscope-log-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  const activeSampleRate =
    sourceMode === 'bluetooth'
      ? ble.measuredSampleRate
      : sourceMode === 'serial'
      ? serial.measuredSampleRate
      : 10000;

  const sidebarProps = {
    sourceMode,
    onChangeSourceMode: setSourceMode,
    serialConnected: serial.connected,
    bleConnected: ble.connected,
    baudRate: serial.baudRate,
    onChangeBaudRate: serial.setBaudRate,
    protocol: serial.protocol,
    onChangeProtocol: serial.setProtocol,
    measuredSampleRate: activeSampleRate,
    timebaseSecPerDiv,
    onChangeTimebase: setTimebaseSecPerDiv,
    horizontalOffsetDiv,
    onChangeHorizontalOffset: setHorizontalOffsetDiv,
    ch1,
    onChangeCh1: setCh1,
    ch2,
    onChangeCh2: setCh2,
    trigger,
    onChangeTrigger: setTrigger,
    calibration,
    onChangeCalibration: setCalibration,
    simConfig,
    onChangeSimConfig: setSimConfig,
    dmmFunc,
  };

  const activeError = serial.error || ble.error;

  return (
    <div className="flex min-h-screen flex-col bg-[#07090E] text-slate-100 pb-14 md:pb-0">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        serialConnected={serial.connected}
        bleConnected={ble.connected}
        hardwareConnecting={serial.connecting || ble.connecting}
        onOpenConnect={() => setConnectModalOpen(true)}
        onDisconnectAll={handleDisconnectAll}
      />

      {activeError && (
        <div className="flex items-center justify-between gap-3 border-b border-rose-500/30 bg-rose-950/40 px-4 sm:px-6 py-2 text-xs text-rose-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>{activeError}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              serial.clearError();
              ble.clearError();
            }}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded p-1 text-rose-300 hover:bg-rose-900/40"
            aria-label="Dismiss error"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {activeTab === 'setup' ? (
        <main className="flex-1 overflow-y-auto">
          <NanoSetupView
            serialSupported={serial.serialSupported}
            usbSupported={serial.usbSupported}
            androidUsbSupported={serial.androidUsbSupported}
            transportType={serial.transportType}
            deviceLabel={serial.deviceLabel}
            serialConnected={serial.connected}
            onConnectSerial={handleToggleSerial}
            bleSupported={ble.isSupported}
            bleConnected={ble.connected}
            bleDeviceName={ble.deviceName}
            onConnectBluetooth={handleToggleBluetooth}
          />
        </main>
      ) : activeTab === 'guide' ? (
        <main className="flex-1 overflow-y-auto">
          <UsersGuideView
            onNavigateTab={setActiveTab}
            onOpenConnect={() => setConnectModalOpen(true)}
          />
        </main>
      ) : (
        <main className="flex flex-1 flex-col lg:flex-row gap-3 p-2.5 sm:p-3 min-h-0">
          {/* Desktop Sidebar */}
          <div className="hidden lg:flex">
            <ControlSidebar {...sidebarProps} />
          </div>

          <div className="flex min-w-0 flex-1 flex-col gap-3">
            {activeTab === 'multimeter' && (
              <div className="lg:hidden flex items-center justify-between rounded-lg border border-slate-800 bg-[#0B0E17] px-3 py-2">
                <span className="text-xs font-mono text-slate-400">
                  {sourceMode === 'serial'
                    ? `● USB-C Live · ${(calibration.sampleRateHz / 1000).toFixed(1)} kS/s`
                    : sourceMode === 'bluetooth'
                    ? `● BLE Live · ${calibration.sampleRateHz} S/s`
                    : '● Bench Signal Generator'}
                </span>
                <button
                  type="button"
                  onClick={() => setMobileControlsOpen(true)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-3 py-1 text-xs font-semibold text-cyan-300"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>Controls</span>
                </button>
              </div>
            )}

            {(activeTab === 'bench' || activeTab === 'oscilloscope') && (
              <>
                <OscilloscopeCanvas
                  rawA0={rawA0Ref.current}
                  rawA1={rawA1Ref.current}
                  bufferRevision={bufferRevision}
                  running={running}
                  onToggleRunning={handleToggleRunning}
                  onSingleCapture={handleSingleCapture}
                  onAutoset={handleAutoset}
                  onExportCsv={handleExportBufferCsv}
                  ch1={ch1}
                  ch2={ch2}
                  timebaseSecPerDiv={timebaseSecPerDiv}
                  horizontalOffsetDiv={horizontalOffsetDiv}
                  trigger={trigger}
                  onChangeTriggerLevel={(levelVolts) =>
                    setTrigger((prev) => ({ ...prev, levelVolts }))
                  }
                  triggerStatus={triggerStatus}
                  mathMode={mathMode}
                  onChangeMathMode={setMathMode}
                  calibration={calibration}
                  showDots={showDots}
                  onToggleDots={() => setShowDots((d) => !d)}
                  cursors={cursors}
                  onChangeCursors={setCursors}
                  onOpenMobileControls={() => setMobileControlsOpen(true)}
                />
                <FunctionGeneratorPanel
                  config={funcGen}
                  onChangeConfig={handleChangeFuncGen}
                  ch2={ch2}
                  onChangeCh2={setCh2}
                  sourceMode={sourceMode}
                />
              </>
            )}

            {(activeTab === 'bench' || activeTab === 'multimeter') && (
              <MultimeterPanel
                rawA0={rawA0Ref.current}
                rawA1={rawA1Ref.current}
                bufferRevision={bufferRevision}
                dmmFunc={dmmFunc}
                onChangeDmmFunc={handleChangeDmmFunc}
                dmmChannel={dmmChannel}
                onChangeDmmChannel={setDmmChannel}
                ch1={ch1}
                ch2={ch2}
                onChangeActiveChannel={dmmChannel === 'CH1' ? setCh1 : setCh2}
                calibration={calibration}
                onChangeCalibration={setCalibration}
                hardwareD7Short={hardwareD7Short}
                sourceMode={sourceMode}
                simContinuityShort={simConfig.simContinuityShort}
                onToggleSimContinuityShort={() =>
                  setSimConfig((prev) => ({
                    ...prev,
                    simContinuityShort: !prev.simContinuityShort,
                  }))
                }
                onSendNanoCommand={sendHardwareCommand}
                compact={activeTab === 'bench'}
              />
            )}

            {activeTab === 'bench' && <QrInstallSection compact />}
          </div>
        </main>
      )}

      <SerialConsoleDrawer
        logs={logs}
        recording={recording}
        recordedCount={recordedCount}
        onToggleRecording={handleToggleRecording}
        onDownloadRecordedCsv={handleDownloadRecordedCsv}
        onClearLogs={() => setLogs([])}
      />

      <ConnectModal
        open={connectModalOpen}
        onClose={() => setConnectModalOpen(false)}
        serialSupported={serial.serialSupported}
        usbSupported={serial.usbSupported}
        androidUsbSupported={serial.androidUsbSupported}
        serialConnected={serial.connected}
        serialConnecting={serial.connecting}
        baudRate={serial.baudRate}
        onChangeBaudRate={serial.setBaudRate}
        protocol={serial.protocol}
        onChangeProtocol={serial.setProtocol}
        onConnectSerial={handleToggleSerial}
        bleSupported={ble.isSupported}
        bleConnected={ble.connected}
        bleConnecting={ble.connecting}
        bleDeviceName={ble.deviceName}
        bleServiceLabel={ble.activeServiceLabel}
        bleConfig={ble.bleConfig}
        onChangeBleConfig={ble.setBleConfig}
        onConnectBluetooth={handleToggleBluetooth}
      />

      {/* Mobile / Samsung S20 FE Bottom Navigation */}
      <MobileBottomNav activeTab={activeTab} onSelectTab={setActiveTab} />

      {/* Mobile / Samsung S20 FE Controls Bottom Sheet */}
      {mobileControlsOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end bg-black/65 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Instrument Controls"
        >
          <div
            className="flex-1"
            onClick={() => setMobileControlsOpen(false)}
            aria-hidden="true"
          />
          <div className="flex max-h-[82vh] flex-col rounded-t-2xl border-t border-slate-700 bg-[#0B0E17] shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
              <div className="flex items-center gap-3">
                <div className="h-1 w-8 rounded-full bg-slate-700" aria-hidden="true" />
                <span className="text-sm font-semibold text-slate-100">
                  Instrument &amp; Signal Controls
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileControlsOpen(false)}
                className="min-h-[40px] rounded-lg bg-cyan-500 px-4 py-1.5 text-xs font-semibold text-slate-950"
              >
                Done
              </button>
            </div>
            <div className="overflow-y-auto pb-[env(safe-area-inset-bottom)]">
              <ControlSidebar {...sidebarProps} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
