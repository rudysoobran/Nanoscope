import { useCallback, useEffect, useRef, useState } from 'react';
import {
  decodeBase64,
  encodeBase64,
  getAndroidHardwareBridge,
  requestNativeConnection,
} from './androidHardware';

export type SerialProtocol = 'auto' | 'binary' | 'csv';
export type TransportType = 'serial' | 'webusb' | 'android-usb' | null;

interface SerialPortLike {
  open: (options: {
    baudRate: number;
    dataBits?: 7 | 8;
    stopBits?: 1 | 2;
    parity?: 'none' | 'even' | 'odd';
    flowControl?: 'none' | 'hardware';
  }) => Promise<void>;
  close: () => Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
}

interface UsbEndpointLike {
  endpointNumber: number;
  direction: 'in' | 'out';
  type: 'bulk' | 'interrupt' | 'isochronous';
}

interface UsbAlternateLike {
  interfaceClass: number;
  endpoints: UsbEndpointLike[];
}

interface UsbInterfaceLike {
  interfaceNumber: number;
  alternate: UsbAlternateLike;
  alternates: UsbAlternateLike[];
}

interface UsbConfigurationLike {
  configurationValue: number;
  interfaces: UsbInterfaceLike[];
}

interface UsbDeviceLike {
  vendorId: number;
  productId: number;
  productName?: string;
  manufacturerName?: string;
  configuration: UsbConfigurationLike | null;
  open: () => Promise<void>;
  close: () => Promise<void>;
  selectConfiguration: (configurationValue: number) => Promise<void>;
  claimInterface: (interfaceNumber: number) => Promise<void>;
  releaseInterface: (interfaceNumber: number) => Promise<void>;
  controlTransferOut: (
    setup: {
      requestType: 'standard' | 'class' | 'vendor';
      recipient: 'device' | 'interface' | 'endpoint' | 'other';
      request: number;
      value: number;
      index: number;
    },
    data?: BufferSource
  ) => Promise<{ status: string }>;
  transferIn: (endpointNumber: number, length: number) => Promise<{ data?: DataView; status: string }>;
  transferOut: (endpointNumber: number, data: BufferSource) => Promise<{ status: string }>;
}

interface NavigatorWithHardware extends Navigator {
  serial?: {
    requestPort: (options?: { filters?: Array<{ usbVendorId?: number }> }) => Promise<SerialPortLike>;
  };
  usb?: {
    requestDevice: (options: {
      filters: Array<{ vendorId?: number; classCode?: number }>;
    }) => Promise<UsbDeviceLike>;
  };
}

// Common Arduino Nano USB-to-UART vendor IDs (FTDI, CH340/WCH, Silicon Labs CP210x, Arduino)
const ARDUINO_USB_FILTERS = [
  { vendorId: 0x1a86 }, // QinHeng CH340 / CH341 (most Nano clones)
  { vendorId: 0x0403 }, // FTDI FT232RL (official Arduino Nano)
  { vendorId: 0x10c4 }, // Silicon Labs CP2102
  { vendorId: 0x2341 }, // Arduino SA
  { vendorId: 0x2a03 }, // Arduino.org
  { classCode: 0x02 },  // CDC-ACM generic USB serial
];

export interface UseArduinoSerialOptions {
  onSamplesBatch: (a0: number[], a1: number[], d7Short?: boolean | null) => void;
}

