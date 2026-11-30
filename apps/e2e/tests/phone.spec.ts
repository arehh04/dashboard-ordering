import { expect, test } from './fixtures';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test.describe('Phone width (390px)', () => {
  test('the board stacks into one column without sideways scrolling', async ({ page, signIn, shot }) => {
    await signIn();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await shot('board on a phone');
  });

  test('order details open as a full-screen sheet and close again', async ({ page, signIn, shot }) => {
    await signIn();
    await page.getByRole('button', { name: 'Hydraulic valves', exact: true }).click();
    const panel = page.getByRole('complementary', { name: 'Order details' });
    const box = await panel.boundingBox();
    expect(box?.width).toBe(390);
    await shot('detail sheet');
    await panel.getByRole('button', { name: 'Close details' }).click();
    await expect(panel).toBeHidden();
  });
});
