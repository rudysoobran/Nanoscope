import React, { useState } from 'react';
import { Activity, AlertTriangle, Bluetooth, Gauge, ShieldAlert, Usb } from 'lucide-react';
import { WorkspaceTab } from '../types/instrument';
import { QrInstallSection } from './QrInstallSection';

interface UsersGuideViewProps {
  onNavigateTab: (tab: WorkspaceTab) => void;
  onOpenConnect: () => void;
}

type GuideSection = 'all' | 'connect' | 'scope' | 'multimeter' | 'funcgen' | 'safety';

export const UsersGuideView: React.FC<UsersGuideViewProps> = ({
  onNavigateTab,
  onOpenConnect,
}) => {
  const [section, setSection] = useState<GuideSection>('all');

  const show = (id: Exclude<GuideSection, 'all'>) => section === 'all' || section === id;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 p-3 sm:p-6">
      {/* Header & Quick Filter */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border border-slate-800 bg-[#0B0E17] rounded-xl md:rounded-md p-4 sm:p-5">
        <div className="max-w-2xl space-y-1.5">
          <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-100">
            NanoScope Operator &amp; Field User&apos;s Guide
          </h1>
          <p className="text-sm text-slate-400">
            Step-by-step instructions for connecting your Arduino Nano (USB-C or Bluetooth) and
            operating the Oscilloscope, Multimeter, and ULN2003 Function Generator safely.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenConnect}
            className="min-h-[40px] rounded-md bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 transition-colors"
          >
            Connect Hardware
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('oscilloscope')}
            className="min-h-[40px] rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            Open Scope
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('multimeter')}
            className="min-h-[40px] rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            Open Meter
          </button>
        </div>
      </div>

      {/* Section Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-800 bg-[#0B0E17] p-1.5">
        {[
          { id: 'all', label: 'Complete Manual' },
          { id: 'connect', label: '01. Connections' },
          { id: 'scope', label: '02. Oscilloscope' },
          { id: 'multimeter', label: '03. Multimeter' },
          { id: 'funcgen', label: '04. Func Gen + ULN2003' },
          { id: 'safety', label: '05. Safety Limits' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSection(item.id as GuideSection)}
            className={`min-h-[38px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              section === item.id
                ? 'bg-cyan-500/20 text-cyan-300'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* 01. Connecting Hardware */}
      {show('connect') && (
        <section className="border border-slate-800 bg-[#0B0E17] rounded-xl md:rounded-md p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <h2 className="text-base font-semibold text-slate-100">
              01. Connecting Your Arduino Nano &amp; Signal Sources
            </h2>
            <span className="font-mono text-xs text-slate-400">USB-C · BLE · Bench Gen</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="rounded-lg border border-slate-800 bg-[#07090E] p-4 space-y-2">
              <div className="flex items-center gap-2 font-semibold text-cyan-300">
                <Usb className="h-4 w-4" />
                <span>USB-C OTG (Samsung S20 FE / PC)</span>
              </div>
              <ol className="list-decimal list-inside space-y-1.5 text-slate-400 leading-relaxed">
                <li>
                  Flash the <span className="text-slate-200">DMM + Scope (115.2k)</span> sketch from
                  the Wiring tab onto your Arduino Nano.
                </li>
                <li>
                  Connect your Nano to the Samsung S20 FE using a{' '}
                  <span className="text-slate-200">USB-C OTG data adapter</span> (or direct USB-C
                  data cable on Desktop).
                </li>
                <li>
                  Tap <span className="text-slate-200">Connect</span> in the top bar, pick{' '}
                  <span className="text-slate-200">Connect USB-C / Serial</span>, and accept the
                  browser USB permission prompt.
                </li>
              </ol>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#07090E] p-4 space-y-2">
              <div className="flex items-center gap-2 font-semibold text-sky-300">
                <Bluetooth className="h-4 w-4" />
                <span>Bluetooth (B3LR151 / BLE UART)</span>
              </div>
              <ol className="list-decimal list-inside space-y-1.5 text-slate-400 leading-relaxed">
                <li>
                  Flash the <span className="text-slate-200">Bluetooth + USB Dual</span> sketch.
                  Power the B3LR151 module via a <span className="text-slate-200">3.3V</span>{' '}
                  regulator (USB Host Shield or BLE UART bridge).
                </li>
                <li>
                  Keep Location / Bluetooth enabled on your Samsung S20 FE and open NanoScope in
                  Chrome.
                </li>
                <li>
                  Tap <span className="text-slate-200">Connect → Scan &amp; Connect Bluetooth</span>{' '}
                  and select your BLE device.
                </li>
              </ol>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#07090E] p-4 space-y-2">
              <div className="flex items-center gap-2 font-semibold text-amber-300">
                <Activity className="h-4 w-4" />
                <span>Bench Signal Generator (No Hardware)</span>
              </div>
              <p className="text-slate-400 leading-relaxed">
                When no Nano is attached, NanoScope runs an accurate 10-bit quantized ATmega328P
                ADC simulator. Open <span className="text-slate-200">Controls</span> to switch
                between 490 Hz Arduino PWM, Sine, Square, Triangle, RC Step, Noisy 60 Hz Sensor,
                and simulated resistors or shorted probes.
              </p>
            </div>
          </div>

          <QrInstallSection compact />
        </section>
      )}

      {/* 02. Operating the Oscilloscope */}
      {show('scope') && (
        <section className="border border-slate-800 bg-[#0B0E17] rounded-xl md:rounded-md p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-cyan-400" />
              <h2 className="text-base font-semibold text-slate-100">
                02. Operating the Dual-Channel Oscilloscope
              </h2>
            </div>
            <span className="font-mono text-xs text-slate-400">CH1 (A0) · CH2 (A1)</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="rounded-lg border border-slate-800 bg-[#07090E] p-4 space-y-2">
              <h3 className="font-semibold text-slate-200">Vertical &amp; Horizontal Scaling</h3>
              <ul className="space-y-1.5 text-slate-400 leading-relaxed">
                <li>
                  <span className="font-mono text-cyan-300">Autoset:</span> Tap once to
                  automatically center the waveform, scale Volts/Div, set Timebase for ~2.5 cycles,
                  and lock the Trigger level at mid-amplitude.
                </li>
                <li>
                  <span className="font-mono text-cyan-300">Volts/Div &amp; Probe:</span> Match
                  your physical divider (<span className="text-slate-200">1×</span> for 0–5V,{' '}
                  <span className="text-slate-200">5×</span> for 0–25V,{' '}
                  <span className="text-slate-200">11×</span> for 0–55V) so on-screen grids and
                  measurements read true circuit voltage.
                </li>
                <li>
                  <span className="font-mono text-cyan-300">DC / AC Coupling:</span> Use{' '}
                  <span className="text-slate-200">DC</span> to view absolute voltage relative to
                  GND; switch to <span className="text-slate-200">AC</span> to strip DC bias and
                  inspect small power-supply ripple.
                </li>
              </ul>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#07090E] p-4 space-y-2">
              <h3 className="font-semibold text-slate-200">Triggering, Cursors &amp; FFT</h3>
              <ul className="space-y-1.5 text-slate-400 leading-relaxed">
                <li>
                  <span className="font-mono text-rose-400">Trigger Control:</span> Drag the red
                  arrow on the right edge of the graticule up or down to set the trigger voltage, or
                  choose <span className="text-slate-200">Single</span> to freeze on the next
                  rising/falling edge.
                </li>
                <li>
                  <span className="font-mono text-sky-300">Cursors (ΔT &amp; ΔV):</span> Toggle{' '}
                  <span className="text-slate-200">Cursors</span> and drag the dashed{' '}
                  <span className="text-slate-200">X1/X2</span> and{' '}
                  <span className="text-slate-200">Y1/Y2</span> lines to measure pulse width,
                  frequency (<span className="text-slate-200">1/ΔT</span>), and step voltage.
                </li>
                <li>
                  <span className="font-mono text-amber-300">Math &amp; FFT:</span> Select{' '}
                  <span className="text-slate-200">FFT: CH1</span> or{' '}
                  <span className="text-slate-200">CH2</span> to view a 512-point Hann-windowed
                  frequency spectrum and peak harmonic in dBV.
                </li>
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* 03. Operating the Multimeter */}
      {show('multimeter') && (
        <section className="border border-slate-800 bg-[#0B0E17] rounded-xl md:rounded-md p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Gauge className="h-4 w-4 text-cyan-400" />
              <h2 className="text-base font-semibold text-slate-100">
                03. Operating the Digital Multimeter Modes
              </h2>
            </div>
            <span className="font-mono text-xs text-slate-400">6 Functions · REL Δ · Hold</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="rounded-lg border border-slate-800 bg-[#07090E] p-4 space-y-2">
              <h3 className="font-semibold text-cyan-300">DC Volts &amp; AC Voltage Approximation</h3>
              <ul className="space-y-1.5 text-slate-400 leading-relaxed">
                <li>
                  <span className="text-slate-200 font-medium">DC Volts (V DC):</span> Probe A0
                  against GND. For maximum precision, measure your Nano&apos;s actual 5V pin with a
                  reference meter and enter it in <span className="text-slate-200">AREF Voltage</span>{' '}
                  (or switch to <span className="text-slate-200">1.10V Internal</span> for
                  millivolt signals).
                </li>
                <li>
                  <span className="text-slate-200 font-medium">AC Approx (V AC~):</span> Choose the
                  approximation matching your front-end circuit:
                  <span className="text-slate-200"> 2.5V Mid-Rail True-RMS</span> (for capacitively
                  coupled waveforms), <span className="text-slate-200">Peak-to-Peak Sine (Vpp/2√2)</span>,
                  or <span className="text-slate-200">Half-Wave Diode (+0.65V Vf)</span>.
                </li>
                <li>
                  <span className="text-slate-200 font-medium">REL Δ &amp; Hold:</span> Tap{' '}
                  <span className="text-slate-200">REL Δ</span> to zero out probe lead resistance or
                  DC bias; tap <span className="text-slate-200">Hold</span> to freeze the readout.
                </li>
              </ul>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#07090E] p-4 space-y-2">
              <h3 className="font-semibold text-emerald-300">
                Resistance, Continuity Buzzer, Current &amp; Freq
              </h3>
              <ul className="space-y-1.5 text-slate-400 leading-relaxed">
                <li>
                  <span className="text-slate-200 font-medium">Resistance (Ω):</span> Connect
                  unknown resistor <span className="text-slate-200">R_x</span> from{' '}
                  <span className="text-slate-200">A0 to GND</span>. NanoScope automatically drives{' '}
                  <span className="text-slate-200">D4 (10 kΩ)</span> or{' '}
                  <span className="text-slate-200">D5 (100 kΩ)</span> HIGH and displays the nearest
                  E24 standard resistor value.
                </li>
                <li>
                  <span className="text-slate-200 font-medium">Continuity Buzzer (BEEP):</span>{' '}
                  Shorts below your selected threshold (default{' '}
                  <span className="text-slate-200">&lt; 50 Ω</span>) or grounding{' '}
                  <span className="text-slate-200">D7</span> trigger the{' '}
                  <span className="text-slate-200">D8 piezo buzzer</span>, onboard{' '}
                  <span className="text-slate-200">D13 LED</span>, and browser audio alert.
                </li>
                <li>
                  <span className="text-slate-200 font-medium">Current &amp; Freq:</span> Measure
                  low-side shunt drops or ACS712 Hall sensors (5A/20A/30A), or count edge frequency
                  and PWM duty cycle.
                </li>
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* 04. Function Generator & ULN2003 Stepper Driver Module */}
      {show('funcgen') && (
        <section className="border border-slate-800 bg-[#0B0E17] rounded-xl md:rounded-md p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <h2 className="text-base font-semibold text-slate-100">
              04. ULN2003 Stepper Driver Module (Sine, Square &amp; 28BYJ-48)
            </h2>
            <span className="font-mono text-xs text-amber-300">IN1–IN4 (D9–D12) · JST-XH 5-Pin</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="rounded-lg border border-slate-800 bg-[#07090E] p-4 space-y-2">
              <h3 className="font-semibold text-amber-300">Signal Amplification via Stepper Board Headers</h3>
              <ul className="space-y-1.5 text-slate-400 leading-relaxed">
                <li>
                  <span className="text-slate-200 font-medium">Input &amp; Power Headers:</span>{' '}
                  Connect Nano <span className="text-slate-200">D9 → IN1</span> (Square) and{' '}
                  <span className="text-slate-200">D10 → IN2</span> (31.25 kHz Sine PWM). Feed{' '}
                  <span className="text-slate-200">5V–12V</span> to the board&apos;s{' '}
                  <span className="text-slate-200">(+) / (−)</span> power pins with the{' '}
                  <span className="text-slate-200">Power Jumper ON</span>.
                </li>
                <li>
                  <span className="text-slate-200 font-medium">JST-XH Pull-Up &amp; Sine Filter:</span>{' '}
                  While the board&apos;s onboard <span className="text-slate-200">LED A–D</span>{' '}
                  resistors provide weak pull-ups, wire an external{' '}
                  <span className="text-slate-200">1 kΩ</span> resistor from{' '}
                  <span className="text-slate-200">JST Pin 5 (+VCC)</span> to{' '}
                  <span className="text-slate-200">OUT1 / OUT2</span> (plus a{' '}
                  <span className="text-slate-200">100 nF</span> cap from OUT2 to GND for Sine) to
                  swing cleanly up to full V_supply.
                </li>
              </ul>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#07090E] p-4 space-y-2">
              <h3 className="font-semibold text-cyan-300">28BYJ-48 Stepper Mode &amp; Probe Protection</h3>
              <ul className="space-y-1.5 text-slate-400 leading-relaxed">
                <li>
                  <span className="text-slate-200 font-medium">4-Phase Stepper Drive:</span> Wire{' '}
                  <span className="text-slate-200">D9–D12 → IN1–IN4</span> and plug a 5-wire{' '}
                  <span className="text-slate-200">28BYJ-48</span> motor into the white{' '}
                  <span className="text-slate-200">JST-XH</span> socket. Switch to{' '}
                  <span className="text-slate-200">Stepper</span> mode for CW/CCW Half-Step (8φ) or
                  Full-Step (4φ) driving while LEDs A–D mirror live phase rotation.
                </li>
                <li>
                  <span className="text-slate-200 font-medium">In-Phase &amp; 5× Probe Scaling:</span>{' '}
                  Keep <span className="text-slate-200">In-Phase</span> enabled for Sine/Square so
                  Nano pre-inverts D9/D10. Always use a{' '}
                  <span className="text-slate-200">5× or 11× divider</span> before probing &gt;5V
                  outputs on CH2 (A1).
                </li>
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* 05. Safety Limits */}
      {show('safety') && (
        <section className="border border-rose-500/30 bg-[#0B0E17] rounded-xl md:rounded-md p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-rose-300">
            <ShieldAlert className="h-4 w-4" />
            <h2>05. Electrical Safety &amp; Pin Protection Rules</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs text-slate-300">
            <div className="rounded-lg border border-slate-800 bg-[#07090E] p-3 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-rose-300">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>Never Probe Mains AC Directly</span>
              </div>
              <p className="text-slate-400 leading-relaxed">
                Do not connect Arduino Nano pins to 120V/240V wall mains. The Nano shares ground with
                your Samsung S20 FE / PC USB port — high voltage can damage your phone or cause shock.
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#07090E] p-3 space-y-1">
              <div className="font-semibold text-amber-300">Respect 0–5.0V Pin Limits</div>
              <p className="text-slate-400 leading-relaxed">
                ATmega328P analog pins tolerate 0V to 5.0V only. Always use an external resistor
                divider + 5.1V Zener clamp for voltages above 5V, and never apply negative voltages.
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#07090E] p-3 space-y-1">
              <div className="font-semibold text-sky-300">3.3V Rail for B3LR151</div>
              <p className="text-slate-400 leading-relaxed">
                Power the B3LR151 Bluetooth module strictly from a regulated 3.3V supply (&ge;300 mA),
                never directly from the Nano&apos;s 5V pin. De-energize circuits before testing Ohms
                or Continuity.
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
