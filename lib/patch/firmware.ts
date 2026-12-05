// The NML-3DLS firmware image: a 0x200-byte header, the code (Thumb, linked at address 0), then the
// resources (pictures and other files). The header holds the sizes and offsets of both sections
// and a CRC-32/MPEG-2 of each.

export const MAGIC = "NUXNML-3DLSFirmware";
export const HEADER_SIZE = 0x200;
export const CODE_OFFSET = 0x24;
export const CODE_LENGTH = 0x28;
export const RES_OFFSET = 0x34;
export const RES_LENGTH = 0x38;
export const CODE_CRC = 0x44;
export const RES_CRC = 0x54;

// The bootloader wants the resources at a multiple of 0x400, and it drops a trailing part of less
// than 0x200 bytes. So the image is padded to a multiple of 0x4000, as NUX's is.
export const RES_ALIGN = 0x400;
export const FILE_ALIGN = 0x4000;

const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
export const u32 = (bytes: Uint8Array, at: number) => view(bytes).getUint32(at, true);
export const setU32 = (bytes: Uint8Array, at: number, value: number) => view(bytes).setUint32(at, value >>> 0, true);
const u16 = (bytes: Uint8Array, at: number) => view(bytes).getUint16(at, true);
const alignUp = (n: number, align: number) => Math.ceil(n / align) * align;

// CRC-32/MPEG-2: polynomial 0x04C11DB7, initial value 0xFFFFFFFF, not reflected, no final XOR.
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n << 24;
  for (let k = 0; k < 8; k++) c = c & 0x80000000 ? (c << 1) ^ 0x04c11db7 : c << 1;
  return c >>> 0;
});

export function crc32mpeg2(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = (c << 8) ^ CRC_TABLE[((c >>> 24) ^ b) & 0xff];
  return c >>> 0;
}

export type Image = {
  header: Uint8Array;
  code: Uint8Array;
  padding: Uint8Array;
  resources: Uint8Array;
  codeCrc: number;
  resCrc: number;
};

const hex = (n: number) => `0x${n.toString(16)}`;

// The image's sections, checked against the header.
export function parse(image: Uint8Array): Image {
  if (image.length < HEADER_SIZE || String.fromCharCode(...image.subarray(0, MAGIC.length)) !== MAGIC) {
    throw new Error("not an NML-3DLS firmware image (no magic)");
  }
  const [codeOffset, codeLength] = [u32(image, CODE_OFFSET), u32(image, CODE_LENGTH)];
  const [resOffset, resLength] = [u32(image, RES_OFFSET), u32(image, RES_LENGTH)];
  if (codeOffset !== HEADER_SIZE || codeOffset + codeLength > resOffset) {
    throw new Error(`unexpected code layout: offset ${hex(codeOffset)}, length ${hex(codeLength)}`);
  }
  if (resOffset + resLength !== image.length) {
    throw new Error(`the resources end at ${hex(resOffset + resLength)}, the file at ${hex(image.length)}`);
  }
  return {
    header: image.subarray(0, HEADER_SIZE),
    code: image.subarray(HEADER_SIZE, HEADER_SIZE + codeLength),
    padding: image.subarray(HEADER_SIZE + codeLength, resOffset),
    resources: image.subarray(resOffset),
    codeCrc: u32(image, CODE_CRC),
    resCrc: u32(image, RES_CRC),
  };
}

// The resources begin with a table of the files they hold: a count at 0x20, then 16-byte entries
// {offset, size, ...} from 0x24. A custom boot GIF is stored right after the file that ends last,
// so that file is extended to the end of the resources, over anything appended to them.
function coverAppendedData(res: Uint8Array) {
  const entries = Array.from({ length: u16(res, 0x20) }, (_, i) => 0x24 + 16 * i);
  const last = entries.reduce((a, b) => (u32(res, b) > u32(res, a) ? b : a));
  setU32(res, last + 4, res.length - u32(res, last));
}

// An image from the official header and new sections: the code zero-padded up to the resources,
// the resources up to a whole number of blocks, and the header updated.
export function build(header: Uint8Array, code: Uint8Array, resources: Uint8Array): Uint8Array<ArrayBuffer> {
  const resOffset = alignUp(HEADER_SIZE + code.length, RES_ALIGN);
  const image = new Uint8Array(alignUp(resOffset + resources.length, FILE_ALIGN));
  image.set(header);
  image.set(code, HEADER_SIZE);
  image.set(resources, resOffset);
  const res = image.subarray(resOffset);
  coverAppendedData(res);
  setU32(image, CODE_LENGTH, resOffset - HEADER_SIZE);
  setU32(image, RES_OFFSET, resOffset);
  setU32(image, RES_LENGTH, res.length);
  setU32(image, CODE_CRC, crc32mpeg2(image.subarray(HEADER_SIZE, resOffset)));
  setU32(image, RES_CRC, crc32mpeg2(res));
  return image;
}
