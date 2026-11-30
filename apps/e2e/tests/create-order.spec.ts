import { dayFromToday } from '../support/mock-api';
import { expect, test } from './fixtures';

test.describe('New order', () => {
  test.beforeEach(async ({ signIn }) => {
    await signIn();
  });

  test('empty form shows field errors next to the fields and focuses the first one', async ({ page, mock, shot }) => {
    await page.getByRole('button', { name: '+ New order' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Create order' }).click();

    await expect(dialog.getByText('Product name is required')).toBeVisible();
    await expect(dialog.getByText('Quantity must be')).toBeVisible();
    await expect(dialog.getByLabel('Product name')).toBeFocused();
    await expect(dialog.getByLabel('Product name')).toHaveAttribute('aria-invalid', 'true');
    expect(mock.requests.filter((r) => r.method === 'POST' && r.path === '/api/orders')).toHaveLength(0); // invalid input never leaves the browser
    await shot('validation errors');
  });

  test('a valid order is created, lands in To do, and the progress updates', async ({ page, mock, shot }) => {
    await page.getByRole('button', { name: '+ New order' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Product name').fill('Aluminium frames');
    await dialog.getByLabel('Quantity').fill('75');
    await dialog.getByLabel('Due date').fill(dayFromToday(6));
    await shot('form filled');
    await dialog.getByRole('button', { name: 'Create order' }).click();

    await expect(dialog.getByText('Order for Aluminium frames created.')).toBeVisible();
    await dialog.getByRole('button', { name: 'Close' }).click();

    await expect(page.locator('section[aria-labelledby="col-PENDING"]').getByRole('article', { name: /^Aluminium frames,/ })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Progress' })).toContainText('1 of 6 done');
    expect(mock.requests.find((r) => r.method === 'POST' && r.path === '/api/orders')?.body).toEqual({ productName: 'Aluminium frames', quantity: 75, dueDate: dayFromToday(6) });
    await shot('order on the board');
  });

  test('a server-side validation error is shown on the right field', async ({ page, mock, shot }) => {
    mock.failNext('POST', /\/api\/orders$/, 400, 'VALIDATION_FAILED', 'Some fields need fixing.');
    await page.getByRole('button', { name: '+ New order' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Product name').fill('Bolts');
    await dialog.getByLabel('Quantity').fill('10');
    await dialog.getByLabel('Due date').fill(dayFromToday(3));
    await dialog.getByRole('button', { name: 'Create order' }).click();
    await expect(dialog.getByRole('alert')).toHaveText('Some fields need fixing.');
    await shot('server error');
  });
});
