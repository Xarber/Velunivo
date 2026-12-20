# Xiaomi Pro 2 (M365 Protocol / SHFW) BLE Telemetry & Control Spec

## 1. BLE Transport Layer (Nordic UART Service - NUS)
- **Service UUID:** `6e400001-b5a3-f393-e0a9-e50e24dcca9e`
- **TX Characteristic (Write to Scooter):** `6e400002-b5a3-f393-e0a9-e50e24dcca9e` (Write / Write Without Response)
- **RX Characteristic (Notify from Scooter):** `6e400003-b5a3-f393-e0a9-e50e24dcca9e` (Enable CCCD notifications)
- **MTU / Chunking:** Packets over 20 bytes split across multiple BLE notifications; buffer incoming bytes on RX and parse using `0x55 0xAA` framing.
- **Note on Xiaomi BLE Auth:** Stock BLE firmware >= 1.3.6 requires Mi Cloud / Mi Home token handshake unless downgraded (e.g., BLE 1.3.4 / 1.3.6 patched) or patched via ScooterHacking Utility (SHU). Assume unencrypted standard UART-over-BLE framing.

## 2. UART-over-BLE Packet Framing
Every frame follows this byte structure:
`[0x55, 0xAA, LEN, DEST, CMD, ARG, PAYLOAD..., CHK_LO, CHK_HI]`

- **Header:** `0x55 0xAA` (2 bytes)
- **LEN:** `len(PAYLOAD) + 2` (covers `DEST` + `CMD` + `ARG` + `PAYLOAD`, or in classic M365 framing: `LEN` = number of bytes after `LEN` up to `CHK_LO` minus 1 — specifically `LEN = len(PAYLOAD) + 2` where `DEST` and `CMD` are counted, and `ARG` is the first byte of payload/register).
  *Exact byte layout:*
  - Byte 0: `0x55`
  - Byte 1: `0xAA`
  - Byte 2: `LEN` = `2 + len(DATA)` (where `DATA` starts at `ARG`)
  - Byte 3: `DEST` (Target device ID)
  - Byte 4: `CMD` (Command type)
  - Byte 5: `ARG` (Register address)
  - Byte 6..N: `DATA` (Read length byte for `0x01` reads, or value bytes for `0x03` writes / responses)
  - Last 2 bytes: `CHECKSUM` (16-bit little-endian)
- **Checksum Calculation:**
  `checksum = (sum(bytes[2 : len-2]) ^ 0xFFFF) & 0xFFFF`
  `CHK_LO = checksum & 0xFF`
  `CHK_HI = (checksum >> 8) & 0xFF`

## 3. Device IDs (`DEST`) & Commands (`CMD`)
- **Device IDs:**
  - `0x20`: ESC / Motor Controller (DRV running SHFW)
  - `0x21`: BLE Dashboard
  - `0x22`: BMS (Battery Management System)
  - `0x3E` / `0x3F`: App / External Host (used as source/reply target in some frames)
- **Commands:**
  - `0x01`: Read register (`DATA[0]` = number of bytes to read; must be even, e.g., `0x02`, `0x04`)
  - `0x03`: Write register (`DATA` = raw bytes to write)
  - `0x04` / `0x05`: Response frames from target device

## 4. Key Telemetry & Control Registers

### A. ESC / Motor Controller (`DEST = 0x20`)

| Register (`ARG`) | Read Len | R/W | Data Type & Scaling | Description |
|---|---|---|---|---|
| `0x10` | `0x10` (16B) | R | `char[14]` + `uint16` | Serial number & firmware version |
| `0x75` | `0x02` | R/W | `uint16` (`0`=Eco, `1`=D, `2`=S) | Riding mode / SHFW active profile |
| `0x7B` | `0x02` | R/W | `uint16` (`0`=Weak, `1`=Med, `2`=Strong) | KERS / Energy recovery level |
| `0x7C` | `0x02` | R/W | `uint16` (`0`=Off, `1`=On) | Cruise control toggle |
| `0x7D` | `0x02` | R/W | `uint16` (`0`=Off, `2`=On) | **Light / Taillight state** (toggles light mode) |
| `0xB0` | `0x20` (32B) | R | Bulk struct (see below) | **Main ESC Live Telemetry Block** |
| `0xBA` | `0x02` | R | `int16` / 100.0 | Real-time battery current (Amps) |
| `0xBB` | `0x02` | R | `uint16` / 10.0 | Real-time speed (km/h) |
| `0xBC` | `0x02` | R | `uint16` / 10.0 | Average speed (km/h) |
| `0xBD` | `0x04` | R | `uint32` (meters) | Total odometer (m) |
| `0xBF` | `0x02` | R | `uint16` (seconds) | Power-on / uptime duration (s) |
| `0xC0` | `0x02` | R | `int16` / 10.0 | ESC / Controller temperature (°C) |

