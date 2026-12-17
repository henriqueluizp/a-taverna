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

/** Resolve modais de evento da taverna ou escolha obrigatória de perda de influência. */
async function resolveChoiceIfOpen(page: Page): Promise<boolean> {
  const continueEventBtn = page.getByRole('button', { name: /Continuar partida/i });
  if (await continueEventBtn.isVisible().catch(() => false)) {
    await continueEventBtn.click();
    return true;
  }

  const confirmBtn = page.getByRole('button', { name: /Confirmar escolha/i });
  if (!(await confirmBtn.isVisible().catch(() => false))) return false;
  const dialog = page.locator('[role="dialog"]');
  const cardButtons = dialog.locator('button').filter({ hasNotText: /Confirmar escolha|Fechar/i });
  const count = await cardButtons.count();
  if (count > 0) {
    await cardButtons.first().click();
  }
  if (await confirmBtn.isEnabled().catch(() => false)) {
    await confirmBtn.click();
    return true;
  }
  return false;
}

test.describe('Multiplayer real (múltiplos BrowserContext), privacidade, ranking e mobile', () => {
  test('2 humanos em contextos isolados jogam partida completa, validam privacidade e persistem no ranking', async ({
    browser,
  }) => {
    const contextA = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const contextB = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await contextA.addInitScript(() => {
      localStorage.setItem('taverna:settings', JSON.stringify({ onboardingCompleted: true }));
    });
    await contextB.addInitScript(() => {
      localStorage.setItem('taverna:settings', JSON.stringify({ onboardingCompleted: true }));
    });
    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();

    const errorsA = attachErrorCollector(pageA);
    const errorsB = attachErrorCollector(pageB);

    try {
      // Jogador A acessa e cria sala pública sem bots (para duelo rápido e determinístico de 2 humanos)
      await pageA.goto('/');
      await pageA.locator('#home-nickname').fill('Alice');
      await pageA.getByRole('button', { name: /Criar sala/i }).click();

      const createDialog = pageA.locator('[role="dialog"]');
      await expect(createDialog).toBeVisible();
      await createDialog.locator('#create-bots').selectOption('0');
      await createDialog.getByRole('button', { name: /Criar sala/i }).click();

      await expect(pageA).toHaveURL(/\/lobby\/[A-Z0-9]{6}$/);
      const roomCode = pageA.url().split('/lobby/')[1]!;
      expect(roomCode).toMatch(/^[A-Z0-9]{6}$/);

      // Abre modal QR Code LAN e captura screenshot
      await pageA.getByRole('button', { name: /QR Code LAN/i }).click();
      await expect(pageA.locator('[role="dialog"] img[alt*="QR"]')).toBeVisible();
      await pageA.waitForTimeout(250);
      await pageA.screenshot({
        path: path.join(SCREENSHOT_DIR, '02-lobby-qrcode.png'),
        fullPage: false,
      });
      // Fecha modal QR Code
      await pageA.keyboard.press('Escape');
      await expect(pageA.locator('[role="dialog"]')).toHaveCount(0);

      // Jogador B entra na sala pelo código em contexto completamente isolado
      await pageB.goto('/');
      await pageB.locator('#home-nickname').fill('Bruno');
      await pageB.getByRole('button', { name: /Entrar em sala/i }).click();

      const joinDialog = pageB.locator('[role="dialog"]');
      await expect(joinDialog).toBeVisible();
      await joinDialog.locator('input[type="text"]').first().fill(roomCode);
      await joinDialog.getByRole('button', { name: /Entrar/i }).click();

      await expect(pageB).toHaveURL(new RegExp(`/lobby/${roomCode}$`));
      await expect(pageA.getByText('Bruno')).toBeVisible();
      await expect(pageB.getByText('Alice')).toBeVisible();

      // Troca de mensagens no chat do lobby
      const chatInputA = pageA.locator('input[placeholder*="mensagem" i]');
      await chatInputA.fill('Boa sorte na taverna, Bruno!');
      await chatInputA.press('Enter');
      await expect(pageB.getByText('Boa sorte na taverna, Bruno!')).toBeVisible();

      const chatInputB = pageB.locator('input[placeholder*="mensagem" i]');
      await chatInputB.fill('Preparado para o blefe, Alice!');
      await chatInputB.press('Enter');
      await expect(pageA.getByText('Preparado para o blefe, Alice!')).toBeVisible();

      // Bruno marca pronto e Alice inicia a partida
      await pageB.getByRole('button', { name: /Marcar pronto/i }).click();
      await expect(pageA.getByRole('button', { name: /Iniciar partida/i })).toBeEnabled();
      await pageA.getByRole('button', { name: /Iniciar partida/i }).click();

      await expect(pageA).toHaveURL(new RegExp(`/game/${roomCode}$`));
      await expect(pageB).toHaveURL(new RegExp(`/game/${roomCode}$`));

      // Verifica privacidade estrita: cada jogador vê apenas suas próprias 3 cartas na mão
      // e nenhum dado privado do adversário aparece no DOM ou no localStorage
      const handA = pageA.getByLabel('Mão de cartas secretas');
      const handB = pageB.getByLabel('Mão de cartas secretas');
      await expect(handA).toBeVisible();
      await expect(handB).toBeVisible();
      await expect(handA.locator('button')).toHaveCount(3);
      await expect(handB.locator('button')).toHaveCount(3);

      const storageA = await pageA.evaluate(() => JSON.stringify(localStorage));
      const storageB = await pageB.evaluate(() => JSON.stringify(localStorage));
      expect(storageA).not.toContain('"hand"');
      expect(storageB).not.toContain('"hand"');

      // Executa uma interação real de Explorar + Bloquear + Desafiar bloqueio para exercitar blefe/reações
      // Depois joga turnos até o encerramento completo da partida!
      let testedReactionFlow = false;
      const matchDeadline = Date.now() + 75_000;

      while (Date.now() < matchDeadline) {
        const summaryVisibleA = await pageA
          .getByText(/Fim de partida|Vitória|Pódio/i)
          .first()
          .isVisible()
          .catch(() => false);
        const summaryVisibleB = await pageB
          .getByText(/Fim de partida|Vitória|Pódio/i)
          .first()
          .isVisible()
          .catch(() => false);
        if (summaryVisibleA && summaryVisibleB) {
          break;
        }

        // 1. Resolve modais de evento ou escolha obrigatória em ambos os lados
        if (await resolveChoiceIfOpen(pageA)) {
          await pageA.waitForTimeout(60);
          continue;
        }
        if (await resolveChoiceIfOpen(pageB)) {
          await pageB.waitForTimeout(60);
          continue;
        }

        // 2. Resolve janelas de reação
        let reacted = false;
        for (const p of [pageA, pageB]) {
          // Na primeira reação de bloqueio de Explorar, testa bloquear e depois desafiar!
          const blockGuardBtn = p.getByRole('button', { name: /Bloquear como O Guardião/i });
          if (!testedReactionFlow && (await blockGuardBtn.isVisible().catch(() => false))) {
            await blockGuardBtn.click();
            reacted = true;
            await p.waitForTimeout(60);
            continue;
          }

          const challengeBlockBtn = p.getByRole('button', { name: /Desafiar bloqueio/i });
          if (!testedReactionFlow && (await challengeBlockBtn.isVisible().catch(() => false))) {
            await challengeBlockBtn.click();
            testedReactionFlow = true;
            reacted = true;
            await p.waitForTimeout(60);
            continue;
          }

          const passBtn = p.getByRole('button', { name: /Aceitar \/ Passar/i });
          if (await passBtn.isVisible().catch(() => false)) {
            await passBtn.click();
            reacted = true;
            await p.waitForTimeout(60);
          }
        }
        if (reacted) continue;

        // 3. No turno ativo: primeiro turno usa Explorar (para testar bloqueio+desafio);
        // depois alterna para Habilidades -> Vesper (Assassina, 3 moedas) ou Aldren (Mercador, +3 moedas)
        // para encerrar a partida rapidamente em ~5 turnos.
        for (const p of [pageA, pageB]) {
          // Se já estamos na tela de seleção de alvo
          const targetButtons = p
            .locator('button')
            .filter({ hasText: /\(\d+ moedas • \d+ cartas?\)/ });
          if ((await targetButtons.count()) > 0 && (await targetButtons.first().isVisible())) {
            await targetButtons.first().click();
            await p.waitForTimeout(60);
            continue;
          }

          // Verifica se é o turno deste jogador
          const isTurn = await p
            .getByText(/Seu turno — escolha uma ação/i)
            .isVisible()
            .catch(() => false);
          if (!isTurn) continue;

          if (!testedReactionFlow) {
            const explorarBtn = p.getByRole('button', { name: /Explorar/i }).first();
            if (await explorarBtn.isEnabled().catch(() => false)) {
              await explorarBtn.click();
              await p.waitForTimeout(60);
              continue;
            }
          }

          const mercBtn = p.getByRole('button', { name: /Contratar mercenário/i }).first();
          if (
            (await mercBtn.isVisible().catch(() => false)) &&
            (await mercBtn.isEnabled().catch(() => false))
          ) {
            await mercBtn.click();
            await p.waitForTimeout(60);
            continue;
          }

          // Abre aba de Habilidades / Blefar para usar Vesper (Assassina, 3 moedas) ou Aldren (Mercador, +3 moedas)
          const abilitiesTab = p.getByRole('button', { name: /Habilidades \/ Blefar/i });
          if (await abilitiesTab.isVisible().catch(() => false)) {
            await abilitiesTab.click();
          }

          const assassinBtn = p
            .locator('button')
            .filter({ hasText: /A Assassina/ })
            .filter({ hasText: /alvo perde 1 carta/ })
            .first();
          if (
            (await assassinBtn.isVisible().catch(() => false)) &&
            (await assassinBtn.isEnabled().catch(() => false))
          ) {
            await assassinBtn.click();
            await p.waitForTimeout(60);
            continue;
          }

          const merchantBtn = p
            .locator('button')
            .filter({ hasText: /O Mercador/ })
            .filter({ hasText: /\+3 moedas/ })
            .first();
          if (
            (await merchantBtn.isVisible().catch(() => false)) &&
            (await merchantBtn.isEnabled().catch(() => false))
          ) {
            await merchantBtn.click();
            await p.waitForTimeout(60);
            continue;
          }
        }

        await pageA.waitForTimeout(60);
      }

      expect(testedReactionFlow).toBe(true);
      await expect(pageA.getByText(/Fim de partida|Vitória|Pódio/i).first()).toBeVisible();
      await expect(pageB.getByText(/Fim de partida|Vitória|Pódio/i).first()).toBeVisible();

      // Valida persistência real no Ranking após encerramento da partida competitiva entre humanos
      await pageA.goto('/ranking');
      await expect(pageA.getByRole('heading', { level: 1 })).toBeVisible();
      // Aguarda carregar ranking e verifica Alice ou Bruno presentes
      await expect(pageA.getByText(/Alice|Bruno/).first()).toBeVisible();
      await pageA.waitForTimeout(300);
      await pageA.screenshot({
        path: path.join(SCREENSHOT_DIR, '05-ranking.png'),
        fullPage: false,
      });

      expect(errorsA).toEqual([]);
      expect(errorsB).toEqual([]);
    } finally {
      await contextA.close();
      await contextB.close();
    }
  });

  test('responsividade mobile (390x844) no Menu, Lobby e Mesa de Partida sem overflow horizontal', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    await context.addInitScript(() => {
      localStorage.setItem('taverna:settings', JSON.stringify({ onboardingCompleted: true }));
    });
    const page = await context.newPage();
    const errors = attachErrorCollector(page);

    try {
      // Menu mobile
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'A Taverna' })).toBeVisible();
      const homeOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(homeOverflow).toBeLessThanOrEqual(2);

      // Valida Onboarding no mobile (390x844) sem overflow horizontal
      await page.getByRole('button', { name: /Guia rápido/i }).click();
      await expect(page.locator('[role="dialog"]')).toBeVisible();
      const onboardingOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(onboardingOverflow).toBeLessThanOrEqual(2);
      await page.getByRole('button', { name: /Pular tutorial/i }).click();
      await expect(page.locator('[role="dialog"]')).toHaveCount(0);

      // Jogar contra bots -> Lobby mobile
      await page.locator('#home-nickname').fill('MobileHero');
      await page.getByRole('button', { name: /Jogar contra bots/i }).click();
      await expect(page).toHaveURL(/\/lobby\/[A-Z0-9]{6}$/);
      const lobbyOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(lobbyOverflow).toBeLessThanOrEqual(2);

      // Inicia partida -> Mesa mobile
      await page.getByRole('button', { name: /Iniciar partida/i }).click();
      await expect(page).toHaveURL(/\/game\/[A-Z0-9]{6}$/);
      await expect(page.locator('canvas')).toBeVisible();
      await page.waitForTimeout(500);

      const gameOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(gameOverflow).toBeLessThanOrEqual(2);

      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, '04-game-mobile.png'),
        fullPage: false,
      });

      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  });
});
