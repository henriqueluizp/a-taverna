# Regras do Jogo — A Taverna

## 1. Preparação

Cada participante inicia com:
- **3 cartas secretas** de personagem (3 pontos de influência).
- **3 moedas** de ouro.
- **1 ficha de sorte**.
- **0 pontos de suspeita**.

O baralho contém `max(2, ceil((3 * participantes + 8) / 8))` cópias de cada um dos 8 personagens, embaralhadas com gerador criptográfico no servidor (ou PRNG injetável em testes).

## 2. Influência e Eliminação

- Cada carta não revelada representa **1 ponto de influência**.
- Ao perder 1 influência, o jogador escolhe uma de suas cartas ativas para revelar permanentemente.
- Quando todas as cartas de um jogador forem reveladas, ele é **eliminado** e passa a assistir a partida como espectador (sem acesso a cartas ocultas dos demais).
- O último jogador com influência ativa vence.

## 3. Ações no Turno

No seu turno, o jogador realiza **uma ação principal**:

1. **Trabalhar**: +1 moeda. Não pode ser desafiada nem bloqueada.
2. **Explorar**: +2 moedas. Pode ser bloqueada por qualquer adversário ativo declarando o Guardião.
3. **Contratar mercenário**: custa 7 moedas; obriga um adversário a perder 1 influência. Não pode ser desafiada nem bloqueada. **Obrigatória** se o jogador iniciar o turno com **10 ou mais moedas**.
4. **Comprar informação**: custa 3 moedas; visualiza privadamente 1 carta ativa aleatória de um adversário. Não pode ser desafiada nem bloqueada.
5. **Apostar a sorte**: consome a ficha de sorte (máximo 1 ficha por jogador) e sorteia:
   - 40%: +3 moedas
   - 30%: +2 moedas
   - 20%: −1 moeda
   - 10%: −2 moedas
   - O saldo nunca fica negativo (mínimo 0).
6. **Declarar habilidade de personagem**: declara um dos 8 personagens (possuindo a carta ou blefando). Sujeita a desafio e, quando aplicável, a bloqueio.

## 4. Fluxo de Turno (Máquina de Estados)

1. `action_declaration` — Jogador do turno declara a ação (custos em moedas são reservados/descontados imediatamente).
2. `action_challenge_window` — Adversários elegíveis podem desafiar ou passar (se a ação declarar personagem).
3. `challenge_resolution` — Resolução do primeiro desafio válido recebido:
   - **Verdadeiro**: carta é demonstrada, retorna ao baralho, baralho é embaralhado, jogador compra 1 carta substituta; desafiante perde 1 influência; ação continua se ainda for válida.
   - **Blefe**: declarante perde 1 influência; ação é cancelada (custos pagos não são devolvidos); desafiante recebe +1 moeda.
4. `block_window` — Jogadores elegíveis podem declarar bloqueio ou passar.
5. `block_challenge_window` — Adversários elegíveis podem desafiar o bloqueio ou passar.
6. `block_resolution` — Mesma lógica de desafio aplicada ao bloqueador.
7. `action_resolution` — Aplicação dos efeitos (ou `choose_card` quando há escolha de carta).
8. `victory_check` — Verifica se resta apenas 1 jogador ativo.
9. `turn_end` — Avança o turno; ao completar uma rodada, reduz suspeita e verifica evento da taverna (a cada 3 rodadas completas).

## 5. Regras de Bloqueio e Custo

- **Primeiro desafio válido vence** a corrida na janela; a janela encerra antecipadamente quando todos os elegíveis passam.
- **Alvo exclusivo**: apenas o alvo pode bloquear ações direcionadas (`habilidade_ladina`, `habilidade_assassina`), salvo proteção ativa previamente concedida pelo Guardião (ver `DECISIONS.md`).
- **Explorar**: qualquer adversário ativo pode bloquear declarando o Guardião.
- **Custos não reembolsáveis**: moedas reservadas na declaração da ação não retornam caso a ação seja bloqueada ou o blefe seja descoberto.

## 6. Suspeita (0–100)

- Blefe descoberto: **+25**
- Desafio incorreto: **+10**
- Habilidade ou bloqueio comprovado: **−15**
- Fim de cada rodada completa: **−5**
- Valores sempre limitados ao intervalo `[0, 100]`.

## 7. Eventos Aleatórios (a cada 3 rodadas completas)

Quando habilitados na sala:
- **Rodada de cerveja**: todos os jogadores ativos recebem +2 moedas.
- **Fiscal do reino**: todos os jogadores ativos perdem até 1 moeda (mínimo 0).
- **Noite de tempestade**: Comprar informação indisponível por 1 rodada.
- **Festival medieval**: Trabalhar fornece 2 moedas por 1 rodada.
- **Caçadores de recompensa**: Assassina custa 2 moedas por 1 rodada.
- **Sorte do viajante**: todos os jogadores ativos recuperam 1 ficha de sorte (máximo 1).
- **Cofre perdido**: o jogador ativo com menos moedas recebe +3 moedas (sorteio em caso de empate).
