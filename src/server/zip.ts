// Ελάχιστο ZIP για τον Φάκελο Έργου, χωρίς εξαρτήσεις.
// - Γράφει χωρίς συμπίεση (store): εικόνες, ήχος και MP4 είναι ήδη συμπιεσμένα.
// - Διαβάζει store και deflate, ώστε να ανοίγει και ένα zip που ξαναφτιάχτηκε με το Finder ή
//   τα Windows. Τα ονόματα είναι UTF-8 (ελληνικοί τίτλοι).
import { inflateRawSync } from "node:zlib";
import { UserFacingError } from "./http";

export interface ZipEntry {
  /** Διαδρομή μέσα στο zip, με «/», π.χ. "my-episode/assets/images/scene-01.png". */
  name: string;
  data: Uint8Array;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) {
    crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Ημερομηνία/ώρα σε μορφή MS-DOS, όπως τη θέλει το ZIP. */
function dosDateTime(date: Date): { time: number; date: number } {
  const year = Math.max(1980, date.getFullYear());
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

const UTF8_FLAG = 0x0800;
const MAX_ZIP32 = 0xffffffff;

/** Ένα .zip (store) με τα αρχεία με τη σειρά που δόθηκαν. */
export function createZip(entries: readonly ZipEntry[], modified = new Date()): Uint8Array {
  const encoder = new TextEncoder();
  const stamp = dosDateTime(modified);
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const size = entry.data.length;
    if (size >= MAX_ZIP32 || offset >= MAX_ZIP32) {
      throw new UserFacingError(
        "Ο φάκελος έργου είναι πολύ μεγάλος για .zip (άνω των 4 GB). Χρησιμοποίησε την αποθήκευση φακέλου στον δίσκο.",
        413,
      );
    }
    const crc = crc32(entry.data);

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, UTF8_FLAG, true);
    local.setUint16(8, 0, true); // store
    local.setUint16(10, stamp.time, true);
    local.setUint16(12, stamp.date, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, size, true);
    local.setUint32(22, size, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, 0, true);
    locals.push(new Uint8Array(local.buffer), name, entry.data);

    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    central.setUint16(6, 20, true);
    central.setUint16(8, UTF8_FLAG, true);
    central.setUint16(10, 0, true);
    central.setUint16(12, stamp.time, true);
    central.setUint16(14, stamp.date, true);
    central.setUint32(16, crc, true);
    central.setUint32(20, size, true);
    central.setUint32(24, size, true);
    central.setUint16(28, name.length, true);
    central.setUint32(42, offset, true);
    centrals.push(new Uint8Array(central.buffer), name);

    offset += 30 + name.length + size;
  }

  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);

  const parts = [...locals, ...centrals, new Uint8Array(end.buffer)];
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let position = 0;
  for (const part of parts) {
    out.set(part, position);
    position += part.length;
  }
  return out;
}

const invalidZip = () =>
  new UserFacingError("Το αρχείο δεν είναι έγκυρο .zip φακέλου έργου.", 415);

/**
 * Διαβάζει ένα .zip: όνομα -> περιεχόμενο. Αγνοεί φακέλους και τα αρχεία του macOS (__MACOSX).
 * Όρια: πλήθος αρχείων και συνολικό μέγεθος μετά την αποσυμπίεση.
 */
export function readZip(
  zip: Uint8Array,
  { maxEntries = 2000, maxTotalBytes = 4 * 1024 ** 3 } = {},
): Map<string, Uint8Array> {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  // Το End of Central Directory είναι στα τελευταία 22 + έως 65535 bytes (σχόλιο).
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 22 - 0xffff); i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw invalidZip();
  const count = view.getUint16(eocd + 10, true);
  let pointer = view.getUint32(eocd + 16, true);
  if (count > maxEntries) {
    throw new UserFacingError(`Το .zip έχει πάνω από ${maxEntries} αρχεία.`, 413);
  }

  const decoder = new TextDecoder("utf-8");
  const files = new Map<string, Uint8Array>();
  let total = 0;
  for (let index = 0; index < count; index += 1) {
    if (pointer + 46 > zip.length || view.getUint32(pointer, true) !== 0x02014b50) {
      throw invalidZip();
    }
    const flags = view.getUint16(pointer + 8, true);
    const method = view.getUint16(pointer + 10, true);
    const expectedCrc = view.getUint32(pointer + 16, true);
    const compressedSize = view.getUint32(pointer + 20, true);
    const size = view.getUint32(pointer + 24, true);
    const nameLength = view.getUint16(pointer + 28, true);
    const extraLength = view.getUint16(pointer + 30, true);
    const commentLength = view.getUint16(pointer + 32, true);
    const localOffset = view.getUint32(pointer + 42, true);
    const name = decoder.decode(zip.subarray(pointer + 46, pointer + 46 + nameLength));
    pointer += 46 + nameLength + extraLength + commentLength;

    if (name.endsWith("/") || name.startsWith("__MACOSX/") || name.includes("/__MACOSX/")) {
      continue;
    }
    if (flags & 0x1) {
      throw new UserFacingError("Το .zip έχει κωδικό· αποσυμπίεσέ το και άνοιξε τον φάκελο.", 415);
    }
    if (localOffset + 30 > zip.length || view.getUint32(localOffset, true) !== 0x04034b50) {
      throw invalidZip();
    }
    const dataStart =
      localOffset +
      30 +
      view.getUint16(localOffset + 26, true) +
      view.getUint16(localOffset + 28, true);
    if (dataStart + compressedSize > zip.length) throw invalidZip();
    total += size;
    if (total > maxTotalBytes) {
      throw new UserFacingError("Το .zip είναι πολύ μεγάλο για εισαγωγή.", 413);
    }
    const raw = zip.subarray(dataStart, dataStart + compressedSize);
    let data: Uint8Array;
    if (method === 0) data = raw;
    else if (method === 8) {
      try {
        data = inflateRawSync(raw, { maxOutputLength: Math.max(1, size) });
      } catch {
        throw invalidZip();
      }
    } else {
      throw new UserFacingError(
        "Το .zip χρησιμοποιεί συμπίεση που δεν υποστηρίζεται· αποσυμπίεσέ το και άνοιξε τον φάκελο.",
        415,
      );
    }
    if (data.length !== size || crc32(data) !== expectedCrc) {
      throw invalidZip();
    }
    files.set(name, data);
  }
  return files;
}
