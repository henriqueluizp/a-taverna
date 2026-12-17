# Game Design — A Taverna

## Visão do Produto

**A Taverna** é um jogo multiplayer de cartas, estratégia, blefe, dedução social e tomada de decisões rápidas, ambientado em uma taverna medieval de fantasia em pixel art 16-bit.

Os jogadores são aventureiros disputando uma fortuna em moedas de ouro. Cada participante começa com cartas secretas de personagem, moedas limitadas e uma ficha de sorte. É permitido mentir sobre suas cartas, desafiar declarações suspeitas, bloquear ataques e formar alianças temporárias até que reste apenas um sobrevivente com influência ativa.

## Pilares de Experiência

1. **Tensão e blefe acessível**: regras aprendidas em menos de 3 minutos, mas com profundidade tática crescente.
2. **Partidas rápidas (5–15 min)**: pressão constante de moedas (mercenário obrigatório a partir de 10 moedas) e eventos periódicos a cada 3 rodadas.
3. **Zero fricção em LAN**: um computador hospeda; colegas entram via navegador (desktop ou celular) pelo IP local ou QR Code, sem cadastro nem instalação.
4. **Bots com personalidade**: 100% jogável solo contra até 9 bots ou em mesas híbridas, com IA clássica sem APIs externas.

## Formato da Partida

- **Participantes**: 2 a 10 (mínimo 1 humano; restante pode ser preenchido por bots).
- **Idioma**: Português do Brasil (PT-BR).
- **Condição de vitória**: último jogador com pelo menos 1 influência ativa (carta não revelada).
- **Modos**: Clássico (MVP).

## Elenco de Personagens (8 Originais)

| Personagem | Título | Habilidade Principal | Bloqueios |
|---|---|---|---|
| **Aldren** | O Mercador | Recebe 3 moedas do tesouro | Bloqueia roubos (Ladina) contra si |
| **Nyra** | A Ladina | Rouba até 2 moedas de um adversário | Bloqueia roubos (Ladina) contra si |
| **Thoran** | O Guardião | Recebe 1 moeda e protege outro jogador do próximo ataque da Assassina até o início de seu próximo turno | Bloqueia Explorar (qualquer adversário) e ataques da Assassina (como alvo) |
| **Vesper** | A Assassina | Gasta 3 moedas para fazer outro jogador perder 1 influência | — |
| **Eldric** | O Alquimista | Compra 2 cartas do baralho e devolve 2 cartas ativas ao baralho (sem recuperar influências perdidas) | — |
| **Morrigan** | A Oráculo | Visualiza privadamente até 2 cartas ativas aleatórias de um adversário | — |
| **Brakk** | O Bárbaro | Gasta 2 moedas para destruir até 3 moedas de um adversário | — |
| **Silas** | O Ilusionista | Troca 1 de suas cartas ativas por 1 carta ativa aleatória de outro jogador, em segredo | — |

## Ritmo e Balanceamento

- Todos os parâmetros numéricos residem em `@taverna/config`.
- Baralho dinâmico: `cópiasPorPersonagem = max(2, ceil((3 * participantes + 8) / 8))`.
- Indicador público de **Suspeita** (0–100) oferece leitura social sem vazar cartas secretas.
- Eventos aleatórios a cada 3 rodadas completas evitam estagnação e criam reviravoltas.
- Hipóteses de balanceamento serão validadas por simulador headless (10.000+ partidas) na Fase 3 e Fase 8 (`BALANCE_REPORT.md`).
