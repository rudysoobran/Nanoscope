import { useCallback, useEffect, useRef, useState } from 'react';
import { BleProfileConfig } from '../types/instrument';
import {
  decodeBase64,
  encodeBase64,
  getAndroidHardwareBridge,
  requestNativeConnection,
} from './androidHardware';

// Standard BLE Serial / UART GATT UUIDs
const BLE_KNOWN_PROFILES = [
  {
    name: 'Nordic UART (NUS)',
    service: '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
    rxWrite: '6e400002-b5a3-f393-e0a9-e50e24dcca9e',
    txNotify: '6e400003-b5a3-f393-e0a9-e50e24dcca9e',
  },
  {
    name: 'HM-10 / JDY / CC2541',
    service: '0000ffe0-0000-1000-8000-00805f9b34fb',
    rxWrite: '0000ffe1-0000-1000-8000-00805f9b34fb',
    txNotify: '0000ffe1-0000-1000-8000-00805f9b34fb',
  },
  {
    name: 'Microchip Transparent UART',
    service: '49535343-fe7d-4ae5-8fa9-9fafd205e455',
    rxWrite: '49535343-8841-43f4-a8d4-ecbe34729bb3',
    txNotify: '49535343-1e4d-4bd9-ba61-23c647249616',
  },
];

interface BleCharacteristicLike extends EventTarget {
  properties: {
    notify: boolean;
    indicate: boolean;
    write: boolean;
    writeWithoutResponse: boolean;
  };
  value?: DataView;
  startNotifications: () => Promise<BleCharacteristicLike>;
  stopNotifications: () => Promise<BleCharacteristicLike>;
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
  writeValue: (value: BufferSource) => Promise<void>;
}

interface BleServiceLike {
  uuid: string;
  getCharacteristic: (uuid: string) => Promise<BleCharacteristicLike>;
  getCharacteristics: () => Promise<BleCharacteristicLike[]>;
}

interface BleServerLike {
  connected: boolean;
  connect: () => Promise<BleServerLike>;
  disconnect: () => void;
  getPrimaryService: (uuid: string) => Promise<BleServiceLike>;
  getPrimaryServices: () => Promise<BleServiceLike[]>;
}

interface BleDeviceLike extends EventTarget {
  id: string;
  name?: string;
  gatt?: BleServerLike;
}

interface NavigatorWithBluetooth extends Navigator {
  bluetooth?: {
    requestDevice: (options: {
      acceptAllDevices?: boolean;
      filters?: Array<{ services?: string[]; namePrefix?: string }>;
      optionalServices?: string[];
    }) => Promise<BleDeviceLike>;
  };
}

export interface UseArduinoBluetoothOptions {
  onSamplesBatch: (a0: number[], a1: number[], d7Short?: boolean | null) => void;
}

