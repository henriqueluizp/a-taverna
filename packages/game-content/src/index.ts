import type { AchievementDef, ActionType, BlockType, BotDifficulty, BotPersonality, CharacterId, GameMode, TavernEventId } from '@taverna/shared';
import { GAME_CONFIG } from '@taverna/config';

export interface CharacterDef {
  id: CharacterId;
  name: string;
  title: string;
  description: string;
  personality: string;
  ability: string;
  actionType: ActionType;
  /** Bloqueios que este personagem pode declarar. */
  blocks: BlockType[];
  cost: number;
  palette: [string, string];
}

export const CHARACTERS: Record<CharacterId, CharacterDef> = {
  mercador: { id: 'mercador', name: 'Aldren', title: 'O Mercador', description: 'Comerciante astuto que sempre sabe onde há lucro.', personality: 'Calculista e sorridente', ability: `Recebe ${GAME_CONFIG.rewards.mercador} moedas do tesouro. Bloqueia roubos contra si.`, actionType: 'habilidade_mercador', blocks: ['bloquear_roubo'], cost: 0, palette: ['#E8B85C', '#805031'] },
  ladina: { id: 'ladina', name: 'Nyra', title: 'A Ladina', description: 'Sombra das vielas, some com bolsas antes que alguém perceba.', personality: 'Sorrateira e provocadora', ability: `Rouba até ${GAME_CONFIG.rewards.ladinaSteal} moedas de outro jogador. Bloqueia roubos contra si.`, actionType: 'habilidade_ladina', blocks: ['bloquear_roubo'], cost: 0, palette: ['#517BA3', '#17110F'] },
  guardiao: { id: 'guardiao', name: 'Thoran', title: 'O Guardião', description: 'Veterano de muralhas, protege quem paga a rodada.', personality: 'Leal e teimoso', ability: `Bloqueia Explorar e ataques da Assassina. Como ação: recebe ${GAME_CONFIG.rewards.guardiao} moeda e protege outro jogador do próximo ataque da Assassina até o início do seu próximo turno.`, actionType: 'habilidade_guardiao', blocks: ['bloquear_explorar', 'bloquear_assassinato'], cost: 0, palette: ['#526A49', '#38251B'] },
  assassina: { id: 'assassina', name: 'Vesper', title: 'A Assassina', description: 'Lâmina silenciosa contratada por sussurros.', personality: 'Fria e paciente', ability: `Gasta ${GAME_CONFIG.costs.assassina} moedas para fazer outro jogador perder uma influência. Pode ser bloqueada pelo Guardião.`, actionType: 'habilidade_assassina', blocks: [], cost: GAME_CONFIG.costs.assassina, palette: ['#873C42', '#17110F'] },
  alquimista: { id: 'alquimista', name: 'Eldric', title: 'O Alquimista', description: 'Mistura poções e reorganiza o destino.', personality: 'Excêntrico e curioso', ability: `Compra ${GAME_CONFIG.alchemistDraw} cartas do baralho e devolve duas ao baralho. Não recupera influências perdidas.`, actionType: 'habilidade_alquimista', blocks: [], cost: 0, palette: ['#517BA3', '#526A49'] },
  oraculo: { id: 'oraculo', name: 'Morrigan', title: 'A Oráculo', description: 'Lê o futuro nas cinzas da lareira.', personality: 'Misteriosa e enigmática', ability: `Vê privadamente até ${GAME_CONFIG.oracleCards} cartas ativas aleatórias de um adversário.`, actionType: 'habilidade_oraculo', blocks: [], cost: 0, palette: ['#873C42', '#517BA3'] },
  barbaro: { id: 'barbaro', name: 'Brakk', title: 'O Bárbaro', description: 'Quebra canecas, mesas e cofres com igual entusiasmo.', personality: 'Barulhento e impulsivo', ability: `Gasta ${GAME_CONFIG.costs.barbaro} moedas para destruir até ${GAME_CONFIG.rewards.barbaroDestroy} moedas de um adversário.`, actionType: 'habilidade_barbaro', blocks: [], cost: GAME_CONFIG.costs.barbaro, palette: ['#805031', '#873C42'] },
  ilusionista: { id: 'ilusionista', name: 'Silas', title: 'O Ilusionista', description: 'Mestre de truques de cartas e olhares desviados.', personality: 'Charmoso e enganador', ability: 'Troca uma de suas cartas ativas por uma carta ativa aleatória de outro jogador, em segredo.', actionType: 'habilidade_ilusionista', blocks: [], cost: 0, palette: ['#EAD7AD', '#517BA3'] },
};

