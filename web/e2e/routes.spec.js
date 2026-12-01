import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

// Load the provincial basemap and exercise several map interactions in each scenario.
test.setTimeout(60000);
const mapExpect = expect.configure({timeout:15000});

test('loads the current assets at the commune map address', async ({page}) => {
  const response = await page.goto('/?view=sectors');
  expect(response.headers()['cache-control']).toBe('no-store');
  await expect(page.locator('script[type=module]')).toHaveAttribute('src', /^\/assets\/app-[A-Z0-9]+\.js$/);
  await expect(page.locator('link[rel=stylesheet]')).toHaveAttribute('href', /^\/assets\/app-[A-Z0-9]+\.css$/);
  await expect(page.getByRole('heading',{name:'Communes and schools'})).toBeVisible();
  await expect(page.locator('path.commune-shape')).toHaveCount(49);
});

test('keeps the walking map visible if a result is missing from the catalog', async ({page}) => {
  await page.route('**/api/v1/atlas/nearby/**', async route => {
    const response = await route.fetch();
    const json = await response.json();
    if (!new URL(route.request().url()).searchParams.has('school_id')) {
      json.items.unshift({school_id:'missing-school',level:'primary',status:'ok',distance_m:1});
    }
    await route.fulfill({response,json});
  });
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('Some school records changed');
  await expect(page.getByRole('heading',{name:'School route planner'})).toBeVisible();
  await expect(page.locator('path.walking-path')).toBeVisible();
});

test('opens the provincial directory at the previous demo address and selects municipal polygons', async ({page}) => {
  await page.goto('/?view=demo');
  await expect(page.getByRole('heading',{name:'Communes and schools'})).toBeVisible();
  await expect(page.locator('path.commune-shape')).toHaveCount(49);
  const commune=page.getByLabel('Commune',{exact:true}), level=page.getByLabel('School level');
  await expect(commune.locator('option')).toHaveCount(50);
  await commune.selectOption({label:'Taounate'});
  const rows=page.getByRole('region',{name:'School directory results'}).getByRole('button');
  for(const value of ['primary','college','lycee']) {
    await level.selectOption(value);
    await expect(rows.first()).toContainText('Taounate');
  }
  await page.getByLabel('School search').fill('Ibn Sina');
  await expect(rows).toHaveCount(1);
  await rows.first().click();
  await page.getByRole('link',{name:/walking route to this school/}).click();
  await mapExpect(page.getByRole('region',{name:'Selected walking route'})).toContainText('Ibn Sina');
  await expect(page.locator('path.walking-path')).toBeVisible();
});

test('filters walking routes under all three levels and selects alternatives', async ({page}) => {
  const errors=[]; page.on('pageerror', e=>errors.push(e.message));
  const catalog=await (await page.request.get('/api/v1/atlas')).json();
  const origin=catalog.origins.find(p=>p.id===catalog.default_origin);
  await page.goto('/');
  const rows=page.getByRole('region',{name:'Nearby schools'}).getByRole('button');
  await mapExpect(rows).toHaveCount(catalog.schools.length);
  await expect(page.locator('path.walking-path')).toBeVisible();
  await page.getByLabel('School sector',{exact:true}).selectOption('same');
  for(const level of ['primary','college','lycee']) {
    await page.getByLabel('School level').selectOption(level);
    await expect(rows).toHaveCount(catalog.schools.filter(s=>s.area_id===origin.area_id && s.level===level).length);
    await expect(page.locator('path.walking-path')).toBeVisible();
  }
  await page.getByLabel('School level').selectOption('all');
  await rows.nth(1).click();
  await expect(rows.nth(1)).toHaveAttribute('aria-pressed','true');
  await page.getByLabel('Show all routes').check();
  await expect(page.locator('path.alternate-walk').first()).toBeVisible();
  await page.getByLabel('School search').fill('no such school');
  await expect(rows).toHaveCount(0);
  await expect(page.locator('path.walking-path, path.alternate-walk')).toHaveCount(0);
  await page.getByLabel('Starting sector').selectOption({label:'Bouadel'});
  await expect(page.getByLabel('School sector',{exact:true}).locator('option:checked')).toContainText('Bouadel');
  expect(errors).toEqual([]);
});

test('shows online tiles and returns to its local map on a mobile tile error', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  const png=await readFile(new URL('../../data/atlas/relief.png',import.meta.url));
  await page.route('https://tile.openstreetmap.org/**',r=>r.fulfill({contentType:'image/png',body:png}));
  await page.goto('/');
  await page.getByRole('button',{name:'Street map'}).click();
  await expect(page.locator('img.leaflet-tile-loaded').first()).toBeVisible();
  await page.getByRole('button',{name:'Terrain',exact:true}).click();
  await page.unroute('https://tile.openstreetmap.org/**');
  await page.route('https://tile.openstreetmap.org/**',r=>r.abort());
  await page.getByRole('button',{name:'Street map'}).click();
  await expect(page.getByText('Street tiles unavailable.',{exact:false})).toBeVisible();
  await expect(page.locator('path.walking-path')).toBeVisible();
  expect(await page.locator('body').evaluate(el=>el.scrollWidth)).toBeLessThanOrEqual(390);
});
