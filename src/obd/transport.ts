/**
 * The boundary between the UI-facing OBD client and whatever talks to the car.
 *
 * A transport sends one OBD-II service request and returns the reassembled
 * response payload. Implementations are responsible for the link (Web Serial,
 * WebUSB, Web Bluetooth) and the adapter protocol (ELM327 AT commands, header
 * handling, multi-frame reassembly). The simulator implements this same
 * interface, so everything above it runs identically against real hardware.
 *
 * Payload normalization (what `query` must return):
 * - The positive-response service byte (request + 0x40) is stripped.
 * - Service 01/02/09: payload starts with the echoed PID, then data bytes.
 *   e.g. request 01 0C -> response 41 0C 1A F8 -> payload [0x0C, 0x1A, 0xF8]
 * - Service 03/07/0A: payload is the DTC byte pairs only. Transports must drop
 *   the CAN-style DTC count byte and pad pairs (00 00) themselves.
 * - Multi-frame responses (e.g. VIN) are reassembled into one payload.
 * - `null` means the vehicle answered NO DATA / the PID is unsupported.
 *
 * Only a single responding ECU is modeled for now.
 */
export interface ObdTransport {
  readonly name: string
  open(): Promise<void>
  close(): Promise<void>
  query(service: number, data?: readonly number[]): Promise<Uint8Array | null>
}

export class ObdTransportError extends Error {
  override name = 'ObdTransportError'
}
