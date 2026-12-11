import { render } from '@testing-library/react';
import { useRef } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SheetRenderer } from '../../adapters/score/osmd-renderer';
import type { HoleState } from '../../core/schemas';
import type { SheetLabels } from './render-copy';
import { useSheetDiagrams, type SheetDiagrams } from './use-sheet-diagrams';

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

/** Two label lines per note "m:b": the name at y 100, the diagram slot (60 × 16) at y 120, centred on x = 100·m + 30·b. */
function fakeRenderer(space = 10): SheetRenderer {
  const slots = new Map<string, Element[]>();
  return {
    render: vi.fn(),
    setZoom: vi.fn(),
    measureAtPoint: vi.fn(() => null),
    keyAt: vi.fn(),
    drawnNotes: () => [],
    elementFor: () => null,
    headFor: () => null,
    measureElementFor: () => null,
    staffSpace: () => space,
    staffBandFor: () => null,
    labelsFor: (key) => {
      const [m, b] = key.split(':').map(Number);
      if (m > 3) return [];
      const k = `${m}:${b}`;
      if (!slots.has(k)) {
        const x = 100 * m + 30 * b;
        const name = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        name.getBoundingClientRect = () => rect(x - 8, 90, 16, 14);
        const slot = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        slot.getBoundingClientRect = () => rect(x - 30, 120, 60, 16);
        slots.set(k, [name, slot]);
      }
      return slots.get(k)!;
    },
    noteAtPoint: vi.fn(),
    dispose: vi.fn(),
  };
}

const HOLES: HoleState[] = ['closed', 'closed', 'half', 'open', 'open', 'open'];
const labels = (diagramLine: number | null): SheetLabels => ({
  nameLine: 0,
  diagramLine,
  diagrams: new Map([
    ['0:0', { holes: HOLES, label: 'Thế bấm: A' }],
    ['1:1', { holes: HOLES, label: 'Thế bấm: B' }],
    ['9:0', { holes: HOLES, label: 'not drawn' }],
  ]),
});

let out: SheetDiagrams | null = null;

function Harness({ renderer, sheet }: { renderer: SheetRenderer | null; sheet: SheetLabels | null }) {
  const stage = useRef<HTMLDivElement>(null);
  out = useSheetDiagrams(renderer, 1, sheet, { stage });
  return <div ref={stage} />;
}

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect(0, 0, 800, 600));
});

describe('app/sheet fingering diagrams (story 28)', () => {
  it('one diagram per drawn note the chart has, centred on its slot (the renderer, not this hook, hides the slot text)', () => {
    const renderer = fakeRenderer();
    render(<Harness renderer={renderer} sheet={labels(1)} />);
    expect(out!.space).toBe(10);
    // 5.4 × 1.55sp centred on the slot (centre x, y 128).
    expect(out!.placements.map((p) => [p.key, p.left, p.top, p.label])).toEqual([
      ['0:0', -27, 120.3, 'Thế bấm: A'],
      ['1:1', 103, 120.3, 'Thế bấm: B'],
    ]);
    expect(out!.placements[0].holes).toBe(HOLES);
    expect(renderer.labelsFor('0:0:0')[1].getAttribute('visibility')).toBeNull();
  });

  it('grows with the zoom (the staff space)', () => {
    render(<Harness renderer={fakeRenderer(15)} sheet={labels(1)} />);
    expect(out!.space).toBe(15);
    expect(out!.placements[0].left).toBe(-40.5);
  });

  it('none with diagrams off or without a drawing; the staff space still follows the zoom with diagrams off', () => {
    const { rerender } = render(<Harness renderer={fakeRenderer(15)} sheet={labels(null)} />);
    expect(out!.placements).toEqual([]);
    expect(out!.space).toBe(15);
    rerender(<Harness renderer={null} sheet={labels(1)} />);
    expect(out!.placements).toEqual([]);
  });
});
