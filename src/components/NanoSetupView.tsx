import React, { useState } from 'react';
import { Bluetooth, Check, Copy, Download, Smartphone, Usb } from 'lucide-react';
import {
  ARDUINO_SKETCH_BLUETOOTH,
  ARDUINO_SKETCH_FAST_BINARY,
  ARDUINO_SKETCH_MULTIMETER_DMM,
  WIRING_GUIDES,
} from '../utils/arduinoSketch';
import { TransportType } from '../hooks/useArduinoSerial';
import { QrInstallSection } from './QrInstallSection';

interface NanoSetupViewProps {
  serialSupported: boolean;
  usbSupported: boolean;
  androidUsbSupported: boolean;
  transportType: TransportType;
  deviceLabel: string | null;
  serialConnected: boolean;
  onConnectSerial: () => void;
  bleSupported: boolean;
  bleConnected: boolean;
  bleDeviceName: string | null;
  onConnectBluetooth: () => void;
}

export const NanoSetupView: React.FC<NanoSetupViewProps> = ({
  serialSupported,
  usbSupported,
  androidUsbSupported,
  transportType,
  deviceLabel,
  serialConnected,
  onConnectSerial,
  bleSupported,
  bleConnected,
  bleDeviceName,
  onConnectBluetooth,
}) => {
  const [sketchMode, setSketchMode] = useState<'dmm-scope' | 'bluetooth' | 'binary'>('dmm-scope');
  const [copied, setCopied] = useState(false);

  const activeCode =
    sketchMode === 'dmm-scope'
      ? ARDUINO_SKETCH_MULTIMETER_DMM
      : sketchMode === 'bluetooth'
      ? ARDUINO_SKETCH_BLUETOOTH
      : ARDUINO_SKETCH_FAST_BINARY;

  const filename =
    sketchMode === 'dmm-scope'
      ? 'nanoscope_dmm_scope_115k.ino'
      : sketchMode === 'bluetooth'
      ? 'nanoscope_bluetooth_dual.ino'
      : 'nanoscope_fast_500k.ino';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleDownload = () => {
    const blob = new Blob([activeCode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 p-3 sm:p-6">
      {/* Intro & Connection Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border border-slate-800 bg-[#0B0E17] rounded-xl md:rounded-md p-4 sm:p-5">
        <div className="max-w-2xl space-y-1.5">
          <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-100">
            Arduino Nano · USB-C, B3LR151 Bluetooth &amp; Wiring
          </h1>
          <p className="text-sm text-slate-400">
            Connect your Arduino Nano to your Samsung Galaxy S20 FE over a wired USB-C OTG cable or
            wireless Bluetooth, and flash the matching sketch below.
          </p>
          <div className="pt-1 text-xs font-mono text-slate-400">
            {serialConnected
              ? `● Connected (${
                  transportType === 'android-usb'
                    ? 'Android USB-C'
                    : transportType === 'webusb'
                    ? 'USB-C WebUSB'
                    : 'Web Serial'
                }) · ${
                  deviceLabel ?? 'Arduino Nano'
                }`
              : bleConnected
              ? `● Connected (Bluetooth BLE) · ${bleDeviceName ?? 'Nano BLE'}`
              : `USB: ${
                  androidUsbSupported
                    ? 'Android USB Ready'
                    : usbSupported
                    ? 'WebUSB Ready'
                    : serialSupported
                    ? 'Web Serial Ready'
                    : 'Unavailable'
                } · Bluetooth: ${
                  bleSupported ? 'Web Bluetooth Ready' : 'Unavailable'
                }`}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onConnectSerial}
            disabled={!serialSupported && !usbSupported && !androidUsbSupported}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-lg md:rounded-md bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-40 transition-colors"
          >
            <Usb className="h-4 w-4" />
            <span>{serialConnected ? 'Disconnect USB-C' : 'Connect USB-C'}</span>
          </button>

          <button
            type="button"
            onClick={onConnectBluetooth}
            disabled={!bleSupported}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-lg md:rounded-md border border-sky-500/40 bg-sky-500/15 px-4 py-2 text-xs font-semibold text-sky-300 hover:bg-sky-500/25 disabled:opacity-40 transition-colors"
          >
            <Bluetooth className="h-4 w-4" />
            <span>{bleConnected ? 'Disconnect BLE' : 'Pair Bluetooth'}</span>
          </button>
        </div>
      </div>

      {/* Samsung Galaxy S20 FE USB-C & B3LR151 Bluetooth Integration Guide */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="border border-slate-800 bg-[#0B0E17] rounded-xl md:rounded-md p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Smartphone className="h-4 w-4 text-cyan-400" />
            <h2>Samsung S20 FE · USB-C OTG Setup</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-lg border border-slate-800 bg-[#07090E] p-3 space-y-1">
              <div className="font-mono font-semibold text-cyan-400">01. Flash DMM Sketch</div>
              <p className="text-slate-400 leading-relaxed">
                Upload <span className="text-slate-200">Multi-Mode DMM + Scope (115.2k)</span> to
                your Nano before plugging into the phone.
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#07090E] p-3 space-y-1">
              <div className="font-mono font-semibold text-cyan-400">02. USB-C OTG Data Cable</div>
              <p className="text-slate-400 leading-relaxed">
                Use a <span className="text-slate-200">USB-C OTG data adapter</span> to the Nano
                (supports CH340, FT232RL, and CP2102 via Chrome WebUSB).
              </p>
            </div>
          </div>
        </section>

        <section className="border border-slate-800 bg-[#0B0E17] rounded-xl md:rounded-md p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <Bluetooth className="h-4 w-4 text-sky-400" />
              <h2>B3LR151 Bluetooth v5.0 Module Wiring</h2>
            </div>
            <span className="font-mono text-[11px] text-slate-400">FCC ID: 2AC23-B3L</span>
          </div>

          <p className="text-xs text-slate-400 leading-relaxed">
            The <span className="text-slate-200">B3LR151</span> (Gaoshengda BT v5.0, 2402–2480 MHz,
            &lt;300 mA) communicates via <span className="text-sky-300">USB 2.0 HCI</span> on a{' '}
            <span className="text-rose-300">3.3V power rail</span> (not 5V TTL UART). Power it
            from an <span className="text-slate-200">AMS1117-3.3 regulator</span> and connect{' '}
            <span className="text-slate-200">USB D− / D+</span> to a MAX3421E USB Host Shield (SPI
            D10–D13) or a 3.3V USB-to-BLE GATT bridge. For direct Nano D2/D3 UART without a USB Host
            Shield, an HM-10/JDY BLE module works drop-in with the Bluetooth sketch.
          </p>
        </section>
      </div>

      {/* QR Code to Download & Install Mobile App */}
      <QrInstallSection />

      {/* Full Bench Circuit Wiring Schematic SVG (Including B3LR151 & USB-C) */}
      <section className="border border-slate-800 bg-[#0B0E17] rounded-xl md:rounded-md p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
            Complete Bench Schematic (USB-C, B3LR151 Bluetooth, Analog &amp; Digital Pins)
          </h2>
          <span className="font-mono text-xs text-slate-400">
            5V Logic · 3.3V Regulated Rail for B3LR151 · Max 55V on 11× Divider
          </span>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-800 bg-[#06080D] p-3">
          <svg
            viewBox="0 0 880 390"
            className="min-w-[680px] w-full h-auto"
            role="img"
            aria-label="Complete wiring diagram connecting Samsung S20 FE via USB-C or B3LR151 Bluetooth to Arduino Nano, voltage divider, D4/D5 ohmmeter bridge, and D7/D8 continuity buzzer"
          >
            {/* Samsung S20 FE Phone Box */}
            <rect
              x="16"
              y="70"
              width="126"
              height="144"
              rx="14"
              fill="#0F172A"
              stroke="#38BDF8"
              strokeWidth="1.8"
            />
            <rect x="24" y="86" width="110" height="112" rx="6" fill="#07090E" stroke="#1E293B" />
            <text
              x="79"
              y="126"
              textAnchor="middle"
              fill="#F1F5F9"
              fontSize="11"
              fontWeight="600"
              fontFamily="IBM Plex Sans, sans-serif"
            >
              Samsung
            </text>
            <text
              x="79"
              y="142"
              textAnchor="middle"
              fill="#38BDF8"
              fontSize="11"
              fontWeight="700"
              fontFamily="JetBrains Mono, monospace"
            >
              S20 FE
            </text>
            <text
              x="79"
              y="162"
              textAnchor="middle"
              fill="#94A3B8"
              fontSize="8.5"
              fontFamily="JetBrains Mono, monospace"
            >
              WebUSB (USB-C)
            </text>
            <text
              x="79"
              y="177"
              textAnchor="middle"
              fill="#7DD3FC"
              fontSize="8.5"
              fontFamily="JetBrains Mono, monospace"
            >
              Web Bluetooth
            </text>

            {/* USB-C OTG Cable */}
            <line x1="142" y1="138" x2="236" y2="138" stroke="#38BDF8" strokeWidth="2.8" />
            <rect
              x="156"
              y="122"
              width="64"
              height="14"
              rx="3"
              fill="#0B0E17"
              stroke="#334155"
            />
            <text
              x="188"
              y="132"
              textAnchor="middle"
              fill="#38BDF8"
              fontSize="8"
              fontFamily="JetBrains Mono, monospace"
            >
              USB-C OTG
            </text>

            {/* B3LR151 Bluetooth v5.0 Module Block (Bottom Left) */}
            <rect
              x="16"
              y="246"
              width="180"
              height="108"
              rx="8"
              fill="#0E1726"
              stroke="#0EA5E9"
              strokeWidth="1.6"
            />
            <text
              x="106"
              y="266"
              textAnchor="middle"
              fill="#38BDF8"
              fontSize="10.5"
              fontWeight="700"
              fontFamily="JetBrains Mono, monospace"
            >
              B3LR151 BT v5.0
            </text>
            <text
              x="106"
              y="280"
              textAnchor="middle"
              fill="#94A3B8"
              fontSize="8"
              fontFamily="JetBrains Mono, monospace"
            >
              2402-2480 MHz · USB 2.0 HCI
            </text>
            <text
              x="28"
              y="300"
              fill="#FDA4AF"
              fontSize="8.5"
              fontFamily="JetBrains Mono, monospace"
            >
              VCC: 3.3V (AMS1117 &lt;300mA)
            </text>
            <text
              x="28"
              y="316"
              fill="#7DD3FC"
              fontSize="8.5"
              fontFamily="JetBrains Mono, monospace"
            >
              D− / D+: USB Host / BLE Bridge
            </text>
            <text
              x="28"
              y="332"
              fill="#E2E8F0"
              fontSize="8.5"
              fontFamily="JetBrains Mono, monospace"
            >
              GND: Common Ground
            </text>

            {/* Wireless BLE dashed link from B3LR151 to S20 FE */}
            <path
              d="M 52 246 L 52 214"
              stroke="#38BDF8"
              strokeWidth="1.5"
              strokeDasharray="3 3"
            />
            <text
              x="58"
              y="234"
              fill="#7DD3FC"
              fontSize="8"
              fontFamily="JetBrains Mono, monospace"
            >
              2.4GHz BLE
            </text>

            {/* Link from B3LR151 to Nano USB Host / D2-D3 */}
            <line x1="196" y1="286" x2="236" y2="286" stroke="#0EA5E9" strokeWidth="1.8" />
            <text
              x="216"
              y="278"
              textAnchor="middle"
              fill="#7DD3FC"
              fontSize="7.5"
              fontFamily="JetBrains Mono, monospace"
            >
              SPI/UART
            </text>

            {/* Arduino Nano Main Block */}
            <rect
              x="236"
              y="46"
              width="196"
              height="264"
              rx="8"
              fill="#0D1F2D"
              stroke="#1E3A5F"
              strokeWidth="2"
            />
            <text
              x="334"
              y="168"
              textAnchor="middle"
              fill="#CBD5E1"
              fontSize="12"
              fontWeight="700"
              fontFamily="JetBrains Mono, monospace"
            >
              ARDUINO NANO
            </text>
            <text
              x="334"
              y="184"
              textAnchor="middle"
              fill="#64748B"
              fontSize="9.5"
              fontFamily="JetBrains Mono, monospace"
            >
              ATmega328P · 5V
            </text>

            {/* Nano Right-side Pins */}
            {[
              { label: '5V', y: 72, color: '#F43F5E' },
              { label: 'A0 (CH1)', y: 112, color: '#06B6D4' },
              { label: 'A1 (CH2)', y: 146, color: '#F59E0B' },
              { label: 'D4 (10k)', y: 184, color: '#38BDF8' },
              { label: 'D5 (100k)', y: 214, color: '#38BDF8' },
              { label: 'D7 (CONT)', y: 244, color: '#38BDF8' },
              { label: 'D8 (BUZZ)', y: 274, color: '#10B981' },
            ].map((p) => (
              <g key={p.label}>
                <circle cx="432" cy={p.y} r="4.5" fill={p.color} />
                <text
                  x="420"
                  y={p.y + 3.5}
                  textAnchor="end"
                  fill={p.color}
                  fontSize="9.5"
                  fontWeight="600"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {p.label}
                </text>
              </g>
            ))}

            {/* GND Bus Line */}
            <circle cx="334" cy="310" r="4.5" fill="#E2E8F0" />
            <text
              x="334"
              y="301"
              textAnchor="middle"
              fill="#E2E8F0"
              fontSize="9"
              fontFamily="JetBrains Mono, monospace"
            >
              GND
            </text>
            <line x1="334" y1="310" x2="334" y2="366" stroke="#E2E8F0" strokeWidth="1.8" />
            <line x1="106" y1="366" x2="848" y2="366" stroke="#E2E8F0" strokeWidth="1.8" />
            <line x1="106" y1="354" x2="106" y2="366" stroke="#E2E8F0" strokeWidth="1.5" />
            <text
              x="854"
              y="369"
              fill="#E2E8F0"
              fontSize="9"
              fontFamily="JetBrains Mono, monospace"
            >
              GND
            </text>

            {/* 1. Voltage Divider & Protection -> A0 */}
            <line x1="432" y1="112" x2="548" y2="112" stroke="#06B6D4" strokeWidth="1.8" />
            <rect
              x="570"
              y="102"
              width="58"
              height="20"
              rx="3"
              fill="#0F172A"
              stroke="#06B6D4"
            />
            <text
              x="599"
              y="115"
              textAnchor="middle"
              fill="#06B6D4"
              fontSize="9"
              fontFamily="JetBrains Mono, monospace"
            >
              R1 100kΩ
            </text>
            <line x1="548" y1="112" x2="570" y2="112" stroke="#06B6D4" strokeWidth="1.8" />
            <line x1="628" y1="112" x2="682" y2="112" stroke="#06B6D4" strokeWidth="1.8" />
            <circle cx="686" cy="112" r="4" fill="#06B6D4" />
            <text
              x="696"
              y="108"
              fill="#06B6D4"
              fontSize="9.5"
              fontWeight="600"
              fontFamily="JetBrains Mono, monospace"
            >
              PROBE (+) 0–55V
            </text>
            <text
              x="696"
              y="121"
              fill="#94A3B8"
              fontSize="8.5"
              fontFamily="JetBrains Mono, monospace"
            >
              (or direct 0–5V to A0)
            </text>

            <circle cx="548" cy="112" r="3" fill="#06B6D4" />
            <line x1="548" y1="112" x2="548" y2="132" stroke="#06B6D4" strokeWidth="1.5" />
            <rect
              x="524"
              y="132"
              width="48"
              height="20"
              rx="3"
              fill="#0F172A"
              stroke="#64748B"
            />
            <text
              x="548"
              y="145"
              textAnchor="middle"
              fill="#CBD5E1"
              fontSize="8.5"
              fontFamily="JetBrains Mono, monospace"
            >
              R2 10kΩ
            </text>
            <line x1="548" y1="152" x2="548" y2="366" stroke="#64748B" strokeWidth="1.3" />

            {/* 5V AC Bias Note */}
            <line x1="432" y1="72" x2="510" y2="72" stroke="#F43F5E" strokeWidth="1.5" />
            <rect
              x="510"
              y="56"
              width="250"
              height="32"
              rx="4"
              fill="#0F172A"
              stroke="#F43F5E"
              strokeOpacity="0.6"
            />
            <text
              x="520"
              y="70"
              fill="#FDA4AF"
              fontSize="8.5"
              fontFamily="JetBrains Mono, monospace"
            >
              AC Bias Opt: 5V─[10kΩ]─A1─[10kΩ]─GND
            </text>
            <text
              x="520"
              y="82"
              fill="#94A3B8"
              fontSize="8"
              fontFamily="JetBrains Mono, monospace"
            >
              + 10µF cap from AC signal into A0
            </text>

            {/* 2. D4 (10k) & D5 (100k) Ohmmeter Bridge */}
            <line x1="432" y1="184" x2="594" y2="184" stroke="#38BDF8" strokeWidth="1.5" />
            <rect
              x="594"
              y="174"
              width="58"
              height="20"
              rx="3"
              fill="#0F172A"
              stroke="#38BDF8"
            />
            <text
              x="623"
              y="187"
              textAnchor="middle"
              fill="#38BDF8"
              fontSize="8.5"
              fontFamily="JetBrains Mono, monospace"
            >
              R_10kΩ
            </text>
            <line x1="652" y1="184" x2="690" y2="184" stroke="#38BDF8" strokeWidth="1.5" />

            <line x1="432" y1="214" x2="594" y2="214" stroke="#38BDF8" strokeWidth="1.5" />
            <rect
              x="594"
              y="204"
              width="58"
              height="20"
              rx="3"
              fill="#0F172A"
              stroke="#38BDF8"
            />
            <text
              x="623"
              y="217"
              textAnchor="middle"
              fill="#38BDF8"
              fontSize="8.5"
              fontFamily="JetBrains Mono, monospace"
            >
              R_100kΩ
            </text>
            <line x1="652" y1="214" x2="690" y2="214" stroke="#38BDF8" strokeWidth="1.5" />

            <line x1="690" y1="184" x2="690" y2="214" stroke="#38BDF8" strokeWidth="1.5" />
            <line x1="690" y1="199" x2="730" y2="199" stroke="#38BDF8" strokeWidth="1.5" />
            <line x1="490" y1="112" x2="490" y2="162" stroke="#06B6D4" strokeDasharray="3 3" />
            <line x1="490" y1="162" x2="730" y2="162" stroke="#06B6D4" strokeDasharray="3 3" />
            <line x1="730" y1="162" x2="730" y2="225" stroke="#38BDF8" strokeWidth="1.5" />
            <rect
              x="703"
              y="225"
              width="54"
              height="24"
              rx="3"
              fill="#0F172A"
              stroke="#FBBF24"
            />
            <text
              x="730"
              y="240"
              textAnchor="middle"
              fill="#FBBF24"
              fontSize="9"
              fontWeight="600"
              fontFamily="JetBrains Mono, monospace"
            >
              R_x Test
            </text>
            <line x1="730" y1="249" x2="730" y2="366" stroke="#FBBF24" strokeWidth="1.5" />

            {/* 3. D7 Continuity Probe + D8 Piezo Buzzer */}
            <line x1="432" y1="244" x2="788" y2="244" stroke="#38BDF8" strokeWidth="1.5" />
            <circle cx="792" cy="244" r="4" fill="#38BDF8" />
            <text
              x="802"
              y="247"
              fill="#38BDF8"
              fontSize="8.5"
              fontFamily="JetBrains Mono, monospace"
            >
              CONT PROBE
            </text>

            <line x1="432" y1="274" x2="594" y2="274" stroke="#10B981" strokeWidth="1.8" />
            <rect
              x="594"
              y="262"
              width="82"
              height="24"
              rx="4"
              fill="#0F172A"
              stroke="#10B981"
            />
            <text
              x="635"
              y="277"
              textAnchor="middle"
              fill="#10B981"
              fontSize="8.5"
              fontWeight="600"
              fontFamily="JetBrains Mono, monospace"
            >
              PIEZO BUZZER
            </text>
            <line x1="676" y1="274" x2="690" y2="274" stroke="#10B981" strokeWidth="1.8" />
            <line x1="690" y1="274" x2="690" y2="366" stroke="#10B981" strokeWidth="1.5" />
          </svg>
        </div>
      </section>

      {/* ULN2003 Stepper Motor Driver Module PCB Schematic */}
      <section className="border border-slate-800 bg-[#0B0E17] rounded-xl md:rounded-md p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
            ULN2003 Stepper Motor Driver Module Wiring (Signal Amp &amp; 28BYJ-48)
          </h2>
          <span className="font-mono text-xs text-amber-300">
            4-Pin Input (IN1–IN4) · 5–12V Jumper ON · 5-Pin JST-XH Output
          </span>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-800 bg-[#06080D] p-3">
          <svg
            viewBox="0 0 880 255"
            className="min-w-[680px] w-full h-auto"
            role="img"
            aria-label="Wiring schematic for Arduino Nano D9-D12 driving a ULN2003 Stepper Motor Driver Module PCB with onboard A-D LEDs, 5-12V power jumper, 5-pin JST-XH connector, 1k pull-ups, 100nF sine RC filter, and 5x CH2 loopback divider"
          >
            {/* Nano Pins Block */}
            <rect x="18" y="26" width="152" height="190" rx="8" fill="#0D1F2D" stroke="#1E3A5F" strokeWidth="1.8" />
            <text x="94" y="48" textAnchor="middle" fill="#CBD5E1" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono, monospace">
              NANO PINS
            </text>
            <circle cx="170" cy="72" r="4.5" fill="#F59E0B" />
            <text x="158" y="76" textAnchor="end" fill="#F59E0B" fontSize="9.2" fontWeight="600" fontFamily="JetBrains Mono, monospace">
              D9 (Sqr / A)
            </text>
            <circle cx="170" cy="100" r="4.5" fill="#F59E0B" />
            <text x="158" y="104" textAnchor="end" fill="#F59E0B" fontSize="9.2" fontWeight="600" fontFamily="JetBrains Mono, monospace">
              D10 (Sine / B)
            </text>
            <circle cx="170" cy="128" r="4.5" fill="#38BDF8" />
            <text x="158" y="132" textAnchor="end" fill="#38BDF8" fontSize="9.2" fontWeight="600" fontFamily="JetBrains Mono, monospace">
              D11 (Step C)
            </text>
            <circle cx="170" cy="156" r="4.5" fill="#38BDF8" />
            <text x="158" y="160" textAnchor="end" fill="#38BDF8" fontSize="9.2" fontWeight="600" fontFamily="JetBrains Mono, monospace">
              D12 (Step D)
            </text>
            <circle cx="170" cy="194" r="4.5" fill="#06B6D4" />
            <text x="158" y="198" textAnchor="end" fill="#06B6D4" fontSize="9.2" fontWeight="600" fontFamily="JetBrains Mono, monospace">
              A1 (CH2 Probe)
            </text>

            {/* Wires D9..D12 -> Module IN1..IN4 */}
            <line x1="170" y1="72" x2="255" y2="72" stroke="#F59E0B" strokeWidth="1.7" />
            <line x1="170" y1="100" x2="255" y2="100" stroke="#F59E0B" strokeWidth="1.7" />
            <line x1="170" y1="128" x2="255" y2="128" stroke="#38BDF8" strokeWidth="1.5" />
            <line x1="170" y1="156" x2="255" y2="156" stroke="#38BDF8" strokeWidth="1.5" />

            {/* ULN2003 Stepper Driver PCB Block */}
            <rect x="255" y="24" width="236" height="194" rx="8" fill="#0C1C1A" stroke="#10B981" strokeWidth="1.8" />
            <text x="373" y="44" textAnchor="middle" fill="#6EE7B7" fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
              ULN2003 STEPPER MODULE PCB
            </text>

            {/* 4-Pin Input Header Labels */}
            <text x="266" y="76" fill="#FBBF24" fontSize="8.8" fontFamily="JetBrains Mono, monospace">IN1</text>
            <text x="266" y="104" fill="#FBBF24" fontSize="8.8" fontFamily="JetBrains Mono, monospace">IN2</text>
            <text x="266" y="132" fill="#7DD3FC" fontSize="8.8" fontFamily="JetBrains Mono, monospace">IN3</text>
            <text x="266" y="160" fill="#7DD3FC" fontSize="8.8" fontFamily="JetBrains Mono, monospace">IN4</text>

            {/* Onboard Status LEDs A, B, C, D */}
            {[
              { lbl: 'A', y: 72, active: true },
              { lbl: 'B', y: 100, active: true },
              { lbl: 'C', y: 128, active: false },
              { lbl: 'D', y: 156, active: false },
            ].map((led) => (
              <g key={led.lbl}>
                <circle cx="322" cy={led.y - 3} r="4.5" fill={led.active ? '#F43F5E' : '#334155'} stroke="#FDA4AF" strokeOpacity="0.6" />
                <text x="333" y={led.y} fill="#CBD5E1" fontSize="8" fontFamily="JetBrains Mono, monospace">
                  LED {led.lbl}
                </text>
              </g>
            ))}

            {/* Power Header + Jumper */}
            <rect x="266" y="176" width="122" height="32" rx="4" fill="#07090E" stroke="#334155" />
            <text x="274" y="190" fill="#E2E8F0" fontSize="8" fontFamily="JetBrains Mono, monospace">
              (-) GND  (+) 5–12V
            </text>
            <text x="274" y="202" fill="#6EE7B7" fontSize="7.8" fontFamily="JetBrains Mono, monospace">
              [Jumper ON → COM]
            </text>

            {/* 5-Pin JST-XH Socket on Right Edge of PCB */}
            <rect x="406" y="54" width="85" height="148" rx="4" fill="#0F172A" stroke="#CBD5E1" strokeWidth="1.2" />
            <text x="448" y="48" textAnchor="middle" fill="#E2E8F0" fontSize="8" fontWeight="600" fontFamily="JetBrains Mono, monospace">
              JST-XH 5-PIN
            </text>
            <text x="484" y="76" textAnchor="end" fill="#38BDF8" fontSize="8.5" fontFamily="JetBrains Mono, monospace">1: OUT1</text>
            <text x="484" y="104" textAnchor="end" fill="#F59E0B" fontSize="8.5" fontFamily="JetBrains Mono, monospace">2: OUT2</text>
            <text x="484" y="132" textAnchor="end" fill="#94A3B8" fontSize="8.5" fontFamily="JetBrains Mono, monospace">3: OUT3</text>
            <text x="484" y="160" textAnchor="end" fill="#94A3B8" fontSize="8.5" fontFamily="JetBrains Mono, monospace">4: OUT4</text>
            <text x="484" y="190" textAnchor="end" fill="#FDA4AF" fontSize="8.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">5: +VCC</text>

            {/* JST Pin 5 (+VCC) Rail */}
            <line x1="491" y1="186" x2="544" y2="186" stroke="#F43F5E" strokeWidth="1.6" />
            <line x1="544" y1="24" x2="544" y2="186" stroke="#F43F5E" strokeWidth="1.6" />
            <line x1="544" y1="24" x2="720" y2="24" stroke="#F43F5E" strokeWidth="1.6" />
            <text x="728" y="28" fill="#FDA4AF" fontSize="9.2" fontWeight="700" fontFamily="JetBrains Mono, monospace">
              +VCC RAIL (5V–12V+)
            </text>

            {/* OUT1 Square Wave + 1k Pull-Up to Pin 5 */}
            <line x1="491" y1="72" x2="736" y2="72" stroke="#38BDF8" strokeWidth="1.8" />
            <line x1="585" y1="24" x2="585" y2="38" stroke="#F43F5E" strokeWidth="1.4" />
            <rect x="561" y="38" width="48" height="17" rx="3" fill="#0B0E17" stroke="#F43F5E" />
            <text x="585" y="49.5" textAnchor="middle" fill="#FDA4AF" fontSize="8" fontFamily="JetBrains Mono, monospace">1 kΩ</text>
            <line x1="585" y1="55" x2="585" y2="72" stroke="#F43F5E" strokeWidth="1.4" />
            <circle cx="585" cy="72" r="3" fill="#38BDF8" />
            <circle cx="740" cy="72" r="4" fill="#38BDF8" />
            <text x="750" y="70" fill="#38BDF8" fontSize="9" fontWeight="600" fontFamily="JetBrains Mono, monospace">
              AMP SQUARE OUT
            </text>
            <text x="750" y="81" fill="#94A3B8" fontSize="8" fontFamily="JetBrains Mono, monospace">
              0.85V – V_supply
            </text>

            {/* OUT2 Sine Wave + 1k Pull-Up + 100nF RC Filter */}
            <line x1="491" y1="100" x2="736" y2="100" stroke="#F59E0B" strokeWidth="1.8" />
            <line x1="642" y1="24" x2="642" y2="78" stroke="#F43F5E" strokeWidth="1.4" />
            <rect x="618" y="78" width="48" height="16" rx="3" fill="#0B0E17" stroke="#F43F5E" />
            <text x="642" y="89" textAnchor="middle" fill="#FDA4AF" fontSize="7.8" fontFamily="JetBrains Mono, monospace">1 kΩ</text>
            <line x1="642" y1="94" x2="642" y2="100" stroke="#F43F5E" strokeWidth="1.4" />
            <circle cx="642" cy="100" r="3" fill="#F59E0B" />

            {/* 100nF Cap to GND */}
            <circle cx="696" cy="100" r="3" fill="#F59E0B" />
            <line x1="696" y1="100" x2="696" y2="122" stroke="#F59E0B" strokeWidth="1.4" />
            <rect x="672" y="122" width="48" height="17" rx="3" fill="#0B0E17" stroke="#F59E0B" />
            <text x="696" y="133.5" textAnchor="middle" fill="#FBBF24" fontSize="8" fontFamily="JetBrains Mono, monospace">100 nF</text>
            <line x1="696" y1="139" x2="696" y2="234" stroke="#E2E8F0" strokeWidth="1.4" />

            <circle cx="740" cy="100" r="4" fill="#F59E0B" />
            <text x="750" y="98" fill="#F59E0B" fontSize="9" fontWeight="600" fontFamily="JetBrains Mono, monospace">
              AMP SINE OUT
            </text>
            <text x="750" y="109" fill="#94A3B8" fontSize="8" fontFamily="JetBrains Mono, monospace">
              RC LPF 0.85V – V_sup
            </text>

            {/* 28BYJ-48 Optional Motor Plug Note on OUT3/OUT4 */}
            <path d="M 491 128 L 526 128 M 491 156 L 526 156" stroke="#64748B" strokeWidth="1.4" />
            <rect x="526" y="122" width="134" height="40" rx="4" fill="#0B0E17" stroke="#475569" strokeDasharray="3 2" />
            <text x="593" y="139" textAnchor="middle" fill="#CBD5E1" fontSize="8.2" fontWeight="600" fontFamily="JetBrains Mono, monospace">
              OR Plug 28BYJ-48
            </text>
            <text x="593" y="152" textAnchor="middle" fill="#94A3B8" fontSize="7.6" fontFamily="JetBrains Mono, monospace">
              into 5-pin JST-XH
            </text>

            {/* 5x/11x Divider Loopback to A1 */}
            <path d="M 718 100 L 718 206 L 516 206" stroke="#06B6D4" strokeWidth="1.3" strokeDasharray="3 3" fill="none" />
            <rect x="516" y="197" width="122" height="18" rx="3" fill="#0B0E17" stroke="#06B6D4" />
            <text x="577" y="209" textAnchor="middle" fill="#67E8F9" fontSize="8" fontFamily="JetBrains Mono, monospace">
              5× / 11× Divider → A1
            </text>
            <path d="M 516 206 L 214 206 L 214 194 L 170 194" stroke="#06B6D4" strokeWidth="1.3" strokeDasharray="3 3" fill="none" />

            {/* Common Ground Rail */}
            <line x1="40" y1="234" x2="736" y2="234" stroke="#E2E8F0" strokeWidth="1.6" />
            <line x1="305" y1="208" x2="305" y2="234" stroke="#E2E8F0" strokeWidth="1.4" />
            <text x="746" y="237" fill="#E2E8F0" fontSize="8.8" fontFamily="JetBrains Mono, monospace">
              COMMON GND (Nano + ULN2003 (-) + Supply)
            </text>
          </svg>
        </div>
      </section>

      {/* 2-Column Split: Wiring Recipes | Firmware Sketch */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-5 flex flex-col gap-3 border border-slate-800 bg-[#0B0E17] rounded-xl md:rounded-md p-4 sm:p-5">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
              Pin &amp; Circuit Specifications
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Reference formulas and protective components for each measurement mode.
            </p>
          </div>

          <div className="space-y-2.5">
            {WIRING_GUIDES.map((guide) => (
              <div
                key={guide.id}
                className="rounded-lg border border-slate-800 bg-[#07090E] p-3 space-y-1"
              >
                <div className="text-xs font-semibold text-slate-200">{guide.title}</div>
                <div className="font-mono text-[11px] text-cyan-300">{guide.pins}</div>
                <div className="font-mono text-[11px] text-amber-300">{guide.formula}</div>
                <p className="text-xs text-slate-400 leading-relaxed">{guide.notes}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Copyable / Downloadable Firmware */}
        <div className="lg:col-span-7 flex flex-col border border-slate-800 bg-[#0B0E17] rounded-xl md:rounded-md overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-[#0F1422] px-4 py-3">
            <div className="inline-flex flex-wrap rounded-lg border border-slate-800 bg-slate-950 p-0.5 gap-0.5">
              <button
                type="button"
                onClick={() => setSketchMode('dmm-scope')}
                className={`min-h-[38px] rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                  sketchMode === 'dmm-scope'
                    ? 'bg-cyan-500/20 text-cyan-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                DMM + Scope (115.2k)
              </button>
              <button
                type="button"
                onClick={() => setSketchMode('bluetooth')}
                className={`min-h-[38px] rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                  sketchMode === 'bluetooth'
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Bluetooth + USB Dual
              </button>
              <button
                type="button"
                onClick={() => setSketchMode('binary')}
                className={`min-h-[38px] rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                  sketchMode === 'binary'
                    ? 'bg-cyan-500/20 text-cyan-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Fast Binary (500k)
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copied ? 'Copied' : 'Copy Sketch'}</span>
              </button>

              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download .ino</span>
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-auto bg-[#06080D] p-4 max-h-[560px] lg:max-h-none">
            <pre className="font-mono text-xs leading-relaxed text-slate-200 whitespace-pre">
              {activeCode}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
