# Segurança — A Taverna

Mesmo projetado para execução em rede local (LAN), o sistema aplica práticas defensivas compatíveis com futura hospedagem pública:

1. **Servidor Autoritativo**: nenhuma decisão de regra, moeda, carta, tempo ou sorteio é confiada ao cliente.
2. **Identidade e Sessão**:
   - Identidade do jogador deriva exclusivamente do token de sessão/dispositivo validado no servidor — nunca de `playerId` enviado no payload.
   - Tokens são gerados com `crypto.randomBytes` e armazenados no SQLite apenas como hash com segredo (`SESSION_SECRET`).
   - Apenas uma conexão ativa pode controlar um jogador por vez.
3. **Segregação de Dados Privados**:
   - `PublicGameState` nunca contém cartas ocultas.
   - `PrivateGameState` é enviado exclusivamente ao socket autenticado do dono.
   - Logs estruturados (Pino) e eventos de espectadores nunca registram cartas secretas ou tokens.
4. **Validação e Resiliência**:
   - Todo payload Client → Server é validado por schemas Zod (`@taverna/protocol`).
   - Idempotência por `actionId` e rejeição de `stateVersion` desatualizado.
   - Rate limit por socket (`GAME_CONFIG.rateLimit.eventsPerSecond = 10`).
   - Chat limitado em tamanho (`200` chars), intervalo mínimo (`800ms`) e sanitizado contra XSS (renderização segura sem `dangerouslySetInnerHTML`).
5. **Origem e Rede**:
   - Restrição de CORS/Socket.IO configurável via `ALLOWED_ORIGINS`.
   - Nenhuma exposição pública, UPnP ou túnel automático é aberto pelo servidor.
