import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createTestHarness, waitUntil, type TestHarness } from './helpers.js';

describe('Integração: Endpoints REST, Salas, Permissões e Segurança', () => {
  let harness: TestHarness | null = null;

  afterEach(async () => {
    if (harness) {
      await harness.cleanup();
      harness = null;
    }
  });

  it('expõe /api/health, /api/network, /api/qrcode (local) e /api/rooms', async () => {
    harness = await createTestHarness({ hostIp: '192.168.10.42' });

    const healthRes = await fetch(`${harness.baseUrl}/api/health`);
    expect(healthRes.status).toBe(200);
    const health = (await healthRes.json()) as {
      status: string;
      service: string;
      protocolVersion: number;
      activeRooms: number;
    };
    expect(health.status).toBe('ok');
    expect(health.service).toBe('a-taverna');
    expect(health.protocolVersion).toBe(1);
    expect(health.activeRooms).toBe(0);

    const netRes = await fetch(`${harness.baseUrl}/api/network`);
    expect(netRes.status).toBe(200);
    const net = (await netRes.json()) as {
      selectedHostIp: string;
      lanUrls: string[];
      interfaces: Array<{ address: string; url: string }>;
    };
    expect(net.selectedHostIp).toBe('192.168.10.42');
    expect(net.lanUrls.some((u) => u.includes('192.168.10.42'))).toBe(true);

    const qrJsonRes = await fetch(
      `${harness.baseUrl}/api/qrcode?url=${encodeURIComponent('http://192.168.10.42:3000')}`,
    );
    expect(qrJsonRes.status).toBe(200);
    const qrJson = (await qrJsonRes.json()) as { svg: string; dataUrl: string };
    expect(qrJson.svg).toContain('<svg');
    expect(qrJson.dataUrl).toMatch(/^data:image\/png;base64,/);

    const qrSvgRes = await fetch(
      `${harness.baseUrl}/api/qrcode?url=${encodeURIComponent('http://192.168.10.42:3000')}&format=svg`,
    );
    expect(qrSvgRes.status).toBe(200);
    expect(qrSvgRes.headers.get('content-type')).toContain('image/svg+xml');
    expect(await qrSvgRes.text()).toContain('<svg');

    const badQrRes = await fetch(`${harness.baseUrl}/api/qrcode?url=javascript:alert(1)`);
    expect(badQrRes.status).toBe(400);
  });

  it('cria, lista (públicas vs privadas), entra com senha, sai e gerencia bots', async () => {
    harness = await createTestHarness();
    const host = await harness.connectClient();
    const guest = await harness.connectClient();

    // Cria sala pública com senha
    const createAck = await host.emitAck('room:create', {
      nickname: 'Henrique',
      avatar: 'cavaleiro',
      settings: { password: 'segredo123', maxPlayers: 4 },
    });
    expect(createAck.ok).toBe(true);
    await waitUntil(() => host.lastRoomState !== null && host.sessionToken !== null);
    const publicCode = host.lastRoomState!.code;
    expect(publicCode).toMatch(/^[A-Z0-9]{6}$/);
    expect(host.lastRoomState!.settings.hasPassword).toBe(true);

    // Sala privada não aparece em /api/rooms nem em room:list
    const privateHost = await harness.connectClient();
    const privAck = await privateHost.emitAck('room:create', {
      nickname: 'Oculto',
      avatar: 'maga',
      settings: { isPrivate: true },
    });
    expect(privAck.ok).toBe(true);

    const roomsRes = await fetch(`${harness.baseUrl}/api/rooms`);
    const roomsBody = (await roomsRes.json()) as { rooms: Array<{ code: string; hasPassword: boolean }> };
    expect(roomsBody.rooms.map((r) => r.code)).toEqual([publicCode]);
    expect(roomsBody.rooms[0]?.hasPassword).toBe(true);

    // Tentativa de entrada com senha errada falha
    const wrongPassAck = await guest.emitAck('room:join', {
      code: publicCode,
      nickname: 'João',
      avatar: 'bardo',
      password: 'errada',
    });
    expect(wrongPassAck.ok).toBe(false);
    if (!wrongPassAck.ok) expect(wrongPassAck.code).toBe('WRONG_PASSWORD');

    // Entrada com senha correta funciona
    const joinAck = await guest.emitAck('room:join', {
      code: publicCode,
      nickname: 'João',
      avatar: 'bardo',
      password: 'segredo123',
    });
    expect(joinAck.ok).toBe(true);
    await waitUntil(() => host.lastRoomState?.members.length === 2);

    // Adicionar, editar e remover bot (apenas host)
    const guestBotAck = await guest.emitAck('bot:add', { difficulty: 'dificil' });
    expect(guestBotAck.ok).toBe(false);
    if (!guestBotAck.ok) expect(guestBotAck.code).toBe('FORBIDDEN');

    const addBotAck = await host.emitAck('bot:add', {
      difficulty: 'dificil',
      personality: 'detetive',
    });
    expect(addBotAck.ok).toBe(true);
    await waitUntil(() => host.lastRoomState?.members.length === 3);
    const botMember = host.lastRoomState!.members.find((m) => m.isBot)!;
    expect(botMember.botDifficulty).toBe('dificil');
    expect(botMember.botPersonality).toBe('detetive');

    const updateBotAck = await host.emitAck('bot:update', {
      botId: botMember.id,
      difficulty: 'mestre',
      personality: 'mentiroso',
    });
    expect(updateBotAck.ok).toBe(true);
    await waitUntil(
      () =>
        host.lastRoomState?.members.find((m) => m.id === botMember.id)?.botDifficulty === 'mestre',
    );

    const removeBotAck = await host.emitAck('bot:remove', { botId: botMember.id });
    expect(removeBotAck.ok).toBe(true);
    await waitUntil(() => host.lastRoomState?.members.length === 2);

    // Saída do convidado
    const leaveAck = await guest.emitAck('room:leave', {});
    expect(leaveAck.ok).toBe(true);
    await waitUntil(() => host.lastRoomState?.members.length === 1);
  });

  it('expulsa jogador pelo anfitrião e transfere host manual e automaticamente ao desconectar', async () => {
    harness = await createTestHarness();
    const host = await harness.connectClient();
    const p2 = await harness.connectClient();
    const p3 = await harness.connectClient();

    await host.emitAck('room:create', { nickname: 'Host', avatar: 'cavaleiro' });
    await waitUntil(() => host.lastRoomState !== null);
    const code = host.lastRoomState!.code;

    await p2.emitAck('room:join', { code, nickname: 'Segundo', avatar: 'bardo' });
    await p3.emitAck('room:join', { code, nickname: 'Terceiro', avatar: 'elfa' });
    await waitUntil(() => host.lastRoomState?.members.length === 3);

    // Expulsa p3
    const kickedErrorPromise = p3.waitForEvent('room:error');
    const kickAck = await host.emitAck('room:kick', { playerId: p3.playerId! });
    expect(kickAck.ok).toBe(true);
    const kickedErr = await kickedErrorPromise;
    expect(kickedErr.code).toBe('FORBIDDEN');
    await waitUntil(() => host.lastRoomState?.members.length === 2);

    // Transfere host manualmente para p2
    const transferAck = await host.emitAck('room:transfer-host', { playerId: p2.playerId! });
    expect(transferAck.ok).toBe(true);
    await waitUntil(
      () => p2.lastRoomState?.members.find((m) => m.id === p2.playerId)?.isHost === true,
    );

    // Desconecta p2 (novo host) -> host volta automaticamente para o outro humano conectado
    await p2.disconnect();
    await waitUntil(
      () => host.lastRoomState?.members.find((m) => m.id === host.playerId)?.isHost === true,
    );
  });

  it('sanitiza mensagens de chat contra XSS e aplica rate limit', async () => {
    harness = await createTestHarness({ rateLimitPerSecond: 5 });
    const host = await harness.connectClient();
    await host.emitAck('room:create', { nickname: 'Alice', avatar: 'maga' });
    await waitUntil(() => host.lastRoomState !== null);

    const chatPromise = host.waitForEvent('chat:message');
    const ack = await host.emitAck('chat:send', { text: '<script>alert("xss")</script> Olá!' });
    expect(ack.ok).toBe(true);
    const msg = await chatPromise;
    expect(msg.text).not.toContain('<script>');
    expect(msg.text).toContain('&lt;script&gt;');

    // Dispara rajada acima do rateLimitPerSecond=5
    const results = await Promise.all([
      host.emitAck('room:list', {}),
      host.emitAck('room:list', {}),
      host.emitAck('room:list', {}),
      host.emitAck('room:list', {}),
      host.emitAck('room:list', {}),
      host.emitAck('room:list', {}),
    ]);
    expect(results.some((r) => !r.ok && r.code === 'RATE_LIMITED')).toBe(true);
  });

  it('serve index.html em GET / e rotas SPA quando staticDir existe e mantém 404 em /api/*', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'taverna-static-'));
    try {
      const html = '<!doctype html><html><body><div id="root">A Taverna</div></body></html>';
      fs.writeFileSync(path.join(tmpDir, 'index.html'), html, 'utf8');
      fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
      fs.writeFileSync(path.join(tmpDir, 'assets', 'app.js'), 'console.log("taverna");', 'utf8');

      harness = await createTestHarness({ staticDir: tmpDir });

      const rootRes = await fetch(`${harness.baseUrl}/`);
      expect(rootRes.status).toBe(200);
      expect(rootRes.headers.get('content-type')).toContain('text/html');
      expect(await rootRes.text()).toContain('A Taverna');

      for (const spaPath of ['/como-jogar', '/ranking', '/sala/ABC123']) {
        const spaRes = await fetch(`${harness.baseUrl}${spaPath}`);
        expect(spaRes.status).toBe(200);
        expect(spaRes.headers.get('content-type')).toContain('text/html');
        expect(await spaRes.text()).toContain('A Taverna');
      }

      const assetRes = await fetch(`${harness.baseUrl}/assets/app.js`);
      expect(assetRes.status).toBe(200);
      expect(await assetRes.text()).toContain('taverna');

      const missingApiRes = await fetch(`${harness.baseUrl}/api/inexistente`);
      expect(missingApiRes.status).toBe(404);
      const missingApiBody = (await missingApiRes.json()) as { code: string };
      expect(missingApiBody.code).toBe('NOT_FOUND');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('resolve automaticamente apps/web/dist mesmo quando process.cwd() é apps/server', async () => {
    const originalCwd = process.cwd();
    const serverDir = path.resolve(originalCwd, 'apps/server');
    const webDistIndex = path.resolve(originalCwd, 'apps/web/dist/index.html');
    if (!fs.existsSync(webDistIndex)) {
      return;
    }

    process.chdir(serverDir);
    try {
      harness = await createTestHarness({ staticDir: undefined });

      const rootRes = await fetch(`${harness.baseUrl}/`);
      expect(rootRes.status).toBe(200);
      expect(rootRes.headers.get('content-type')).toContain('text/html');
      expect((await rootRes.text()).toLowerCase()).toContain('<!doctype html>');

      const spaRes = await fetch(`${harness.baseUrl}/como-jogar`);
      expect(spaRes.status).toBe(200);
      expect((await spaRes.text()).toLowerCase()).toContain('<!doctype html>');

      const missingApiRes = await fetch(`${harness.baseUrl}/api/inexistente`);
      expect(missingApiRes.status).toBe(404);
    } finally {
      process.chdir(originalCwd);
    }
  });
});
