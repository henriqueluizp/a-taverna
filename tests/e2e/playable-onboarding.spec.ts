import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const SCREENSHOT_DIR = path.resolve(process.cwd(), 'docs/screenshots');
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

function attachErrorCollector(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(`console.error: ${msg.text()}`);
    }
  });
  page.on('pageerror', (err) => {
    errors.push(`pageerror: ${err.message}`);
  });
  return errors;
}

test.describe('Partida Guiada Interativa (/tutorial-jogavel)', () => {
  test('percorre todos os 8 passos jogáveis até a vitória e captura screenshot sem erros', async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    // Entrada pelo Passo 1 do OnboardingModal na primeira visita
    await page.goto('/');
    const onboardingDialog = page.locator('[role="dialog"]');
    await expect(onboardingDialog).toBeVisible();
    await onboardingDialog.getByRole('button', { name: /Aprender jogando \(Partida guiada\)/i }).click();
    await expect(page).toHaveURL(/\/tutorial-jogavel$/);

    // Passo 1 — Conheça a Mesa e Suas Cartas
    await expect(page.getByText('Etapa 1 de 8', { exact: true })).toBeVisible();
    await expect(page.getByTestId('tutorial-player-coins')).toHaveText('3');
    // Clica na carta Ladina na mão para inspecionar detalhes
    await page.getByRole('button', { name: /Nyra, A Ladina/i }).click();
    const cardModal = page.locator('[role="dialog"]');
    await expect(cardModal).toBeVisible();
    await cardModal.getByRole('button', { name: /Entendi/i }).click();
    await expect(cardModal).toHaveCount(0);
    // Inicia o treino
    await page.getByRole('button', { name: /Entendi, começar!/i }).click();

    // Passo 2 — Ação Básica (Trabalhar)
    await expect(page.getByText('Etapa 2 de 8', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /Trabalhar/i }).click();

    // Passo 3 — Seu Primeiro Blefe (Mercador sem ter a carta!)
    await expect(page.getByText('Etapa 3 de 8', { exact: true })).toBeVisible();
    await expect(page.getByTestId('tutorial-player-coins')).toHaveText('4');
    await page.getByRole('button', { name: /Habilidades \/ Blefar/i }).click();
    await page.getByRole('button', { name: /Aldren — Mercador/i }).click();

    // Passo 4 — Defendendo-se com Bloqueio
    await expect(page.getByText('Etapa 4 de 8', { exact: true })).toBeVisible();
    await expect(page.getByTestId('tutorial-player-coins')).toHaveText('7');
    await expect(page.getByRole('heading', { name: /Morgana diz ser A Ladina/i })).toBeVisible();
    await page.getByRole('button', { name: /^Bloquear$/i }).click();

    // Passo 5 — Desmascarando um Blefe (Desafio!)
    await expect(page.getByText('Etapa 5 de 8', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Boris diz ser O Mercador/i })).toBeVisible();
    await expect(page.getByText('Suspeita: 65')).toBeVisible();
    await page.waitForTimeout(250);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, '08-playable-onboarding.png'),
      fullPage: false,
    });
    await page.getByRole('button', { name: /^Desafiar$/i }).click();

    // Passo 6 — Espionagem Real (Oráculo)
    await expect(page.getByText('Etapa 6 de 8', { exact: true })).toBeVisible();
    await expect(page.getByTestId('tutorial-player-coins')).toHaveText('8');
    await expect(page.getByText('Suspeita: 90')).toBeVisible();
    await page.getByRole('button', { name: /Morrigan — Oráculo/i }).click();
    await page.getByRole('button', { name: /Selecionar Morgana como alvo/i }).click();

    const oracleModal = page.locator('[role="dialog"]');
    await expect(oracleModal).toBeVisible();
    await expect(oracleModal.getByText(/Visão Secreta do Oráculo/i)).toBeVisible();
    await oracleModal.getByRole('button', { name: /Fechar e continuar/i }).click();
    await expect(oracleModal).toHaveCount(0);

    // Passo 7 — Golpe Final (Contratar Mercenário)
    await expect(page.getByText('Etapa 7 de 8', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /Contratar mercenário/i }).click();
    await page.getByRole('button', { name: /Selecionar Boris como alvo/i }).click();

    // Passo 8 — Vitória no Treino!
    const victoryDialog = page.locator('[role="dialog"]');
    await expect(victoryDialog).toBeVisible();
    await expect(victoryDialog.getByRole('heading', { name: /Vitória no Treino!/i })).toBeVisible();
    await expect(victoryDialog.getByRole('button', { name: /Jogar partida real contra bots/i })).toBeVisible();

    // Volta ao menu e confirma que onboardingCompleted = true (modal não reabre)
    await victoryDialog.getByRole('button', { name: /Voltar ao Menu/i }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('[role="dialog"]')).toHaveCount(0);

    // Confirma ponto de entrada no Menu Principal e em Como Jogar
    await expect(page.getByRole('link', { name: /Partida guiada/i })).toBeVisible();
    await page.getByRole('link', { name: /Como jogar/i }).first().click();
    await expect(page).toHaveURL(/\/como-jogar$/);
    await expect(page.getByRole('link', { name: /Iniciar partida guiada/i })).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('renderiza corretamente em celular (390x844) sem overflow horizontal nem sobreposição', async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await page.setViewportSize({ width: 390, height: 844 });

    await page.goto('/tutorial-jogavel');
    await expect(page.getByText('Etapa 1 de 8', { exact: true })).toBeVisible();

    const noHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    expect(noHorizontalOverflow).toBe(true);

    // Verifica que o painel do guia não sobrepõe o botão principal
    const guideBox = await page.getByLabel('Guia do Taverneiro').boundingBox();
    const startBtnBox = await page.getByRole('button', { name: /Entendi, começar!/i }).boundingBox();
    expect(guideBox).not.toBeNull();
    expect(startBtnBox).not.toBeNull();
    if (guideBox && startBtnBox) {
      expect(guideBox.y + guideBox.height).toBeLessThanOrEqual(startBtnBox.y + 2);
    }

    expect(errors).toEqual([]);
  });
});
