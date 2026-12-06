# underdash

Install-less, web-based OBD-II reader for automobiles via WebUSB, Web Bluetooth, and Web Serial APIs.

Status: the UI runs against a built-in simulated vehicle. Real adapter transports are not implemented yet.

## Features

- **Scanner**: check engine light status; stored, pending, and permanent trouble codes with descriptions; clear codes.
- **Live data**: pick any supported sensor, live charts, record a session, export CSV (metric or imperial).
- **VIN decoder**: offline check digit validation, manufacturer, country, model year, plant, serial.
- **Simulator**: a virtual car with driving scenarios, adjustable request latency, and editable fault codes.

## Development

```sh
npm install
npm run dev        # dev server
npm test           # unit tests (vitest)
npm run typecheck
npm run build      # static build in dist/
```

Web Serial, WebUSB, and Web Bluetooth only work in Chromium-based browsers and only in a secure context (HTTPS or
localhost).

## Layout

```
src/obd/transport.ts   ObdTransport interface: the seam for real adapters
src/obd/client.ts      Vehicle operations (PIDs, DTCs, VIN) on top of any transport
src/obd/pids.ts        Service 01 PID formulas (decode + encode)
src/obd/dtc.ts         DTC byte codec and description table
src/obd/simulator.ts   SimulatedTransport: answers at the byte level
src/vin/               Offline VIN decoder and WMI table
src/stores/            Connection, logger, and persisted settings (plain Vue reactivity)
src/views/             Connect, Scanner, Live data, VIN
tests/                 Unit tests
```

The simulator implements the same `ObdTransport` interface a real ELM327 transport will, returning raw response bytes,
so the decode path is identical for simulated and real vehicles. See `src/obd/transport.ts` for the payload format a
transport must return.
