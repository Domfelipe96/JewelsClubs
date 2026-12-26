"use strict";

// Regras compartilháveis do Jewels Clubs (servidor e, futuramente, cliente).
// Sem dependências: pode ser copiado/importado pelo frontend sem segredos.
//
// Slots de cor: cada clube tem um slot = cor predominante da PEÇA no
// tabuleiro (inspirada no escudo/uniforme, ajustada para contraste).
// Numa partida entra no máximo UM clube por slot, garantindo peças de
// cores distintas mesmo com 7 clubes (difícil). Cada liga tem 8 slots.

const CLUBS = [
  // Liga brasileira (10)
  { id: "flamengo", name: "Flamengo", league: "brasileira", colorSlot: "vermelho" },
  { id: "corinthians", name: "Corinthians", league: "brasileira", colorSlot: "preto" },
  { id: "sao-paulo", name: "São Paulo", league: "brasileira", colorSlot: "branco" },
  { id: "santos", name: "Santos", league: "brasileira", colorSlot: "cinza" },
  { id: "gremio", name: "Grêmio", league: "brasileira", colorSlot: "azul-claro" },
  { id: "cruzeiro", name: "Cruzeiro", league: "brasileira", colorSlot: "azul" },
  { id: "atletico-mg", name: "Atlético-MG", league: "brasileira", colorSlot: "dourado" },
  { id: "fluminense", name: "Fluminense", league: "brasileira", colorSlot: "verde" },
  { id: "botafogo", name: "Botafogo", league: "brasileira", colorSlot: "preto" },
  { id: "vasco", name: "Vasco", league: "brasileira", colorSlot: "branco" },
  // Liga europeia (14)
  { id: "bayern-de-munique", name: "Bayern de Munique", league: "europeia", colorSlot: "vermelho" },
  { id: "liverpool", name: "Liverpool", league: "europeia", colorSlot: "vermelho" },
  { id: "arsenal", name: "Arsenal", league: "europeia", colorSlot: "vermelho" },
  { id: "chelsea", name: "Chelsea", league: "europeia", colorSlot: "azul" },
  { id: "psg", name: "PSG", league: "europeia", colorSlot: "azul" },
  { id: "inter-de-milao", name: "Inter de Milão", league: "europeia", colorSlot: "preto" },
  { id: "manchester-city", name: "Manchester City", league: "europeia", colorSlot: "azul-claro" },
  { id: "barcelona", name: "Barcelona", league: "europeia", colorSlot: "vinho" },
  { id: "real-madrid", name: "Real Madrid", league: "europeia", colorSlot: "branco" },
  { id: "tottenham", name: "Tottenham", league: "europeia", colorSlot: "branco" },
  { id: "juventus", name: "Juventus", league: "europeia", colorSlot: "preto" },
  { id: "milan", name: "Milan", league: "europeia", colorSlot: "vermelho" },
  { id: "borussia-dortmund", name: "Borussia Dortmund", league: "europeia", colorSlot: "amarelo" },
  { id: "celtic", name: "Celtic", league: "europeia", colorSlot: "verde" },
];

const CLUB_IDS = CLUBS.map((c) => c.id);
const CLUB_BY_ID = new Map(CLUBS.map((c) => [c.id, c]));
const LEAGUES = ["brasileira", "europeia"];
const MODES = ["classico", "relogio", "fases", "desafio-dia"];
const DIFFICULTY_CLUBS = { facil: 5, normal: 6, dificil: 7 };
const MODE_ALIASES = {
  classico: "classico", classic: "classico",
  relogio: "relogio", clock: "relogio",
  fases: "fases", levels: "fases", level: "fases",
  "desafio-dia": "desafio-dia", daily: "desafio-dia",
};
const DIFFICULTY_ALIASES = {
  facil: "facil", easy: "facil", normal: "normal", dificil: "dificil", hard: "dificil",
};
const PUBLIC_MODE = { classico: "classic", relogio: "clock", fases: "levels", "desafio-dia": "daily" };
const PUBLIC_DIFFICULTY = { facil: "easy", normal: "normal", dificil: "hard" };
const PUBLIC_LEAGUE = { brasileira: "br", europeia: "eu" };
// Mesma tabela de fases do frontend (liga, dificuldade, movimentos, objetivo, estrelas).
const LEVELS = [
  { level: 1, league: "brasileira", difficulty: "facil", moveLimit: 25, objective: { type: "score", target: 800 }, stars: [800, 1400, 2200] },
  { level: 2, league: "europeia", difficulty: "facil", moveLimit: 25, objective: { type: "collect", target: 25 }, stars: [700, 1300, 2000] },
  { level: 3, league: "brasileira", difficulty: "normal", moveLimit: 28, objective: { type: "marked", target: 12 }, stars: [900, 1600, 2400] },
  { level: 4, league: "europeia", difficulty: "normal", moveLimit: 28, objective: { type: "score", target: 1800 }, stars: [1800, 2600, 3600] },
  { level: 5, league: "brasileira", difficulty: "normal", moveLimit: 28, objective: { type: "collect", target: 40 }, stars: [1200, 2000, 3000] },
  { level: 6, league: "europeia", difficulty: "normal", moveLimit: 30, objective: { type: "marked", target: 20 }, stars: [1400, 2200, 3200] },
  { level: 7, league: "brasileira", difficulty: "dificil", moveLimit: 30, objective: { type: "score", target: 2600 }, stars: [2600, 3600, 4800] },
  { level: 8, league: "europeia", difficulty: "dificil", moveLimit: 30, objective: { type: "collect", target: 55 }, stars: [1800, 2800, 4000] },
  { level: 9, league: "brasileira", difficulty: "dificil", moveLimit: 30, objective: { type: "marked", target: 28 }, stars: [2000, 3000, 4200] },
  { level: 10, league: "europeia", difficulty: "dificil", moveLimit: 32, objective: { type: "score", target: 3400 }, stars: [3400, 4600, 6000] },
  { level: 11, league: "brasileira", difficulty: "dificil", moveLimit: 32, objective: { type: "collect", target: 70 }, stars: [2400, 3600, 5000] },
  { level: 12, league: "europeia", difficulty: "dificil", moveLimit: 32, objective: { type: "marked", target: 36 }, stars: [2800, 4000, 5600] },
];

