import type { CharacterId } from '@taverna/shared';

export type TutorialStepNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export type TutorialOpponentId = 'bot_boris' | 'bot_morgana';

export interface TutorialOpponentState {
  id: TutorialOpponentId;
  nickname: string;
  avatar: string;
  coins: number;
  suspicion: number;
  activeCards: number;
  revealedCards: CharacterId[];
  eliminated: boolean;
  isTurn: boolean;
  speech?: string;
}

export interface TutorialHandCard {
  id: string;
  character: CharacterId;
  revealed: boolean;
}

export interface TutorialBanner {
  id: string;
  text: string;
  tone: 'gold' | 'success' | 'danger' | 'arcane';
}

export interface TutorialReactionConfig {
  actorId: TutorialOpponentId;
  actorName: string;
  headline: string;
  subtitle: string;
  showChallenge: boolean;
  showBlock: boolean;
  showPass: boolean;
  expectedReaction: 'block' | 'challenge';
}

export interface TutorialStepDefinition {
  step: TutorialStepNumber;
  title: string;
  whatsHappening: string;
  yourMove: string;
  targetMovePrompt?: string;
  boris: TutorialOpponentState;
  morgana: TutorialOpponentState;
  playerCoins: number;
  playerSuspicion: number;
  playerTurn: boolean;
  defaultActionTab?: 'basicas' | 'habilidades';
  centerMode: 'intro' | 'actions' | 'reaction' | 'victory';
  reaction?: TutorialReactionConfig;
  expectedAction?: 'trabalhar' | 'habilidade_mercador' | 'habilidade_oraculo' | 'contratar_mercenario';
  expectedTarget?: TutorialOpponentId;
  entryBanner?: TutorialBanner;
  logOnEnter?: string;
}

export const TOTAL_TUTORIAL_STEPS = 8;

export const INITIAL_PLAYER_HAND: TutorialHandCard[] = [
  { id: 'tut_card_1', character: 'ladina', revealed: false },
  { id: 'tut_card_2', character: 'guardiao', revealed: false },
  { id: 'tut_card_3', character: 'oraculo', revealed: false },
];

export const MORGANA_SECRET_CARDS: Array<{ about: TutorialOpponentId; character: CharacterId }> = [
  { about: 'bot_morgana', character: 'ladina' },
  { about: 'bot_morgana', character: 'assassina' },
];

export const LEARNED_MECHANICS_SUMMARY: Array<{
  title: string;
  detail: string;
}> = [
  {
    title: 'Ações Básicas',
    detail: 'Trabalhar (+1 moeda) nunca pode ser bloqueado nem desafiado.',
  },
  {
    title: 'Blefe',
    detail: 'Você pode declarar qualquer personagem — mesmo sem ter a carta na mão.',
  },
  {
    title: 'Bloqueio',
    detail: 'Use cartas defensivas como a Ladina para barrar roubos contra você.',
  },
  {
    title: 'Desafio',
    detail: 'Desmascarar uma mentira tira 1 carta do blefador e rende +1 moeda.',
  },
  {
    title: 'Oráculo',
    detail: 'Espie até 2 cartas secretas de um adversário para jogar com informação.',
  },
  {
    title: 'Mercenário',
    detail: 'Por 7 moedas, elimina 1 influência sem bloqueio (obrigatório com 10+).',
  },
];

