/**
 * Accounts against the real stack (story 40): the app through Caddy, the API,
 * Postgres and Mailpit, as `docker compose up` starts them. Run with
 * `npm run e2e:stack`; the CI `images` job does.
 */
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const MAILPIT = process.env.MAILPIT_URL ?? 'http://localhost:8025';
const NAME = 'Lan Nguyễn';
const PASSWORD = 'sao-truc-2026';
const NEW_PASSWORD = 'mat-khau-moi-2026';

type Found = { messages: { ID: string; Subject: string }[] };

/** The link in the newest mail to `email` whose subject contains `subject`. */
async function mailedLink(request: APIRequestContext, email: string, subject: string): Promise<string> {
  let id: string | undefined;
  await expect
    .poll(
      async () => {
        const found = (await (await request.get(`${MAILPIT}/api/v1/search`, { params: { query: `to:"${email}"` } })).json()) as Found;
        id = found.messages.find((m) => m.Subject.includes(subject))?.ID;
        return id !== undefined;
      },
      { message: `a mail "${subject}" arrives`, timeout: 20_000 },
    )
    .toBe(true);
  const mail = (await (await request.get(`${MAILPIT}/api/v1/message/${id}`)).json()) as { Text: string };
  const link = /https:\/\/\S+/.exec(mail.Text)?.[0];
  expect(link, 'the mail has a link').toBeTruthy();
  return link!;
}

const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const accountMenu = (page: Page) => page.getByRole('button', { name: `Tài khoản của ${NAME}` });

/** From the Tuner, which needs no flute set up. */
async function signIn(page: Page, email: string, password: string) {
  await page.goto('/#/tuner');
  await page.getByTestId('account-signin').click();
  await field(page, 'Email').fill(email);
  await field(page, 'Mật khẩu').fill(password);
  await button(page, 'Đăng nhập').click();
}

test('sign up, open the mailed link, sign in, reload; then a reset ends the other sessions', async ({ page, browser, request }) => {
  const email = `lan-${randomUUID()}@example.com`;

  await page.goto('/#/signup');
  await field(page, 'Tên hiển thị').fill(NAME);
  await field(page, 'Email').fill(email);
  await field(page, 'Mật khẩu').fill(PASSWORD);
  await button(page, 'Đăng ký').click();
  await expect(page.getByRole('heading', { name: 'Kiểm tra email' })).toBeVisible();

  await page.goto(await mailedLink(request, email, 'Xác nhận email'));
  await expect(page.getByText('Email đã được xác nhận.')).toBeVisible();

  await signIn(page, email, PASSWORD);
  await expect(accountMenu(page)).toBeVisible();
  await expect(page).toHaveURL(/#\/tuner$/);
  await page.reload();
  await expect(accountMenu(page)).toBeVisible();

  const cookies = await page.context().cookies();
  expect(cookies.length).toBeGreaterThan(0);
  for (const c of cookies) expect(c, c.name).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax' });

  // Another browser resets the password.
  const other = await browser.newContext();
  try {
    const second = await other.newPage();
    await second.goto('/#/reset');
    await field(second, 'Email').fill(email);
    await button(second, 'Gửi link đặt lại').click();
    await expect(second.getByTestId('auth-reset-sent')).toBeVisible();
    await second.goto(await mailedLink(request, email, 'Đặt lại mật khẩu'));
    await field(second, 'Mật khẩu mới').fill(NEW_PASSWORD);
    await button(second, 'Lưu và đăng nhập').click();
    // Signed in: the reset form is left (a browser without a flute goes on to Setup, which has no account control).
    await expect(second.getByTestId('auth-reset-new')).toHaveCount(0);
    await second.goto('/#/tuner');
    await expect(accountMenu(second)).toBeVisible();
  } finally {
    await other.close();
  }

  // The first browser's session is gone, and the old password no longer works.
  await page.reload();
  await expect(page.getByText('Phiên đăng nhập đã hết — đăng nhập lại để lưu.')).toBeVisible();
  await signIn(page, email, PASSWORD);
  await expect(page.getByText('Email hoặc mật khẩu chưa đúng.')).toBeVisible();
  await field(page, 'Mật khẩu').fill(NEW_PASSWORD);
  await button(page, 'Đăng nhập').click();
  await expect(accountMenu(page)).toBeVisible();
});
