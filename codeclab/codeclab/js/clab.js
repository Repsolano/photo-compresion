// js/clab.js
// Magic: "CLAB" (4 bytes), Version: 2 (1 byte), Mode: 0=Gray, 1=YCbCr444 (1 byte)
// Width (uint32 LE), Height (uint32 LE), Quality (uint8), ChannelCount (uint8)
// Followed by: [lenY (uint32), lenCb (uint32), lenCr (uint32)] jika mode === 1
// Payload: bytesY + bytesCb + bytesCr

const MAGIC = [0x43, 0x4c, 0x41, 0x42];
const VERSION = 2;

export const MODE_GRAYSCALE = 0;
export const MODE_YCBCR_444 = 1;

export function packClab({ width, height, quality, mode, channels }) {
  // channels: array of Uint8Array (1 elemen untuk grayscale, 3 elemen [Y, Cb, Cr] untuk YCbCr)
  const channelCount = channels.length;
  const lengths = channels.map((c) => c.byteLength);
  const payloadSize = lengths.reduce((a, b) => a + b, 0);

  const headerBaseSize = 4 + 1 + 1 + 4 + 4 + 1 + 1; // 16 bytes
  const lengthTableSize = channelCount * 4;
  const totalSize = headerBaseSize + lengthTableSize + payloadSize;

  const buffer = new Uint8Array(totalSize);
  const view = new DataView(buffer.buffer);
  let offset = 0;

  for (let i = 0; i < 4; i++) buffer[offset++] = MAGIC[i];
  buffer[offset++] = VERSION;
  buffer[offset++] = mode;

  view.setUint32(offset, width, true);
  offset += 4;
  view.setUint32(offset, height, true);
  offset += 4;

  buffer[offset++] = quality;
  buffer[offset++] = channelCount;

  for (let i = 0; i < channelCount; i++) {
    view.setUint32(offset, lengths[i], true);
    offset += 4;
  }

  for (let i = 0; i < channelCount; i++) {
    buffer.set(channels[i], offset);
    offset += lengths[i];
  }

  return buffer;
}

export function unpackClab(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;

  if (
    bytes[0] !== MAGIC[0] ||
    bytes[1] !== MAGIC[1] ||
    bytes[2] !== MAGIC[2] ||
    bytes[3] !== MAGIC[3]
  ) {
    throw new Error("Format .clab tidak valid (magic mismatch).");
  }
  offset += 4;

  const version = bytes[offset++];
  const mode = bytes[offset++];
  const width = view.getUint32(offset, true);
  offset += 4;
  const height = view.getUint32(offset, true);
  offset += 4;

  const quality = bytes[offset++];
  const channelCount = bytes[offset++];

  const lengths = [];
  for (let i = 0; i < channelCount; i++) {
    lengths.push(view.getUint32(offset, true));
    offset += 4;
  }

  const channels = [];
  for (let i = 0; i < channelCount; i++) {
    const len = lengths[i];
    channels.push(bytes.slice(offset, offset + len));
    offset += len;
  }

  return { version, mode, width, height, quality, channels };
}
