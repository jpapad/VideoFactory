import { lookup as dnsLookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import type { Readable, Transform } from "node:stream";
import zlib from "node:zlib";
import { UserFacingError } from "../http";

/**
 * Κατέβασμα από δημόσιες διευθύνσεις του internet, με προστασία από SSRF.
 *
 * - Μόνο http/https, χωρίς όνομα χρήστη ή κωδικό μέσα στο URL.
 * - Απορρίπτονται localhost, loopback, ιδιωτικά, link-local, CGNAT, multicast και reserved
 *   δίκτυα, IPv4 και IPv6 (και τα IPv4-mapped IPv6).
 * - Ο έλεγχος της IP γίνεται μέσα στο DNS lookup της ίδιας της σύνδεσης, άρα η διεύθυνση που
 *   ελέγχεται είναι αυτή στην οποία συνδέεται ο server (χωρίς παράθυρο για DNS rebinding).
 * - Τα redirects ακολουθούνται χειροκίνητα και κάθε βήμα ελέγχεται από την αρχή· redirect σε
 *   άλλο πρωτόκολλο (file:, ftp:, data:…) απορρίπτεται.
 * - Συνολικό timeout και όριο μεγέθους μετά την αποσυμπίεση.
 */

export const PUBLIC_FETCH_TIMEOUT_MS = 8000;
export const MAX_REDIRECTS = 5;

/** Ένας συνηθισμένος browser: κάποια sites απορρίπτουν άγνωστους clients. */
export const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";

const BLOCKED_V4: [string, number][] = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];
const BLOCKED_V6: [string, number][] = [
  ["::", 128],
  ["::1", 128],
  ["::ffff:0:0", 96], // IPv4-mapped: ::ffff:127.0.0.1
  ["::", 96], // IPv4-compatible (παλιό)
  ["64:ff9b::", 96], // NAT64
  ["64:ff9b:1::", 48],
  ["100::", 64],
  ["2001::", 32], // Teredo
  ["2001:db8::", 32],
  ["2002::", 16], // 6to4: μπορεί να κρύβει ιδιωτική IPv4
  ["fc00::", 7], // unique local
  ["fe80::", 10], // link-local
  ["fec0::", 10],
  ["ff00::", 8], // multicast
];

// Δύο ξεχωριστές λίστες: το BlockList ελέγχει μια IPv4 και ως ::ffff:a.b.c.d, οπότε σε κοινή
// λίστα ο κανόνας ::ffff:0:0/96 θα έκοβε κάθε IPv4.
const blockedV4 = new BlockList();
for (const [network, prefix] of BLOCKED_V4) blockedV4.addSubnet(network, prefix, "ipv4");
const blockedV6 = new BlockList();
for (const [network, prefix] of BLOCKED_V6) blockedV6.addSubnet(network, prefix, "ipv6");

/** true για κάθε διεύθυνση που δεν είναι δημόσια (ή δεν είναι καν IP). */
export function isBlockedAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 0) return true;
  try {
    return family === 4
      ? blockedV4.check(address, "ipv4")
      : blockedV6.check(address, "ipv6");
  } catch {
    return true;
  }
}

export const BLOCKED_ADDRESS_MESSAGE =
  "Επιτρέπονται μόνο δημόσιες διευθύνσεις του internet, όχι τοπικές ή ιδιωτικές (localhost, 10.*, 192.168.* κ.λπ.).";

const blockedError = () => new UserFacingError(BLOCKED_ADDRESS_MESSAGE, 400);

class BlockedAddressError extends Error {
  constructor() {
    super(BLOCKED_ADDRESS_MESSAGE);
    this.name = "BlockedAddressError";
  }
}

const LOCAL_SUFFIXES = [".localhost", ".local", ".internal", ".home.arpa", ".lan"];

/**
 * Συντακτικός έλεγχος: http/https, χωρίς credentials, όχι localhost ή IP εκτός internet.
 * Τα ονόματα (π.χ. example.com) ελέγχονται ξανά στη σύνδεση, με την IP που επιλύονται.
 */
