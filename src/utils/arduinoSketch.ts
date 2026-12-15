export const ARDUINO_SKETCH_MULTIMETER_DMM = `/*
 * NanoScope Multi-Mode DMM, Scope & ULN2003 Function Generator Firmware (Arduino Nano)
 * Uses Analog Pins (A0, A1) and Digital Pins (D4, D5, D7, D8, D9, D10, D13).
 *
 * Pin Map:
 *   A0  -> Primary Voltage / Resistance / AC Probe Input
 *   A1  -> Secondary Channel (CH2) / Probe Loopback (use 5x/11x divider for >5V ULN2003!)
 *   D4  -> 10 kOhm Reference Resistor Excitation (OUTPUT HIGH in RES/CONT, INPUT Hi-Z otherwise)
 *   D5  -> 100 kOhm High-Range Reference Resistor (OUTPUT HIGH when R:100K selected)
 *   D7  -> Digital Continuity Probe Sense (INPUT_PULLUP; shorted to GND = Continuity)
 *   D8  -> Piezo Buzzer Output (Timer2 tone 2350 Hz on continuity short)
 *   D9  -> ULN2003 Stepper Module IN1 (Square Wave / Coil A)
 *   D10 -> ULN2003 Stepper Module IN2 (31.25kHz PWM Sine LUT / Coil B)
 *   D11 -> ULN2003 Stepper Module IN3 (Stepper Coil C)
 *   D12 -> ULN2003 Stepper Module IN4 (Stepper Coil D)
 *   D13 -> Built-in LED Continuity Indicator
 *
 * Serial Commands (115,200 baud, newline-terminated):
 *   M:DC | M:AC | M:RES | M:CONT | R:10K | R:100K | B:1 | B:0
 *   FG:OFF | FG:SINE,<hz>,<ampPct>,<inv01> | FG:SQR,<hz>,<dutyPct>,<inv01> | FG:STEP,<hz>,<half01>,<cw01>
 * Output CSV:
 *   a0,a1,d7_short (e.g. "512,510,0")
 */

const uint8_t PIN_R10K    = 4;
const uint8_t PIN_R100K   = 5;
const uint8_t PIN_CONT    = 7;
const uint8_t PIN_BUZZER  = 8;
const uint8_t PIN_FG_IN1  = 9;   // OC1A / PB1
const uint8_t PIN_FG_IN2  = 10;  // OC1B / PB2
const uint8_t PIN_FG_IN3  = 11;  // PB3
const uint8_t PIN_FG_IN4  = 12;  // PB4
const uint8_t PIN_LED     = 13;

enum Mode { MODE_DC, MODE_AC, MODE_RES, MODE_CONT };
Mode currentMode = MODE_DC;
bool use100kRange = false;
bool buzzerEnabled = true;

enum FgMode { FG_OFF, FG_SINE, FG_SQR, FG_STEP };
volatile FgMode fgMode = FG_OFF;
volatile uint32_t fgPhaseAcc = 0;
volatile uint32_t fgPhaseInc = 34359738UL; // ~250 Hz at 31,250 Hz Timer1 rate
volatile uint8_t fgAmpPct = 100;
volatile uint8_t fgDutyThresh = 128;
volatile bool fgInvertComp = true;
volatile bool fgHalfStep = true;
volatile bool fgStepCw = true;

const uint8_t SIN_LUT[64] = {
  128,140,152,165,176,188,198,208,218,226,234,240,245,250,253,254,
  255,254,253,250,245,240,234,226,218,208,198,188,176,165,152,140,
  128,115,103, 90, 79, 67, 57, 47, 37, 29, 21, 15, 10,  5,  2,  1,
    0,  1,  2,  5, 10, 15, 21, 29, 37, 47, 57, 67, 79, 90,103,115
};

const uint8_t STEP_FULL_PB[4] = { 0x06, 0x0C, 0x18, 0x12 }; // PB1..PB4 shifted
const uint8_t STEP_HALF_PB[8] = { 0x02, 0x06, 0x04, 0x0C, 0x08, 0x18, 0x10, 0x12 };

ISR(TIMER1_OVF_vect) {
  fgPhaseAcc += fgPhaseInc;
  if (fgMode == FG_SINE) {
    uint8_t idx = (uint8_t)(fgPhaseAcc >> 26); // top 6 bits -> 0..63
    uint16_t raw = SIN_LUT[idx];
    uint8_t scaled = (uint8_t)(128 + (((int16_t)raw - 128) * (int16_t)fgAmpPct) / 100);
    OCR1B = fgInvertComp ? (255 - scaled) : scaled;
  } else if (fgMode == FG_SQR) {
    uint8_t step = (uint8_t)(fgPhaseAcc >> 24);
    bool high = step < fgDutyThresh;
    if (fgInvertComp) high = !high; // Pre-invert so ULN2003 OUT1 stays in-phase
    if (high) PORTB |= _BV(PB1);
    else PORTB &= ~_BV(PB1);
  } else if (fgMode == FG_STEP) {
    uint8_t numStates = fgHalfStep ? 8 : 4;
    uint8_t rawIdx = fgHalfStep ? (uint8_t)(fgPhaseAcc >> 29) : (uint8_t)(fgPhaseAcc >> 30);
    uint8_t idx = fgStepCw ? rawIdx : (numStates - 1 - rawIdx);
    uint8_t bits = fgHalfStep ? STEP_HALF_PB[idx] : STEP_FULL_PB[idx];
    PORTB = (PORTB & ~0x1E) | bits;
  }
}

void configureFunctionGen(FgMode mode, uint16_t freqHz, uint8_t paramPct, bool flag) {
  cli();
  fgMode = mode;
  uint16_t clampedFreq = constrain(freqHz, 1, 5000);
  // 2^32 / 31250 = 137438.953
  fgPhaseInc = (uint32_t)((float)clampedFreq * 137438.95f);

  if (mode == FG_OFF) {
    TIMSK1 &= ~_BV(TOIE1);
    TCCR1A &= ~(_BV(COM1A1) | _BV(COM1B1));
    PORTB &= ~0x1E;
  } else if (mode == FG_SINE) {
    fgAmpPct = constrain(paramPct, 10, 100);
    fgInvertComp = flag;
    PORTB &= ~(_BV(PB1) | _BV(PB3) | _BV(PB4));
    TCCR1A = _BV(WGM10) | _BV(COM1B1); // Phase-Correct 8-bit PWM on D10 (31.25 kHz)
    TCCR1B = _BV(CS10);
    TIMSK1 |= _BV(TOIE1);
  } else if (mode == FG_SQR) {
    fgDutyThresh = (uint8_t)(((uint16_t)constrain(paramPct, 5, 95) * 255U) / 100U);
    fgInvertComp = flag;
    PORTB &= ~(_BV(PB2) | _BV(PB3) | _BV(PB4));
    TCCR1A = _BV(WGM10); // Timer1 free-running at 31.25 kHz; D9 toggled directly
    TCCR1B = _BV(CS10);
    TIMSK1 |= _BV(TOIE1);
  } else {
    fgHalfStep = (paramPct != 0);
    fgStepCw = flag;
    uint8_t numStates = fgHalfStep ? 8 : 4;
    fgPhaseInc = (uint32_t)(((float)constrain(freqHz, 1, 800) / (float)numStates) * 137438.95f);
    TCCR1A = _BV(WGM10);
    TCCR1B = _BV(CS10);
    TIMSK1 |= _BV(TOIE1);
  }
  sei();
}

String cmdBuf = "";
unsigned long lastSampleUs = 0;
const unsigned long SAMPLE_PERIOD_US = 500; // 2,000 Hz streaming

void applyPinStates() {
  if (currentMode == MODE_RES || currentMode == MODE_CONT) {
    if (use100kRange) {
      pinMode(PIN_R10K, INPUT);
      pinMode(PIN_R100K, OUTPUT);
      digitalWrite(PIN_R100K, HIGH);
    } else {
      pinMode(PIN_R100K, INPUT);
      pinMode(PIN_R10K, OUTPUT);
      digitalWrite(PIN_R10K, HIGH);
    }
  } else {
    pinMode(PIN_R10K, INPUT);
    pinMode(PIN_R100K, INPUT);
  }
}

void parseFgCommand(const String& cmd) {
  if (cmd == "FG:OFF") {
    configureFunctionGen(FG_OFF, 250, 100, true);
    return;
  }
  int c1 = cmd.indexOf(',');
  int c2 = cmd.indexOf(',', c1 + 1);
  int c3 = cmd.indexOf(',', c2 + 1);
  if (c1 < 0 || c2 < 0 || c3 < 0) return;

  uint16_t freq = (uint16_t)cmd.substring(c1 + 1, c2).toInt();
  uint8_t param = (uint8_t)cmd.substring(c2 + 1, c3).toInt();
  bool flag = cmd.substring(c3 + 1).toInt() != 0;

  if (cmd.startsWith("FG:SINE")) configureFunctionGen(FG_SINE, freq, param, flag);
  else if (cmd.startsWith("FG:SQR")) configureFunctionGen(FG_SQR, freq, param, flag);
  else if (cmd.startsWith("FG:STEP")) configureFunctionGen(FG_STEP, freq, param, flag);
}

void handleCommand(const String& cmd) {
  if (cmd == "M:DC") currentMode = MODE_DC;
  else if (cmd == "M:AC") currentMode = MODE_AC;
  else if (cmd == "M:RES") currentMode = MODE_RES;
  else if (cmd == "M:CONT") currentMode = MODE_CONT;
  else if (cmd == "R:10K") use100kRange = false;
  else if (cmd == "R:100K") use100kRange = true;
  else if (cmd == "B:1") buzzerEnabled = true;
  else if (cmd == "B:0") {
    buzzerEnabled = false;
    noTone(PIN_BUZZER);
  } else if (cmd.startsWith("FG:")) {
    parseFgCommand(cmd);
    return;
  }
  applyPinStates();
}

void setup() {
  Serial.begin(115200);
  analogReference(DEFAULT); // 5.0V AVcc
  pinMode(PIN_CONT, INPUT_PULLUP);
  pinMode(PIN_BUZZER, OUTPUT);
  pinMode(PIN_FG_IN1, OUTPUT);
  pinMode(PIN_FG_IN2, OUTPUT);
  pinMode(PIN_FG_IN3, OUTPUT);
  pinMode(PIN_FG_IN4, OUTPUT);
  pinMode(PIN_LED, OUTPUT);
  applyPinStates();
}

void loop() {
  while (Serial.available() > 0) {
    char c = (char)Serial.read();
    if (c == '\\n' || c == '\\r') {
      cmdBuf.trim();
      if (cmdBuf.length() > 0) handleCommand(cmdBuf);
      cmdBuf = "";
    } else if (cmdBuf.length() < 32) {
      cmdBuf += c;
    }
  }

  unsigned long now = micros();
  if (now - lastSampleUs >= SAMPLE_PERIOD_US) {
    lastSampleUs = now;
    int a0 = analogRead(A0);
    int a1 = analogRead(A1);

    bool d7Low = (digitalRead(PIN_CONT) == LOW);
    bool analogShort = (currentMode == MODE_CONT && a0 <= 6);
    bool isShort = d7Low || analogShort;

    if (currentMode == MODE_CONT && isShort) {
      digitalWrite(PIN_LED, HIGH);
      if (buzzerEnabled) tone(PIN_BUZZER, 2350);
      else noTone(PIN_BUZZER);
    } else {
      digitalWrite(PIN_LED, LOW);
      noTone(PIN_BUZZER);
    }

    Serial.print(a0);
    Serial.print(',');
    Serial.print(a1);
    Serial.print(',');
    Serial.println(isShort ? 1 : 0);
  }
}
`;