export interface EventDef {
  id: TavernEventId;
  name: string;
  description: string;
  durationRounds: number;
}

export const TAVERN_EVENTS: Record<TavernEventId, EventDef> = {
  rodada_cerveja: { id: 'rodada_cerveja', name: 'Rodada de cerveja', description: `Todos recebem ${GAME_CONFIG.events.cervejaCoins} moedas.`, durationRounds: 0 },
  fiscal_reino: { id: 'fiscal_reino', name: 'Fiscal do reino', description: 'Todos perdem até 1 moeda.', durationRounds: 0 },
  noite_tempestade: { id: 'noite_tempestade', name: 'Noite de tempestade', description: 'Comprar informação fica indisponível durante uma rodada.', durationRounds: 1 },
  festival_medieval: { id: 'festival_medieval', name: 'Festival medieval', description: `Trabalhar fornece ${GAME_CONFIG.rewards.festivalTrabalhar} moedas durante uma rodada.`, durationRounds: 1 },
  cacadores_recompensa: { id: 'cacadores_recompensa', name: 'Caçadores de recompensa', description: `A Assassina custa ${GAME_CONFIG.costs.assassinaComCacadores} moedas durante uma rodada.`, durationRounds: 1 },
  sorte_viajante: { id: 'sorte_viajante', name: 'Sorte do viajante', description: 'Todos recuperam uma ficha de sorte (limite de uma).', durationRounds: 0 },
  cofre_perdido: { id: 'cofre_perdido', name: 'Cofre perdido', description: `O jogador com menos moedas recebe ${GAME_CONFIG.events.cofreCoins} moedas (sorteio em empate).`, durationRounds: 0 },
};

export interface BotIdentity {
  name: string;
  title: string;
  avatar: string;
  personality: BotPersonality;
  defaultDifficulty: BotDifficulty;
}

export const BOT_ROSTER: BotIdentity[] = [
  { name: 'Baltazar', title: 'o Desconfiado', avatar: 'bot-baltazar', personality: 'detetive', defaultDifficulty: 'dificil' },
  { name: 'Gregor', title: 'o Ganancioso', avatar: 'bot-gregor', personality: 'agressivo', defaultDifficulty: 'normal' },
  { name: 'Morgana', title: 'a Trapaceira', avatar: 'bot-morgana', personality: 'mentiroso', defaultDifficulty: 'mestre' },
  { name: 'Boris', title: 'o Impaciente', avatar: 'bot-boris', personality: 'caotico', defaultDifficulty: 'normal' },
  { name: 'Isolde', title: 'a Calculista', avatar: 'bot-isolde', personality: 'estrategista', defaultDifficulty: 'dificil' },
  { name: 'Pip', title: 'o Sortudo', avatar: 'bot-pip', personality: 'medroso', defaultDifficulty: 'facil' },
  { name: 'Hilda', title: 'a Ranzinza', avatar: 'bot-hilda', personality: 'agressivo', defaultDifficulty: 'facil' },
  { name: 'Otto', title: 'o Distraído', avatar: 'bot-otto', personality: 'caotico', defaultDifficulty: 'facil' },
  { name: 'Lia', title: 'a Perspicaz', avatar: 'bot-lia', personality: 'detetive', defaultDifficulty: 'normal' },
];

export type BotPhraseContext =
  | 'bluff_caught'
  | 'challenge_won'
  | 'challenge_lost'
  | 'attacked'
  | 'eliminated'
  | 'victory'
  | 'greeting'
  | 'event'
  | 'suspicious';