export function parsePublicHttpUrl(
  raw: string,
  isBlocked: (address: string) => boolean = isBlockedAddress,
): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new UserFacingError("Το URL δεν είναι έγκυρο.", 400);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new UserFacingError(
      "Επιτρέπονται μόνο διευθύνσεις που ξεκινούν με http:// ή https://.",
      400,
    );
  }
  if (url.username || url.password) {
    throw new UserFacingError(
      "Το URL δεν πρέπει να περιέχει όνομα χρήστη ή κωδικό.",
      400,
    );
  }
  // Ο URL parser έχει ήδη κανονικοποιήσει 2130706433, 0x7f.1 κ.λπ. σε 127.0.0.1.
  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
  if (isIP(host)) {
    if (isBlocked(host)) throw blockedError();
    return url;
  }
  if (
    host === "" ||
    host === "localhost" ||
    !host.includes(".") ||
    LOCAL_SUFFIXES.some((suffix) => host.endsWith(suffix))
  ) {
    throw blockedError();
  }
  return url;
}

export interface ResolvedAddress {
  address: string;
  family: number;
}

export interface PublicFetchOptions {
  /** Μέγιστο μέγεθος μετά την αποσυμπίεση. */
  maxBytes: number;
  tooLargeMessage: string;
  accept: string;
  /** Ο τύπος περιεχομένου (Content-Type) που δεχόμαστε, πριν κατέβει το σώμα. */
  isAcceptedType: (contentType: string) => boolean;
  wrongTypeMessage: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  /** Για τα tests: ποιες IP απορρίπτονται και πώς επιλύονται τα ονόματα. */
  isBlockedAddress?: (address: string) => boolean;
  resolve?: (hostname: string) => Promise<ResolvedAddress[]>;
}

export interface PublicFetchResult {
  /** Η τελική διεύθυνση, μετά από redirects. */
  url: string;
  contentType: string;
  body: Buffer;
}

const defaultResolve = (hostname: string) =>
  dnsLookup(hostname, { all: true, verbatim: true });

/** DNS lookup για το http.request: αν έστω και μία IP του ονόματος δεν είναι δημόσια, δεν συνδέεται. */
function guardedLookup(
  resolve: (hostname: string) => Promise<ResolvedAddress[]>,
  isBlocked: (address: string) => boolean,
): LookupFunction {
  return (hostname, options, callback) => {
    resolve(hostname).then(
      (addresses) => {
        if (addresses.length === 0) {
          const error: NodeJS.ErrnoException = new Error(`ENOTFOUND ${hostname}`);
          error.code = "ENOTFOUND";
          callback(error, "", 0);
          return;
        }
        if (addresses.some((item) => isBlocked(item.address))) {
          callback(new BlockedAddressError(), "", 0);
          return;
        }
        const usable =
          options.family === 4 || options.family === 6
            ? addresses.filter((item) => item.family === options.family)
            : addresses;
        const list = usable.length > 0 ? usable : addresses;
        if (options.all) callback(null, list);
        else callback(null, list[0].address, list[0].family);
      },
      (error: NodeJS.ErrnoException) => callback(error, "", 0),
    );
  };
}

function requestOnce(
  url: URL,
  options: PublicFetchOptions,
  signal: AbortSignal,
): Promise<http.IncomingMessage> {
  const client = url.protocol === "https:" ? https : http;
  return new Promise((resolve, reject) => {
    const request = client.request(
      url,
      {
        method: "GET",
        agent: false,
        signal,
        lookup: guardedLookup(
          options.resolve ?? defaultResolve,
          options.isBlockedAddress ?? isBlockedAddress,
        ),
        headers: {
          "user-agent": BROWSER_USER_AGENT,
          accept: options.accept,
          "accept-language": "el-GR,el;q=0.9,en;q=0.7",
          "accept-encoding": "gzip, deflate, br",
        },
      },
      resolve,
    );
    request.on("error", reject);
    request.end();
  });
}

