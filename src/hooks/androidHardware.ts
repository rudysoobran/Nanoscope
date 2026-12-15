export interface AndroidHardwareBridge {
  isUsbSupported: () => boolean;
  isBluetoothSupported: () => boolean;
  requestUsb: (baudRate: number, requestId: string) => void;
  writeUsb: (base64: string) => boolean;
  disconnectUsb: () => void;
  requestBluetooth: (
    profile: string,
    customServiceUuid: string,
    customTxUuid: string,
    customRxUuid: string,
    requestId: string
  ) => void;
  writeBluetooth: (base64: string) => boolean;
  disconnectBluetooth: () => void;
};

declare global {
  interface Window {
    AndroidHardware?: AndroidHardwareBridge;
  }
}

export interface NativeConnectionResult {
  requestId: string;
  deviceName?: string;
  serviceLabel?: string;
  message?: string;
  error?: boolean;
}

export function getAndroidHardwareBridge(): AndroidHardwareBridge | undefined {
  return typeof window !== 'undefined' ? window.AndroidHardware : undefined;
}

export function encodeBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function decodeBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function requestNativeConnection(
  transport: 'usb' | 'bluetooth',
  requestId: string,
  start: () => void
): Promise<NativeConnectionResult | null> {
  return new Promise((resolve) => {
    const connectedEvent = `nanoscope:${transport}-connected`;
    const errorEvent = `nanoscope:${transport}-error`;
    const finish = (result: NativeConnectionResult | null) => {
      window.removeEventListener(connectedEvent, onConnected);
      window.removeEventListener(errorEvent, onError);
      window.clearTimeout(timeout);
      resolve(result);
    };
    const onConnected = (event: Event) => {
      const detail = (event as CustomEvent<NativeConnectionResult>).detail;
      if (detail.requestId === requestId) finish(detail);
    };
    const onError = (event: Event) => {
      const detail = (event as CustomEvent<NativeConnectionResult>).detail;
      if (detail.requestId === requestId) finish({ ...detail, error: true });
    };
    const timeout = window.setTimeout(() => finish(null), 90_000);

    window.addEventListener(connectedEvent, onConnected);
    window.addEventListener(errorEvent, onError);
    try {
      start();
    } catch (error) {
      finish({
        requestId,
        message: error instanceof Error ? error.message : 'Native connection request failed.',
        error: true,
      });
    }
  });
}
