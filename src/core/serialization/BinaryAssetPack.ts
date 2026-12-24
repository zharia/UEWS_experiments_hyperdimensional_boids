/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Compact binary asset/parameter pack format with IEEE-802.3 CRC32 verification
 * and FP32/FP16 numeric payloads. Pattern adapted from NeDO-Web-Sim's `.nedw`
 * binary loader for zero-dependency validation of baked simulation tables,
 * workspace envelopes, or field snapshots.
 *
 * Wire layout (little-endian):
 *   [0..3]   Magic bytes 'CAQP' (0x50514143)
 *   [4..5]   Format version (uint16, currently 1)
 *   [6]      Precision code (0 = float32, 1 = float16)
 *   [7]      Reserved (0)
 *   [8..11]  Metadata UTF-8 byte length (uint32)
 *   [12..15] Element count in numeric payload (uint32)
 *   [16..19] CRC32 over bytes [20..end] (uint32)
 *   [20..]   UTF-8 JSON metadata followed by contiguous float32/float16 payload
 */

export const BINARY_PACK_MAGIC = 0x50514143; // 'CAQP' little-endian
export const BINARY_PACK_VERSION = 1;
const HEADER_BYTES = 20;

export type BinaryPackPrecision = 'f32' | 'f16';

export interface DecodedBinaryAssetPack<TMeta = Record<string, unknown>> {
  readonly version: number;
  readonly precision: BinaryPackPrecision;
  readonly metadata: TMeta;
  readonly values: Float32Array;
  readonly crc32: number;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

/** Standard IEEE-802.3 CRC32 checksum. */
export function computeCrc32(bytes: Uint8Array, start = 0, end = bytes.length): number {
  let crc = 0xffffffff;
  for (let i = start; i < end; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const F32_SCRATCH = new Float32Array(1);
const U32_SCRATCH = new Uint32Array(F32_SCRATCH.buffer);

/** Convert IEEE-754 float32 -> float16 bit pattern (round-to-nearest-even). */
export function float32ToFloat16Bits(value: number): number {
  F32_SCRATCH[0] = value;
  const bits = U32_SCRATCH[0]!;
  const sign = (bits >>> 16) & 0x8000;
  const exp = (bits >>> 23) & 0xff;
  const mant = bits & 0x7fffff;

  if (exp === 0xff) {
    // Inf or NaN
    return sign | 0x7c00 | (mant !== 0 ? 0x0200 : 0);
  }
  const halfExp = exp - 127 + 15;
  if (halfExp >= 31) {
    return sign | 0x7c00; // overflow -> Inf
  }
  if (halfExp <= 0) {
    if (halfExp < -10) return sign; // underflow -> signed zero
    const shifted = (mant | 0x800000) >>> (1 - halfExp + 13);
    return sign | shifted;
  }
  const round = (mant & 0x1000) !== 0 ? 1 : 0;
  const halfMant = (mant >>> 13) + round;
  if (halfMant === 0x400) {
    if (halfExp + 1 >= 31) return sign | 0x7c00;
    return sign | ((halfExp + 1) << 10);
  }
  return sign | (halfExp << 10) | halfMant;
}

/** Convert IEEE-754 float16 bit pattern -> float32 number. */
export function float16BitsToFloat32(bits: number): number {
  const sign = (bits & 0x8000) !== 0 ? -1 : 1;
  const exp = (bits >>> 10) & 0x1f;
  const mant = bits & 0x3ff;
  if (exp === 0) {
    if (mant === 0) return sign * 0;
    return sign * Math.pow(2, -14) * (mant / 1024);
  }
  if (exp === 31) {
    return mant === 0 ? sign * Infinity : NaN;
  }
  return sign * Math.pow(2, exp - 15) * (1 + mant / 1024);
}

const UTF8_ENCODER = new TextEncoder();
const UTF8_DECODER = new TextDecoder();

export function encodeBinaryAssetPack(
  metadata: Record<string, unknown>,
  values: ArrayLike<number>,
  precision: BinaryPackPrecision = 'f32'
): Uint8Array {
  const metaBytes = UTF8_ENCODER.encode(JSON.stringify(metadata));
  const elementCount = values.length;
  const bytesPerElement = precision === 'f16' ? 2 : 4;
  const payloadBytes = elementCount * bytesPerElement;
  const totalBytes = HEADER_BYTES + metaBytes.length + payloadBytes;
  const buffer = new ArrayBuffer(totalBytes);
  const out = new Uint8Array(buffer);
  const view = new DataView(buffer);

  out.set(metaBytes, HEADER_BYTES);
  let cursor = HEADER_BYTES + metaBytes.length;
  if (precision === 'f16') {
    for (let i = 0; i < elementCount; i++) {
      view.setUint16(cursor, float32ToFloat16Bits(values[i]!), true);
      cursor += 2;
    }
  } else {
    for (let i = 0; i < elementCount; i++) {
      view.setFloat32(cursor, values[i]!, true);
      cursor += 4;
    }
  }

  const crc = computeCrc32(out, HEADER_BYTES, totalBytes);
  view.setUint32(0, BINARY_PACK_MAGIC, true);
  view.setUint16(4, BINARY_PACK_VERSION, true);
  view.setUint8(6, precision === 'f16' ? 1 : 0);
  view.setUint8(7, 0);
  view.setUint32(8, metaBytes.length, true);
  view.setUint32(12, elementCount, true);
  view.setUint32(16, crc, true);
  return out;
}

export function decodeBinaryAssetPack<TMeta = Record<string, unknown>>(
  bytes: Uint8Array
): DecodedBinaryAssetPack<TMeta> {
  if (bytes.byteLength < HEADER_BYTES) {
    throw new Error(`BinaryAssetPack truncated: expected >= ${HEADER_BYTES} bytes, got ${bytes.byteLength}`);
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = view.getUint32(0, true);
  if (magic !== BINARY_PACK_MAGIC) {
    throw new Error(`BinaryAssetPack invalid magic: 0x${magic.toString(16)}`);
  }
  const version = view.getUint16(4, true);
  if (version !== BINARY_PACK_VERSION) {
    throw new Error(`BinaryAssetPack unsupported version: ${version}`);
  }
  const precisionCode = view.getUint8(6);
  if (precisionCode !== 0 && precisionCode !== 1) {
    throw new Error(`BinaryAssetPack unknown precision code: ${precisionCode}`);
  }
  const precision: BinaryPackPrecision = precisionCode === 1 ? 'f16' : 'f32';
  const metaLen = view.getUint32(8, true);
  const elementCount = view.getUint32(12, true);
  const expectedCrc = view.getUint32(16, true);
  const bytesPerElement = precision === 'f16' ? 2 : 4;
  const expectedTotal = HEADER_BYTES + metaLen + elementCount * bytesPerElement;
  if (bytes.byteLength !== expectedTotal) {
    throw new Error(`BinaryAssetPack size mismatch: expected ${expectedTotal} bytes, got ${bytes.byteLength}`);
  }
  const actualCrc = computeCrc32(bytes, HEADER_BYTES, bytes.byteLength);
  if (actualCrc !== expectedCrc) {
    throw new Error(
      `BinaryAssetPack CRC32 mismatch: expected 0x${expectedCrc.toString(16)}, got 0x${actualCrc.toString(16)}`
    );
  }

  const metaJson = UTF8_DECODER.decode(bytes.subarray(HEADER_BYTES, HEADER_BYTES + metaLen));
  const metadata = JSON.parse(metaJson) as TMeta;
  const values = new Float32Array(elementCount);
  let cursor = HEADER_BYTES + metaLen;
  if (precision === 'f16') {
    for (let i = 0; i < elementCount; i++) {
      values[i] = float16BitsToFloat32(view.getUint16(cursor, true));
      cursor += 2;
    }
  } else {
    for (let i = 0; i < elementCount; i++) {
      values[i] = view.getFloat32(cursor, true);
      cursor += 4;
    }
  }

  return { version, precision, metadata, values, crc32: actualCrc };
}
