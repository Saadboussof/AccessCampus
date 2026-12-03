import { test, expect } from '@playwright/test';

test('ranks demo schools from the chosen spot and draws the selected links', async ({page}) => {
  await page.goto('/?view=simulation');
  await expect(page.getByRole('heading',{name:'Analyse par secteur'})).toBeVisible();
  await expect(page.getByText('7 secteurs · 105 points de départ · 30 établissements')).toBeVisible();
  const rows = page.getByRole('region',{name:'Établissements à proximité'}).getByRole('button');
  await expect(rows).toHaveCount(30);
  await expect(rows.first()).toContainText('2,12 km');
  await expect(page.getByLabel('Secteur de départ').locator('option').nth(1)).toHaveText('Secteur 1 · Ouest');
  const selected = page.locator('.demo-selected-link');
  await expect(selected).toBeVisible();
  await expect(page.locator('canvas.leaflet-tile-loaded').first()).toBeVisible();
  const previous = await selected.getAttribute('d');
  await rows.nth(2).click();
  await expect(selected).not.toHaveAttribute('d',previous);
  await page.getByLabel('Afficher toutes les liaisons').check();
  await expect(page.locator('path.demo-alternative')).toHaveCount(27);
  await page.getByLabel('Rechercher par nom ou identifiant').fill('établissement de démonstration 003');
  await expect(rows).toHaveCount(1);
  await expect(page.getByRole('region',{name:'Établissement de démonstration sélectionné'})).toContainText('Établissement de démonstration 003');
  await page.getByRole('button',{name:'Épingler pour comparer'}).click();
  await expect(page.getByRole('region',{name:'Comparer les établissements'})).toContainText('Établissement de démonstration 003');
  await page.getByLabel('Rechercher par nom ou identifiant').fill('SYN-SCH-017');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Sans coordonnées');
  await expect(selected).toHaveCount(0);
  await page.getByLabel('Rechercher par nom ou identifiant').fill('nothing matches');
  await expect(page.getByText('Aucun établissement ne correspond à ces critères.')).toBeVisible();
});

test('explores all three new sectors and compares two on mobile', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto('/?view=simulation');
  for (const id of ['DEMO-05','DEMO-06','DEMO-07']) {
    await page.getByLabel('Secteur de départ').selectOption(id);
    await page.getByLabel('Secteur de l’établissement').selectOption(id);
    await expect(page.getByLabel('Point de départ').locator('option')).toHaveCount(15);
    await expect(page.getByRole('region',{name:'Établissements à proximité'}).getByRole('button')).toHaveCount(4);
    await expect(page.locator('.demo-selected-link')).toBeVisible();
  }
  await page.getByRole('link',{name:'Comparaison des secteurs'}).click();
  const compare=page.getByRole('region',{name:'Comparer deux secteurs'});
  await page.getByLabel('Secteur A').selectOption('DEMO-05');
  await page.getByLabel('Secteur B').selectOption('DEMO-07');
  const countRow=compare.getByRole('row').filter({has:page.getByRole('rowheader',{name:'Établissements recensés'})});
  await expect(countRow.getByRole('cell').last()).toHaveText('1');
  await page.getByLabel('Cycle scolaire',{exact:true}).selectOption('college');
  await expect(countRow.getByRole('cell').last()).toHaveText('3');
  await page.getByRole('link',{name:'Recherche d’établissements'}).click();
  await expect(page.getByLabel('Secteur de départ')).toHaveValue('DEMO-07');
  expect(await page.locator('body').evaluate(el=>el.scrollWidth)).toBeLessThanOrEqual(390);
});