export const BOT_PHRASES: Record<BotPhraseContext, string[]> = {
  greeting: ['Que vença o melhor... ou o mais mentiroso!', 'Uma caneca antes de começarmos?', 'Hoje o ouro será meu.'],
  bluff_caught: ['Ora, ora... fui pego!', 'Foi só um deslize.', 'Eu juro que era verdade!'],
  challenge_won: ['Eu sabia!', 'Cheirou a mentira de longe.', 'Pague o preço.'],
  challenge_lost: ['Droga, errei feio.', 'Hmm, eu juraria que era blefe.', 'Sorte sua.'],
  attacked: ['Isso não ficará assim!', 'Covarde!', 'Vou me lembrar disso.'],
  eliminated: ['Fim da linha para mim...', 'Me vingarei em outra taverna.', 'Boa partida.'],
  victory: ['A taverna é minha!', 'Ouro, glória e cerveja!', 'Tão fácil quanto roubar de um bêbado.'],
  event: ['Que reviravolta!', 'A taverna nunca é previsível.', 'Mais uma rodada!'],
  suspicious: ['Algo me cheira mal por aqui...', 'Você está mentindo, não está?', 'Hmm, interessante...'],
};

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'mestre_do_blefe', name: 'Mestre do Blefe', description: 'Vença uma partida com 3 ou mais blefes bem-sucedidos.' },
  { id: 'rei_da_taverna', name: 'Rei da Taverna', description: 'Vença 10 partidas.' },
  { id: 'detetive', name: 'Detetive', description: 'Acerte 5 desafios em uma única partida.' },
  { id: 'ultimo_sobrevivente', name: 'Último Sobrevivente', description: 'Vença uma partida com apenas 1 influência.' },
  { id: 'maos_de_ouro', name: 'Mãos de Ouro', description: 'Acumule 15 moedas em uma partida.' },
  { id: 'vitoria_improvavel', name: 'Vitória Improvável', description: 'Vença após ficar com 0 moedas e 1 influência.' },
];

export const AVATARS: string[] = ['aventureiro', 'taberneira', 'cavaleiro', 'maga', 'ladrao', 'bardo', 'anao', 'elfa', 'monge', 'pirata'];

export const ACTION_LABELS: Record<ActionType, string> = {
  trabalhar: 'Trabalhar',
  explorar: 'Explorar',
  contratar_mercenario: 'Contratar mercenário',
  comprar_informacao: 'Comprar informação',
  apostar_sorte: 'Apostar a sorte',
  habilidade_mercador: 'Mercador: coletar tesouro',
  habilidade_ladina: 'Ladina: roubar',
  habilidade_guardiao: 'Guardião: proteger',
  habilidade_assassina: 'Assassina: assassinar',
  habilidade_alquimista: 'Alquimista: reorganizar mão',
  habilidade_oraculo: 'Oráculo: vislumbrar',
  habilidade_barbaro: 'Bárbaro: destruir moedas',
  habilidade_ilusionista: 'Ilusionista: trocar carta',
};

export interface BasicActionDef {
  id: 'trabalhar' | 'explorar' | 'contratar_mercenario' | 'comprar_informacao' | 'apostar_sorte';
  name: string;
  description: string;
  cost: number;
  requiresTarget: boolean;
  blockableBy: CharacterId[];
  challengeable: boolean;
}