export function useArduinoBluetooth({ onSamplesBatch }: UseArduinoBluetoothOptions) {
  const androidBridge = getAndroidHardwareBridge();
  const [isSupported] = useState<boolean>(() => {
    if (typeof navigator === 'undefined') return false;
    return 'bluetooth' in navigator || (androidBridge?.isBluetoothSupported() ?? false);
  });

  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [deviceName, setDeviceName] = useState<string | null>(null);
  const [activeServiceLabel, setActiveServiceLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [measuredSampleRate, setMeasuredSampleRate] = useState<number>(0);

  const [bleConfig, setBleConfig] = useState<BleProfileConfig>({
    profile: 'auto',
    customServiceUuid: '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
    customTxUuid: '6e400003-b5a3-f393-e0a9-e50e24dcca9e',
    customRxUuid: '6e400002-b5a3-f393-e0a9-e50e24dcca9e',
  });

  const deviceRef = useRef<BleDeviceLike | null>(null);
  const nativeBleActiveRef = useRef(false);
  const txCharRef = useRef<BleCharacteristicLike | null>(null);
  const rxCharRef = useRef<BleCharacteristicLike | null>(null);
  const asciiBufferRef = useRef('');
  const binaryQueueRef = useRef<number[]>([]);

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

  const parseIncomingBytes = useCallback((bytes: Uint8Array) => {
    const batchA0: number[] = [];
    const batchA1: number[] = [];
    let latestD7Short: boolean | null = null;

    // Detect 0xAA binary packet or ASCII CSV lines
    let hasSync = false;
    for (let i = 0; i < Math.min(bytes.length, 20); i++) {
      if (bytes[i] === 0xaa) {
        hasSync = true;
        break;
      }
    }

    if (hasSync && binaryQueueRef.current.length === 0 && bytes.length >= 5) {
      for (let i = 0; i < bytes.length; i++) {
        binaryQueueRef.current.push(bytes[i]);
      }
      let idx = 0;
      while (idx + 4 < binaryQueueRef.current.length) {
        if (binaryQueueRef.current[idx] !== 0xaa) {
          idx++;
          continue;
        }
        const b1 = binaryQueueRef.current[idx + 1];
        const b2 = binaryQueueRef.current[idx + 2];
        const b3 = binaryQueueRef.current[idx + 3];
        const b4 = binaryQueueRef.current[idx + 4];
        if (b1 < 32 && b2 < 32 && b3 < 32 && b4 < 32) {
          batchA0.push((b1 << 5) | b2);
          batchA1.push((b3 << 5) | b4);
          idx += 5;
        } else {
          idx++;
        }
      }
      if (idx > 0) {
        binaryQueueRef.current = binaryQueueRef.current.slice(idx);
      }
    } else {
      const text = new TextDecoder().decode(bytes);
      asciiBufferRef.current += text;
      const lines = asciiBufferRef.current.split(/\r?\n/);
      asciiBufferRef.current = lines.pop() ?? '';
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
  }, []);

  const handleNotification = useCallback(
    (event: Event) => {
      const target = event.target as BleCharacteristicLike | null;
      const val = target?.value;
      if (!val || val.byteLength === 0) return;
      const bytes = new Uint8Array(val.buffer, val.byteOffset, val.byteLength);
      parseIncomingBytes(bytes);
    },
    [parseIncomingBytes]
  );

  const disconnect = useCallback(async () => {
    if (nativeBleActiveRef.current) {
      androidBridge?.disconnectBluetooth();
      nativeBleActiveRef.current = false;
    }
    try {
      if (txCharRef.current) {
        txCharRef.current.removeEventListener('characteristicvaluechanged', handleNotification);
        await txCharRef.current.stopNotifications();
      }
    } catch {
      // Ignore cleanup errors
    }
    try {
      if (deviceRef.current?.gatt?.connected) {
        deviceRef.current.gatt.disconnect();
      }
    } catch {
      // Ignore disconnect errors
    }
    txCharRef.current = null;
    rxCharRef.current = null;
    deviceRef.current = null;
    asciiBufferRef.current = '';
    binaryQueueRef.current = [];
    setConnected(false);
    setConnecting(false);
    setDeviceName(null);
    setActiveServiceLabel(null);
  }, [androidBridge, handleNotification]);

  const sendCommand = useCallback(async (cmd: string) => {
    if (nativeBleActiveRef.current) {
      const payload = new TextEncoder().encode(`${cmd.trim()}\n`);
      return androidBridge?.writeBluetooth(encodeBase64(payload)) ?? false;
    }
    const ch = rxCharRef.current;
    if (!ch) return false;
    try {
      const payload = new TextEncoder().encode(`${cmd.trim()}\n`);
      if (ch.properties.writeWithoutResponse && ch.writeValueWithoutResponse) {
        await ch.writeValueWithoutResponse(payload);
      } else {
        await ch.writeValue(payload);
      }
      return true;
    } catch {
      return false;
    }
  }, [androidBridge]);

  const connect = useCallback(async () => {
    setError(null);
    if (androidBridge?.isBluetoothSupported()) {
      setConnecting(true);
      const requestId = `ble-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const result = await requestNativeConnection('bluetooth', requestId, () =>
        androidBridge.requestBluetooth(
          bleConfig.profile,
          bleConfig.customServiceUuid.trim().toLowerCase(),
          bleConfig.customTxUuid.trim().toLowerCase(),
          bleConfig.customRxUuid.trim().toLowerCase(),
          requestId
        )
      );
      if (!result || result.error) {
        setConnecting(false);
        setError(result?.message || 'Bluetooth connection request timed out. Try again.');
        return false;
      }

      nativeBleActiveRef.current = true;
      setDeviceName(result.deviceName || 'Bluetooth Nano');
      setActiveServiceLabel(result.serviceLabel || 'BLE UART');
      setConnected(true);
      setConnecting(false);
      sampleCounterRef.current = 0;
      lastRateCheckRef.current = performance.now();
      return true;
    }

    const nav = navigator as NavigatorWithBluetooth;
    if (!nav.bluetooth) {
      setError(
        'Web Bluetooth API is not available in this browser. Open NanoScope in Chrome for Android (Samsung S20 FE) or Desktop Chrome/Edge over HTTPS.'
      );
      return false;
    }

    setConnecting(true);
    try {
      const optionalServices = [
        ...BLE_KNOWN_PROFILES.map((p) => p.service),
        ...(bleConfig.profile === 'custom' && bleConfig.customServiceUuid
          ? [bleConfig.customServiceUuid.trim().toLowerCase()]
          : []),
      ];

      const requestOptions =
        bleConfig.profile === 'auto'
          ? { acceptAllDevices: true, optionalServices }
          : bleConfig.profile === 'custom'
          ? {
              filters: [{ services: [bleConfig.customServiceUuid.trim().toLowerCase()] }],
              optionalServices,
            }
          : {
              filters: [
                {
                  services: [
                    bleConfig.profile === 'hm10'
                      ? BLE_KNOWN_PROFILES[1].service
                      : bleConfig.profile === 'nus'
                      ? BLE_KNOWN_PROFILES[0].service
                      : BLE_KNOWN_PROFILES[2].service,
                  ],
                },
              ],
              optionalServices,
            };

      const device = await nav.bluetooth.requestDevice(requestOptions);
      if (!device.gatt) {
        throw new Error('Selected Bluetooth device does not expose a GATT server.');
      }

      const server = await device.gatt.connect();

      let txChar: BleCharacteristicLike | null = null;
      let rxChar: BleCharacteristicLike | null = null;
      let label = 'BLE UART';

      if (bleConfig.profile === 'custom') {
        const svc = await server.getPrimaryService(bleConfig.customServiceUuid.trim().toLowerCase());
        txChar = await svc.getCharacteristic(bleConfig.customTxUuid.trim().toLowerCase());
        rxChar = await svc.getCharacteristic(bleConfig.customRxUuid.trim().toLowerCase());
        label = 'Custom GATT';
      } else {
        // Probe known UART GATT services first, then scan all primary services for notify/write chars
        for (const prof of BLE_KNOWN_PROFILES) {
          try {
            const svc = await server.getPrimaryService(prof.service);
            txChar = await svc.getCharacteristic(prof.txNotify);
            rxChar = await svc.getCharacteristic(prof.rxWrite);
            label = prof.name;
            break;
          } catch {
            // Try next profile
          }
        }

        if (!txChar) {
          const allServices = await server.getPrimaryServices();
          for (const svc of allServices) {
            const chars = await svc.getCharacteristics();
            const notifyChar = chars.find((c) => c.properties.notify || c.properties.indicate);
            const writeChar = chars.find(
              (c) => c.properties.write || c.properties.writeWithoutResponse
            );
            if (notifyChar) {
              txChar = notifyChar;
              rxChar = writeChar ?? notifyChar;
              label = `GATT ${svc.uuid.slice(0, 8)}`;
              break;
            }
          }
        }
      }

      if (!txChar) {
        server.disconnect();
        throw new Error(
          'No BLE notify/UART characteristic found on this device. Ensure a BLE GATT UART bridge (or B3LR151 GATT host bridge) is advertising.'
        );
      }

      await txChar.startNotifications();
      txChar.addEventListener('characteristicvaluechanged', handleNotification);

      device.addEventListener('gattserverdisconnected', () => {
        void disconnect();
      });

      deviceRef.current = device;
      txCharRef.current = txChar;
      rxCharRef.current = rxChar;
      setDeviceName(device.name || 'Bluetooth Nano');
      setActiveServiceLabel(label);
      setConnected(true);
      setConnecting(false);
      sampleCounterRef.current = 0;
      lastRateCheckRef.current = performance.now();
      return true;
    } catch (err) {
      setConnecting(false);
      setConnected(false);
      if (err instanceof Error && err.name === 'NotFoundError') {
        return false;
      }
      setError(err instanceof Error ? err.message : 'Bluetooth connection failed.');
      return false;
    }
  }, [androidBridge, bleConfig, disconnect, handleNotification]);

  useEffect(() => {
    if (!androidBridge?.isBluetoothSupported()) return;

    const handleData = (event: Event) => {
      const { base64 } = (event as CustomEvent<{ base64: string }>).detail;
      try {
        parseIncomingBytes(decodeBase64(base64));
      } catch (readErr) {
        setError(readErr instanceof Error ? readErr.message : 'Invalid Bluetooth data received.');
      }
    };
    const handleDisconnect = (event: Event) => {
      const { message } = (event as CustomEvent<{ message?: string }>).detail ?? {};
      nativeBleActiveRef.current = false;
      setConnected(false);
      setConnecting(false);
      setDeviceName(null);
      setActiveServiceLabel(null);
      asciiBufferRef.current = '';
      binaryQueueRef.current = [];
      if (message) setError(message);
    };

    window.addEventListener('nanoscope:bluetooth-data', handleData);
    window.addEventListener('nanoscope:bluetooth-disconnected', handleDisconnect);
    return () => {
      window.removeEventListener('nanoscope:bluetooth-data', handleData);
      window.removeEventListener('nanoscope:bluetooth-disconnected', handleDisconnect);
    };
  }, [androidBridge, parseIncomingBytes]);

  useEffect(() => {
    return () => {
      void disconnect();
    };
  }, [disconnect]);

  return {
    isSupported,
    connected,
    connecting,
    deviceName,
    activeServiceLabel,
    error,
    clearError: () => setError(null),
    bleConfig,
    setBleConfig,
    measuredSampleRate,
    connect,
    disconnect,
    sendCommand,
  };
}
