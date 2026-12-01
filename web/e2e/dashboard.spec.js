import { test, expect } from '@playwright/test';

test('ranks demo schools from the chosen spot and draws the selected links', async ({page}) => {
  await page.goto('/?view=simulation');
  await expect(page.getByRole('heading',{name:'Sector analysis'})).toBeVisible();
  await expect(page.getByText('7 sectors · 105 origins · 30 schools')).toBeVisible();
  const rows = page.getByRole('region',{name:'Nearby schools'}).getByRole('button');
  await expect(rows).toHaveCount(30);
  const selected = page.locator('.demo-selected-link');
  await expect(selected).toBeVisible();
  await expect(page.locator('canvas.leaflet-tile-loaded').first()).toBeVisible();
  const previous = await selected.getAttribute('d');
  await rows.nth(2).click();
  await expect(selected).not.toHaveAttribute('d',previous);
  await page.getByLabel('Show all links').check();
  await expect(page.locator('path.demo-alternative')).toHaveCount(27);
  await page.getByLabel('School search').fill('demo school 003');
  await expect(rows).toHaveCount(1);
  await expect(page.getByRole('region',{name:'Selected demo school'})).toContainText('Demo school 003');
  await page.getByRole('button',{name:'Pin for comparison'}).click();
  await expect(page.getByRole('region',{name:'Compare schools'})).toContainText('Demo school 003');
  await page.getByLabel('School search').fill('SYN-SCH-017');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Unmapped');
  await expect(selected).toHaveCount(0);
  await page.getByLabel('School search').fill('nothing matches');
  await expect(page.getByText('No schools match these filters.')).toBeVisible();
});

test('explores all three new sectors and compares two on mobile', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto('/?view=simulation');
  for (const id of ['DEMO-05','DEMO-06','DEMO-07']) {
    await page.getByLabel('Starting sector').selectOption(id);
    await page.getByLabel('School sector').selectOption(id);
    await expect(page.getByLabel('Starting point').locator('option')).toHaveCount(15);
    await expect(page.getByRole('region',{name:'Nearby schools'}).getByRole('button')).toHaveCount(4);
    await expect(page.locator('.demo-selected-link')).toBeVisible();
  }
  await page.getByRole('link',{name:'Sector comparison'}).click();
  const compare=page.getByRole('region',{name:'Compare sectors'});
  await page.getByLabel('Sector A').selectOption('DEMO-05');
  await page.getByLabel('Sector B').selectOption('DEMO-07');
  const countRow=compare.getByRole('row').filter({has:page.getByRole('rowheader',{name:'School records'})});
  await expect(countRow.getByRole('cell').last()).toHaveText('1');
  await page.getByLabel('School cycle',{exact:true}).selectOption('college');
  await expect(countRow.getByRole('cell').last()).toHaveText('3');
  await page.getByRole('link',{name:'School explorer'}).click();
  await expect(page.getByLabel('Starting sector')).toHaveValue('DEMO-07');
  expect(await page.locator('body').evaluate(el=>el.scrollWidth)).toBeLessThanOrEqual(390);
});