export const ARDUINO_SKETCH_BLUETOOTH = `/*
 * NanoScope Dual USB + Bluetooth + ULN2003 Function Generator Firmware
 * Supports simultaneous USB-C Serial AND Bluetooth BLE UART telemetry.
 *
 * Hardware Note for B3LR151 Bluetooth v5.0 Module (FCC ID: 2AC23-B3L):
 *   The B3LR151 uses a USB 2.0 HCI interface (3.3V, USB D-, USB D+, GND) rather
 *   than raw TTL UART. To drive B3LR151 directly from an Arduino Nano, attach a
 *   MAX3421E USB Host Shield or bridge B3LR151 via a 3.3V USB Host MCU to D2/D3.
 *   For direct Nano UART, connect an HM-10 / JDY-08 to D2 (RX) and D3 (TX via divider).
 *
 * ULN2003 Stepper Driver Module Pins:
 *   D9  -> Module IN1 (Square Wave / Stepper Coil A)
 *   D10 -> Module IN2 (31.25kHz PWM Sine LUT / Stepper Coil B)
 *   D11 -> Module IN3 (Stepper Coil C)
 *   D12 -> Module IN4 (Stepper Coil D)
 */

#include <SoftwareSerial.h>

const uint8_t BT_RX_PIN   = 2;
const uint8_t BT_TX_PIN   = 3;
const uint8_t PIN_R10K    = 4;
const uint8_t PIN_R100K   = 5;
const uint8_t PIN_CONT    = 7;
const uint8_t PIN_BUZZER  = 8;
const uint8_t PIN_FG_IN1  = 9;
const uint8_t PIN_FG_IN2  = 10;
const uint8_t PIN_FG_IN3  = 11;
const uint8_t PIN_FG_IN4  = 12;
const uint8_t PIN_LED     = 13;

SoftwareSerial btSerial(BT_RX_PIN, BT_TX_PIN);

enum Mode { MODE_DC, MODE_AC, MODE_RES, MODE_CONT };
Mode currentMode = MODE_DC;
bool use100kRange = false;
bool buzzerEnabled = true;

enum FgMode { FG_OFF, FG_SINE, FG_SQR, FG_STEP };
volatile FgMode fgMode = FG_OFF;
volatile uint32_t fgPhaseAcc = 0;
volatile uint32_t fgPhaseInc = 34359738UL;
volatile uint8_t fgAmpPct = 100;
volatile uint8_t fgDutyThresh = 128;
volatile bool fgInvertComp = true;
volatile bool fgHalfStep = true;
volatile bool fgStepCw = true;

const uint8_t SIN_LUT[64] = {
  128,140,152,165,176,188,198,208,218,226,234,240,245,250,253,254,
  255,254,253,250,245,240,234,226,218,208,198,188,176,165,152,140,
  128,115,103, 90, 79, 67, 57, 47, 37, 29, 21, 15, 10,  5,  2,  1,
    0,  1,  2,  5, 10, 15, 21, 29, 37, 47, 57, 67, 79, 90,103,115
};

const uint8_t STEP_FULL_PB[4] = { 0x06, 0x0C, 0x18, 0x12 };
const uint8_t STEP_HALF_PB[8] = { 0x02, 0x06, 0x04, 0x0C, 0x08, 0x18, 0x10, 0x12 };

ISR(TIMER1_OVF_vect) {
  fgPhaseAcc += fgPhaseInc;
  if (fgMode == FG_SINE) {
    uint8_t idx = (uint8_t)(fgPhaseAcc >> 26);
    uint16_t raw = SIN_LUT[idx];
    uint8_t scaled = (uint8_t)(128 + (((int16_t)raw - 128) * (int16_t)fgAmpPct) / 100);
    OCR1B = fgInvertComp ? (255 - scaled) : scaled;
  } else if (fgMode == FG_SQR) {
    uint8_t step = (uint8_t)(fgPhaseAcc >> 24);
    bool high = step < fgDutyThresh;
    if (fgInvertComp) high = !high;
    if (high) PORTB |= _BV(PB1);
    else PORTB &= ~_BV(PB1);
  } else if (fgMode == FG_STEP) {
    uint8_t numStates = fgHalfStep ? 8 : 4;
    uint8_t rawIdx = fgHalfStep ? (uint8_t)(fgPhaseAcc >> 29) : (uint8_t)(fgPhaseAcc >> 30);
    uint8_t idx = fgStepCw ? rawIdx : (numStates - 1 - rawIdx);
    uint8_t bits = fgHalfStep ? STEP_HALF_PB[idx] : STEP_FULL_PB[idx];
    PORTB = (PORTB & ~0x1E) | bits;
  }
}

void configureFunctionGen(FgMode mode, uint16_t freqHz, uint8_t paramPct, bool flag) {
  cli();
  fgMode = mode;
  uint16_t clampedFreq = constrain(freqHz, 1, 5000);
  fgPhaseInc = (uint32_t)((float)clampedFreq * 137438.95f);

  if (mode == FG_OFF) {
    TIMSK1 &= ~_BV(TOIE1);
    TCCR1A &= ~(_BV(COM1A1) | _BV(COM1B1));
    PORTB &= ~0x1E;
  } else if (mode == FG_SINE) {
    fgAmpPct = constrain(paramPct, 10, 100);
    fgInvertComp = flag;
    PORTB &= ~(_BV(PB1) | _BV(PB3) | _BV(PB4));
    TCCR1A = _BV(WGM10) | _BV(COM1B1);
    TCCR1B = _BV(CS10);
    TIMSK1 |= _BV(TOIE1);
  } else if (mode == FG_SQR) {
    fgDutyThresh = (uint8_t)(((uint16_t)constrain(paramPct, 5, 95) * 255U) / 100U);
    fgInvertComp = flag;
    PORTB &= ~(_BV(PB2) | _BV(PB3) | _BV(PB4));
    TCCR1A = _BV(WGM10);
    TCCR1B = _BV(CS10);
    TIMSK1 |= _BV(TOIE1);
  } else {
    fgHalfStep = (paramPct != 0);
    fgStepCw = flag;
    uint8_t numStates = fgHalfStep ? 8 : 4;
    fgPhaseInc = (uint32_t)(((float)constrain(freqHz, 1, 800) / (float)numStates) * 137438.95f);
    TCCR1A = _BV(WGM10);
    TCCR1B = _BV(CS10);
    TIMSK1 |= _BV(TOIE1);
  }
  sei();
}

String usbCmd = "";
String btCmd = "";
unsigned long lastSampleUs = 0;
const unsigned long BT_SAMPLE_PERIOD_US = 2000; // 500 Hz BLE-friendly streaming

void applyPinStates() {
  if (currentMode == MODE_RES || currentMode == MODE_CONT) {
    if (use100kRange) {
      pinMode(PIN_R10K, INPUT);
      pinMode(PIN_R100K, OUTPUT);
      digitalWrite(PIN_R100K, HIGH);
    } else {
      pinMode(PIN_R100K, INPUT);
      pinMode(PIN_R10K, OUTPUT);
      digitalWrite(PIN_R10K, HIGH);
    }
  } else {
    pinMode(PIN_R10K, INPUT);
    pinMode(PIN_R100K, INPUT);
  }
}

void parseFgCommand(const String& cmd) {
  if (cmd == "FG:OFF") {
    configureFunctionGen(FG_OFF, 250, 100, true);
    return;
  }
  int c1 = cmd.indexOf(',');
  int c2 = cmd.indexOf(',', c1 + 1);
  int c3 = cmd.indexOf(',', c2 + 1);
  if (c1 < 0 || c2 < 0 || c3 < 0) return;

  uint16_t freq = (uint16_t)cmd.substring(c1 + 1, c2).toInt();
  uint8_t param = (uint8_t)cmd.substring(c2 + 1, c3).toInt();
  bool flag = cmd.substring(c3 + 1).toInt() != 0;

  if (cmd.startsWith("FG:SINE")) configureFunctionGen(FG_SINE, freq, param, flag);
  else if (cmd.startsWith("FG:SQR")) configureFunctionGen(FG_SQR, freq, param, flag);
  else if (cmd.startsWith("FG:STEP")) configureFunctionGen(FG_STEP, freq, param, flag);
}

void handleCommand(const String& cmd) {
  if (cmd == "M:DC") currentMode = MODE_DC;
  else if (cmd == "M:AC") currentMode = MODE_AC;
  else if (cmd == "M:RES") currentMode = MODE_RES;
  else if (cmd == "M:CONT") currentMode = MODE_CONT;
  else if (cmd == "R:10K") use100kRange = false;
  else if (cmd == "R:100K") use100kRange = true;
  else if (cmd == "B:1") buzzerEnabled = true;
  else if (cmd == "B:0") {
    buzzerEnabled = false;
    noTone(PIN_BUZZER);
  } else if (cmd.startsWith("FG:")) {
    parseFgCommand(cmd);
    return;
  }
  applyPinStates();
}

void pollStreamCommands(Stream& port, String& buf) {
  while (port.available() > 0) {
    char c = (char)port.read();
    if (c == '\\n' || c == '\\r') {
      buf.trim();
      if (buf.length() > 0) handleCommand(buf);
      buf = "";
    } else if (buf.length() < 32) {
      buf += c;
    }
  }
}

void setup() {
  Serial.begin(115200);
  btSerial.begin(9600);
  analogReference(DEFAULT);
  pinMode(PIN_CONT, INPUT_PULLUP);
  pinMode(PIN_BUZZER, OUTPUT);
  pinMode(PIN_FG_IN1, OUTPUT);
  pinMode(PIN_FG_IN2, OUTPUT);
  pinMode(PIN_FG_IN3, OUTPUT);
  pinMode(PIN_FG_IN4, OUTPUT);
  pinMode(PIN_LED, OUTPUT);
  applyPinStates();
}

void loop() {
  pollStreamCommands(Serial, usbCmd);
  pollStreamCommands(btSerial, btCmd);

  unsigned long now = micros();
  if (now - lastSampleUs >= BT_SAMPLE_PERIOD_US) {
    lastSampleUs = now;
    int a0 = analogRead(A0);
    int a1 = analogRead(A1);

    bool d7Low = (digitalRead(PIN_CONT) == LOW);
    bool analogShort = (currentMode == MODE_CONT && a0 <= 6);
    bool isShort = d7Low || analogShort;

    if (currentMode == MODE_CONT && isShort) {
      digitalWrite(PIN_LED, HIGH);
      if (buzzerEnabled) tone(PIN_BUZZER, 2350);
      else noTone(PIN_BUZZER);
    } else {
      digitalWrite(PIN_LED, LOW);
      noTone(PIN_BUZZER);
    }

    String frame = String(a0) + "," + String(a1) + "," + (isShort ? "1" : "0");
    Serial.println(frame);
    btSerial.println(frame);
  }
}
`;

