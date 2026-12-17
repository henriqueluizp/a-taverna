# Relatório de Balanceamento e Simulação — A Taverna

> Gerado automaticamente a partir de partidas reais executadas pelo simulador headless (`pnpm simulate`).

## Configuração da Execução

| Parâmetro | Valor |
|---|---|
| Partidas simuladas | **10.000** |
| Semente base (PRNG) | `42` |
| Faixa de jogadores | 2 a 10 (distribuição uniforme) |
| Limite de turnos por partida | 300 |
| Eventos aleatórios da taverna | Ativados (a cada 3 rodadas) |
| Monte Carlo (nível Mestre) | 16 amostras / orçamento 15 ms |
| Tempo total de execução | 35.73 s |
| Ocorrências de estados inválidos | **0** |
| Partidas que atingiram o limite de turnos | **1** (0.01%) |

## Duração das Partidas (em Turnos)

| Métrica | Valor |
|---|---|
| Média | 37.88 turnos |
| Mediana (P50) | 36 turnos |
| P90 | 61 turnos |
| Mínimo / Máximo | 1 / 300 turnos |

### Duração e Vantagem do Primeiro Jogador por Quantidade de Participantes

| Jogadores | Partidas | Turnos médios | Vitórias 1º jogador | Taxa 1º jogador | Esperado (1/N) | Desvio |
|---|---|---|---|---|---|---|
| 2 | 1112 | 14.61 | 598 | 53.78% | 50.00% | +3.78 pp |
| 3 | 1111 | 21.93 | 337 | 30.33% | 33.33% | -3.00 pp |
| 4 | 1111 | 28.55 | 226 | 20.34% | 25.00% | -4.66 pp |
| 5 | 1111 | 33.99 | 146 | 13.14% | 20.00% | -6.86 pp |
| 6 | 1111 | 38.32 | 119 | 10.71% | 16.67% | -5.96 pp |
| 7 | 1111 | 43.36 | 65 | 5.85% | 14.29% | -8.44 pp |
| 8 | 1111 | 49.44 | 62 | 5.58% | 12.50% | -6.92 pp |
| 9 | 1111 | 53.59 | 49 | 4.41% | 11.11% | -6.70 pp |
| 10 | 1111 | 57.16 | 20 | 1.80% | 10.00% | -8.20 pp |

**Resumo vantagem do primeiro jogador (global):** 1622 vitórias (16.22%) vs. expectativa neutra 21.44% (-5.22 pp).

## Taxa de Vitória por Dificuldade

| Dificuldade | Aparições | Vitórias | Taxa bruta | Vitórias esperadas | Índice relativo (Real / Esperado) |
|---|---|---|---|---|---|
| `facil` | 15058 | 623 | 4.14% | 2519.7 | **0.247x** |
| `normal` | 14995 | 2179 | 14.53% | 2486.6 | **0.876x** |
| `dificil` | 14899 | 3580 | 24.03% | 2489.2 | **1.438x** |
| `mestre` | 15044 | 3618 | 24.05% | 2504.5 | **1.445x** |

## Taxa de Vitória por Personalidade

| Personalidade | Aparições | Vitórias | Taxa bruta | Vitórias esperadas | Índice relativo (Real / Esperado) |
|---|---|---|---|---|---|
| `agressivo` | 9894 | 1386 | 14.01% | 1633.9 | **0.848x** |
| `medroso` | 9825 | 2555 | 26.01% | 1652.2 | **1.546x** |
| `mentiroso` | 10008 | 1218 | 12.17% | 1666.9 | **0.731x** |
| `detetive` | 10073 | 1601 | 15.89% | 1667.1 | **0.960x** |
| `estrategista` | 10181 | 1783 | 17.51% | 1703.4 | **1.047x** |
| `caotico` | 10015 | 1457 | 14.55% | 1676.5 | **0.869x** |

## Blefes e Desafios

| Indicador | Valor |
|---|---|
| Total de ações declaradas | 378.818 |
| Total de ações desafiáveis (habilidades) | 326.110 (86.09%) |
| Total de blefes (ações + bloqueios) | 79.027 |
| Blefes bem-sucedidos | 44.466 (**56.27%**) |
| Total de desafios realizados | 136.446 (41.84% das habilidades) |
| Desafios acertados | 34.561 (**25.33%**) |
| Desafios errados | 101.885 (74.67%) |

## Frequência de Utilização de Ações e Habilidades

| Ação / Habilidade | Usos | Participação |
|---|---|---|
| Mercador: coletar tesouro (`habilidade_mercador`) | 79.365 | 20.95% |
| Assassina: assassinar (`habilidade_assassina`) | 55.560 | 14.67% |
| Ladina: roubar (`habilidade_ladina`) | 47.754 | 12.61% |
| Oráculo: vislumbrar (`habilidade_oraculo`) | 45.831 | 12.10% |
| Guardião: proteger (`habilidade_guardiao`) | 36.923 | 9.75% |
| Ilusionista: trocar carta (`habilidade_ilusionista`) | 30.479 | 8.05% |
| Apostar a sorte (`apostar_sorte`) | 18.898 | 4.99% |
| Bárbaro: destruir moedas (`habilidade_barbaro`) | 18.885 | 4.99% |
| Contratar mercenário (`contratar_mercenario`) | 17.541 | 4.63% |
| Alquimista: reorganizar mão (`habilidade_alquimista`) | 11.313 | 2.99% |
| Trabalhar (`trabalhar`) | 8.492 | 2.24% |
| Explorar (`explorar`) | 5.646 | 1.49% |
| Comprar informação (`comprar_informacao`) | 2.131 | 0.56% |

## Frequência de Eventos Aleatórios da Taverna

| Evento | Ocorrências | Participação |
|---|---|---|
| Rodada de cerveja (`rodada_cerveja`) | 4.190 | 14.58% |
| Fiscal do reino (`fiscal_reino`) | 4.126 | 14.36% |
| Noite de tempestade (`noite_tempestade`) | 4.136 | 14.39% |
| Festival medieval (`festival_medieval`) | 4.023 | 14.00% |
| Caçadores de recompensa (`cacadores_recompensa`) | 4.118 | 14.33% |
| Sorte do viajante (`sorte_viajante`) | 4.073 | 14.17% |
| Cofre perdido (`cofre_perdido`) | 4.075 | 14.18% |

## Conclusões de Balanceamento

- **Integridade do motor e dos bots:** 0 estados inválidos em todas as partidas simuladas (todas as invariantes de baralho, moedas, influências e fases mantidas).
- **Escala de dificuldade:** o índice relativo de vitórias demonstra a progressão de força entre `facil`, `normal`, `dificil` e `mestre`.
- **Ritmo de jogo:** duração média de 37.9 turnos (mediana 36, P90 61), com 0.01% das partidas atingindo o limite de 300 turnos.
- **Economia de blefe e desafio:** taxa de sucesso em blefes de 56.27% e acerto em desafios de 25.33%.
