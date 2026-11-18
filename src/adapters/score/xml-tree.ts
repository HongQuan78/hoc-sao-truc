/**
 * XML text → `XmlNode` via the browser's DOMParser, so `core/musicxml` never
 * sees the DOM (AD-1). DOMParser does not fetch external DTDs, so the
 * MusicXML DOCTYPE never causes a network request (AD-10).
 */
import { appError, type AppError } from '../../core/errors';
import type { XmlNode } from '../../core/musicxml';
import { err, ok, type Result } from '../../core/result';

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;
const CDATA_SECTION_NODE = 4;

function toNode(e: Element): XmlNode {
  const attrs: Record<string, string> = {};
  for (const a of Array.from(e.attributes)) attrs[a.name] = a.value;
  const children: XmlNode[] = [];
  let text = '';
  for (const c of Array.from(e.childNodes)) {
    if (c.nodeType === ELEMENT_NODE) children.push(toNode(c as Element));
    else if (c.nodeType === TEXT_NODE || c.nodeType === CDATA_SECTION_NODE) text += c.nodeValue ?? '';
  }
  return { name: e.localName, attrs, children, text: text.trim() };
}

/** Strips a leading byte-order mark. */
export const stripBom = (s: string): string => (s.charCodeAt(0) === 0xfeff ? s.slice(1) : s);

/** The TextDecoder label for XML bytes: BOM, then a BOM-less UTF-16 '<' pattern, then the declared encoding. */
function sniffEncoding(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return 'utf-16le';
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return 'utf-16be';
  if (bytes[0] === 0x3c && bytes[1] === 0x00) return 'utf-16le';
  if (bytes[0] === 0x00 && bytes[1] === 0x3c) return 'utf-16be';
  // The declaration itself is ASCII, so a byte-per-char decode of the head is enough to read it.
  const head = String.fromCharCode(...bytes.subarray(0, 200));
  const declared = /^\s*<\?xml[^>]*?encoding\s*=\s*["']([A-Za-z0-9._:-]+)["']/.exec(head)?.[1].toLowerCase();
  // A declared UTF-16 without a BOM or the 00 pattern is not really UTF-16.
  return declared && !declared.startsWith('utf-16') ? declared : 'utf-8';
}

/**
 * Decodes XML bytes with the sniffed encoding (an unknown label falls back to
 * UTF-8). Undecodable bytes are `import.badFile`. The result never carries a BOM.
 */
export function decodeXmlBytes(bytes: Uint8Array): Result<string, AppError> {
  let decoder: TextDecoder;
  try {
    decoder = new TextDecoder(sniffEncoding(bytes), { fatal: true });
  } catch {
    decoder = new TextDecoder('utf-8', { fatal: true });
  }
  try {
    return ok(stripBom(decoder.decode(bytes)));
  } catch (e) {
    return err(appError('import.badFile', `undecodable text: ${String(e)}`));
  }
}

/** Parses XML text into an XmlNode tree; malformed XML is `import.badFile`. */
export function parseXmlTree(text: string): Result<XmlNode, AppError> {
  try {
    const doc = new DOMParser().parseFromString(stripBom(text), 'application/xml');
    const root = doc.documentElement;
    if (!root || doc.getElementsByTagName('parsererror').length > 0 || root.localName === 'parsererror') {
      return err(appError('import.badFile', 'malformed XML'));
    }
    return ok(toNode(root));
  } catch (e) {
    return err(appError('import.badFile', `malformed XML: ${String(e)}`));
  }
}
