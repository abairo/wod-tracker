import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

async function beginRounds(page: Page) {
  await page.getByRole('button', { name: 'Iniciar Murph' }).click();
  await page.clock.runFor(10_200);
  await page.getByRole('button', { name: 'Concluir corrida' }).click();
  await page.clock.runFor(700);
  await expect(page.getByRole('heading', { name: '0 / 20' })).toBeVisible();
}

test('início imediato abre a corrida e preserva o cronômetro ao recarregar', async ({ page }) => {
  const initialTime = Date.UTC(2026, 11, 16, 12);
  await page.clock.install({ time: initialTime });
  await page.clock.pauseAt(initialTime + 1000);
  await page.goto('/');

  const immediate = page.getByRole('checkbox', { name: 'Iniciar imediatamente' });
  await expect(immediate).not.toBeChecked();
  await immediate.check();
  await page.getByRole('button', { name: 'Iniciar Murph' }).click();
  await expect(page.getByRole('heading', { name: 'Corrida inicial' })).toBeVisible();
  await expect(page.getByTestId('total-time')).toHaveText('00:00');

  await page.clock.runFor(3500);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Corrida inicial' })).toBeVisible();
  await expect(page.getByTestId('total-time')).toHaveText('00:03');
});

test('Murph completo offline, com reabertura, desfazer e exportações', async ({ page, context }) => {
  await page.clock.install();
  await page.setViewportSize({ width: 360, height: 680 });
  const externalRequests: string[] = [];
  context.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.hostname !== '127.0.0.1') externalRequests.push(url.href);
  });
  await page.goto('/');
  await expect(page.getByText('Pronto offline')).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: 'Plano B' }).click();
  await beginRounds(page);
  const nextPlan = page.getByRole('group', { name: 'Plano do próximo round' });
  await expect(nextPlan.getByRole('button', { name: 'Plano B', pressed: true })).toBeVisible();
  await nextPlan.getByRole('button', { name: 'Plano A' }).click();
  await expect(nextPlan.getByRole('button', { name: 'Plano A', pressed: true })).toBeVisible();
  await expect(page.getByRole('group', { name: /^Round 1 ·/ }).getByRole('button', { name: 'Plano B', pressed: true })).toBeVisible();
  await page.getByRole('button', { name: 'Concluir round' }).dblclick();
  await expect(page.getByRole('heading', { name: '1 / 20' })).toBeVisible();
  const beforeReload = await page.getByTestId('total-time').innerText();
  await page.clock.runFor(5_000);
  await page.reload();
  await expect(page.getByRole('heading', { name: '1 / 20' })).toBeVisible();
  await expect(page.getByTestId('total-time')).not.toHaveText(beforeReload);
  await expect(page.getByRole('group', { name: /^Round 2 ·/ }).getByRole('button', { name: 'Plano A', pressed: true })).toBeVisible();

  for (let index = 2; index <= 20; index++) {
    if (index === 20) await expect(nextPlan).toHaveCount(0);
    await page.getByRole('button', { name: 'Concluir round' }).click();
    await page.clock.runFor(700);
  }
  await expect(page.getByRole('heading', { name: 'Corrida final' })).toBeVisible();
  await page.getByRole('button', { name: 'Desfazer último round' }).click();
  await expect(page.getByRole('heading', { name: '19 / 20' })).toBeVisible();
  await page.clock.runFor(700);
  await page.getByRole('button', { name: 'Concluir round' }).click();
  await page.clock.runFor(700);
  await page.getByRole('button', { name: 'Finalizar treino' }).click();
  await expect(page.getByRole('heading', { name: 'Treino concluído' })).toBeVisible();
  await expect(page.getByText('19 rounds', { exact: true })).toBeVisible();
  await expect(page.getByText('1 round', { exact: true })).toBeVisible();

  const [jsonDownload] = await Promise.all([
    page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar JSON' }).click(),
  ]);
  const jsonPath = await jsonDownload.path();
  expect(jsonPath).toBeTruthy();
  const json = JSON.parse(await readFile(jsonPath, 'utf8'));
  expect(json.schemaVersion).toBe(1);
  expect(json.session.stageResults[1].rounds).toHaveLength(20);
  expect(json.session.stageResults[1].rounds[0].strategyId).toBe('plan_b');

  const [csvDownload] = await Promise.all([
    page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar CSV' }).click(),
  ]);
  const csvPath = await csvDownload.path();
  expect(csvPath).toBeTruthy();
  const csv = await readFile(csvPath, 'utf8');
  expect(csv.trim().split('\r\n')).toHaveLength(21);
  expect(externalRequests).toEqual([]);
});

test('rodadas em retrato e paisagem, com feedback visual e tátil', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'vibrate', {
      configurable: true,
      value: () => { document.documentElement.dataset.vibrated = 'true'; return true; },
    });
  });
  await page.clock.install();
  await page.setViewportSize({ width: 360, height: 680 });
  await page.goto('/');
  await beginRounds(page);
  for (const [width, height] of [[360, 680], [680, 360], [768, 1024], [1280, 800]]) {
    await page.setViewportSize({ width, height });
    const button = page.getByRole('button', { name: 'Concluir round' });
    const bounds = await button.boundingBox();
    expect(bounds?.height).toBeGreaterThanOrEqual(80);
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.getByRole('button', { name: 'Concluir round' }).click();
  await expect(page.getByRole('status')).toHaveText('Round 1 registrado.');
  await expect(page.locator('html')).toHaveAttribute('data-vibrated', 'true');
});

test('confirmar abandono e reinício, cancelar cronômetro e bloquear outra aba', async ({ page, context }) => {
  await page.clock.install();
  await page.goto('/');
  const second = await context.newPage();
  await second.goto('/');
  await page.getByRole('button', { name: 'Iniciar Murph' }).click();
  await expect(second.getByRole('alert')).toContainText('O treino mudou em outra aba');
  await expect(second.getByRole('button', { name: 'Iniciar Murph' })).toBeDisabled();
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await page.getByRole('button', { name: 'Iniciar Murph' }).click();
  await page.clock.runFor(10_200);
  await expect(page.getByRole('heading', { name: 'Corrida inicial' })).toBeVisible();
  await page.getByLabel('Opções do treino').click();
  await page.getByRole('button', { name: 'Reiniciar treino' }).click();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByRole('heading', { name: 'Murph' })).toBeVisible();
  await page.getByLabel('Opções do treino').click();
  await page.getByRole('button', { name: 'Abandonar treino' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByRole('timer')).toBeVisible();
  await page.getByLabel('Opções do treino').click();
  await page.getByRole('button', { name: 'Abandonar treino' }).click();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByRole('button', { name: 'Iniciar Murph' })).toBeEnabled();
});

test('falha de gravação mantém o round em memória e permite nova tentativa', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  await beginRounds(page);
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      Storage.prototype.setItem = write;
      if (name === 'wod-tracker:active-session') throw new DOMException('quota', 'QuotaExceededError');
      write.call(this, name, value);
    };
  });
  await page.getByRole('button', { name: 'Concluir round' }).click();
  await expect(page.getByRole('alert')).toContainText('Falha ao salvar');
  await expect(page.getByRole('heading', { name: '1 / 20' })).toBeVisible();
  await page.getByRole('button', { name: 'Tentar salvar' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: '1 / 20' })).toBeVisible();
});