export const BASIC_ACTIONS: Record<BasicActionDef['id'], BasicActionDef> = {
  trabalhar: {
    id: 'trabalhar',
    name: 'Trabalhar',
    description: `Recebe ${GAME_CONFIG.rewards.trabalhar} moeda. Não pode ser desafiado nem bloqueado.`,
    cost: 0,
    requiresTarget: false,
    blockableBy: [],
    challengeable: false,
  },
  explorar: {
    id: 'explorar',
    name: 'Explorar',
    description: `Recebe ${GAME_CONFIG.rewards.explorar} moedas. Pode ser bloqueado pelo Guardião.`,
    cost: 0,
    requiresTarget: false,
    blockableBy: ['guardiao'],
    challengeable: false,
  },
  contratar_mercenario: {
    id: 'contratar_mercenario',
    name: 'Contratar mercenário',
    description: `Gasta ${GAME_CONFIG.costs.mercenario} moedas para obrigar outro jogador a perder uma influência. Obrigatório com ${GAME_CONFIG.mercenaryMandatoryCoins}+ moedas.`,
    cost: GAME_CONFIG.costs.mercenario,
    requiresTarget: true,
    blockableBy: [],
    challengeable: false,
  },
  comprar_informacao: {
    id: 'comprar_informacao',
    name: 'Comprar informação',
    description: `Gasta ${GAME_CONFIG.costs.comprarInformacao} moedas para ver privadamente uma carta ativa aleatória de outro jogador.`,
    cost: GAME_CONFIG.costs.comprarInformacao,
    requiresTarget: true,
    blockableBy: [],
    challengeable: false,
  },
  apostar_sorte: {
    id: 'apostar_sorte',
    name: 'Apostar a sorte',
    description: 'Consome sua ficha de sorte para sortear um ganho (+3 ou +2 moedas) ou perda (-1 ou -2 moedas).',
    cost: 0,
    requiresTarget: false,
    blockableBy: [],
    challengeable: false,
  },
};

export const PERSONALITY_DESCRIPTIONS: Record<BotPersonality, { name: string; description: string }> = {
  agressivo: { name: 'O Agressivo', description: 'Prioriza ataques e eliminação de adversários.' },
  medroso: { name: 'O Medroso', description: 'Evita desafios e acumula recursos com cautela.' },
  mentiroso: { name: 'O Mentiroso', description: 'Blefa com alta frequência para confundir a mesa.' },
  detetive: { name: 'O Detetive', description: 'Analisa declarações e desafia inconsistências.' },
  estrategista: { name: 'O Estrategista', description: 'Calcula riscos e prioriza vantagens futuras.' },
  caotico: { name: 'O Caótico', description: 'Faz jogadas imprevisíveis dentro das regras.' },
};

export const DIFFICULTY_DESCRIPTIONS: Record<BotDifficulty, { name: string; description: string }> = {
  facil: { name: 'Fácil', description: 'Memória limitada, erros intencionais e decisões parcialmente aleatórias.' },
  normal: { name: 'Normal', description: 'Avaliação de risco, memória recente e blefes contextuais.' },
  dificil: { name: 'Difícil', description: 'Contagem de cartas, probabilidades e escolha planejada de alvos.' },
  mestre: { name: 'Mestre', description: 'Simulações Monte Carlo, utilidade esperada e adaptação aos adversários.' },
};

export interface GameModeDescription {
  name: string;
  tagline: string;
  description: string;
  highlights: string[];
}

export const GAME_MODE_DESCRIPTIONS: Record<GameMode, GameModeDescription> = {
  classico: {
    name: 'Clássico',
    tagline: 'Ritmo tradicional',
    description: 'A experiência equilibrada de A Taverna: 30s por turno, 10s para reagir, 3 moedas iniciais e eventos a cada 3 rodadas.',
    highlights: ['30s turno / 10s reação', '3 moedas iniciais', 'Eventos a cada 3 rodadas'],
  },
  relampago: {
    name: 'Relâmpago',
    tagline: 'Partidas super ágeis',
    description: 'Decisões rápidas sem tempo para hesitar: turnos de 15s, reações de 7s e bots em ritmo acelerado.',
    highlights: ['15s turno / 7s reação', 'Bots acelerados', 'Ritmo frenético'],
  },
  caos: {
    name: 'Caos',
    tagline: 'Reviravoltas constantes',
    description: 'Mesa explosiva: eventos obrigatórios a cada 2 rodadas, 4 moedas iniciais e bots com personalidades ousadas.',
    highlights: ['Eventos a cada 2 rodadas', '4 moedas iniciais', 'Bots ousados'],
  },
};