// Tetos antiabuso (ver docs/regras-do-jogo.md). Pontos máximos por movimento
// usado: menos clubes = combos mais fáceis = teto por movimento maior.
const SCORE_PER_MOVE_CAP = { facil: 2500, normal: 2000, dificil: 1500 };
const MOVE_LIMITS = { classico: 30, "desafio-dia": 30, relogio: null };
const RELOGIO_TIME_LIMIT_SEC = 60;
const RELOGIO_MOVE_CAP = 120; // teto generoso: 2 movimentos/segundo
const RELOGIO_SCORE_CAP = { facil: 90000, normal: 75000, dificil: 60000 };

const ACHIEVEMENT_IDS = [
  "first-match", "score-1000", "score-3000", "score-5000",
  "combo-3", "combo-5",
  "special-line", "special-bomb", "special-diagonal", "special-golden",
  "specials-25", "daily-1", "daily-7", "levels-6", "levels-12",
  "collection-12", "collection-24", "record", "games-25",
];

const STAT_CAPS = {
  gamesPlayed: 100000,
  totalScore: 10000000,
  bestCombo: 20,
  dailyPlayed: 10000,
  levelsCompleted: 12,
  records: 100000,
};

function normalizeKey(value) {
  return String(value || "")
    .trim().toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[\s_]+/g, "-");
}

function dailyDateFor(timestampMs) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date(timestampMs));
  const get = (t) => parts.find((p) => p.type === t).value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

// PRNG determinístico (xmur3 + mulberry32): mesma seed = mesma sequência
// em qualquer máquina, sem depender de Math.random.
function rngFromSeed(seed) {
  const str = String(seed);
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i += 1) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(items, rng) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Sorteia `count` clubes de UMA liga, no máximo um por slot de cor.
function drawClubs(league, count, rng) {
  const bySlot = new Map();
  for (const club of CLUBS.filter((c) => c.league === league)) {
    if (!bySlot.has(club.colorSlot)) bySlot.set(club.colorSlot, []);
    bySlot.get(club.colorSlot).push(club);
  }
  const slots = shuffled([...bySlot.keys()], rng);
  if (count > slots.length) throw new Error("clubes_insuficientes");
  return slots.slice(0, count).map((slot) => {
    const options = bySlot.get(slot);
    return options[Math.floor(rng() * options.length)].id;
  });
}

function levelConfig(level, clubs) {
  const def = LEVELS[level - 1];
  if (!def) return null;
  const objective = { ...def.objective };
  if (objective.type === "collect") objective.clubId = clubs[level % clubs.length];
  return { ...def, objective };
}

// Monta a configuração completa de uma partida a partir da seed.
// Desafio do dia: seed derivada só da data => liga/clubes iguais para todos.
function matchConfig({ mode, difficulty, level, seed }) {
  const rng = rngFromSeed(seed);
  let league = LEAGUES[Math.floor(rng() * LEAGUES.length)];
  let effectiveDifficulty = mode === "desafio-dia" ? "normal" : difficulty;
  let levelDef = null;
  if (mode === "fases") {
    levelDef = LEVELS[level - 1];
    league = levelDef.league;
    effectiveDifficulty = levelDef.difficulty;
  }
  const clubs = drawClubs(league, DIFFICULTY_CLUBS[effectiveDifficulty], rng);
  let moveLimit = MOVE_LIMITS[mode] ?? null;
  let timeLimitSec = null;
  let objective = null;
  if (mode === "relogio") timeLimitSec = RELOGIO_TIME_LIMIT_SEC;
  if (mode === "fases") {
    const cfg = levelConfig(level, clubs);
    moveLimit = cfg.moveLimit;
    objective = cfg.objective;
  }
  return { league, clubs, difficulty: effectiveDifficulty, moveLimit, timeLimitSec, objective };
}

function dailySeed(dailyDate) {
  return `jewelsclubs-desafio-dia-${dailyDate}`;
}

function scoreCapFor(match) {
  if (match.mode === "relogio") return RELOGIO_SCORE_CAP[match.difficulty];
  const moves = match.moveLimit || 30;
  return moves * SCORE_PER_MOVE_CAP[match.difficulty];
}

module.exports = {
  CLUBS, CLUB_IDS, CLUB_BY_ID, LEAGUES, MODES, DIFFICULTY_CLUBS,
  MODE_ALIASES, DIFFICULTY_ALIASES, PUBLIC_MODE, PUBLIC_DIFFICULTY, PUBLIC_LEAGUE, LEVELS,
  SCORE_PER_MOVE_CAP, MOVE_LIMITS, RELOGIO_TIME_LIMIT_SEC, RELOGIO_MOVE_CAP,
  RELOGIO_SCORE_CAP, ACHIEVEMENT_IDS, STAT_CAPS,
  normalizeKey, dailyDateFor, rngFromSeed, drawClubs, levelConfig,
  matchConfig, dailySeed, scoreCapFor,
};
