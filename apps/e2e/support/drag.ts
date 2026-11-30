import type { Locator, Page } from '@playwright/test';

/**
 * Drag with a real mouse, in small steps. The browser only starts a native drag after the pointer has moved,
 * and the column only accepts a drop after a few `dragover` events, so a single jump (Playwright's `dragTo`) is not enough.
 */
export async function drag(page: Page, from: Locator, to: Locator) {
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + 20); // the top of the card, away from its buttons
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 10, a.y + 30, { steps: 5 });
  await page.mouse.move(b.x + b.width / 2, b.y + 100, { steps: 15 });
  await page.mouse.up();
}