#### Bulk ESC Block (`DEST = 0x20, CMD = 0x01, ARG = 0xB0, LEN_TO_READ = 0x20`)
Offsets inside the 32-byte response payload:
- `0..1` (`uint16`): Error code (`0` = OK)
- `2..3` (`uint16`): Warning code
- `4..5` (`uint16`): Status flags (bitfield: locked, cruise, etc.)
- `6..7` (`uint16`): Remaining battery % (`0..100`)
- `8..9` (`int16`): Current speed (`value / 1000.0` km/h or `value / 10.0` depending on DRV/SHFW revision — verify against `0xBB`)
- `10..11` (`uint16`): Average speed (`value / 1000.0` km/h)
- `12..15` (`uint32`): Total odometer (meters)
- `16..17` (`uint16`): Trip distance (`value * 10` meters)
- `18..19` (`uint16`): Uptime (seconds)
- `20..21` (`int16`): Frame / ESC temperature (`value / 10.0` °C)

#### Controls & Raw Hall Inputs (`DEST = 0x20` or sniffed from `0x21 -> 0x20` `CMD = 0x64` / `0x65`)
- Dashboard sends periodic frames to ESC (`CMD = 0x65` or `0x64`):
  - `DATA[1]`: Throttle raw Hall ADC (`0x26` idle -> `0xD2` full)
  - `DATA[2]`: Brake raw Hall ADC (`0x26` idle -> `0xD2` full)
  - `DATA[4]`: Beep flag (`0x01` triggers buzzer)

### B. BMS / Battery (`DEST = 0x22`)

| Register (`ARG`) | Read Len | R/W | Data Type & Scaling | Description |
|---|---|---|---|---|
| `0x10` | `0x10` (16B) | R | `char[14]` + `uint16` | BMS Serial & FW version |
| `0x18` | `0x02` | R | `uint16` (mAh) | Design capacity |
| `0x19` | `0x02` | R | `uint16` (mAh) | Actual full charge capacity |
| `0x1B` | `0x02` | R | `uint16` | Charge cycle count |
| `0x1C` | `0x02` | R | `uint16` | Full charge count |
| `0x30` | `0x02` | R | `uint16` (bitfield) | BMS status / fault flags |
| `0x31` | `0x02` | R | `uint16` (mAh) | Remaining capacity |
| `0x32` | `0x02` | R | `uint16` (%) | Remaining battery percentage |
| `0x33` | `0x02` | R | `int16` / 100.0 (A) | Pack current (`+` = discharge, `-` = charge) |
| `0x34` | `0x02` | R | `uint16` / 100.0 (V) | Pack voltage |
| `0x35` | `0x02` | R | `int8[2]` (value - 20 °C) | Battery Temp Sensor 1 & Sensor 2 |
| `0x40` | `0x14` (20B) | R | `uint16[10]` (mV) | **Cell Group 1..10 voltages in millivolts** |

## 5. Pre-built Control Frames (Ready to Transmit)
- **Lights ON (`0x7D = 0x02`):** `55 AA 04 20 03 7D 02 00 59 FF`
- **Lights OFF (`0x7D = 0x00`):** `55 AA 04 20 03 7D 00 00 5B FF`
- **Read Light State (`0x7D`):** `55 AA 03 20 01 7D 02 5B FF`
- **Lock Scooter (`0x70 = 0x01`):** `55 AA 04 20 03 70 01 00 67 FF`
- **Unlock Scooter (`0x71 = 0x01`):** `55 AA 04 20 03 71 01 00 66 FF`
- **Poll ESC Main Block (`0xB0`, 32B):** `55 AA 03 20 01 B0 20 0A FF`
- **Poll BMS Cell Voltages (`0x40`, 20B):** `55 AA 03 22 01 40 20 78 FF` (note: `0x20` = 32B covers cells 1–16; use `0x14` for 10S Pro 2 pack: `55 AA 03 22 01 40 14 84 FF`)

## 6. Polling & Architecture Best Practices for App Implementation
1. **Sequential Request Queue:** Half-duplex UART bus cannot handle concurrent overlapping reads. Send one `0x01` read frame, await matching response (or 150ms timeout), then send next.
2. **Tiered Polling Cadence:**
   - **Fast loop (150–250ms):** Speed (`0xBB`), Battery Current (`0xBA`), ESC Block (`0xB0`), Light state (`0x7D`).
   - **Medium loop (1–2s):** BMS Pack Voltage/Current (`0x33..0x35`), ESC Temp (`0xC0`).
   - **Slow loop (5–10s):** BMS Cell Voltages (`0x40`), Odometer (`0xBD`), Cycle counts (`0x1B`).
3. **SHFW Compatibility Note:** SHFW emulates stock register reads cleanly, though some SHFW versions override throttle/brake curves internally—reading `0xBA` (battery current) gives true power draw (`W = V_pack * I_batt`).