export function useArduinoSerial({ onSamplesBatch }: UseArduinoSerialOptions) {
  const androidBridge = getAndroidHardwareBridge();
  const [serialSupported] = useState<boolean>(() => {
    if (typeof navigator === 'undefined') return false;
    return 'serial' in navigator;
  });

  const [usbSupported] = useState<boolean>(() => {
    if (typeof navigator === 'undefined') return false;
    return 'usb' in navigator;
  });
  const [androidUsbSupported] = useState<boolean>(
    () => androidBridge?.isUsbSupported() ?? false
  );

  const isSupported = serialSupported || usbSupported || androidUsbSupported;

  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [transportType, setTransportType] = useState<TransportType>(null);
  const [deviceLabel, setDeviceLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [baudRate, setBaudRate] = useState<number>(115200);
  const [protocol, setProtocol] = useState<SerialProtocol>('auto');
  const [measuredSampleRate, setMeasuredSampleRate] = useState<number>(0);

  const portRef = useRef<SerialPortLike | null>(null);
  const readerRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);

  const usbDeviceRef = useRef<UsbDeviceLike | null>(null);
  const usbInEpRef = useRef<number>(0);
  const usbOutEpRef = useRef<number>(0);
  const usbIfaceRef = useRef<number>(0);

  const keepReadingRef = useRef(false);
  const nativeUsbActiveRef = useRef(false);
  const nativeParseStateRef = useRef({ binaryQueue: [] as number[], asciiBuffer: '' });
  const onBatchRef = useRef(onSamplesBatch);
  onBatchRef.current = onSamplesBatch;

  const sampleCounterRef = useRef(0);
  const lastRateCheckRef = useRef(performance.now());

  useEffect(() => {
    if (!connected) {
      setMeasuredSampleRate(0);
      return;
    }
    const timer = window.setInterval(() => {
      const now = performance.now();
      const dt = (now - lastRateCheckRef.current) / 1000;
      if (dt > 0) {
        setMeasuredSampleRate(Math.round(sampleCounterRef.current / dt));
        sampleCounterRef.current = 0;
        lastRateCheckRef.current = now;
      }
    }, 600);
    return () => window.clearInterval(timer);
  }, [connected]);

  const sendCommand = useCallback(
    async (cmd: string) => {
      const payload = new TextEncoder().encode(`${cmd.trim()}\n`);
      if (transportType === 'android-usb' && nativeUsbActiveRef.current) {
        return androidBridge?.writeUsb(encodeBase64(payload)) ?? false;
      }
      if (transportType === 'serial' && portRef.current?.writable) {
        try {
          const writer = portRef.current.writable.getWriter();
          await writer.write(payload);
          writer.releaseLock();
          return true;
        } catch {
          return false;
        }
      }
      if (transportType === 'webusb' && usbDeviceRef.current && usbOutEpRef.current > 0) {
        try {
          await usbDeviceRef.current.transferOut(usbOutEpRef.current, payload);
          return true;
        } catch {
          return false;
        }
      }
      return false;
    },
    [androidBridge, transportType]
  );

  const disconnect = useCallback(async () => {
    keepReadingRef.current = false;
    if (nativeUsbActiveRef.current) {
      androidBridge?.disconnectUsb();
      nativeUsbActiveRef.current = false;
    }
    try {
      if (readerRef.current) {
        await readerRef.current.cancel();
        readerRef.current.releaseLock();
        readerRef.current = null;
      }
    } catch {
      // Ignore cancel errors
    }
    try {
      if (portRef.current) {
        await portRef.current.close();
        portRef.current = null;
      }
    } catch {
      // Ignore close errors
    }
    try {
      if (usbDeviceRef.current) {
        await usbDeviceRef.current.releaseInterface(usbIfaceRef.current);
        await usbDeviceRef.current.close();
        usbDeviceRef.current = null;
      }
    } catch {
      // Ignore WebUSB close errors
    }
    setConnected(false);
    setConnecting(false);
    setTransportType(null);
    setDeviceLabel(null);
  }, [androidBridge]);

  const parseChunk = useCallback(
    (
      value: Uint8Array,
      state: { binaryQueue: number[]; asciiBuffer: string }
    ) => {
      const batchA0: number[] = [];
      const batchA1: number[] = [];
      let latestD7Short: boolean | null = null;

      let useBinary = protocol === 'binary';
      if (protocol === 'auto') {
        for (let i = 0; i < Math.min(value.length, 32); i++) {
          if (value[i] === 0xaa) {
            useBinary = true;
            break;
          }
        }
      }

      if (useBinary) {
        for (let i = 0; i < value.length; i++) {
          state.binaryQueue.push(value[i]);
        }
        let idx = 0;
        while (idx + 4 < state.binaryQueue.length) {
          if (state.binaryQueue[idx] !== 0xaa) {
            idx++;
            continue;
          }
          const b1 = state.binaryQueue[idx + 1];
          const b2 = state.binaryQueue[idx + 2];
          const b3 = state.binaryQueue[idx + 3];
          const b4 = state.binaryQueue[idx + 4];
          if (b1 < 32 && b2 < 32 && b3 < 32 && b4 < 32) {
            batchA0.push((b1 << 5) | b2);
            batchA1.push((b3 << 5) | b4);
            idx += 5;
          } else {
            idx++;
          }
        }
        if (idx > 0) {
          state.binaryQueue = state.binaryQueue.slice(idx);
        }
        if (state.binaryQueue.length > 256) {
          state.binaryQueue = state.binaryQueue.slice(-64);
        }
      } else {
        const text = new TextDecoder().decode(value);
        state.asciiBuffer += text;
        const lines = state.asciiBuffer.split(/\r?\n/);
        state.asciiBuffer = lines.pop() ?? '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          const parts = trimmed.split(/[,\s;]+/);
          const v0 = Number(parts[0]);
          if (!Number.isNaN(v0) && v0 >= 0 && v0 <= 1023) {
            const v1 =
              parts.length > 1 && !Number.isNaN(Number(parts[1]))
                ? Math.max(0, Math.min(1023, Number(parts[1])))
                : 512;
            if (parts.length > 2) {
              latestD7Short = parts[2] === '1';
            }
            batchA0.push(Math.round(v0));
            batchA1.push(Math.round(v1));
          }
        }
      }

      if (batchA0.length > 0) {
        sampleCounterRef.current += batchA0.length;
        onBatchRef.current(batchA0, batchA1, latestD7Short);
      }
    },
    [protocol]
  );

  useEffect(() => {
    if (!androidUsbSupported) return;

    const handleData = (event: Event) => {
      const { base64 } = (event as CustomEvent<{ base64: string }>).detail;
      try {
        parseChunk(decodeBase64(base64), nativeParseStateRef.current);
      } catch (readErr) {
        setError(readErr instanceof Error ? readErr.message : 'Invalid USB data received.');
      }
    };
    const handleDisconnect = (event: Event) => {
      const { message } = (event as CustomEvent<{ message?: string }>).detail ?? {};
      nativeUsbActiveRef.current = false;
      setConnected(false);
      setConnecting(false);
      setTransportType(null);
      setDeviceLabel(null);
      if (message) setError(message);
    };

    window.addEventListener('nanoscope:usb-data', handleData);
    window.addEventListener('nanoscope:usb-disconnected', handleDisconnect);
    return () => {
      window.removeEventListener('nanoscope:usb-data', handleData);
      window.removeEventListener('nanoscope:usb-disconnected', handleDisconnect);
    };
  }, [androidUsbSupported, parseChunk]);

  // Configure USB-to-UART chip baud rate & line coding over WebUSB (for Android Chrome USB-C)
  const initWebUsbUart = async (device: UsbDeviceLike, activeBaud: number) => {
    const vid = device.vendorId;
    if (vid === 0x1a86) {
      // CH340/CH341 initialization & baud rate setup
      await device.controlTransferOut({
        requestType: 'vendor',
        recipient: 'device',
        request: 0xa1,
        value: 0x0000,
        index: 0x0000,
      });
      // CH340 baud divisor presets (115200 -> 0xCC03, 500000 -> 0xE603, 9600 -> 0xB201)
      const baudWord =
        activeBaud === 500000
          ? 0xe603
          : activeBaud === 230400
          ? 0xe603
          : 0xcc03; // 115200 default
      await device.controlTransferOut({
        requestType: 'vendor',
        recipient: 'device',
        request: 0x9a,
        value: 0x1312,
        index: baudWord,
      });
      await device.controlTransferOut({
        requestType: 'vendor',
        recipient: 'device',
        request: 0x9a,
        value: 0x2518,
        index: 0x00c3, // 8N1
      });
    } else if (vid === 0x0403) {
      // FTDI FT232RL reset + baud divisor
      await device.controlTransferOut({
        requestType: 'vendor',
        recipient: 'device',
        request: 0x00,
        value: 0x0000,
        index: 0x0000,
      });
      const divisor = Math.max(1, Math.round(3000000 / activeBaud));
      await device.controlTransferOut({
        requestType: 'vendor',
        recipient: 'device',
        request: 0x03,
        value: divisor & 0xffff,
        index: 0x0000,
      });
    } else if (vid === 0x10c4) {
      // Silicon Labs CP2102 enable + baud
      await device.controlTransferOut({
        requestType: 'vendor',
        recipient: 'interface',
        request: 0x00,
        value: 0x0001,
        index: usbIfaceRef.current,
      });
      const baudBuf = new Uint8Array(4);
      new DataView(baudBuf.buffer).setUint32(0, activeBaud, true);
      await device.controlTransferOut(
        {
          requestType: 'vendor',
          recipient: 'interface',
          request: 0x1e,
          value: 0x0000,
          index: usbIfaceRef.current,
        },
        baudBuf
      );
    } else {
      // Generic CDC-ACM SET_CONTROL_LINE_STATE & SET_LINE_CODING
      await device.controlTransferOut({
        requestType: 'class',
        recipient: 'interface',
        request: 0x22,
        value: 0x03,
        index: usbIfaceRef.current,
      });
      const lineCoding = new ArrayBuffer(7);
      const dv = new DataView(lineCoding);
      dv.setUint32(0, activeBaud, true);
      dv.setUint8(4, 0); // 1 stop bit
      dv.setUint8(5, 0); // no parity
      dv.setUint8(6, 8); // 8 data bits
      await device.controlTransferOut(
        {
          requestType: 'class',
          recipient: 'interface',
          request: 0x20,
          value: 0x00,
          index: usbIfaceRef.current,
        },
        lineCoding
      );
    }
  };

  const connect = useCallback(
    async (requestedBaud?: number) => {
      setError(null);
      const nav = navigator as NavigatorWithHardware;
      const activeBaud = requestedBaud ?? baudRate;

      if (androidUsbSupported && androidBridge) {
        setConnecting(true);
        const requestId = `usb-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        const result = await requestNativeConnection('usb', requestId, () =>
          androidBridge.requestUsb(activeBaud, requestId)
        );
        if (!result || result.error) {
          setConnecting(false);
          setError(result?.message || 'USB connection request timed out. Try again.');
          return false;
        }

        nativeUsbActiveRef.current = true;
        nativeParseStateRef.current = { binaryQueue: [], asciiBuffer: '' };
        setTransportType('android-usb');
        setDeviceLabel(result.deviceName || 'USB serial device');
        setConnected(true);
        setConnecting(false);
        sampleCounterRef.current = 0;
        lastRateCheckRef.current = performance.now();
        return true;
      }

      if (!nav.serial && !nav.usb) {
        setError(
          'Neither Web Serial nor WebUSB is available in this browser. On Samsung S20 FE, open this app in Chrome for Android with a USB-C OTG data cable.'
        );
        return false;
      }

      setConnecting(true);

      // Prefer Web Serial on Desktop; automatically use WebUSB on Android (Samsung S20 FE)
      if (nav.serial) {
        let port: SerialPortLike | null = null;
        try {
          port = await nav.serial.requestPort();
          await port.open({
            baudRate: activeBaud,
            dataBits: 8,
            stopBits: 1,
            parity: 'none',
            flowControl: 'none',
          });
          portRef.current = port;
          keepReadingRef.current = true;
          setTransportType('serial');
          setDeviceLabel(`USB Serial · ${activeBaud} baud`);
          setConnected(true);
          setConnecting(false);
          sampleCounterRef.current = 0;
          lastRateCheckRef.current = performance.now();

          void (async () => {
            const parseState = { binaryQueue: [] as number[], asciiBuffer: '' };
            while (port && port.readable && keepReadingRef.current) {
              const reader = port.readable.getReader();
              readerRef.current = reader;
              try {
                while (keepReadingRef.current) {
                  const { value, done } = await reader.read();
                  if (done) break;
                  if (value && value.length > 0) {
                    parseChunk(value, parseState);
                  }
                }
              } catch (readErr) {
                if (keepReadingRef.current) {
                  setError(
                    readErr instanceof Error ? readErr.message : 'Serial stream interrupted.'
                  );
                }
              } finally {
                reader.releaseLock();
                readerRef.current = null;
              }
            }
            if (keepReadingRef.current) await disconnect();
          })();

          return true;
        } catch (err) {
          if (port) {
            try {
              await port.close();
            } catch {
              // Ignore cleanup close errors
            }
          }
          setConnecting(false);
          if (err instanceof Error && err.name === 'NotFoundError') {
            return false;
          }
          const rawMsg = err instanceof Error ? err.message : 'Failed to open USB serial port.';
          if (/com-state|setcommstate|networkerror|failed to open serial port/i.test(rawMsg)) {
            setError(
              `${rawMsg} — Close Arduino IDE / Serial Monitor, unplug & replug the Nano USB cable, verify it is not a Bluetooth COM port, and try 115200 baud.`
            );
          } else {
            setError(rawMsg);
          }
          return false;
        }
      }

      // WebUSB path (Android Chrome on Samsung Galaxy S20 FE via USB-C OTG)
      if (nav.usb) {
        try {
          const device = await nav.usb.requestDevice({ filters: ARDUINO_USB_FILTERS });
          await device.open();
          if (!device.configuration) {
            await device.selectConfiguration(1);
          }

          // Locate bulk IN/OUT endpoints (prefer data interface if CDC-ACM)
          let chosenIface = 0;
          let inEp = 0;
          let outEp = 0;
          const ifaces = device.configuration?.interfaces ?? [];
          for (const iface of ifaces) {
            const eps = iface.alternate.endpoints;
            const bulkIn = eps.find((e) => e.direction === 'in' && e.type === 'bulk');
            const bulkOut = eps.find((e) => e.direction === 'out' && e.type === 'bulk');
            if (bulkIn && bulkOut) {
              chosenIface = iface.interfaceNumber;
              inEp = bulkIn.endpointNumber;
              outEp = bulkOut.endpointNumber;
              break;
            }
          }

          if (inEp === 0) {
            throw new Error('Could not find USB bulk data endpoints on connected Arduino Nano.');
          }

          await device.claimInterface(chosenIface);
          usbDeviceRef.current = device;
          usbIfaceRef.current = chosenIface;
          usbInEpRef.current = inEp;
          usbOutEpRef.current = outEp;

          await initWebUsbUart(device, activeBaud);

          keepReadingRef.current = true;
          setTransportType('webusb');
          setDeviceLabel(`${device.productName || 'Arduino Nano'} (USB-C WebUSB)`);
          setConnected(true);
          setConnecting(false);
          sampleCounterRef.current = 0;
          lastRateCheckRef.current = performance.now();

          const isFtdi = device.vendorId === 0x0403;
          void (async () => {
            const parseState = { binaryQueue: [] as number[], asciiBuffer: '' };
            while (keepReadingRef.current && usbDeviceRef.current) {
              try {
                const res = await usbDeviceRef.current.transferIn(inEp, 64);
                if (res.data && res.data.byteLength > 0) {
                  let bytes = new Uint8Array(
                    res.data.buffer,
                    res.data.byteOffset,
                    res.data.byteLength
                  );
                  // FT232RL prepends 2 modem-status bytes to each USB packet
                  if (isFtdi) {
                    if (bytes.length <= 2) continue;
                    bytes = bytes.slice(2);
                  }
                  parseChunk(bytes, parseState);
                }
              } catch (usbErr) {
                if (keepReadingRef.current) {
                  setError(
                    usbErr instanceof Error ? usbErr.message : 'USB-C connection lost.'
                  );
                }
                break;
              }
            }
            if (keepReadingRef.current) await disconnect();
          })();

          return true;
        } catch (err) {
          setConnecting(false);
          setConnected(false);
          if (err instanceof Error && err.name === 'NotFoundError') {
            return false;
          }
          setError(
            err instanceof Error
              ? err.message
              : 'USB-C connection failed. Verify your USB-C OTG cable supports data.'
          );
          return false;
        }
      }

      setConnecting(false);
      return false;
    },
    [androidBridge, androidUsbSupported, baudRate, disconnect, parseChunk]
  );

  useEffect(() => {
    return () => {
      void disconnect();
    };
  }, [disconnect]);

  return {
    isSupported,
    serialSupported,
    usbSupported,
    androidUsbSupported,
    transportType,
    deviceLabel,
    connected,
    connecting,
    error,
    clearError: () => setError(null),
    baudRate,
    setBaudRate,
    protocol,
    setProtocol,
    measuredSampleRate,
    connect,
    disconnect,
    sendCommand,
  };
}
