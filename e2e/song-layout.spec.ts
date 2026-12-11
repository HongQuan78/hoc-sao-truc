/**
 * Song workspace (story 29): at 1440×900 the sub-header is 76px, the panel
 * 304px, and with the sheet scrolled to its end no note, label or fingering
 * diagram sits under the floating dock — nor under the Chờ mic prompt, whose
 * height the sheet's bottom clearance grows by.
 */
import { expect, test, type Page } from '@playwright/test';

type Box = { getBoundingClientRect(): { height: number; bottom: number } };
/** The page document, typed for the reads below (the e2e tsconfig has no DOM lib); used inside page.evaluate. */
type Doc = { querySelectorAll(s: string): ArrayLike<Box>; querySelector(s: string): { scrollTop: number; scrollHeight: number } | null };

/** The lowest bottom edge of any notehead, label or drawn diagram on the sheet. */
const lowestMark = (page: Page) =>
  page.evaluate(() => {
    const els = Array.from((globalThis as unknown as { document: Doc }).document.querySelectorAll('.sheet .vf-stavenote, .sheet text, .sheet__diagrams svg'));
    let bottom = 0;
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (r.height > 0) bottom = Math.max(bottom, r.bottom);
    }
    return bottom;
  });

const scrollToEnd = (page: Page) =>
  page.evaluate(() => {
    const s = (globalThis as unknown as { document: Doc }).document.querySelector('.song-stage__scroll');
    if (s) s.scrollTop = s.scrollHeight;
  });

const dockTop = async (page: Page) => (await page.locator('.song-dock').boundingBox())!.y;

test('song layout: sub-header and panel geometry; the dock and the mic prompt never cover the notes', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#/song/starter:trong-com');
  await expect(page.locator('.sheet')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });

  expect((await page.locator('.sub-header').boundingBox())!.height).toBeCloseTo(76, 0);
  expect((await page.getByRole('complementary').boundingBox())!.width).toBeCloseTo(304, 0);
  await expect(page.getByRole('toolbar')).toHaveCount(1);

  await expect
    .poll(async () => {
      await scrollToEnd(page);
      return (await lowestMark(page)) - (await dockTop(page));
    })
    .toBeLessThanOrEqual(0);

  // Chờ before the mic: the prompt sits on top of the dock and the clearance grows with it.
  await page.keyboard.press('2');
  await expect(page.getByTestId('wait-mic-invite')).toBeVisible();
  // The prompt has settled (its 220ms rise is over) once its box stops moving.
  const prompt = page.getByTestId('wait-mic-invite');
  let last = -1;
  await expect
    .poll(async () => {
      const y = (await prompt.boundingBox())?.y ?? -1;
      const settled = y >= 0 && y === last;
      last = y;
      return settled;
    })
    .toBe(true);
  await expect
    .poll(async () => {
      await scrollToEnd(page);
      return (await lowestMark(page)) - (await dockTop(page));
    })
    .toBeLessThanOrEqual(0);
});
