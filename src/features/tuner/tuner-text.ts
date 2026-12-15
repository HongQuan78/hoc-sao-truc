import { renderToken, type TFunction } from '../../app/i18n';
import { naming } from '../../core/music';
import { notePartsOf } from '../../core/pitch';
import type { NamingSettings } from '../../core/schemas';

export const octaveOf = (note: number) => notePartsOf(note).octave;

/** The note name without its octave (the octave is shown on its own). */
export const noteNameOf = (t: TFunction, note: number, settings: NamingSettings) =>
  renderToken(t, naming(note, { ...settings, octaveNumbers: false }, null));
