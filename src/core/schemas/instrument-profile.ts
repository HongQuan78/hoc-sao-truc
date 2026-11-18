import { nonEmptyStr, oneOf, positive, shape, validator } from './validate';

export type FluteType = 'sao-truc';
export type HoleCount = 6 | 10;

/** Sole owner of A4 (AD-4). Range is derived from the fingering chart, never stored. */
export type InstrumentProfile = {
  id: string;
  name: string;
  fluteType: FluteType;
  /** Flute key (tông), e.g. 'C', 'D', 'Bb'. */
  tong: string;
  holes: HoleCount;
  a4Hz: number;
};

export const validateInstrumentProfile = validator<InstrumentProfile>(
  'InstrumentProfile',
  shape({
    id: nonEmptyStr,
    name: nonEmptyStr,
    fluteType: oneOf('sao-truc'),
    tong: nonEmptyStr,
    holes: oneOf(6, 10),
    a4Hz: positive,
  }),
);
