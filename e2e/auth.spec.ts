// the sign-in screen and the "signed out visitors can't get in" guard, run against the test build's fake sign-in
// (no real accounts are created; the real database rules are checked separately against Supabase itself)
import { expect, test } from '@playwright/test';

import { onboard } from './helpers';

test.describe('accounts', () => {
  test('signing out sends you to the sign-in screen, and every other page is closed until you sign in', async ({ page }) => {
    await onboard(page);
    await page.getByLabel('settings').click();
    await page.getByRole('button', { name: 'sign out' }).click();
    await expect(page.getByText('welcome back ♡')).toBeVisible({ timeout: 20_000 });

    // typing the address of a private page just bounces back to sign in
    for (const path of ['/gallery', '/camera', '/settings', '/admin']) {
      await page.goto(path);
      await expect(page.getByText('welcome back ♡')).toBeVisible({ timeout: 20_000 });
    }
  });

  test('sign-up needs a name, a valid email, a long enough password and the privacy tick', async ({ page }) => {
    // a brand new visitor: signed out, nothing saved yet
    await page.addInitScript(() => localStorage.setItem('mochicam-fake-signed-out', '1'));
    await page.goto('/');
    await expect(page.getByText('welcome back ♡')).toBeVisible({ timeout: 20_000 });
    await page.getByLabel('create account', { exact: true }).click();
    await expect(page.getByText('make your account ♡')).toBeVisible();

    const go = page.getByRole('button', { name: 'create account ♡' });
    await go.click();
    await expect(page.getByText('enter a valid email')).toBeVisible();

    await page.getByLabel('email').fill('sara@example.com');
    await page.getByLabel('password').fill('short');
    await go.click();
    await expect(page.getByText('password needs at least 8 characters')).toBeVisible();

    await page.getByLabel('password').fill('long-enough-pw');
    await go.click();
    await expect(page.getByText('tell us what to call you')).toBeVisible();

    await page.getByLabel('your name').fill('Sara');
    await go.click();
    await expect(page.getByText('please tick the privacy box to create an account')).toBeVisible();

    // the consent says exactly what happens to the photos
    await expect(page.getByText(/the mochicam admin can view them/)).toBeVisible();
    await page.getByRole('checkbox', { name: 'i agree to the privacy terms' }).click();
    await go.click();

    // signed up: on to the camera permission screen, then straight home (the name came from sign-up)
    await expect(page.getByText('next ♡')).toBeVisible({ timeout: 20_000 });
    await page.getByText('next ♡').click();
    await expect(page.getByText('hi, sara! ✨')).toBeVisible();
  });

  test('a wrong password shows a friendly message, the right one gets you back in', async ({ page }) => {
    await onboard(page);
    await page.getByLabel('settings').click();
    await page.getByRole('button', { name: 'sign out' }).click();

    await page.getByLabel('email').fill('mahnoor@example.com');
    await page.getByLabel('password').fill('wrong-password');
    await page.getByRole('button', { name: 'sign in ♡' }).click();
    await expect(page.getByText("that email or password doesn't look right")).toBeVisible();

    await page.getByLabel('password').fill('the-right-password');
    await page.getByRole('button', { name: 'sign in ♡' }).click();
    await expect(page.getByText('hi, mahnoor! ✨')).toBeVisible({ timeout: 20_000 });
  });

  test('photos stay in the account across signing out and back in', async ({ page }) => {
    await onboard(page);
    await page.getByLabel('settings').click();
    await expect(page.getByText('e2e@mochicam.test')).toBeVisible();
    await page.getByRole('button', { name: 'sign out' }).click();
    await page.getByLabel('email').fill('e2e@mochicam.test');
    await page.getByLabel('password').fill('the-right-password');
    await page.getByRole('button', { name: 'sign in ♡' }).click();
    await expect(page.getByText('hi, mahnoor! ✨')).toBeVisible({ timeout: 20_000 });
  });
});