async function readLimited(
  response: http.IncomingMessage,
  options: PublicFetchOptions,
): Promise<Buffer> {
  const tooLarge = () => new UserFacingError(options.tooLargeMessage, 413);
  const encoding = String(response.headers["content-encoding"] ?? "identity")
    .trim()
    .toLowerCase();
  const declared = Number(response.headers["content-length"]);
  if (encoding === "identity" && declared > options.maxBytes) {
    response.destroy();
    throw tooLarge();
  }

  let decoder: Transform | null = null;
  if (encoding === "gzip" || encoding === "x-gzip") decoder = zlib.createGunzip();
  else if (encoding === "deflate") decoder = zlib.createInflate();
  else if (encoding === "br") decoder = zlib.createBrotliDecompress();
  else if (encoding !== "identity" && encoding !== "") {
    response.destroy();
    throw new UserFacingError(
      `Η σελίδα στάλθηκε με συμπίεση που δεν υποστηρίζεται (${encoding}).`,
      502,
    );
  }
  const stream: Readable = decoder ?? response;
  if (decoder) {
    response.on("error", (error) => decoder.destroy(error));
    response.pipe(decoder);
  }

  const chunks: Buffer[] = [];
  let total = 0;
  try {
    for await (const chunk of stream) {
      const buffer = chunk as Buffer;
      total += buffer.byteLength;
      if (total > options.maxBytes) throw tooLarge();
      chunks.push(buffer);
    }
  } finally {
    response.destroy();
    decoder?.destroy();
  }
  return Buffer.concat(chunks);
}

/** GET σε δημόσιο URL, με όλους τους ελέγχους SSRF, timeout και όριο μεγέθους. */
export async function fetchPublicUrl(
  raw: string,
  options: PublicFetchOptions,
): Promise<PublicFetchResult> {
  const isBlocked = options.isBlockedAddress ?? isBlockedAddress;
  const timeoutMs = options.timeoutMs ?? PUBLIC_FETCH_TIMEOUT_MS;
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  let url = parsePublicHttpUrl(raw, isBlocked);

  try {
    for (let redirects = 0; ; redirects += 1) {
      const response = await requestOnce(url, options, signal);
      const status = response.statusCode ?? 0;
      const location = response.headers.location;

      if (status >= 300 && status < 400 && location) {
        response.destroy();
        if (redirects >= MAX_REDIRECTS) {
          throw new UserFacingError("Η σελίδα κάνει πάρα πολλές ανακατευθύνσεις.", 502);
        }
        let next: URL;
        try {
          next = new URL(location, url);
        } catch {
          throw new UserFacingError(
            "Η σελίδα ανακατευθύνει σε μη έγκυρη διεύθυνση.",
            502,
          );
        }
        if (next.protocol !== "http:" && next.protocol !== "https:") {
          throw new UserFacingError(
            `Η σελίδα ανακατευθύνει σε διεύθυνση ${next.protocol} και η ανακατεύθυνση απορρίφθηκε.`,
            400,
          );
        }
        url = parsePublicHttpUrl(next.href, isBlocked);
        continue;
      }

      if (status < 200 || status >= 300) {
        response.destroy();
        throw new UserFacingError(
          status === 404
            ? "Η σελίδα δεν βρέθηκε (404)."
            : status === 401 || status === 403 || status === 429
              ? `Το site δεν επέτρεψε την αυτόματη ανάγνωση (${status}). Κάποια sites μπλοκάρουν τα εργαλεία· αντέγραψε τα υλικά και τα βήματα στην «Ιδέα».`
              : `Η σελίδα απάντησε με σφάλμα ${status}.`,
          502,
        );
      }

      const contentType = String(response.headers["content-type"] ?? "");
      if (!options.isAcceptedType(contentType)) {
        response.destroy();
        throw new UserFacingError(options.wrongTypeMessage, 415);
      }
      const body = await readLimited(response, options);
      return { url: url.href, contentType, body };
    }
  } catch (error) {
    if (error instanceof UserFacingError) throw error;
    if (options.signal?.aborted) throw error;
    if (timeout.aborted) {
      throw new UserFacingError(
        `Η σελίδα δεν απάντησε μέσα σε ${Math.round(timeoutMs / 1000)} δευτερόλεπτα.`,
        504,
      );
    }
    if (error instanceof BlockedAddressError) throw blockedError();
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOTFOUND" || code === "EAI_AGAIN" || code === "ENODATA") {
      throw new UserFacingError(
        "Δεν βρέθηκε αυτή η διεύθυνση. Έλεγξε το URL και τη σύνδεση στο internet.",
        502,
      );
    }
    throw new UserFacingError(
      `Η σελίδα δεν φορτώθηκε (${code ?? (error instanceof Error ? error.message : String(error))}).`,
      502,
      { cause: error },
    );
  }
}
