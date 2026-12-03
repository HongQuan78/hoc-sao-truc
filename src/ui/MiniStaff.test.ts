import { describe, expect, it } from 'vitest';
import { staffPosition } from './MiniStaff';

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
  });
});
