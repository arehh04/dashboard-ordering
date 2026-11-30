import { drag } from '../support/drag';
import { expect, test } from './fixtures';

const column = (page: import('@playwright/test').Page, status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED') => page.locator(`section[aria-labelledby="col-${status}"]`);
const card = (page: import('@playwright/test').Page, name: string) => page.getByRole('article', { name: new RegExp(`^${name},`) });

test.describe('Board', () => {
  test.beforeEach(async ({ signIn }) => {
    await signIn();
  });

  test('shows every order in the right column with progress for the whole tenant', async ({ page, shot }) => {
    await expect(column(page, 'PENDING').getByRole('article')).toHaveCount(3);
    await expect(column(page, 'IN_PROGRESS').getByRole('article')).toHaveCount(1);
    await expect(column(page, 'COMPLETED').getByRole('article')).toHaveCount(1);

    const progress = page.getByRole('region', { name: 'Progress' });
    await expect(progress).toContainText('1 of 5 done');
    await expect(progress).toContainText('4 still open');
    await expect(progress.getByRole('img')).toHaveAccessibleName('20 percent done: 1 of 5 orders finished');
    await expect(progress.getByText('1 overdue')).toBeVisible();
    await expect(progress.getByText('0% created by the assistant')).toBeVisible();
    await expect(page.getByText('1 overdue', { exact: true }).first()).toBeVisible();
    await shot('board with progress');
  });

  test('Start moves a card to Doing and Undo puts it back', async ({ page, mock, shot }) => {
    await page.getByRole('button', { name: 'Start Control panels (PO-000003)' }).click();

    await expect(column(page, 'IN_PROGRESS').getByRole('article', { name: /^Control panels,/ })).toBeVisible();
    await expect(page.getByText('Control panels moved to Doing')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Progress' })).toContainText('Doing 2');
    await shot('after start with undo toast');

    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(column(page, 'PENDING').getByRole('article', { name: /^Control panels,/ })).toBeVisible();

    const patches = mock.requests.filter((r) => r.method === 'PATCH');
    expect(patches.map((p) => (p.body as { status: string }).status)).toEqual(['IN_PROGRESS', 'PENDING']);
    expect(patches.map((p) => p.ifMatch)).toEqual(['1', '2']); // Undo sends the fresh version, not a stale one
  });

  test('dragging a card to the next column moves it', async ({ page, mock, shot }) => {
    await drag(page, card(page, 'Steel brackets'), column(page, 'IN_PROGRESS'));

    await expect(column(page, 'IN_PROGRESS').getByRole('article', { name: /^Steel brackets,/ })).toBeVisible();
    await expect(page.getByText('Steel brackets moved to Doing')).toBeVisible();
    await shot('after drag to doing');
    expect(mock.requests.filter((r) => r.method === 'PATCH')).toHaveLength(1);
  });

  test('dragging To do straight to Done is not allowed and sends nothing', async ({ page, mock, shot }) => {
    await drag(page, card(page, 'Control panels'), column(page, 'COMPLETED'));

    await expect(column(page, 'PENDING').getByRole('article', { name: /^Control panels,/ })).toBeVisible();
    await expect(column(page, 'COMPLETED').getByRole('article')).toHaveCount(1);
    expect(mock.requests.filter((r) => r.method === 'PATCH')).toHaveLength(0);
    await shot('drag blocked');
  });

  test('a finished order cannot be dragged and has no Undo', async ({ page }) => {
    await expect(card(page, 'Gearbox housings')).toHaveAttribute('draggable', 'false');
    await page.getByRole('button', { name: 'Mark done Hydraulic valves (PO-000002)' }).click();
    await expect(page.getByText('Hydraulic valves marked done')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0); // Done is final in the lifecycle
  });

  test('Cancel asks first; Keep order changes nothing, Cancel order does', async ({ page, mock, shot }) => {
    await page.getByRole('button', { name: 'More actions for PO-000003' }).click();
    await page.getByRole('menuitem', { name: 'Cancel order' }).click();

    const dialog = page.getByRole('dialog', { name: 'Cancel Control panels?' });
    await expect(dialog).toBeVisible();
    await shot('cancel confirm');
    await dialog.getByRole('button', { name: 'Keep order' }).click();
    await expect(dialog).toBeHidden();
    expect(mock.requests.filter((r) => r.method === 'PATCH')).toHaveLength(0);

    await page.getByRole('button', { name: 'More actions for PO-000003' }).click();
    await page.getByRole('menuitem', { name: 'Cancel order' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel order' }).click();

    await expect(card(page, 'Control panels')).toHaveCount(0); // cancelled orders are hidden by default
    await expect(page.getByText('Control panels cancelled')).toBeVisible();
    await page.getByLabel('Show cancelled').check();
    await expect(column(page, 'CANCELLED').getByRole('article', { name: /^Control panels,/ })).toBeVisible();
    await shot('cancelled column shown');
  });

  test('a version conflict rolls the card back and explains why', async ({ page, mock, shot }) => {
    mock.failNext('PATCH', /\/api\/orders\//, 409, 'VERSION_CONFLICT', 'Someone else changed this order. It has been refreshed.');
    await page.getByRole('button', { name: 'Start Control panels (PO-000003)' }).click();

    await expect(page.getByRole('alert')).toContainText('Someone else changed this order');
    await expect(column(page, 'PENDING').getByRole('article', { name: /^Control panels,/ })).toBeVisible();
    await expect(page.getByText('Control panels moved to Doing')).toHaveCount(0); // no false success message
    await shot('conflict');
  });

  test('clicking a card opens its details with history, Esc closes them', async ({ page, shot }) => {
    await page.getByRole('button', { name: 'Hydraulic valves', exact: true }).click();
    const panel = page.getByRole('complementary', { name: 'Order details' });
    await expect(panel.getByRole('heading', { name: 'Hydraulic valves' })).toBeFocused();
    await expect(panel).toContainText('PO-000002');
    await expect(panel).toContainText('Due tomorrow');
    await expect(panel.getByText('Created by you')).toBeVisible();
    await expect(panel.getByText('Moved to Doing by you')).toBeVisible();
    await expect(panel.getByText('Why is it Urgent?')).toBeVisible();
    await shot('order panel');

    await panel.getByRole('button', { name: 'Mark done' }).click();
    await expect(panel.getByText('Marked done by you')).toBeVisible(); // history reloads after the change

    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
  });

  test('the panel steps follow the lifecycle', async ({ page }) => {
    await page.getByRole('button', { name: 'Control panels', exact: true }).click();
    const panel = page.getByRole('complementary', { name: 'Order details' });
    await expect(panel.locator('[data-step="IN_PROGRESS"]')).toBeEnabled();
    await expect(panel.locator('[data-step="COMPLETED"]')).toBeDisabled(); // To do cannot skip to Done
    await panel.locator('[data-step="IN_PROGRESS"]').click();
    await expect(panel.locator('[data-step="IN_PROGRESS"]')).toHaveAttribute('aria-current', 'step');
    await expect(panel.locator('[data-step="COMPLETED"]')).toBeEnabled();
  });

  test('search narrows the board and the list view shows the same orders', async ({ page, shot }) => {
    await page.getByLabel('Search orders').fill('valves');
    await expect(page.getByRole('article')).toHaveCount(1);
    await expect(card(page, 'Hydraulic valves')).toBeVisible();

    await page.getByLabel('Search orders').fill('');
    await page.getByRole('button', { name: 'List', exact: true }).click();
    await expect(page.getByRole('table')).toBeVisible();
    await expect(page.getByRole('row')).toHaveCount(6); // header plus five orders
    await shot('list view');
  });

  test('due dates read in plain words', async ({ page }) => {
    await expect(card(page, 'Steel brackets')).toContainText('1 day overdue');
    await expect(card(page, 'Hydraulic valves')).toContainText('Due tomorrow');
    await expect(card(page, 'Control panels')).toContainText('Due in 5 days');
    await expect(card(page, 'Gearbox housings')).toContainText('Was due');
  });
});
