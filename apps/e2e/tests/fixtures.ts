import { expect, test as base, type Page } from '@playwright/test';
import { MANAGER, MockApi, PASSWORD, VIEWER } from '../support/mock-api';

const slug = (text: string, max = 60) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, max).replace(/-$/, '');

interface Fixtures {
  /** The fake API for this test. Inspect `mock.requests` to see exactly what the page sent. */
  mock: MockApi;
  /** Save a numbered screenshot of the current step: screenshots/<test>/<nn>-<name>.png, and attach it to the HTML report. */
  shot: (name: string) => Promise<void>;
  /** Sign in through the real login form. */
  signIn: (who?: typeof MANAGER | typeof VIEWER) => Promise<void>;
}

export const test = base.extend<Fixtures>({
  mock: async ({ page }, use) => {
    const mock = new MockApi();
    await mock.install(page);
    // Web fonts are not needed to prove behaviour, and a blocked CDN must never slow a test down.
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.abort());
    await use(mock);
    expect(mock.unmocked, 'the page called an endpoint the mock does not know').toEqual([]);
  },

  shot: async ({ page }, use, testInfo) => {
    let step = 0;
    await use(async (name) => {
      step += 1;
      const spec = testInfo.file.split('/').pop()!.replace('.spec.ts', '');
      const file = `screenshots/${spec}/${slug(testInfo.title)}/${String(step).padStart(2, '0')}-${slug(name, 40)}.png`;
      const path = testInfo.project.outputDir.replace(/test-results.*$/, file);
      await page.screenshot({ path, fullPage: true });
      await testInfo.attach(`${String(step).padStart(2, '0')} ${name}`, { path, contentType: 'image/png' });
    });
  },

  signIn: async ({ page, mock }, use) => {
    void mock; // make sure the fake API is installed before the first request
    await use(async (who = MANAGER) => {
      await page.goto('/login');
      await page.getByLabel('Email').fill(who.email);
      await page.getByLabel('Password').fill(PASSWORD);
      await page.getByRole('button', { name: 'Sign in' }).click();
      await expect(page.getByRole('heading', { level: 1 })).toContainText(who.email.split('@')[0]!);
    });
  },
});

export { expect };
export type { Page };
