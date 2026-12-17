# Inteligência Artificial dos Bots — A Taverna

## Regra Fundamental (Anti-Trapaça)

Os bots rodam exclusivamente no servidor, sem LLMs ou APIs externas, e consomem apenas `BotObservation` (`selfId`, `publicState`, `privateState`). Eles **nunca** acessam:
- cartas secretas de adversários;
- ordem do baralho;
- sorteios futuros;
- decisões ainda não publicadas.

Toda ação de bot passa pelo mesmo validador de regras que um jogador humano.

## Arquitetura da IA Clássica (`@taverna/bot-engine`)

1. **Memória Episódica**: registra declarações de personagens, cartas reveladas, cartas vistas legitimamente (Comprar Informação / Oráculo), histórico de blefes, desafios, ataques, bloqueios e trocas conhecidas (com decaimento de confiança após trocas do Alquimista/Ilusionista ou substituições de desafio).
2. **Inferência Probabilística**: estima a probabilidade de cada adversário possuir determinado personagem usando contagem de cartas reveladas + própria mão + conhecimento privado + histórico de declarações + indicador de suspeita.
3. **Utility AI**: pontua cada ação e reação válida ponderando ganho esperado de moedas, redução de ameaça, risco de desafio/bloqueio e perfil de personalidade.
4. **Simulação Monte Carlo (nível Mestre)**: amostra mãos ocultas compatíveis com a informação pública/privada e avalia utilidade esperada dentro de um orçamento de CPU (`cpuBudgetMs`), retornando a melhor ação válida encontrada caso o orçamento expire.

## Personalidades (6 Independentes da Dificuldade)

| Personalidade | Foco Comportamental |
|---|---|
| `agressivo` | Prioriza ataques (Assassina, Bárbaro, Mercenário) e eliminações. |
| `medroso` | Evita desafios arriscados e acumula recursos com segurança. |
| `mentiroso` | Alta frequência de blefe em habilidades e bloqueios. |
| `detetive` | Monitora inconsistências e desafia com alta frequência. |
| `estrategista` | Calcula risco-retorno e protege vantagens de médio prazo. |
| `caotico` | Alta aleatoriedade controlada, sempre dentro das regras. |

## Dificuldades (4 Níveis)

| Dificuldade | Memória | Erro Intencional | Orçamento CPU | Monte Carlo |
|---|---|---|---|---|
| `facil` | 8 eventos | 30% | 5 ms | Desligado |
| `normal` | 40 eventos | 10% | 15 ms | Desligado |
| `dificil` | 200 eventos | 3% | 40 ms | Desligado |
| `mestre` | Completa | 0% | 120 ms | 200 amostras |

## Humanização

- Delay artificial configurável (`reactionMs` em `@taverna/config`) para parecer natural (desligado no simulador headless).
- 9 identidades pré-cadastradas em `BOT_ROSTER` (Baltazar, Gregor, Morgana, Boris, Isolde, Pip, Hilda, Otto, Lia) com frases contextuais curtas sem spam.
