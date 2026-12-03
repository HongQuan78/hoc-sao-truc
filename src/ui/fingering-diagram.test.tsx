import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FEEDBACK_STYLE } from './feedback-style';
import { FingeringDiagram } from './FingeringDiagram';
import { NoteBadge } from './NoteBadge';

describe('FingeringDiagram', () => {
  it.each([10, 14, 20] as const)('draws covered, open and half holes at size %i', (size) => {
    render(<FingeringDiagram holes={['closed', 'closed', 'half', 'open', 'open', 'open']} size={size} label="Thế bấm" />);
    const svg = screen.getByRole('img', { name: 'Thế bấm' });
    expect(svg.querySelectorAll('.fingering__hole--closed')).toHaveLength(2);
    expect(svg.querySelectorAll('.fingering__hole--open')).toHaveLength(4);
    expect(svg.querySelectorAll('.fingering__half')).toHaveLength(1);
    expect(svg.querySelector('.fingering__hole--closed')?.getAttribute('r')).toBe(String(size / 2));
  });

  it('numbers the holes when asked', () => {
    const { container } = render(<FingeringDiagram holes={Array(6).fill('open')} label="x" numbers />);
    expect([...container.querySelectorAll('text')].map((t) => t.textContent)).toEqual(['1', '2', '3', '4', '5', '6']);
  });
});

describe('FingeringDiagram marked holes (story 14)', () => {
  it('rings only the marked holes (0-based)', () => {
    render(<FingeringDiagram holes={['closed', 'closed', 'open', 'open', 'open', 'open']} size={20} label="Bạn thổi" marked={[2]} />);
    const svg = screen.getByRole('img', { name: 'Bạn thổi' });
    const rings = svg.querySelectorAll('.fingering__mark');
    expect(rings).toHaveLength(1);
    expect(svg.getAttribute('data-marked')).toBe('2');
    const holes = [...svg.querySelectorAll('g')];
    expect(holes[2].querySelector('.fingering__mark')).toBe(rings[0]);
  });

  it('draws no ring by default', () => {
    const { container } = render(<FingeringDiagram holes={Array(6).fill('open')} label="x" />);
    expect(container.querySelector('.fingering__mark')).toBeNull();
    expect(container.querySelector('svg')?.hasAttribute('data-marked')).toBe(false);
  });
});

describe('NoteBadge (AD-6)', () => {
  it('pairs a glyph and a word with the tone colour', () => {
    render(<NoteBadge kind="offpitch" word="Phô" detail="+18c" />);
    const badge = screen.getByText('Phô').parentElement!;
    expect(badge.className).toContain('note-badge--offpitch');
    expect(badge.textContent).toBe('∿Phô+18c');
  });

  it('maps every vocabulary to a glyph, word key and tone', () => {
    for (const [kind, style] of Object.entries(FEEDBACK_STYLE)) {
      expect(style.glyph, kind).toBeTruthy();
      expect(style.wordKey, kind).toMatch(/^note\./);
    }
    expect(FEEDBACK_STYLE.wrong.tone).toBe(FEEDBACK_STYLE.missed.tone);
  });
});
