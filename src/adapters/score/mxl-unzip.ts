/**
 * `.mxl` (compressed MusicXML) → uncompressed XML text (AD-5). The root file
 * comes from `META-INF/container.xml`, else the first non-META `.xml`.
 * Decompressed output is capped: fflate allocates exactly the size declared
 * in the zip directory and never grows past it, so checking the declared
 * sizes before inflating bounds memory even for a lying archive.
 */
import { unzipSync, type UnzipFileInfo } from 'fflate';
import { appError, type AppError } from '../../core/errors';
import { descendants } from '../../core/musicxml';
import { err, ok, type Result } from '../../core/result';
import { decodeXmlBytes, parseXmlTree } from './xml-tree';

export const MAX_INFLATED_BYTES = 20 * 1024 * 1024;

const CONTAINER = 'META-INF/container.xml';

const bad = (detail: string) => err(appError('import.badFile', detail));

/** Lists the archive's entries without inflating anything. */
function entriesOf(bytes: Uint8Array): UnzipFileInfo[] {
  const infos: UnzipFileInfo[] = [];
  unzipSync(bytes, {
    filter: (info) => {
      infos.push(info);
      return false;
    },
  });
  return infos;
}

/** Inflates one entry, refusing when the declared size would pass the remaining budget. */
function inflateEntry(bytes: Uint8Array, info: UnzipFileInfo, budget: number): Result<Uint8Array, AppError> {
  if (info.originalSize > budget) return bad(`${info.name} inflates past ${MAX_INFLATED_BYTES} bytes`);
  const out = unzipSync(bytes, { filter: (f) => f.name === info.name })[info.name];
  return out ? ok(out) : bad(`${info.name} is missing`);
}

function rootPathFromContainer(xml: string): string | null {
  const tree = parseXmlTree(xml);
  if (!tree.ok) return null;
  const rootfiles = descendants(tree.value, 'rootfile');
  const music =
    rootfiles.find((r) => !r.attrs['media-type'] || r.attrs['media-type'].includes('musicxml')) ?? rootfiles[0];
  const path = music?.attrs['full-path'];
  return path === undefined ? null : normalisePath(path);
}

/** Container paths may be `./x.xml`, `/x.xml` or percent-encoded; zip entry names are not. */
function normalisePath(path: string): string {
  const bare = path.replace(/^(\.\/|\/)+/, '');
  try {
    return decodeURIComponent(bare);
  } catch {
    return bare;
  }
}

/** Unzips an `.mxl`; any broken archive or missing root is `import.badFile`. */
export function unzipMxl(bytes: Uint8Array): Result<string, AppError> {
  let entries: UnzipFileInfo[];
  try {
    entries = entriesOf(bytes);
  } catch (e) {
    return bad(`broken zip: ${String(e)}`);
  }
  try {
    let budget = MAX_INFLATED_BYTES;
    let rootPath: string | null = null;
    const container = entries.find((e) => e.name === CONTAINER);
    if (container) {
      const raw = inflateEntry(bytes, container, budget);
      if (!raw.ok) return raw;
      budget -= raw.value.length;
      const text = decodeXmlBytes(raw.value);
      if (text.ok) rootPath = rootPathFromContainer(text.value);
    }
    const root =
      (rootPath !== null ? entries.find((e) => e.name === rootPath) : undefined) ??
      entries.find((e) => !e.name.startsWith('META-INF/') && /\.(xml|musicxml)$/i.test(e.name));
    if (!root) return bad('no MusicXML file in the archive');
    const raw = inflateEntry(bytes, root, budget);
    if (!raw.ok) return raw;
    return decodeXmlBytes(raw.value);
  } catch (e) {
    return bad(`broken zip: ${String(e)}`);
  }
}