export const ARDUINO_SKETCH_FAST_BINARY = `/*
 * NanoScope High-Speed Oscilloscope Firmware (Arduino Nano - ATmega328P)
 * Samples A0 (CH1) and A1 (CH2) using ADC Prescaler 16 (~76.8 kHz ADC clock).
 * Streams 5-byte binary frames at 500,000 baud for fast Oscilloscope & AC RMS.
 *
 * Frame layout (5 bytes):
 *   [0] 0xAA        Sync byte
 *   [1] A0_HIGH     (valA0 >> 5) & 0x1F
 *   [2] A0_LOW      (valA0 & 0x1F)
 *   [3] A1_HIGH     (valA1 >> 5) & 0x1F
 *   [4] A1_LOW      (valA1 & 0x1F)
 */

const uint8_t SYNC_BYTE = 0xAA;

void setup() {
  Serial.begin(500000);
  analogReference(DEFAULT);

  // Configure ADC Prescaler = 16 (16 MHz / 16 = 1 MHz ADC clock)
  ADCSRA = (ADCSRA & 0xF8) | 0x04;

  analogRead(A0);
  analogRead(A1);
}

void loop() {
  uint16_t a0 = analogRead(A0);
  uint16_t a1 = analogRead(A1);

  uint8_t packet[5];
  packet[0] = SYNC_BYTE;
  packet[1] = (a0 >> 5) & 0x1F;
  packet[2] = a0 & 0x1F;
  packet[3] = (a1 >> 5) & 0x1F;
  packet[4] = a1 & 0x1F;

  Serial.write(packet, 5);
}
`;

