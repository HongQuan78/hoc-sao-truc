import { bool, nonEmptyStr, nullable, num, oneOf, shape, validator } from './validate';

/** Every theme choice (Settings.theme); the paint hint validates against it too. */
export const THEME_SETTINGS = ['system', 'light', 'dark'] as const;
export type ThemeSetting = (typeof THEME_SETTINGS)[number];
export type Language = 'vi' | 'en';
/** Form of address (xưng hô). Stored as a token; rendered via `t('address.<value>')`. */
export type Address = 'ban' | 'anh' | 'chi' | 'bac' | 'em';

export type NamingSettings = {
  /** 'off' hides names on the sheet; everywhere else it reads as 'solfege'. */
  style: 'solfege' | 'letter' | 'off';
  octaveNumbers: boolean;
  accidentals: 'sharp' | 'flat';
  fingeringNames: boolean;
  holeDiagram: boolean;
};

export type DeviceSettings = {
  /** Null until calibrated; then the default is outputLatency + baseLatency (AD-7). */
  micOffsetMs: number | null;
  tapOffsetMs: number;
  /** The Theo nhịp headphone hint has been shown on this device (story 10). */
  headphoneHintSeen: boolean;
  /** The "audio looks late, calibrate?" Results suggestion has been shown on this device (story 17). */
  latencyHintSeen: boolean;
};

export const SETTINGS_ID = 'settings';

/** Single record (CAP-13). Sole owner of naming options and the active profile (AD-4). */
export type Settings = {
  id: typeof SETTINGS_ID;
  activeProfileId: string | null;
  naming: NamingSettings;
  theme: ThemeSetting;
  language: Language;
  largeText: boolean;
  address: Address;
  noiseGateRms: number;
  /** Per-device; excluded from future sync (AD-8). */
  device: DeviceSettings;
};

export const DEFAULT_SETTINGS: Settings = {
  id: SETTINGS_ID,
  activeProfileId: null,
  naming: {
    style: 'solfege',
    octaveNumbers: false,
    accidentals: 'sharp',
    fingeringNames: false,
    holeDiagram: true,
  },
  theme: 'system',
  language: 'vi',
  largeText: false,
  address: 'ban',
  noiseGateRms: 0.01,
  device: { micOffsetMs: null, tapOffsetMs: 0, headphoneHintSeen: false, latencyHintSeen: false },
};

export const validateSettings = validator<Settings>(
  'Settings',
  shape({
    id: oneOf(SETTINGS_ID),
    activeProfileId: nullable(nonEmptyStr),
    naming: shape({
      style: oneOf('solfege', 'letter', 'off'),
      octaveNumbers: bool,
      accidentals: oneOf('sharp', 'flat'),
      fingeringNames: bool,
      holeDiagram: bool,
    }),
    theme: oneOf(...THEME_SETTINGS),
    language: oneOf('vi', 'en'),
    largeText: bool,
    address: oneOf('ban', 'anh', 'chi', 'bac', 'em'),
    noiseGateRms: num,
    device: shape({ micOffsetMs: nullable(num), tapOffsetMs: num, headphoneHintSeen: bool, latencyHintSeen: bool }),
  }),
);