export const TUTORIAL_STEPS: Record<TutorialStepNumber, TutorialStepDefinition> = {
  1: {
    step: 1,
    title: 'Conheça a Mesa e Suas Cartas',
    whatsHappening:
      'Você está na mesa da taverna contra Boris e Morgana. Você começa com 3 moedas e 3 cartas secretas: Ladina, Guardião e Oráculo. Cada carta ativa é uma vida.',
    yourMove:
      'Clique em qualquer carta da sua mão abaixo para inspecionar sua habilidade, ou clique em "Entendi, começar!" para jogar seu primeiro turno.',
    boris: {
      id: 'bot_boris',
      nickname: 'Boris',
      avatar: 'bot-boris',
      coins: 3,
      suspicion: 20,
      activeCards: 2,
      revealedCards: ['barbaro'],
      eliminated: false,
      isTurn: false,
    },
    morgana: {
      id: 'bot_morgana',
      nickname: 'Morgana',
      avatar: 'bot-morgana',
      coins: 3,
      suspicion: 10,
      activeCards: 3,
      revealedCards: [],
      eliminated: false,
      isTurn: false,
    },
    playerCoins: 3,
    playerSuspicion: 0,
    playerTurn: true,
    centerMode: 'intro',
    logOnEnter: 'Partida guiada iniciada! Você enfrenta Boris e Morgana na mesa da taverna.',
  },

  2: {
    step: 2,
    title: 'Ação Básica — Trabalhar',
    whatsHappening:
      'É o seu turno! Você tem 3 moedas. A ação básica Trabalhar dá +1 moeda garantida: nenhum jogador pode bloquear nem desafiar.',
    yourMove: 'Clique em "Trabalhar" nas Ações básicas para ganhar +1 moeda.',
    boris: {
      id: 'bot_boris',
      nickname: 'Boris',
      avatar: 'bot-boris',
      coins: 3,
      suspicion: 20,
      activeCards: 2,
      revealedCards: ['barbaro'],
      eliminated: false,
      isTurn: false,
    },
    morgana: {
      id: 'bot_morgana',
      nickname: 'Morgana',
      avatar: 'bot-morgana',
      coins: 3,
      suspicion: 10,
      activeCards: 3,
      revealedCards: [],
      eliminated: false,
      isTurn: false,
    },
    playerCoins: 3,
    playerSuspicion: 0,
    playerTurn: true,
    defaultActionTab: 'basicas',
    centerMode: 'actions',
    expectedAction: 'trabalhar',
    logOnEnter: 'Turno 1: sua vez de agir com uma ação básica segura.',
  },

  3: {
    step: 3,
    title: 'Seu Primeiro Blefe — Mercador',
    whatsHappening:
      'Você agora tem 4 moedas! Em A Taverna você pode declarar a habilidade de QUALQUER personagem, mesmo sem ter a carta. Você não tem o Mercador, mas pode blefar para ganhar +3 moedas.',
    yourMove:
      'Abra a aba "Habilidades / Blefar (8)" e clique em "Aldren — Mercador" (+3 moedas) para blefar!',
    boris: {
      id: 'bot_boris',
      nickname: 'Boris',
      avatar: 'bot-boris',
      coins: 3,
      suspicion: 20,
      activeCards: 2,
      revealedCards: ['barbaro'],
      eliminated: false,
      isTurn: false,
    },
    morgana: {
      id: 'bot_morgana',
      nickname: 'Morgana',
      avatar: 'bot-morgana',
      coins: 3,
      suspicion: 10,
      activeCards: 3,
      revealedCards: [],
      eliminated: false,
      isTurn: false,
    },
    playerCoins: 4,
    playerSuspicion: 0,
    playerTurn: true,
    defaultActionTab: 'basicas',
    centerMode: 'actions',
    expectedAction: 'habilidade_mercador',
    entryBanner: {
      id: 'after_trabalhar',
      text: 'Você trabalhou na taverna e recebeu +1 moeda! (3 → 4)',
      tone: 'success',
    },
    logOnEnter: 'Você usou Trabalhar e recebeu +1 moeda (total: 4 moedas).',
  },

  4: {
    step: 4,
    title: 'Defendendo-se com Bloqueio',
    whatsHappening:
      'Seu blefe funcionou! Boris e Morgana desconfiaram, mas passaram — você foi para 7 moedas. Agora é o turno da Morgana: ela declarou Ladina para tentar roubar 2 moedas suas. Como você TEM a Ladina na mão, pode bloquear com segurança!',
    yourMove: 'Clique em "Bloquear" no centro da mesa para impedir o roubo da Morgana.',
    boris: {
      id: 'bot_boris',
      nickname: 'Boris',
      avatar: 'bot-boris',
      coins: 3,
      suspicion: 20,
      activeCards: 2,
      revealedCards: ['barbaro'],
      eliminated: false,
      isTurn: false,
    },
    morgana: {
      id: 'bot_morgana',
      nickname: 'Morgana',
      avatar: 'bot-morgana',
      coins: 3,
      suspicion: 15,
      activeCards: 3,
      revealedCards: [],
      eliminated: false,
      isTurn: true,
      speech: 'Vou levar 2 das suas moedas...',
    },
    playerCoins: 7,
    playerSuspicion: 0,
    playerTurn: false,
    centerMode: 'reaction',
    reaction: {
      actorId: 'bot_morgana',
      actorName: 'Morgana',
      headline: 'Morgana diz ser A Ladina',
      subtitle: 'Quer roubar 2 moedas de você.',
      showChallenge: true,
      showBlock: true,
      showPass: true,
      expectedReaction: 'block',
    },
    entryBanner: {
      id: 'after_bluff',
      text: 'Blefe perfeito! Boris e Morgana passaram e você ganhou +3 moedas! (4 → 7)',
      tone: 'gold',
    },
    logOnEnter: 'Você blefou como Aldren (Mercador), ninguém desafiou e você recebeu +3 moedas (total: 7).',
  },

  5: {
    step: 5,
    title: 'Desmascarando um Blefe — Desafio!',
    whatsHappening:
      'Morgana recuou diante do seu bloqueio! Agora é o turno do Boris: ele declarou Mercador (+3 moedas), mas está com suspeita alta (65). Se você desmascarar uma mentira, ele perde 1 carta, a ação é cancelada e você ganha +1 moeda!',
    yourMove: 'Clique em "Desafiar" no centro da mesa para pegar Boris no flagra!',
    boris: {
      id: 'bot_boris',
      nickname: 'Boris',
      avatar: 'bot-boris',
      coins: 3,
      suspicion: 65,
      activeCards: 2,
      revealedCards: ['barbaro'],
      eliminated: false,
      isTurn: true,
      speech: 'Sou o Mercador, quero minhas 3 moedas!',
    },
    morgana: {
      id: 'bot_morgana',
      nickname: 'Morgana',
      avatar: 'bot-morgana',
      coins: 3,
      suspicion: 15,
      activeCards: 3,
      revealedCards: [],
      eliminated: false,
      isTurn: false,
    },
    playerCoins: 7,
    playerSuspicion: 0,
    playerTurn: false,
    centerMode: 'reaction',
    reaction: {
      actorId: 'bot_boris',
      actorName: 'Boris',
      headline: 'Boris diz ser O Mercador',
      subtitle: 'Quer receber 3 moedas do tesouro.',
      showChallenge: true,
      showBlock: false,
      showPass: true,
      expectedReaction: 'challenge',
    },
    entryBanner: {
      id: 'after_block',
      text: 'Bloqueio bem-sucedido! Sua Ladina barrou o roubo da Morgana.',
      tone: 'arcane',
    },
    logOnEnter: 'Você bloqueou o roubo da Morgana usando sua Ladina real.',
  },

  6: {
    step: 6,
    title: 'Espionagem Real — Oráculo',
    whatsHappening:
      'Boris estava mentindo! Ele revelou o Alquimista (agora só tem 1 carta restante), a suspeita dele subiu para 90 (+25) e você ganhou +1 moeda de recompensa (8 moedas). Agora é sua vez: use seu Oráculo real para espiar as cartas secretas da Morgana!',
    yourMove: 'Clique em "Morrigan — Oráculo" na aba de habilidades.',
    targetMovePrompt: 'Agora clique em Morgana (na mesa ou no botão abaixo) para ver 2 cartas secretas dela.',
    boris: {
      id: 'bot_boris',
      nickname: 'Boris',
      avatar: 'bot-boris',
      coins: 3,
      suspicion: 90,
      activeCards: 1,
      revealedCards: ['barbaro', 'alquimista'],
      eliminated: false,
      isTurn: false,
    },
    morgana: {
      id: 'bot_morgana',
      nickname: 'Morgana',
      avatar: 'bot-morgana',
      coins: 3,
      suspicion: 15,
      activeCards: 3,
      revealedCards: [],
      eliminated: false,
      isTurn: false,
    },
    playerCoins: 8,
    playerSuspicion: 0,
    playerTurn: true,
    defaultActionTab: 'habilidades',
    centerMode: 'actions',
    expectedAction: 'habilidade_oraculo',
    expectedTarget: 'bot_morgana',
    entryBanner: {
      id: 'after_challenge',
      text: 'Boris estava mentindo! Ele perdeu 1 carta (Susp. +25) e você ganhou +1 moeda! (7 → 8)',
      tone: 'danger',
    },
    logOnEnter:
      'Desafio vencido! Boris mentiu como Mercador, revelou Alquimista, subiu para 90 de suspeita e você ganhou +1 moeda (total: 8).',
  },

  7: {
    step: 7,
    title: 'Golpe Final — Contratar Mercenário',
    whatsHappening:
      'Você descobriu as cartas da Morgana em segredo e está com 8 moedas! Contratar mercenário custa 7 moedas e elimina 1 carta sem chance de bloqueio ou desafio (lembre-se: com 10+ moedas essa jogada se torna obrigatória).',
    yourMove: 'Clique em "Contratar mercenário" (-7 moedas) nas Ações básicas.',
    targetMovePrompt: 'Agora clique em Boris (que tem apenas 1 carta restante) para eliminá-lo da mesa!',
    boris: {
      id: 'bot_boris',
      nickname: 'Boris',
      avatar: 'bot-boris',
      coins: 3,
      suspicion: 90,
      activeCards: 1,
      revealedCards: ['barbaro', 'alquimista'],
      eliminated: false,
      isTurn: false,
    },
    morgana: {
      id: 'bot_morgana',
      nickname: 'Morgana',
      avatar: 'bot-morgana',
      coins: 3,
      suspicion: 15,
      activeCards: 3,
      revealedCards: [],
      eliminated: false,
      isTurn: false,
    },
    playerCoins: 8,
    playerSuspicion: 0,
    playerTurn: true,
    defaultActionTab: 'basicas',
    centerMode: 'actions',
    expectedAction: 'contratar_mercenario',
    expectedTarget: 'bot_boris',
    entryBanner: {
      id: 'after_oracle',
      text: 'Segredo revelado! Você viu que Morgana guarda Ladina e Assassina.',
      tone: 'arcane',
    },
    logOnEnter: 'Você usou Morrigan (Oráculo) em Morgana e espiou Ladina e Assassina.',
  },

  8: {
    step: 8,
    title: 'Vitória no Treino!',
    whatsHappening:
      'Boris perdeu a última carta e foi eliminado! Você dominou todas as mecânicas essenciais de A Taverna e está pronto para enfrentar a mesa real.',
    yourMove: 'Escolha jogar uma partida real contra bots agora ou voltar ao menu principal.',
    boris: {
      id: 'bot_boris',
      nickname: 'Boris',
      avatar: 'bot-boris',
      coins: 3,
      suspicion: 90,
      activeCards: 0,
      revealedCards: ['barbaro', 'alquimista', 'ilusionista'],
      eliminated: true,
      isTurn: false,
    },
    morgana: {
      id: 'bot_morgana',
      nickname: 'Morgana',
      avatar: 'bot-morgana',
      coins: 3,
      suspicion: 15,
      activeCards: 3,
      revealedCards: [],
      eliminated: false,
      isTurn: false,
    },
    playerCoins: 1,
    playerSuspicion: 0,
    playerTurn: false,
    centerMode: 'victory',
    entryBanner: {
      id: 'after_mercenary',
      text: 'Golpe certeiro! Você contratou um mercenário (-7 moedas) e eliminou Boris!',
      tone: 'success',
    },
    logOnEnter: 'Você contratou um mercenário (-7 moedas) e eliminou Boris da mesa. Treino concluído!',
  },
};
