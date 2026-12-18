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

export const DEVICE_SETTINGS_ID = 'device';

/**
 * Per-device settings (CAP-13, AD-8): one IndexedDB row in every data mode,
 * never sent to the server. Split out of `Settings` in IndexedDB version 3.
 */
export type DeviceSettings = {
  id: typeof DEVICE_SETTINGS_ID;
  /** Null until calibrated; then the default is outputLatency + baseLatency (AD-7). */
  micOffsetMs: number | null;
  tapOffsetMs: number;
  /** The Theo nhịp headphone hint has been shown on this device (story 10). */
  headphoneHintSeen: boolean;
  /** The "audio looks late, calibrate?" Results suggestion has been shown on this device (story 17). */
  latencyHintSeen: boolean;
  /** This device was last used signed in: starting offline enters the `unknown` data mode (AD-8). */
  lastSignedIn: boolean;
};

export const DEFAULT_DEVICE_SETTINGS: DeviceSettings = {
  id: DEVICE_SETTINGS_ID,
  micOffsetMs: null,
  tapOffsetMs: 0,
  headphoneHintSeen: false,
  latencyHintSeen: false,
  lastSignedIn: false,
};

export const validateDeviceSettings = validator<DeviceSettings>(
  'DeviceSettings',
  shape({
    id: oneOf(DEVICE_SETTINGS_ID),
    micOffsetMs: nullable(num),
    tapOffsetMs: num,
    headphoneHintSeen: bool,
    latencyHintSeen: bool,
    lastSignedIn: bool,
  }),
);

export const SETTINGS_ID = 'settings';

/**
 * Single record (CAP-13): the synced part of settings, sole owner of naming
 * options and the active profile (AD-4). Per-device values are `DeviceSettings`.
 */
export type Settings = {
  id: typeof SETTINGS_ID;
  activeProfileId: string | null;
  naming: NamingSettings;
  theme: ThemeSetting;
  language: Language;
  largeText: boolean;
  address: Address;
  noiseGateRms: number;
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
  }),
);
