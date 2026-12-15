import React from 'react';
import { Bluetooth, Usb, X } from 'lucide-react';
import { BleProfileConfig, BleProfileId } from '../types/instrument';
import { SerialProtocol } from '../hooks/useArduinoSerial';
import { QrInstallSection } from './QrInstallSection';

interface ConnectModalProps {
  open: boolean;
  onClose: () => void;
  serialSupported: boolean;
  usbSupported: boolean;
  androidUsbSupported: boolean;
  serialConnected: boolean;
  serialConnecting: boolean;
  baudRate: number;
  onChangeBaudRate: (baud: number) => void;
  protocol: SerialProtocol;
  onChangeProtocol: (p: SerialProtocol) => void;
  onConnectSerial: () => void;
  bleSupported: boolean;
  bleConnected: boolean;
  bleConnecting: boolean;
  bleDeviceName: string | null;
  bleServiceLabel: string | null;
  bleConfig: BleProfileConfig;
  onChangeBleConfig: (cfg: BleProfileConfig) => void;
  onConnectBluetooth: () => void;
}

export const ConnectModal: React.FC<ConnectModalProps> = ({
  open,
  onClose,
  serialSupported,
  usbSupported,
  androidUsbSupported,
  serialConnected,
  serialConnecting,
  baudRate,
  onChangeBaudRate,
  protocol,
  onChangeProtocol,
  onConnectSerial,
  bleSupported,
  bleConnected,
  bleConnecting,
  bleDeviceName,
  bleServiceLabel,
  bleConfig,
  onChangeBleConfig,
  onConnectBluetooth,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/70 backdrop-blur-sm p-0 md:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Connect Arduino Nano Hardware"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full md:max-w-2xl max-h-[88vh] overflow-y-auto rounded-t-2xl md:rounded-lg border border-slate-700 bg-[#0B0E17] shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Connect Arduino Nano Hardware
            </h2>
            <p className="text-xs text-slate-400">
              Choose USB-C OTG serial or wireless Bluetooth (B3LR151 / BLE UART).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-md text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            aria-label="Close connection dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 sm:p-5">
          {/* Option 1: USB-C OTG / Web Serial */}
          <div className="flex flex-col justify-between gap-4 rounded-lg border border-slate-800 bg-[#07090E] p-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-cyan-300">
                  <Usb className="h-4 w-4" />
                  <span>USB-C OTG / Serial</span>
                </div>
                <span className="font-mono text-[11px] text-slate-400">
                  {serialConnected
                    ? '● Connected'
                    : androidUsbSupported
                    ? 'Android USB Ready'
                    : usbSupported || serialSupported
                    ? 'Ready'
                    : 'Unavailable'}
                </span>
              </div>

              <p className="text-xs text-slate-400 leading-relaxed">
                Uses Android USB host support in the app, WebUSB on Android Chrome, or Web Serial
                on desktop for CH340, FT232RL, and CP2102 Nano boards.
              </p>

              <div className="grid grid-cols-2 gap-2 text-xs">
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
                  </select>
                </label>

                <label className="block">
                  <span className="text-[11px] text-slate-400">Format</span>
                  <select
                    value={protocol}
                    onChange={(e) => onChangeProtocol(e.target.value as SerialProtocol)}
                    className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono text-xs text-slate-100"
                  >
                    <option value="auto">Auto</option>
                    <option value="csv">ASCII CSV</option>
                    <option value="binary">5-byte Binary</option>
                  </select>
                </label>
              </div>
            </div>

            <button
              type="button"
              onClick={onConnectSerial}
              disabled={serialConnecting || (!serialSupported && !usbSupported && !androidUsbSupported)}
              className={`min-h-[44px] w-full rounded-md px-4 py-2 text-xs font-semibold transition-colors ${
                serialConnected
                  ? 'border border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                  : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400 disabled:opacity-40'
              }`}
            >
              {serialConnected
                ? 'Disconnect USB-C'
                : serialConnecting
                ? 'Opening USB Port...'
                : 'Connect USB-C / Serial'}
            </button>
          </div>

          {/* Option 2: Bluetooth BLE (B3LR151 / BLE UART) */}
          <div className="flex flex-col justify-between gap-4 rounded-lg border border-slate-800 bg-[#07090E] p-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-sky-300">
                  <Bluetooth className="h-4 w-4" />
                  <span>Bluetooth (B3LR151 / BLE)</span>
                </div>
                <span className="font-mono text-[11px] text-slate-400">
                  {bleConnected ? '● Paired' : bleSupported ? 'Ready' : 'Unavailable'}
                </span>
              </div>

              <p className="text-xs text-slate-400 leading-relaxed">
                Uses native Bluetooth LE on Android and Web Bluetooth in compatible browsers.
                Supports B3LR151 GATT bridges, Nordic NUS, and HM-10/JDY UART modules.
              </p>

              {bleConnected && bleDeviceName && (
                <div className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 font-mono text-[11px] text-emerald-300">
                  {bleDeviceName} · {bleServiceLabel ?? 'BLE GATT'}
                </div>
              )}

              <label className="block text-xs">
                <span className="text-[11px] text-slate-400">GATT Service Profile</span>
                <select
                  value={bleConfig.profile}
                  disabled={bleConnected}
                  onChange={(e) =>
                    onChangeBleConfig({
                      ...bleConfig,
                      profile: e.target.value as BleProfileId,
                    })
                  }
                  className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono text-xs text-slate-100 disabled:opacity-50"
                >
                  <option value="auto">Auto-Scan All BLE Devices</option>
                  <option value="hm10">HM-10 / JDY (0xFFE0)</option>
                  <option value="nus">Nordic UART (NUS)</option>
                  <option value="microchip">Microchip Transparent</option>
                  <option value="custom">Custom GATT UUID</option>
                </select>
              </label>

              {bleConfig.profile === 'custom' && (
                <div className="space-y-1.5 text-[11px] font-mono">
                  <input
                    type="text"
                    placeholder="Service UUID"
                    value={bleConfig.customServiceUuid}
                    onChange={(e) =>
                      onChangeBleConfig({ ...bleConfig, customServiceUuid: e.target.value })
                    }
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-200"
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      placeholder="TX Notify UUID"
                      value={bleConfig.customTxUuid}
                      onChange={(e) =>
                        onChangeBleConfig({ ...bleConfig, customTxUuid: e.target.value })
                      }
                      className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-200"
                    />
                    <input
                      type="text"
                      placeholder="RX Write UUID"
                      value={bleConfig.customRxUuid}
                      onChange={(e) =>
                        onChangeBleConfig({ ...bleConfig, customRxUuid: e.target.value })
                      }
                      className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-200"
                    />
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onConnectBluetooth}
              disabled={bleConnecting || !bleSupported}
              className={`min-h-[44px] w-full rounded-md px-4 py-2 text-xs font-semibold transition-colors ${
                bleConnected
                  ? 'border border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                  : 'bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-40'
              }`}
            >
              {bleConnected
                ? 'Disconnect Bluetooth'
                : bleConnecting
                ? 'Scanning BLE...'
                : 'Scan & Connect Bluetooth'}
            </button>
          </div>
        </div>

        <div className="px-4 sm:px-5 pb-5">
          <QrInstallSection compact />
        </div>
      </div>
    </div>
  );
};
