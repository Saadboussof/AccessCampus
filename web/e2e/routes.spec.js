import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

// Load the provincial basemap and exercise several map interactions in each scenario.
test.setTimeout(60000);
const mapExpect = expect.configure({timeout:15000});

test('loads the current assets at the commune map address', async ({page}) => {
  const response = await page.goto('/?view=sectors');
  await expect(page.locator('html')).toHaveAttribute('lang','fr');
  expect(response.headers()['cache-control']).toBe('no-store');
  await expect(page.locator('script[type=module]')).toHaveAttribute('src', /^\/assets\/app-[A-Z0-9]+\.js$/);
  await expect(page.locator('link[rel=stylesheet]')).toHaveAttribute('href', /^\/assets\/app-[A-Z0-9]+\.css$/);
  await expect(page.getByRole('heading',{name:'Communes et établissements scolaires'})).toBeVisible();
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
  await expect(page.getByRole('alert')).toContainText('Certaines fiches ont changé');
  await expect(page.getByRole('heading',{name:'Itinéraires scolaires à pied'})).toBeVisible();
  await expect(page.locator('path.walking-path')).toBeVisible();
});

test('opens the provincial directory at the previous demo address and selects municipal polygons', async ({page}) => {
  await page.goto('/?view=demo');
  await expect(page.getByRole('heading',{name:'Communes et établissements scolaires'})).toBeVisible();
  await expect(page.locator('path.commune-shape')).toHaveCount(49);
  const commune=page.getByLabel('Commune',{exact:true}), level=page.getByLabel('Cycle scolaire');
  await expect(commune.locator('option')).toHaveCount(50);
  await commune.selectOption({label:'Taounate'});
  const rows=page.getByRole('region',{name:'Résultats de l’annuaire'}).getByRole('button');
  for(const value of ['primary','college','lycee']) {
    await level.selectOption(value);
    await expect(rows.first()).toContainText('Taounate');
  }
  await page.getByLabel('Rechercher un établissement').fill('Ibn Sina');
  await expect(rows).toHaveCount(1);
  await rows.first().click();
  await page.getByRole('link',{name:/itinéraire à pied vers cet établissement/}).click();
  await mapExpect(page.getByRole('region',{name:'Itinéraire à pied sélectionné'})).toContainText('Ibn Sina');
  await expect(page.locator('path.walking-path')).toBeVisible();
});

test('shows the Tissa lycée coordinates and keeps unlocated schools available in the directory', async ({page}) => {
  await page.goto('/?view=sectors');
  const checkbox = page.getByRole('checkbox', {name:'Établissements géolocalisés uniquement'});
  for (const width of [1280, 390]) {
    await page.setViewportSize({width, height:844});
    await expect(checkbox).toHaveCSS('width','16px');
    await expect(checkbox).toHaveCSS('height','16px');
  }
  await page.getByLabel('Cycle scolaire').selectOption('lycee');
  await page.getByLabel('Commune',{exact:true}).selectOption({label:'Tissa'});
  const list = page.getByRole('region',{name:'Résultats de l’annuaire'});
  const school = list.getByRole('button',{name:/EL MANSOUR DAHBI/i});
  await expect(school).toContainText('Géolocalisé');
  await expect(page.locator('path.province-school')).toHaveCount(1);
  await expect(page.locator('path.commune-with-unlocated')).toHaveCount(0);
  await school.click();
  const detail = page.locator('.province-detail');
  await expect(detail).toContainText('34.294758, -4.668155');
  await expect(detail.getByRole('link',{name:/Etenma/})).toHaveAttribute('href', /code_ecole=65725S02$/);

  await page.getByLabel('Commune',{exact:true}).selectOption({label:'Taounate'});
  const unlocated = list.getByRole('button',{name:/OTHMAN IBN AFFANE/i});
  await expect(unlocated).toContainText('Sans coordonnées');
  await expect(page.locator('path.commune-with-unlocated')).toHaveCount(1);
  await checkbox.focus();
  await checkbox.press('Space');
  await expect(unlocated).toHaveCount(0);
  await expect(list).toContainText('1 avec coordonnées · 2 sans coordonnées');
  await expect(page.locator('path.commune-with-unlocated')).toHaveCount(0);
  await checkbox.uncheck();
  await expect(unlocated).toBeVisible();

  await page.getByLabel('Commune',{exact:true}).selectOption({label:'Tissa'});
  await school.click();
  await detail.getByRole('link',{name:/itinéraire à pied vers cet établissement/}).click();
  await mapExpect(page.getByRole('region',{name:'Itinéraire à pied sélectionné'})).toContainText('EL MANSOUR DAHBI');
  await expect(page.locator('path.walking-path')).toBeVisible();
});

test('filters walking routes under all three levels and selects alternatives', async ({page}) => {
  const errors=[]; page.on('pageerror', e=>errors.push(e.message));
  const catalog=await (await page.request.get('/api/v1/atlas')).json();
  const origin=catalog.origins.find(p=>p.id===catalog.default_origin);
  await page.goto('/');
  const rows=page.getByRole('region',{name:'Établissements à proximité'}).getByRole('button');
  await mapExpect(rows).toHaveCount(catalog.schools.length);
  await expect(page.locator('path.walking-path')).toBeVisible();
  await page.getByLabel('Commune de l’établissement',{exact:true}).selectOption('same');
  for(const level of ['primary','college','lycee']) {
    await page.getByLabel('Cycle scolaire').selectOption(level);
    await expect(rows).toHaveCount(catalog.schools.filter(s=>s.area_id===origin.area_id && s.level===level).length);
    await expect(page.locator('path.walking-path')).toBeVisible();
  }
  await page.getByLabel('Cycle scolaire').selectOption('all');
  await rows.nth(1).click();
  await expect(rows.nth(1)).toHaveAttribute('aria-pressed','true');
  await page.getByLabel('Afficher tous les itinéraires').check();
  await expect(page.locator('path.alternate-walk').first()).toBeVisible();
  await page.getByLabel('Rechercher par nom ou identifiant').fill('no such school');
  await expect(rows).toHaveCount(0);
  await expect(page.locator('path.walking-path, path.alternate-walk')).toHaveCount(0);
  await page.getByLabel('Commune de départ').selectOption({label:'Bouadel'});
  await expect(page.getByLabel('Commune de l’établissement',{exact:true}).locator('option:checked')).toContainText('Bouadel');
  expect(errors).toEqual([]);
});

test('shows online tiles and returns to its local map on a mobile tile error', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  const png=await readFile(new URL('../../data/atlas/relief.png',import.meta.url));
  await page.route('https://tile.openstreetmap.org/**',r=>r.fulfill({contentType:'image/png',body:png}));
  await page.goto('/');
  await page.getByRole('button',{name:'Plan des rues'}).click();
  await expect(page.locator('img.leaflet-tile-loaded').first()).toBeVisible();
  await page.getByRole('button',{name:'Relief',exact:true}).click();
  await page.unroute('https://tile.openstreetmap.org/**');
  await page.route('https://tile.openstreetmap.org/**',r=>r.abort());
  await page.getByRole('button',{name:'Plan des rues'}).click();
  await expect(page.getByText('Le plan des rues est indisponible.',{exact:false})).toBeVisible();
  await expect(page.locator('path.walking-path')).toBeVisible();
  expect(await page.locator('body').evaluate(el=>el.scrollWidth)).toBeLessThanOrEqual(390);
});
