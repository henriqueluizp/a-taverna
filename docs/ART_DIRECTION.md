# Direção de Arte — A Taverna

## Conceito Visual

Estética **pixel art 16-bit de fantasia medieval** ambientada no interior quente de uma taverna à noite. A interface transmite a sensação tátil de estar sentado à mesa de madeira envelhecida — nunca um painel administrativo ou template genérico. Todos os assets visuais e sonoros são **100% locais** em `apps/web/public/`, gerados por scripts reproduzíveis em `scripts/`.

## Paleta Oficial (`PALETTE` em `@taverna/config`)

| Token | Hex | Uso Principal |
|---|---|---|
| `bgDark` | `#17110F` | Fundo profundo da taverna, sombras |
| `woodDark` | `#38251B` | Molduras de madeira, mesa escura |
| `woodLight` | `#805031` | Tábuas iluminadas, bordas e relevos |
| `gold` | `#E8B85C` | Moedas, títulos, destaque de turno e vitória |
| `parchment` | `#EAD7AD` | Texto principal, pergaminhos, rótulos de cartas |
| `wineRed` | `#873C42` | Perigo, desafios, Assassina, eliminações |
| `mossGreen` | `#526A49` | Guardião, pronto, proteção, confirmações |
| `arcaneBlue` | `#517BA3` | Oráculo, Ilusionista, Alquimista, efeitos arcanos |

## Inventário de Assets Pixel Art 16-bit (`apps/web/public/assets/`)

Gerados por `scripts/generate-assets.ts` (`pnpm tsx scripts/generate-assets.ts`) e carregados no PixiJS 8 com `scaleMode: 'nearest'` (`apps/web/src/rendering/textureRegistry.ts`) e na UI React com `.pixel-art` (`image-rendering: pixelated`).

### Cartas de Personagens (144×192 px, lógica 48×64 @ 3x)

| Arquivo | Personagem | Identidade Visual |
|---|---|---|
| `/assets/cards/mercador.png` | Aldren — O Mercador | Chapéu com pluma dourada, gola de pele, túnica vinho com botões de ouro, saco e moedas brilhantes |
| `/assets/cards/ladina.png` | Nyra — A Ladina | Capuz azul-noturno, máscara vinho, olhos felinos dourados, adaga curva prateada e bolsa roubada |
| `/assets/cards/guardiao.png` | Thoran — O Guardião | Elmo fechado de muralha com penacho musgo, ombreiras de aço e escudo torre com emblema dourado |
| `/assets/cards/assassina.png` | Vesper — A Assassina | Capa escura de gola alta, cabelos prateados, olhar carmesim e duas lâminas cruzadas |
| `/assets/cards/alquimista.png` | Eldric — O Alquimista | Chapéu pontudo torto, óculos redondos de latão, barba grisalha e frasco de poção borbulhante |
| `/assets/cards/oraculo.png` | Morrigan — A Oráculo | Véu místico púrpura/vinho, diadema lunar dourado, olhos luminosos e esfera arcana flutuante |
| `/assets/cards/barbaro.png` | Brakk — O Bárbaro | Elmo com chifres, cicatriz, barba ruiva, peles nos ombros e machado de guerra duplo |
| `/assets/cards/ilusionista.png` | Silas — O Ilusionista | Cartola com fita azul arcana, meia máscara veneziana dourada e leque de cartas com faíscas |
| `/assets/cards/card-back.png` | Verso da carta | Moldura entalhada com cantoneiras douradas, losango central vinho e brasão de caneca de A Taverna |

### Avatares (96×96 px, lógica 24×24 @ 4x)

- **10 avatares humanos** (`AVATARS`): `aventureiro.png`, `taberneira.png`, `cavaleiro.png`, `maga.png`, `ladrao.png`, `bardo.png`, `anao.png`, `elfa.png`, `monge.png`, `pirata.png`.
- **9 retratos exclusivos de bots** (`BOT_ROSTER`): `bot-baltazar.png`, `bot-gregor.png`, `bot-morgana.png`, `bot-boris.png`, `bot-isolde.png`, `bot-pip.png`, `bot-hilda.png`, `bot-otto.png`, `bot-lia.png`.

### Elementos de Mesa e Identidade

| Arquivo | Dimensão | Uso |
|---|---|---|
| `/assets/props/coin.png` | 64×64 px | Tesouro central, HUD de moedas e partículas de transferência/vitória |
| `/assets/props/luck-token.png` | 64×64 px | Indicador de ficha de sorte no HUD do jogador local |
| `/assets/props/mug.png` | 96×96 px | Adereço na mesa PixiJS e emblema na barra de navegação |
| `/assets/props/candle.png` | 96×128 px | Velas iluminando as quinas da mesa e o cenário da tela inicial |
| `/assets/props/shield.png` | 96×96 px | Indicador de proteção do Guardião e animação de bloqueio |
| `/assets/props/wood-tile.png` | 128×128 px | Textura tileável de tábuas de madeira (`TilingSprite` + fundo CSS) |
| `/assets/logo-taverna.png` | 384×192 px | Placa medieval original de A Taverna na tela inicial |

## Inventário de Áudio Procedural (`apps/web/public/audio/`)

Gerados por `scripts/generate-audio.ts` (`pnpm tsx scripts/generate-audio.ts`, WAV PCM 16-bit mono 22050 Hz) e reproduzidos via **Howler.js** (`apps/web/src/audio/soundManager.ts`) com controles independentes de volume e mudo (música, efeitos e ambiente) e desbloqueio seguro no primeiro gesto do usuário.

| Arquivo | Categoria | Descrição |
|---|---|---|
| `/audio/music-tavern.wav` | Música (loop) | Valsa medieval suave em Ré Dórico sintetizada em alaúde/harpa |
| `/audio/ambient-tavern.wav` | Ambiente (loop) | Lareira crepitando com calor de salão de taverna em loop contínuo |
| `/audio/coin-drop.wav` | SFX | Tilintar metálico de moedas de ouro em transferências |
| `/audio/card-slide.wav` | SFX | Pergaminho deslizando na mesa ao distribuir, declarar, trocar ou revelar cartas |
| `/audio/wood-knock.wav` | SFX | Batida tátil na madeira em interações de botões |
| `/audio/mug-clink.wav` | SFX | Brinde de canecas ao apostar a sorte / testar áudio |
| `/audio/challenge-tension.wav` | SFX | Acorde de suspense e percussão grave em desafios de blefe |
| `/audio/block-shield.wav` | SFX | Impacto metálico ressonante em bloqueios |
| `/audio/attack-strike.wav` | SFX | Golpe de lâmina/impacto em Mercenário, Assassina e Bárbaro |
| `/audio/elimination.wav` | SFX | Acorde sombrio descendente na eliminação de um jogador |
| `/audio/event-fanfare.wav` | SFX | Chamada medieval em quinta/oitava nos Eventos da Taverna |
| `/audio/victory-fanfare.wav` | SFX | Fanfarra triunfante em Ré Maior com arpejo de harpa na vitória |

## Acessibilidade e Movimento Reduzido

- Opção **Reduzir movimentos e animações** (`reducedMotion`) desativa partículas de brasa, cintilação de velas, animações da mesa PixiJS e transições `motion`.
- Região global `aria-live="polite"` anuncia turnos, declarações, desafios, bloqueios, revelações, eliminações, eventos e vitória.
- Modais (`TavernModal`) aplicam focus trap (`Tab` / `Shift+Tab`), fechamento por `Escape` (quando dispensáveis) e restauração do foco ao fechar.
