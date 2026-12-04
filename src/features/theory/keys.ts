/**
 * Lesson shortcuts (EXPERIENCE.md → Interaction Primitives): `Enter` = Tiếp,
 * `1`–`4` = answer, `Space` = tap, `←` = back to the explanation. A key on a
 * text field never counts; `Enter` / `Space` on a focused button or link is
 * left to the browser (it activates that control) when `controlsToo` is set.
 */
export function isFormControl(target: EventTarget | null, controlsToo: boolean): boolean {
  if (!(target instanceof Element)) return false;
  if (target instanceof HTMLElement && target.isContentEditable) return true;
  const typing = ['INPUT', 'TEXTAREA', 'SELECT'];
  const controls = ['BUTTON', 'A', 'SUMMARY'];
  if (typing.includes(target.tagName)) return true;
  if (!controlsToo) return false;
  return controls.includes(target.tagName) || target.getAttribute('role') === 'button';
}
