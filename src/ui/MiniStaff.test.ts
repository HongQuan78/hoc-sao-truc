import { describe, expect, it } from 'vitest';
import { accidentalOf, staffPosition } from './MiniStaff';

describe('MiniStaff staffPosition (treble staff)', () => {
  it('puts E4 on the bottom line and counts lines and spaces upward', () => {
    expect(staffPosition(64)).toBe(0); // E4: bottom line
    expect(staffPosition(65)).toBe(1); // F4: first space
    expect(staffPosition(67)).toBe(2); // G4: second line
    expect(staffPosition(60)).toBe(-2); // C4: first ledger line below
    expect(staffPosition(77)).toBe(8); // F5: top line
  });

  it('spells sharps on the lower letter', () => {
    expect(staffPosition(66)).toBe(1); // F♯4 sits on F's space
    expect(accidentalOf(66)).toBe('♯');
    expect(accidentalOf(64)).toBeNull();
  });

  it('spells flats on the upper letter', () => {
    expect(staffPosition(70, 'flat')).toBe(4); // B♭4 sits on B's middle line
    expect(staffPosition(70, 'sharp')).toBe(3); // A♯4 on A's space
    expect(accidentalOf(70, 'flat')).toBe('♭');
    expect(staffPosition(63, 'flat')).toBe(0); // E♭4 on the bottom line
    expect(staffPosition(64, 'flat')).toBe(0); // a white key is not moved
    expect(accidentalOf(64, 'flat')).toBeNull();
  });
});
