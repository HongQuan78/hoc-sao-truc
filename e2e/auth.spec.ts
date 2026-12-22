/**
 * Accounts in the browser (story 40) against a stubbed API: sign up, the
 * verification landing, sign in and out, reset, the guest prompt, and what
 * happens when the session or the network is gone.
 */
import { expect, test, type Page } from '@playwright/test';
import { LAN, seedFlute, stubAuthApi } from './session.ts';

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const accountMenu = (page: Page) => page.getByRole('button', { name: `Tài khoản của ${LAN.name}` });

async function signIn(page: Page, password = 'sao-truc-2026') {
  await field(page, 'Email').fill(LAN.email);
  await field(page, 'Mật khẩu').fill(password);
  await button(page, 'Đăng nhập').click();
}

test('sign up, confirm, sign in from the Tuner and come back to it; a reload keeps the session', async ({ page }) => {
  const api = await stubAuthApi(page, { verified: false });
  await seedFlute(page);
  await page.getByTestId('account-signin').click();
  await expect(page.getByTestId('auth-signin')).toBeVisible();
  await page.getByRole('link', { name: 'Đăng ký' }).click();
  await field(page, 'Tên hiển thị').fill(LAN.name);
  await field(page, 'Email').fill(LAN.email);
  await field(page, 'Mật khẩu').fill(api.password);
  await button(page, 'Đăng ký').click();
  await expect(heading(page, 'Kiểm tra email')).toBeFocused();
  await expect(page.getByTestId('auth-check-email')).toContainText(LAN.email);
  await expect(page.getByTestId('auth-resend')).toBeDisabled();
  expect(api.posts).toEqual([{ path: 'sign-up/email', body: { name: LAN.name, email: LAN.email, password: api.password, lang: 'vi' } }]);

  // Not confirmed yet.
  await page.getByRole('link', { name: 'Đăng nhập' }).click();
  await signIn(page);
  await expect(page.getByTestId('auth-unverified')).toContainText('Email chưa được xác nhận.');

  // Where the mail link lands: the result is shown once and leaves the address.
  api.verified = true;
  await page.goto('/?auth=verified#/signin');
  await expect(page.getByText('Email đã được xác nhận.')).toBeVisible();
  expect(new URL(page.url()).search).toBe('');

  await page.goto('/#/tuner');
  await page.getByTestId('account-signin').click();
  await signIn(page);
  await expect(accountMenu(page)).toHaveText('LN');
  await expect(page).toHaveURL(/#\/tuner$/);
  await page.reload();
  await expect(accountMenu(page)).toBeVisible();
  // The session lives in an httpOnly cookie: no account data in web storage.
  const stored = await page.evaluate(() => JSON.stringify((globalThis as unknown as { localStorage: object }).localStorage));
  expect(stored).not.toContain(LAN.email);
});

test('wrong password and too many tries: one clear sentence, linked to the field, focus on email', async ({ page }) => {
  const api = await stubAuthApi(page);
  await page.goto('/#/signin');
  await button(page, 'Đăng nhập').click();
  await expect(field(page, 'Email')).toBeFocused();
  await expect(field(page, 'Email')).toHaveAccessibleDescription(/Nhập một địa chỉ email/);

  await signIn(page, 'not-it');
  await expect(field(page, 'Email')).toBeFocused();
  await expect(field(page, 'Mật khẩu')).toHaveAccessibleDescription('Email hoặc mật khẩu chưa đúng.');

  api.refuse['sign-in/email'] = { status: 429, code: 'auth.rateLimited' };
  await signIn(page);
  await expect(page.getByText('Thử lại sau ít phút nhé.')).toBeVisible();
});

test('reset: ask for the mail, then the mailed link sets the password and signs in', async ({ page }) => {
  const api = await stubAuthApi(page);
  await seedFlute(page);
  await page.goto('/#/reset');
  await field(page, 'Email').fill(LAN.email);
  await button(page, 'Gửi link đặt lại').click();
  await expect(page.getByText('Nếu email này có tài khoản, mình đã gửi link đặt lại.')).toBeVisible();

  api.refuse['reset-password'] = { status: 400, code: 'auth.linkExpired' };
  await page.goto('/#/reset?token=used');
  await field(page, 'Mật khẩu mới').fill('mat-khau-moi');
  await button(page, 'Lưu và đăng nhập').click();
  await expect(page.getByTestId('auth-link-expired')).toContainText('Link đã hết hạn.');

  api.refuse = {};
  await page.goto('/#/reset?token=fresh');
  await field(page, 'Mật khẩu mới').fill('mat-khau-moi');
  await button(page, 'Lưu và đăng nhập').click();
  await expect(accountMenu(page)).toBeVisible();
  expect(page.url()).not.toContain('token');
  expect(api.posts.at(-1)).toEqual({ path: 'reset-password', body: { token: 'fresh', newPassword: 'mat-khau-moi' } });
});

test('a guest: no prompt on the Tuner, Nhạc lý or a starter song; importing asks to sign in', async ({ page }) => {
  await stubAuthApi(page);
  await seedFlute(page);
  const dialog = page.getByRole('dialog');
  await page.goto('/#/theory');
  await expect(heading(page, 'Nhạc lý')).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await page.goto('/#/song/starter:trong-com');
  await expect(page.locator('.sheet')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  await expect(dialog).toHaveCount(0);

  await page.goto('/#/library');
  await expect(page.getByTestId('library-guest')).toBeVisible();
  await page.getByRole('banner').getByRole('button', { name: 'Nhập bài' }).click();
  const prompt = page.getByRole('dialog', { name: 'Đăng nhập để lưu bài' });
  await expect(prompt).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(prompt).toHaveCount(0);

  await page.getByRole('banner').getByRole('button', { name: 'Nhập bài' }).click();
  await prompt.getByRole('button', { name: 'Đăng nhập bằng email' }).click();
  await signIn(page);
  await expect(accountMenu(page)).toBeVisible();
  await expect(page).toHaveURL(/#\/library$/);
  await expect(dialog).toHaveCount(0); // the import is not replayed
  await page.getByRole('banner').getByRole('button', { name: 'Nhập bài' }).click();
  await expect(page.getByTestId('auth-prompt')).toHaveCount(0);
  await expect(dialog).toBeVisible();
});

test('signing out: refused without a network, then back to the Library as a guest', async ({ page }) => {
  const api = await stubAuthApi(page, { session: true });
  await seedFlute(page);
  const signOut = async () => {
    await accountMenu(page).click();
    await page.getByRole('menuitem', { name: 'Đăng xuất' }).click();
  };
  api.down = true;
  await signOut();
  await expect(page.getByText('Chưa đăng xuất được.')).toBeVisible();
  await expect(accountMenu(page)).toBeVisible();

  api.down = false;
  await signOut();
  await expect(page.getByText('Đã đăng xuất.')).toBeVisible();
  await expect(heading(page, 'Bài nhạc')).toBeVisible();
  await expect(page.getByTestId('account-signin')).toBeVisible();
});

test('a failed check keeps the learner signed in; a session that ended says so once', async ({ page }) => {
  const api = await stubAuthApi(page);
  await seedFlute(page);
  await page.getByTestId('account-signin').click();
  await signIn(page);
  await expect(accountMenu(page)).toBeVisible();

  // The API does not answer: still signed in (the name is not known yet), and nothing is said.
  const gone = page.getByText('Phiên đăng nhập đã hết — đăng nhập lại để lưu.');
  api.down = true;
  await page.reload();
  await expect(page.getByTestId('account-menu')).toBeVisible();
  await expect(page.getByTestId('account-signin')).toHaveCount(0);
  await expect(gone).toHaveCount(0);

  api.down = false;
  api.session = false;
  await page.reload();
  await expect(gone).toBeVisible();
  await expect(page.getByTestId('account-signin')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('account-signin')).toBeVisible();
  await expect(gone).toHaveCount(0);
});

test('at 360px the account control and the sign-in card fit without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await stubAuthApi(page);
  await seedFlute(page);
  type Doc = { document: { documentElement: { scrollWidth: number; clientWidth: number } } };
  const overflow = () =>
    page.evaluate(() => {
      const { scrollWidth, clientWidth } = (globalThis as unknown as Doc).document.documentElement;
      return scrollWidth - clientWidth;
    });
  await expect(page.getByTestId('account-signin')).toBeInViewport({ ratio: 1 });
  expect(await overflow()).toBeLessThanOrEqual(0);
  await page.getByTestId('account-signin').click();
  await expect(page.getByTestId('auth-signin')).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);
});
