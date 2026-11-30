import { expect, test } from './fixtures';

test.describe('Assistant: it proposes, you confirm', () => {
  test.beforeEach(async ({ signIn }) => {
    await signIn();
  });

  test('creating an order changes nothing until Confirm', async ({ page, mock, shot }) => {
    await page.getByLabel('Tell the assistant what you need').fill('Create an order for 200 titanium washers due Friday');
    await page.getByRole('button', { name: 'Ask' }).click();

    await expect(page.getByText("I'm about to")).toBeVisible();
    await expect(page.getByText(/Create an order for 200 titanium washers due/)).toBeVisible();
    expect(mock.orders).toHaveLength(5); // nothing written yet
    await shot('proposal');

    await page.getByRole('button', { name: 'Confirm' }).click();
    await expect(page.getByRole('status').filter({ hasText: /^Done: / })).toContainText('PO-00');
    await expect(page.locator('section[aria-labelledby="col-PENDING"]').getByRole('article', { name: /^titanium washers,/i })).toBeVisible();
    expect(mock.orders).toHaveLength(6);
    await expect(page.getByRole('region', { name: 'Progress' })).toContainText('17% created by the assistant');
    await shot('confirmed');
  });

  test('"Not now" drops the proposal without writing anything', async ({ page, mock }) => {
    await page.getByLabel('Tell the assistant what you need').fill('Start PO-000001');
    await page.getByRole('button', { name: 'Ask' }).click();
    await expect(page.getByText('Move PO-000001')).toBeVisible();
    await page.getByRole('button', { name: 'Not now' }).click();

    await expect(page.getByText("I'm about to")).toBeHidden();
    expect(mock.requests.some((r) => r.path === '/api/agent/confirm')).toBe(false);
    expect(mock.orders.find((o) => o.code === 'PO-000001')?.status).toBe('PENDING');
  });

  test('moving an order through the assistant shows up in its history as "the assistant"', async ({ page, shot }) => {
    await page.getByLabel('Tell the assistant what you need').fill('Start PO-000001');
    await page.getByRole('button', { name: 'Ask' }).click();
    await page.getByRole('button', { name: 'Confirm' }).click();
    await expect(page.locator('section[aria-labelledby="col-IN_PROGRESS"]').getByRole('article', { name: /^Steel brackets,/ })).toBeVisible();

    await page.getByRole('button', { name: 'Steel brackets', exact: true }).click();
    await expect(page.getByRole('complementary', { name: 'Order details' }).getByText('Moved to Doing by the assistant')).toBeVisible();
    await shot('history shows the assistant');
  });

  test('a request it cannot understand gets a helpful message', async ({ page, shot }) => {
    await page.getByLabel('Tell the assistant what you need').fill('Make me a sandwich');
    await page.getByRole('button', { name: 'Ask' }).click();
    await expect(page.getByRole('alert')).toContainText('could not work out what to do');
    await shot('not understood');
  });

  test('example chips fill the box', async ({ page }) => {
    await page.getByRole('button', { name: 'Start PO-000002' }).click();
    await expect(page.getByLabel('Tell the assistant what you need')).toHaveValue('Start PO-000002');
  });
});
