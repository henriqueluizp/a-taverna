import { expect, test, type Page } from '@playwright/test';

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

test.describe('Pacote 2: Modos de jogo, balões de fala, reações rápidas e modo espectador', () => {
  test('seleciona modo Caos no lobby, envia provocação rápida com balão na mesa e aceita 3º contexto como espectador sem vazar cartas', async ({
    browser,
  }) => {
    const contextA = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const contextB = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const contextC = await browser.newContext({ viewport: { width: 1280, height: 800 } });

    for (const ctx of [contextA, contextB, contextC]) {
      await ctx.addInitScript(() => {
        localStorage.setItem('taverna:settings', JSON.stringify({ onboardingCompleted: true }));
      });
    }

    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();
    const pageC = await contextC.newPage();

    const errorsA = attachErrorCollector(pageA);
    const errorsB = attachErrorCollector(pageB);
    const errorsC = attachErrorCollector(pageC);

    try {
      // 1. Alice cria sala sem bots
      await pageA.goto('/');
      await pageA.locator('#home-nickname').fill('Alice');
      await pageA.getByRole('button', { name: /Criar sala/i }).click();

      const createDialog = pageA.locator('[role="dialog"]');
      await expect(createDialog).toBeVisible();
      await createDialog.locator('#create-bots').selectOption('0');
      await createDialog.getByRole('button', { name: /Criar sala/i }).click();

      await expect(pageA).toHaveURL(/\/lobby\/[A-Z0-9]{6}$/);
      const roomCode = pageA.url().split('/lobby/')[1]!;

      // 2. Alice seleciona modo Caos no lobby
      const modeGroup = pageA.getByRole('radiogroup', { name: /Modo de jogo/i });
      await expect(modeGroup).toBeVisible();
      await modeGroup.getByRole('radio', { name: /Caos/i }).click();
      await expect(modeGroup.getByRole('radio', { name: /Caos/i })).toHaveAttribute(
        'aria-checked',
        'true',
      );

      // 3. Bruno entra no lobby e vê o modo Caos ativo
      await pageB.goto('/');
      await pageB.locator('#home-nickname').fill('Bruno');
      await pageB.getByRole('button', { name: /Entrar em sala/i }).click();
      const joinDialogB = pageB.locator('[role="dialog"]');
      await joinDialogB.locator('input[type="text"]').first().fill(roomCode);
      await joinDialogB.getByRole('button', { name: /Entrar na mesa/i }).click();

      await expect(pageB).toHaveURL(new RegExp(`/lobby/${roomCode}$`));
      await expect(
        pageB.getByRole('radiogroup', { name: /Modo de jogo/i }).getByRole('radio', { name: /Caos/i }),
      ).toHaveAttribute('aria-checked', 'true');

      // 4. Bruno marca pronto e Alice inicia a partida
      await pageB.getByRole('button', { name: /Marcar pronto/i }).click();
      await expect(pageA.getByRole('button', { name: /Iniciar partida/i })).toBeEnabled();
      await pageA.getByRole('button', { name: /Iniciar partida/i }).click();

      await expect(pageA).toHaveURL(new RegExp(`/game/${roomCode}$`));
      await expect(pageB).toHaveURL(new RegExp(`/game/${roomCode}$`));

      // Badge do modo Caos aparece na pílula da sala durante a partida
      await expect(pageA.getByTestId('game-mode-badge')).toContainText('Caos');
      await expect(pageB.getByTestId('game-mode-badge')).toContainText('Caos');

      // 5. Alice envia provocação rápida ("Duvido!") em 1 clique -> balão aparece na mesa de Alice e Bruno
      await pageA.getByRole('button', { name: /Reações rápidas/i }).click();
      const reactionsMenu = pageA.getByRole('menu', { name: /Provocações rápidas/i });
      await expect(reactionsMenu).toBeVisible();
      await reactionsMenu.getByRole('menuitem', { name: 'Duvido!' }).click();

      // Popover fecha e balão de fala aparece tanto para Alice quanto para Bruno
      await expect(reactionsMenu).toHaveCount(0);
      await expect(pageA.locator('[data-testid^="speech-bubble-"]').filter({ hasText: 'Duvido!' })).toBeVisible();
      await expect(pageB.locator('[data-testid^="speech-bubble-"]').filter({ hasText: 'Duvido!' })).toBeVisible();

      // 6. Clara entra na mesma sala em andamento -> entra como Espectadora sem vazamento de cartas
      await pageC.goto('/');
      await pageC.locator('#home-nickname').fill('Clara');
      await pageC.getByRole('button', { name: /Entrar em sala/i }).click();
      const joinDialogC = pageC.locator('[role="dialog"]');
      await joinDialogC.locator('input[type="text"]').first().fill(roomCode);
      await joinDialogC.getByRole('button', { name: /Entrar na mesa/i }).click();

      await expect(pageC).toHaveURL(new RegExp(`/game/${roomCode}$`));
      await expect(pageC.getByTestId('spectator-banner')).toBeVisible();
      await expect(pageC.getByTestId('spectator-banner')).toContainText(
        'Modo Espectador — assistindo ao vivo. Você entrará automaticamente na próxima partida!',
      );
      await expect(pageC.getByLabel('Mão de cartas secretas')).toHaveCount(0);

      // Verifica que nenhum estado privado vazou para o localStorage do espectador
      const storageC = await pageC.evaluate(() => JSON.stringify(localStorage));
      expect(storageC).not.toContain('"hand"');

      // Espectadora também consegue enviar reação rápida e ver seu balão
      await pageC.getByRole('button', { name: /Reações rápidas/i }).click();
      await pageC.getByRole('menuitem', { name: 'Tô de olho...' }).click();
      await expect(
        pageC.locator('[data-testid^="speech-bubble-"]').filter({ hasText: 'Tô de olho...' }),
      ).toBeVisible();

      expect(errorsA).toEqual([]);
      expect(errorsB).toEqual([]);
      expect(errorsC).toEqual([]);
    } finally {
      await contextA.close();
      await contextB.close();
      await contextC.close();
    }
  });
});
