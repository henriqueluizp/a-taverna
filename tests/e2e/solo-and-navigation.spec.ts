import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const SCREENSHOT_DIR = path.resolve(process.cwd(), 'docs/screenshots');
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

function attachErrorCollector(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      // 404 esperado de /api/players/me antes de o visitante participar de qualquer sala
      if (text.includes('404 (Not Found)') && page.url().includes('/ranking')) {
        return;
      }
      errors.push(`console.error: ${text}`);
    }
  });
  page.on('pageerror', (err) => {
    errors.push(`pageerror: ${err.message}`);
  });
  return errors;
}

test.describe('Navegação, Configurações, Tutorial, Ranking e Partida Solo contra Bots', () => {
  test('percorre todas as telas, testa configurações e joga turnos reais contra bots sem erros', async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    // 1. Primeira visita ao Menu principal: Onboarding abre automaticamente
    await page.goto('/');
    const onboardingDialog = page.locator('[role="dialog"]');
    await expect(onboardingDialog).toBeVisible();
    await expect(onboardingDialog.getByText('Passo 1 de 6')).toBeVisible();
    await expect(onboardingDialog.getByRole('heading', { name: 'Bem-vindo à Taverna' })).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, '07-onboarding.png'),
      fullPage: false,
    });

    // Navega pelas 6 etapas (botão Próximo e teclado ArrowRight)
    await onboardingDialog.getByRole('button', { name: /Próximo/i }).click();
    await expect(onboardingDialog.getByText('Passo 2 de 6')).toBeVisible();
    await expect(onboardingDialog.getByRole('heading', { name: /Cartas = Suas Vidas/i })).toBeVisible();

    await page.keyboard.press('ArrowRight');
    await expect(onboardingDialog.getByText('Passo 3 de 6')).toBeVisible();
    await expect(onboardingDialog.getByRole('heading', { name: /Ações Básicas/i })).toBeVisible();

    await onboardingDialog.getByRole('button', { name: /Próximo/i }).click();
    await expect(onboardingDialog.getByText('Passo 4 de 6')).toBeVisible();
    await expect(onboardingDialog.getByRole('heading', { name: /Blefe, Desafio e Bloqueio/i })).toBeVisible();

    await onboardingDialog.getByRole('button', { name: /Próximo/i }).click();
    await expect(onboardingDialog.getByText('Passo 5 de 6')).toBeVisible();
    await expect(onboardingDialog.getByRole('heading', { name: /Os 8 Personagens/i })).toBeVisible();

    await onboardingDialog.getByRole('button', { name: /Próximo/i }).click();
    await expect(onboardingDialog.getByText('Passo 6 de 6')).toBeVisible();
    await expect(onboardingDialog.getByRole('heading', { name: /Jogue Agora/i })).toBeVisible();

    // Conclui o onboarding
    await onboardingDialog.getByRole('button', { name: /Começar no Menu/i }).click();
    await expect(onboardingDialog).toHaveCount(0);

    // Recarrega e confirma que não reaparece automaticamente
    await page.reload();
    await expect(page.getByRole('heading', { name: 'A Taverna' })).toBeVisible();
    await expect(page.locator('[role="dialog"]')).toHaveCount(0);

    // Confirma que o botão "Guia rápido" reabre o onboarding e Escape fecha
    await page.getByRole('button', { name: /Guia rápido/i }).click();
    await expect(onboardingDialog).toBeVisible();
    await expect(onboardingDialog.getByText('Passo 1 de 6')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(onboardingDialog).toHaveCount(0);

    await expect(page.getByRole('button', { name: /Jogar contra bots/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Criar sala/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Entrar em sala/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Encontrar salas/i })).toBeVisible();

    // Define apelido e aguarda assets/logo carregarem
    const nickInput = page.locator('#home-nickname');
    await nickInput.fill('Henrique');
    await page.waitForTimeout(300);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, '01-home-desktop.png'),
      fullPage: true,
    });

    // 2. Como jogar (Tutorial)
    await page.getByRole('link', { name: /Como jogar/i }).first().click();
    await expect(page).toHaveURL(/\/como-jogar$/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForTimeout(250);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, '06-tutorial.png'),
      fullPage: false,
    });

    // 3. Configurações (volume + mute + movimento reduzido)
    await page.getByRole('link', { name: /Configurações/i }).first().click();
    await expect(page).toHaveURL(/\/configuracoes$/);
    await expect(page.getByRole('heading', { name: /Configurações/i })).toBeVisible();

    // Testa controles de volume e mudo
    const musicSlider = page.locator('#vol-music');
    await expect(musicSlider).toBeVisible();
    await musicSlider.fill('40');
    const muteMusicBtn = page.getByRole('button', { name: /Silenciar Música da taverna/i });
    await muteMusicBtn.click();
    await expect(page.getByRole('button', { name: /Ativar Música da taverna/i })).toBeVisible();

    // Testa movimento reduzido
    const reducedMotionCheckbox = page.getByRole('checkbox', {
      name: /Reduzir movimentos e animações/i,
    });
    await reducedMotionCheckbox.check();
    await expect(reducedMotionCheckbox).toBeChecked();
    await expect(page.locator('html')).toHaveClass(/reduced-motion/);
    await reducedMotionCheckbox.uncheck();
    await expect(page.locator('html')).not.toHaveClass(/reduced-motion/);

    await page.getByRole('button', { name: /Confirmar preferências/i }).click();

    // 4. Ranking (visão inicial)
    await page.getByRole('link', { name: /Ranking/i }).first().click();
    await expect(page).toHaveURL(/\/ranking$/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForTimeout(300);

    // 5. Voltar ao menu e clicar em "Jogar contra bots"
    await page.goto('/');
    await page.getByRole('button', { name: /Jogar contra bots/i }).click();
    await expect(page).toHaveURL(/\/lobby\/[A-Z0-9]{6}$/);
    await expect(page.getByText(/Participantes à mesa/i)).toBeVisible();

    // Inicia partida contra 3 bots
    const startBtn = page.getByRole('button', { name: /Iniciar partida/i });
    await expect(startBtn).toBeEnabled();
    await startBtn.click();
    await expect(page).toHaveURL(/\/game\/[A-Z0-9]{6}$/);
    await expect(page.locator('canvas')).toBeVisible();
    await expect(page.getByRole('button', { name: /Guia rápido de como jogar/i })).toBeVisible();

    // Aguarda mesa renderizar e captura screenshot da partida desktop
    await page.waitForTimeout(500);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, '03-game-desktop.png'),
      fullPage: false,
    });

    // Joga alguns turnos/reações reais sem erros
    let actionsTaken = 0;
    const deadline = Date.now() + 20_000;
    while (actionsTaken < 2 && Date.now() < deadline) {
      // Se aparecer modal de escolha obrigatória (perder influência)
      const confirmChoiceBtn = page.getByRole('button', { name: /Confirmar escolha/i });
      if (await confirmChoiceBtn.isVisible().catch(() => false)) {
        const modal = page.locator('[role="dialog"]');
        await modal.locator('button').first().click();
        if (await confirmChoiceBtn.isEnabled().catch(() => false)) {
          await confirmChoiceBtn.click();
        }
        await page.waitForTimeout(150);
        continue;
      }

      // Se aparecer janela de reação
      const passBtn = page.getByRole('button', { name: /Aceitar \/ Passar/i });
      if (await passBtn.isVisible().catch(() => false)) {
        await passBtn.click();
        await page.waitForTimeout(150);
        continue;
      }

      // Se for nosso turno, executa Trabalhar ou Contratar mercenário
      const trabalharBtn = page.getByRole('button', { name: /Trabalhar/i }).first();
      if (
        (await trabalharBtn.isVisible().catch(() => false)) &&
        (await trabalharBtn.isEnabled().catch(() => false))
      ) {
        await trabalharBtn.click();
        actionsTaken += 1;
        await page.waitForTimeout(300);
        continue;
      }

      await page.waitForTimeout(200);
    }

    expect(actionsTaken).toBeGreaterThanOrEqual(1);
    expect(errors).toEqual([]);
  });
});
