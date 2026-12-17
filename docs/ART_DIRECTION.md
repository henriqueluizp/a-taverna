# Direção de Arte — A Taverna

## Conceito Visual

Estética **pixel art 16-bit de fantasia medieval** ambientada no interior quente de uma taverna à noite. A interface deve transmitir a sensação tátil de estar sentado à mesa de madeira envelhecida — nunca um painel administrativo ou template genérico.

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

## Elementos de Cena e Assets

- **Mesa (PixiJS)**: tábuas de madeira, velas com chama animada, partículas discretas de brasa/poeira, canecas, moedas de ouro empilhadas e baralho central.
- **Cartas**: 8 ilustrações originais em pixel art (Aldren, Nyra, Thoran, Vesper, Eldric, Morrigan, Brakk, Silas) + verso ornamentado da taverna, armazenadas localmente em `apps/web/public/assets/`.
- **Avatares**: 10 avatares humanos + 9 retratos de bots em pixel art.
- **Áudio (Howler.js)**: efeitos locais/procedurais de moedas, cartas deslizando, batida na madeira, lareira, ambiente de taverna, suspense de desafio e fanfarra de vitória, com controles independentes de música, efeitos e ambiente.
- **Acessibilidade**: opção de reduzir movimentos e desabilitar animações não essenciais.
