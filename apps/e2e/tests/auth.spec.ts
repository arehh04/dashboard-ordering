import { VIEWER } from '../support/mock-api';
import { expect, test } from './fixtures';

test.describe('Sign in', () => {
  test('a signed-out visitor is sent to the sign-in page', async ({ page, mock, shot }) => {
    void mock;
    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await shot('login page');
  });

  test('a wrong password shows a clear message and clears the field', async ({ page, mock, shot }) => {
    void mock;
    await page.goto('/login');
    await page.getByLabel('Email').fill('manager@acme.test');
    await page.getByLabel('Password').fill('not-the-password');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('alert')).toHaveText('Wrong email or password.');
    await expect(page.getByLabel('Password')).toHaveValue('');
    await expect(page).toHaveURL(/\/login$/);
    await shot('wrong password');
  });

  test('a manager signs in, sees the board, and can sign out', async ({ page, signIn, shot }) => {
    await signIn();
    await expect(page.getByRole('button', { name: '+ New order' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'To do', exact: false }).first()).toBeVisible();
    await shot('manager board');

    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('a viewer gets a read-only board: no New order, no assistant, no action buttons', async ({ page, signIn, shot }) => {
    await signIn(VIEWER);
    await expect(page.getByText('You have read-only access.')).toBeVisible();
    await expect(page.getByRole('button', { name: '+ New order' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Start / })).toHaveCount(0);
    await expect(page.locator('article[draggable="true"]')).toHaveCount(0);
    await shot('viewer board');
  });
});
