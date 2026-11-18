import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('opens a geographic terrain map and changes the nearest walking route', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'School route planner' })).toBeVisible();
  const line = page.locator('path.walking-path');
  await expect(line).toBeVisible();
  await expect(page.locator('canvas.leaflet-tile-loaded').first()).toBeVisible();
  await expect.poll(() => page.locator('.atlas-relief').evaluate((img) => img.naturalWidth)).toBeGreaterThan(200);
  await expect(page.locator('.journey-stops li').last()).toContainText(/school/i);
  const original = await line.getAttribute('d');
  await page.getByLabel('Starting place', {exact:true}).selectOption({label:'Taounate'});
  await expect(line).not.toHaveAttribute('d', original);
  await expect(page.locator('.journey-stops li').first()).toContainText('Taounate');
  await page.getByLabel('School level').selectOption('lycee');
  await expect(page.locator('.journey-stops li').last()).toContainText('Ibn Sina');
  await page.getByRole('button', { name:'Fit route' }).click();
  await page.getByLabel('Starting place', {exact:true}).selectOption({label:'Aïchtoum'});
  await expect(page.getByRole('heading', {name:'No mapped walking route'})).toBeVisible();
  await expect(line).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('shows online tiles, then returns to the offline map on a tile error on mobile', async ({ page }) => {
  await page.setViewportSize({width:390,height:844});
  const png = await readFile(new URL('../../data/atlas/relief.png', import.meta.url));
  await page.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({contentType:'image/png',body:png}));
  await page.goto('/');
  await expect(page.locator('.walking-path')).toBeVisible();
  await page.getByRole('button',{name:'Street map'}).click();
  await expect(page.locator('img.leaflet-tile-loaded').first()).toBeVisible();
  await page.getByRole('button',{name:'Terrain',exact:true}).click();
  await page.unroute('https://tile.openstreetmap.org/**');
  await page.route('https://tile.openstreetmap.org/**', (r) => r.abort());
  await page.getByRole('button',{name:'Street map'}).click();
  await expect(page.getByText('Street tiles unavailable.',{exact:false})).toBeVisible();
  await expect(page.locator('.walking-path')).toBeVisible();
  await expect(page.getByRole('button',{name:'Terrain',exact:true})).toHaveAttribute('aria-pressed','true');
  expect(await page.locator('body').evaluate((body) => body.scrollWidth)).toBeLessThanOrEqual(390);
});

test('lists every matching school and updates the route, distance limit and origin area', async ({page}) => {
  await page.goto('/');
  const rows=page.getByRole('region',{name:'Nearby schools'}).getByRole('button');
  await expect(rows).toHaveCount(6);
  await expect(rows.first()).toContainText('6.27 km');
  await rows.nth(1).click();
  await expect(page.getByRole('region',{name:'Selected walking route'})).toContainText('6.84');
  await page.getByLabel('Show all routes').check();
  await expect(page.locator('path.alternate-walk')).toHaveCount(5);
  await page.getByLabel('Maximum distance').selectOption('10000');
  await expect(rows).toHaveCount(4);
  await expect(page.locator('path.alternate-walk')).toHaveCount(3);
  await page.getByLabel('School search').fill('al wahda');
  await expect(rows).toHaveCount(1);
  await expect(page.locator('path.alternate-walk')).toHaveCount(0);
  await page.getByLabel('Starting sector').selectOption({label:'Bouadel'});
  await expect(page.getByLabel('Starting place',{exact:true})).toHaveValue('node/860435190');
  await expect(rows).toHaveCount(0);
  await expect(page.locator('path.walking-path')).toHaveCount(0);
  await page.getByLabel('Maximum distance').selectOption('');
  await expect(rows).toHaveCount(1);
  await expect(page.locator('path.walking-path')).toBeVisible();
});

test('restricts schools and map lines to the chosen sector', async ({page}) => {
  await page.goto('/');
  const schools = page.getByRole('region', {name: 'Nearby schools'});
  const rows = schools.getByRole('button');
  const sector = page.getByLabel('School sector', {exact: true});
  const route = page.getByRole('region', {name: 'Selected walking route'});
  await page.getByLabel('Starting place', {exact: true}).selectOption({label: 'Douar Al Onsar'});
  await expect(rows.first()).toContainText('Douar Broumyine');
  await expect(rows.first()).toContainText('Bouadel');
  await sector.selectOption({label: 'My sector · Taounate'});
  await expect(rows).toHaveCount(4);
  await expect(rows.first()).toContainText('Ecole Hay Elamal');
  await expect(route).toContainText('9.41 km');
  await page.getByLabel('Show all routes').check();
  await expect(page.locator('path.alternate-walk')).toHaveCount(3);

  await page.getByLabel('Starting sector').selectOption({label: 'Bouadel'});
  await expect(sector.locator('option:checked')).toHaveText('My sector · Bouadel');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Douar Broumyine');
  await page.getByLabel('School level').selectOption('college');
  await expect(schools.getByRole('status')).toHaveText('No schools in Bouadel match these filters.');
  await expect(page.locator('path.walking-path, path.alternate-walk')).toHaveCount(0);

  await sector.selectOption({label: 'Taounate'});
  await expect(rows).toHaveCount(2);
  await expect(route).toContainText('Taounate');
});