export interface WiringGuideItem {
  id: string;
  title: string;
  pins: string;
  formula: string;
  notes: string;
}

export const WIRING_GUIDES: WiringGuideItem[] = [
  {
    id: 'direct-volt',
    title: 'DC Voltage Mode (0–5V / 55V Divider)',
    pins: 'Probe (+) → A0 (CH1) · Probe (-) → GND · D4/D5 stay High-Z',
    formula: 'V_dc = (ADC / 1023) × V_ref × DividerRatio',
    notes:
      'For voltages above 5V, wire a 100 kΩ (R1) / 10 kΩ (R2) divider to A0 and select 11× probe ratio. D4 and D5 automatically switch to High-Z input mode.',
  },
  {
    id: 'ac-approx',
    title: 'AC Voltage Approximation (Mid-Rail Bias or Diode)',
    pins: 'AC Signal → 10µF Cap → A0 · Two 10 kΩ resistors bias A0 at 2.5V (5V/GND)',
    formula: 'V_ac ≈ TrueRMS(V_A0 − V_mean)  or  Vpp / (2√2)',
    notes:
      'Because the Nano ADC only reads 0–5V, bias AC signals to 2.5V using a 10 µF coupling capacitor + 10 kΩ/10 kΩ divider, or use a half-wave 1N4148 rectifier mode.',
  },
  {
    id: 'ohmmeter',
    title: 'Dual-Range Resistance (Digital Pins D4 & D5)',
    pins: 'D4 → 10 kΩ → A0 · D5 → 100 kΩ → A0 · Unknown R_x between A0 and GND',
    formula: 'R_x = R_ref × V_A0 / (V_ref − V_A0)',
    notes:
      'NanoScope drives D4 HIGH for 10 Ω–40 kΩ or D5 HIGH for 40 kΩ–1 MΩ, letting one Nano measure wide resistor ranges without rewiring.',
  },
  {
    id: 'continuity',
    title: 'Continuity & Buzzer Test (Digital Pins D7, D8, D13)',
    pins: 'Probe 1 → D7 (or A0) · Probe 2 → GND · Piezo Buzzer (+) → D8, (-) → GND',
    formula: 'Short detected when D7 == LOW or R_x < Threshold (default 50 Ω)',
    notes:
      'Triggers both the physical piezo buzzer on Digital Pin D8 (2.35 kHz tone + onboard LED D13) and the browser Web Audio continuity beep.',
  },
  {
    id: 'uln2003-amp',
    title: 'ULN2003 Stepper Motor Driver Module (Signal Amp + 28BYJ-48)',
    pins: '4-Pin Input: D9→IN1, D10→IN2, D11→IN3, D12→IN4 · Power Header: (−) GND, (+) 5–12V (Jumper ON) · JST-XH: Pin 1–4 OUT1–4, Pin 5 +VCC',
    formula: 'V_out ≈ 0.85V to V_supply · Sine RC LPF: 1 kΩ pull-up (OUT2→Pin 5) + 100 nF cap (OUT2→GND)',
    notes:
      'On the ULN2003 Stepper Driver PCB, onboard LEDs A–D are pre-wired to +VCC via 1 kΩ resistors. Adding a 1 kΩ pull-up between JST Pin 5 (+VCC) and OUT1/OUT2 lifts the amplified swing cleanly to full V_supply without the ~1.8V LED drop. Select Stepper mode to drive a 28BYJ-48 motor via the 5-pin JST-XH socket, or use a 5×/11× divider to inspect OUT1/OUT2 on CH2 (A1).',
  },
  {
    id: 'b3lr151-bt',
    title: 'B3LR151 Bluetooth v5.0 Module (3.3V USB 2.0 HCI)',
    pins: 'AMS1117 3.3V → B3LR151 VCC · USB D−/D+ → USB Host Shield / BLE Bridge · GND → GND',
    formula: '2402–2480 MHz BT v5.0 · FCC ID: 2AC23-B3L · Max < 300 mA',
    notes:
      'The B3LR151 uses a USB 2.0 HCI host interface at 3.3V (never feed 5V directly). Pair with a MAX3421E USB Host Shield on Nano SPI or a 3.3V USB-to-BLE GATT bridge (or HM-10 on D2/D3 for direct UART).',
  },
];
