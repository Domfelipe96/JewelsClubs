"use strict";
/* ============================================================
   Jewels Clubs — frontend estático (HTML/CSS/JS puro)
   Match-3 8x8 com escudos reais de clubes do Brasil e da Europa.
   Jogo gratuito: sem dinheiro, sem prêmios.
   ============================================================ */

/* ---------- Clubes (24) ----------
   slot = família de cor predominante. Em cada rodada entra no máximo
   um clube por slot, para as peças serem sempre distinguíveis.
   Brasil tem 6 slots (perfeito para o Normal). Europa tem 8 slots.
   Clubes removidos a pedido do criador não entram no sorteio nem na coleção. */
var CLUBS = [
  // Brasil
  { id: "flamengo",     name: "Flamengo",          league: "br", slot: "vermelho", color: "#c8102e", color2: "#8f0a20" },
  { id: "sao-paulo",    name: "São Paulo",         league: "br", slot: "vermelho", color: "#a31621", color2: "#6e0f16" },
  { id: "corinthians",  name: "Corinthians",       league: "br", slot: "branco",   color: "#eef0f2", color2: "#c9ced6", light: true },
  { id: "santos",       name: "Santos",            league: "br", slot: "branco",   color: "#e3e6ea", color2: "#b9bfc9", light: true },
  { id: "gremio",       name: "Grêmio",            league: "br", slot: "azul-claro", color: "#1f8ac0", color2: "#14638c" },
  { id: "cruzeiro",     name: "Cruzeiro",          league: "br", slot: "azul-royal", color: "#17479e", color2: "#0f2f6b" },
  { id: "atletico-mg",  name: "Atlético-MG",       league: "br", slot: "preto",    color: "#2b303c", color2: "#171a21" },
  { id: "botafogo",     name: "Botafogo",          league: "br", slot: "preto",    color: "#14161c", color2: "#05060a" },
  { id: "vasco",        name: "Vasco",             league: "br", slot: "preto",    color: "#454d5c", color2: "#2c323d" },
  { id: "criciuma",     name: "Criciúma",          league: "br", slot: "amarelo",  color: "#f7c500", color2: "#d9a800", light: true },
  // Europa (elite)
  { id: "bayern-de-munique",           name: "Bayern de Munique", league: "eu", slot: "vermelho", color: "#dc052d", color2: "#9c0420" },
  { id: "liverpool",        name: "Liverpool",         league: "eu", slot: "vermelho", color: "#b30d2e", color2: "#7c0920" },
  { id: "arsenal",          name: "Arsenal",           league: "eu", slot: "vermelho", color: "#d00027", color2: "#8f001b" },
  { id: "chelsea",          name: "Chelsea",           league: "eu", slot: "azul",     color: "#034694", color2: "#022f63" },
  { id: "psg",              name: "PSG",               league: "eu", slot: "azul",     color: "#004170", color2: "#002a4a" },
  { id: "inter-de-milao",      name: "Inter de Milão",    league: "eu", slot: "azul",     color: "#0068a8", color2: "#00436e" },
  { id: "manchester-city",  name: "Manchester City",   league: "eu", slot: "celeste",  color: "#6cabdd", color2: "#4783b8" },
  { id: "barcelona",        name: "Barcelona",         league: "eu", slot: "grena",    color: "#7a1f3d", color2: "#52142a" },
  { id: "real-madrid",      name: "Real Madrid",       league: "eu", slot: "branco",   color: "#f5edd3", color2: "#ddd0a4", light: true },
  { id: "tottenham",        name: "Tottenham",         league: "eu", slot: "branco",   color: "#e8ecf5", color2: "#bcc6da", light: true },
  { id: "juventus",         name: "Juventus",          league: "eu", slot: "branco",   color: "#f2f2f2", color2: "#cfcfcf", light: true },
  { id: "milan",            name: "Milan",             league: "eu", slot: "vinho",    color: "#8a0f1d", color2: "#570912" },
  { id: "borussia-dortmund",name: "Borussia Dortmund", league: "eu", slot: "amarelo",  color: "#f7c500", color2: "#d9a800", light: true },
  { id: "roma",             name: "Roma",              league: "eu", slot: "laranja",  color: "#e86a17", color2: "#b94a08" }
];
var CLUB_BY_ID = {};
CLUBS.forEach(function (c) { CLUB_BY_ID[c.id] = c; });
var LEAGUE_NAMES = { br: "Brasil", eu: "Europa" };

/* ---------- Motor do jogo (lógica pura, testável) ---------- */
var Engine = (function () {
  var SIZE = 8;
  var nextId = 1;

  function hashSeed(str) {
    var h = 2166136261 >>> 0;
    str = String(str == null ? "" : str);
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  // RNG determinístico a partir da seed do servidor (Desafio do Dia reproduzível)
  function makeRng(seed) {
    var a = hashSeed(seed) || 123456789;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr, rng) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  // Escolhe clubes de UMA liga só, um por slot de cor (5/6/7 conforme dificuldade).
  function selectClubs(league, count, rng) {
    var pool = CLUBS.filter(function (c) { return c.league === league; });
    var slots = {};
    pool.forEach(function (c) { (slots[c.slot] = slots[c.slot] || []).push(c); });
    var slotNames = shuffle(Object.keys(slots), rng);
    var picked = [];
    slotNames.forEach(function (s) {
      if (picked.length >= count) return;
      var options = slots[s];
      picked.push(options[Math.floor(rng() * options.length)].id);
    });
    // Difícil (7) no Brasil: só há 6 slots; entra um segundo clube do slot
    // "preto"/"vermelho" com tom bem diferente (grafite x preto, vivo x escuro).
    if (picked.length < count) {
      var rest = shuffle(pool.filter(function (c) { return picked.indexOf(c.id) === -1; }), rng);
      // prefere tons mais distintos dos já escolhidos
      rest.sort(function (a, b) { return colorDistance(b, picked) - colorDistance(a, picked); });
      while (picked.length < count && rest.length) picked.push(rest.shift().id);
    }
    return picked;
  }
  function hexRgb(hex) {
    return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
  }
  function colorDistance(club, pickedIds) {
    var rgb = hexRgb(club.color), min = 1e9;
    pickedIds.forEach(function (id) {
      var o = hexRgb(CLUB_BY_ID[id].color);
      var d = Math.pow(rgb[0] - o[0], 2) + Math.pow(rgb[1] - o[1], 2) + Math.pow(rgb[2] - o[2], 2);
      if (d < min) min = d;
    });
    return min;
  }
  function pickLeague(rng) { return rng() < 0.5 ? "br" : "eu"; }

  function makePiece(clubId, special) {
    return { id: nextId++, club: clubId, special: special || null };
  }
  function randomClub(clubIds, rng) {
    return clubIds[Math.floor(rng() * clubIds.length)];
  }
  // Tabuleiro inicial: sem combinações prontas e com pelo menos uma jogada.
  function createBoard(clubIds, rng) {
    for (var attempt = 0; attempt < 200; attempt++) {
      var board = [];
      for (var r = 0; r < SIZE; r++) {
        board.push([]);
        for (var c = 0; c < SIZE; c++) {
          var club, guard = 0;
          do {
            club = randomClub(clubIds, rng); guard++;
          } while (guard < 30 && (
            (c >= 2 && board[r][c - 1].club === club && board[r][c - 2].club === club) ||
            (r >= 2 && board[r - 1][c].club === club && board[r - 2][c].club === club) ||
            (r >= 1 && c >= 1 && board[r - 1][c].club === club && board[r][c - 1].club === club && board[r - 1][c - 1].club === club)
          ));
          board[r].push(makePiece(club));
        }
      }
      if (findPossibleMove(board)) return board;
    }
    return board;
  }
  function inBounds(r, c) { return r >= 0 && r < SIZE && c >= 0 && c < SIZE; }
  function key(r, c) { return r * SIZE + c; }

  // Todas as sequências (linhas/colunas >=3) e quadrados 2x2.
  function findFormations(board) {
    var runs = [], squares = [], r, c, len, club;
    for (r = 0; r < SIZE; r++) {
      c = 0;
      while (c < SIZE) {
        club = board[r][c] && board[r][c].club; len = 1;
        while (c + len < SIZE && board[r][c + len] && board[r][c + len].club === club) len++;
        if (club && len >= 3) {
          var cells = [];
          for (var i = 0; i < len; i++) cells.push([r, c + i]);
          runs.push({ dir: "h", club: club, cells: cells, len: len });
        }
        c += len;
      }
    }
    for (c = 0; c < SIZE; c++) {
      r = 0;
      while (r < SIZE) {
        club = board[r][c] && board[r][c].club; len = 1;
        while (r + len < SIZE && board[r + len][c] && board[r + len][c].club === club) len++;
        if (club && len >= 3) {
          var cells2 = [];
          for (var j = 0; j < len; j++) cells2.push([r + j, c]);
          runs.push({ dir: "v", club: club, cells: cells2, len: len });
        }
        r += len;
      }
    }
    for (r = 0; r < SIZE - 1; r++) {
      for (c = 0; c < SIZE - 1; c++) {
        var a = board[r][c];
        if (a && board[r][c + 1] && board[r + 1][c] && board[r + 1][c + 1] &&
            board[r][c + 1].club === a.club && board[r + 1][c].club === a.club &&
            board[r + 1][c + 1].club === a.club) {
          squares.push({ club: a.club, cells: [[r, c], [r, c + 1], [r + 1, c], [r + 1, c + 1]] });
        }
      }
    }
    return { runs: runs, squares: squares };
  }
  function hasMatch(board) {
    var f = findFormations(board);
    return f.runs.length > 0 || f.squares.length > 0;
  }
  function swapCells(board, a, b) {
    var t = board[a[0]][a[1]];
    board[a[0]][a[1]] = board[b[0]][b[1]];
    board[b[0]][b[1]] = t;
  }
  function findPossibleMove(board) {
    var dirs = [[0, 1], [1, 0]];
    for (var r = 0; r < SIZE; r++) {
      for (var c = 0; c < SIZE; c++) {
        for (var d = 0; d < dirs.length; d++) {
          var r2 = r + dirs[d][0], c2 = c + dirs[d][1];
          if (!inBounds(r2, c2)) continue;
          var pa = board[r][c], pb = board[r2][c2];
          if (pa.special && pb.special) return [[r, c], [r2, c2]];
          if (pa.special === "golden" || pb.special === "golden") return [[r, c], [r2, c2]];
          if (pa.club === pb.club) continue;
          swapCells(board, [r, c], [r2, c2]);
          var ok = hasMatch(board);
          swapCells(board, [r, c], [r2, c2]);
          if (ok) return [[r, c], [r2, c2]];
        }
      }
    }
    return null;
  }

  /* Decide o que limpar e quais especiais criar a partir das formações.
     Prioridade: 5 em linha (Bola de Ouro) > L/T (Bomba) > 4 em linha
     (Linha H/V) > quadrado 2x2 (Diagonal X). A especial nasce na casa
     da peça trocada quando possível, senão no meio da formação. */
  function planClear(board, swapped) {
    var f = findFormations(board);
    if (!f.runs.length && !f.squares.length) return null;
    var clear = {};      // key -> [r,c]
    var create = [];     // {r,c,type,club}
    var usedCells = {};  // células já destinadas a virar especial
    function addClear(r, c) { clear[key(r, c)] = [r, c]; }
    function pickSpawn(cells) {
      if (swapped) {
        for (var i = 0; i < swapped.length; i++) {
          for (var j = 0; j < cells.length; j++) {
            if (cells[j][0] === swapped[i][0] && cells[j][1] === swapped[i][1] &&
                !usedCells[key(cells[j][0], cells[j][1])]) return cells[j];
          }
        }
      }
      var mid = cells[Math.floor(cells.length / 2)];
      if (!usedCells[key(mid[0], mid[1])]) return mid;
      for (var k = 0; k < cells.length; k++) {
        if (!usedCells[key(cells[k][0], cells[k][1])]) return cells[k];
      }
      return mid;
    }
    function claimSpawn(cells, type, club) {
      var pos = pickSpawn(cells);
      usedCells[key(pos[0], pos[1])] = true;
      delete clear[key(pos[0], pos[1])];
      create.push({ r: pos[0], c: pos[1], type: type, club: club });
      return pos;
    }
    var consumedRuns = {};
    // 1) 5+ em linha -> Bola de Ouro
    f.runs.forEach(function (run, idx) {
      run.cells.forEach(function (cell) { addClear(cell[0], cell[1]); });
      if (run.len >= 5) {
        claimSpawn(run.cells, "golden", run.club);
        consumedRuns[idx] = true;
      }
    });
    // 2) L/T: interseção de linha horizontal com vertical do mesmo clube -> Bomba 3x3
    var hRuns = f.runs.map(function (run, idx) { return { run: run, idx: idx }; }).filter(function (x) { return x.run.dir === "h"; });
    var vRuns = f.runs.map(function (run, idx) { return { run: run, idx: idx }; }).filter(function (x) { return x.run.dir === "v"; });
    hRuns.forEach(function (h) {
      vRuns.forEach(function (v) {
        if (h.run.club !== v.run.club) return;
        if (consumedRuns[h.idx] && consumedRuns[v.idx]) return;
        var inter = null;
        h.run.cells.forEach(function (hc) {
          v.run.cells.forEach(function (vc) {
            if (hc[0] === vc[0] && hc[1] === vc[1]) inter = hc;
          });
        });
        if (inter && !usedCells[key(inter[0], inter[1])]) {
          usedCells[key(inter[0], inter[1])] = true;
          delete clear[key(inter[0], inter[1])];
          create.push({ r: inter[0], c: inter[1], type: "bomb", club: h.run.club });
          consumedRuns[h.idx] = true;
          consumedRuns[v.idx] = true;
        }
      });
    });
    // 3) 4 em linha -> Linha (horizontal limpa a fileira; vertical limpa a coluna)
    f.runs.forEach(function (run, idx) {
      if (run.len === 4 && !consumedRuns[idx]) {
        claimSpawn(run.cells, run.dir === "h" ? "line-h" : "line-v", run.club);
        consumedRuns[idx] = true;
      }
    });
    // 4) Quadrado 2x2 -> Diagonal X (se não foi absorvido por uma linha maior)
    f.squares.forEach(function (sq) {
      var overlapsRun = sq.cells.some(function (cell) { return !!clear[key(cell[0], cell[1])] || !!usedCells[key(cell[0], cell[1])]; });
      sq.cells.forEach(function (cell) { if (!usedCells[key(cell[0], cell[1])]) addClear(cell[0], cell[1]); });
      if (!overlapsRun) claimSpawn(sq.cells, "diagonal", sq.club);
    });
    return { clear: Object.keys(clear).map(function (k) { return clear[k]; }), create: create };
  }

  // Células atingidas pelo disparo de uma especial em (r,c).
  function specialBlast(board, r, c, type, club) {
    var cells = [], i, dr, dc;
    if (type === "line-h") {
      for (i = 0; i < SIZE; i++) cells.push([r, i]);
    } else if (type === "line-v") {
      for (i = 0; i < SIZE; i++) cells.push([i, c]);
    } else if (type === "bomb") {
      for (dr = -1; dr <= 1; dr++) for (dc = -1; dc <= 1; dc++) {
        if (inBounds(r + dr, c + dc)) cells.push([r + dr, c + dc]);
      }
    } else if (type === "diagonal") {
      var dirs = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
      cells.push([r, c]);
      dirs.forEach(function (d) {
        var rr = r + d[0], cc = c + d[1];
        while (inBounds(rr, cc)) { cells.push([rr, cc]); rr += d[0]; cc += d[1]; }
      });
    } else if (type === "golden") {
      for (var rr2 = 0; rr2 < SIZE; rr2++) for (var cc2 = 0; cc2 < SIZE; cc2++) {
        if (board[rr2][cc2] && board[rr2][cc2].club === club) cells.push([rr2, cc2]);
      }
      cells.push([r, c]);
    }
    return cells;
  }

  /* Expande o conjunto de limpeza disparando especiais atingidas em cadeia.
     protect: chaves de casas onde uma especial nova vai nascer (não disparam). */
  function expandChain(board, initialCells, protect) {
    var clear = {}, queue = [];
    protect = protect || {};
    function add(r, c, fromBlast) {
      var k = key(r, c);
      if (clear[k]) return;
      clear[k] = [r, c];
      var piece = board[r][c];
      if (piece && piece.special && !protect[k]) {
        queue.push([r, c, piece.special, piece.club]);
      }
    }
    initialCells.forEach(function (cell) { add(cell[0], cell[1], false); });
    var triggered = [];
    while (queue.length) {
      var item = queue.shift();
      triggered.push({ r: item[0], c: item[1], type: item[2], club: item[3] });
      specialBlast(board, item[0], item[1], item[2], item[3]).forEach(function (cell) {
        add(cell[0], cell[1], true);
      });
    }
    return {
      cells: Object.keys(clear).map(function (k) { return clear[k]; }),
      triggered: triggered
    };
  }

  // Efeito combinado ao trocar duas especiais vizinhas.
  function comboBlast(board, a, b) {
    var pa = board[a[0]][a[1]], pb = board[b[0]][b[1]];
    var cells = {}, r, c, i;
    function add(rr, cc) { if (inBounds(rr, cc)) cells[key(rr, cc)] = [rr, cc]; }
    function addBlast(pos, piece) {
      specialBlast(board, pos[0], pos[1], piece.special, piece.club).forEach(function (cell) { add(cell[0], cell[1]); });
    }
    var types = [pa.special, pb.special].sort().join("+");
    if (types === "golden+golden") {
      for (r = 0; r < SIZE; r++) for (c = 0; c < SIZE; c++) add(r, c);
    } else if (pa.special === "golden" || pb.special === "golden") {
      // Bola de Ouro + especial: limpa todos do escudo da outra especial
      // e dispara o efeito dela a partir de cada um desses escudos.
      var goldenPos = pa.special === "golden" ? a : b;
      var otherPos = pa.special === "golden" ? b : a;
      var other = board[otherPos[0]][otherPos[1]];
      add(goldenPos[0], goldenPos[1]);
      for (r = 0; r < SIZE; r++) for (c = 0; c < SIZE; c++) {
        if (board[r][c] && board[r][c].club === other.club) {
          add(r, c);
          specialBlast(board, r, c, other.special, other.club).forEach(function (cell) { add(cell[0], cell[1]); });
        }
      }
    } else if (types === "bomb+bomb") {
      for (r = a[0] - 2; r <= a[0] + 2; r++) for (c = a[1] - 2; c <= a[1] + 2; c++) add(r, c);
      for (r = b[0] - 2; r <= b[0] + 2; r++) for (c = b[1] - 2; c <= b[1] + 2; c++) add(r, c);
    } else if (types.indexOf("bomb") !== -1 && types.indexOf("line") !== -1) {
      // Linha + Bomba: cruz grossa (3 fileiras + 3 colunas)
      for (i = -1; i <= 1; i++) {
        for (c = 0; c < SIZE; c++) add(a[0] + i, c);
        for (r = 0; r < SIZE; r++) add(r, a[1] + i);
      }
      add(b[0], b[1]);
    } else if ((pa.special === "line-h" || pa.special === "line-v") &&
               (pb.special === "line-h" || pb.special === "line-v")) {
      // Linha + Linha: cruz completa
      for (i = 0; i < SIZE; i++) { add(a[0], i); add(i, a[1]); }
      add(b[0], b[1]);
    } else {
      // Diagonal envolvida (ou demais combinações): dispara as duas ampliadas
      addBlast(a, pa);
      addBlast(b, pb);
      if (pa.special === "diagonal" || pb.special === "diagonal") {
        for (i = 0; i < SIZE; i++) { add(a[0], i); add(i, a[1]); }
      }
    }
    return Object.keys(cells).map(function (k) { return cells[k]; });
  }

  // Gravidade + reposição determinística pela seed. Retorna peças novas com origem.
  function applyGravity(board, clubIds, rng) {
    var spawned = [];
    for (var c = 0; c < SIZE; c++) {
      var write = SIZE - 1;
      for (var r = SIZE - 1; r >= 0; r--) {
        if (board[r][c]) {
          if (write !== r) { board[write][c] = board[r][c]; board[r][c] = null; }
          write--;
        }
      }
      var missing = write + 1;
      for (var r2 = write; r2 >= 0; r2--) {
        var piece = makePiece(randomClub(clubIds, rng));
        board[r2][c] = piece;
        spawned.push({ piece: piece, r: r2, c: c, fromRow: r2 - missing });
      }
    }
    return spawned;
  }

  // Embaralha quando não há jogada possível (mantém especiais no lugar).
  function reshuffle(board, rng) {
    var positions = [], clubs = [];
    for (var r = 0; r < SIZE; r++) for (var c = 0; c < SIZE; c++) {
      if (!board[r][c].special) { positions.push([r, c]); clubs.push(board[r][c].club); }
    }
    for (var attempt = 0; attempt < 200; attempt++) {
      var mixed = shuffle(clubs, rng);
      positions.forEach(function (pos, i) { board[pos[0]][pos[1]].club = mixed[i]; });
      if (!hasMatch(board) && findPossibleMove(board)) return true;
    }
    return false;
  }

  return {
    SIZE: SIZE, makeRng: makeRng, hashSeed: hashSeed, shuffle: shuffle,
    selectClubs: selectClubs, pickLeague: pickLeague, createBoard: createBoard,
    findFormations: findFormations, hasMatch: hasMatch, findPossibleMove: findPossibleMove,
    planClear: planClear, specialBlast: specialBlast, expandChain: expandChain,
    comboBlast: comboBlast, applyGravity: applyGravity, reshuffle: reshuffle,
    swapCells: swapCells, makePiece: makePiece, key: key
  };
})();

if (typeof module !== "undefined" && module.exports) {
  module.exports = { Engine: Engine, CLUBS: CLUBS, CLUB_BY_ID: CLUB_BY_ID };
}

/* ============================================================
   Interface (somente no navegador)
   ============================================================ */
if (typeof document !== "undefined") {
(function () {
  "use strict";

  /* ---------- Configuração / API ---------- */
  var cfg = window.JEWELSCLUBS_CONFIG || {};
  var apiOverride = null;
  try {
    var params = new URLSearchParams(window.location.search);
    var q = params.get("api");
    var host = window.location.hostname;
    // Override de API só para teste local: página em localhost/127.0.0.1
    // e destino também em localhost/127.0.0.1.
    if (q && (host === "localhost" || host === "127.0.0.1")) {
      var u = new URL(q);
      if ((u.hostname === "localhost" || u.hostname === "127.0.0.1") &&
          (u.protocol === "http:" || u.protocol === "https:")) {
        apiOverride = u.origin;
      }
    }
  } catch (e) { /* ignora override inválido */ }
  var API_URL = (apiOverride || cfg.API_URL || "").replace(/\/+$/, "");
  var API_CONFIGURED = !!cfg.API_CONFIGURED || !!apiOverride;

  var TOKEN_KEY = "jewelsclubs_token";
  var PREFS_KEY = "jewelsclubs_prefs";
  var state = {
    token: null, me: null, profile: null, rankings: null, history: [],
    recoveryAvailable: null, dailyDate: null, serverNow: null, serverAwake: false,
    tab: "play", rankingTab: "general",
    difficulty: "normal", // easy | normal | hard
    prefs: { sound: true, vibration: true }
  };
  try {
    state.token = window.localStorage.getItem(TOKEN_KEY);
    var savedPrefs = JSON.parse(window.localStorage.getItem(PREFS_KEY) || "null");
    if (savedPrefs) state.prefs = Object.assign(state.prefs, savedPrefs);
  } catch (e) { /* armazenamento indisponível */ }

  function savePrefs() {
    try { window.localStorage.setItem(PREFS_KEY, JSON.stringify(state.prefs)); } catch (e) {}
  }
  function setToken(token) {
    state.token = token || null;
    try {
      if (token) window.localStorage.setItem(TOKEN_KEY, token);
      else window.localStorage.removeItem(TOKEN_KEY);
    } catch (e) {}
  }

  function api(path, options) {
    options = options || {};
    var headers = { "Content-Type": "application/json" };
    if (state.token) headers["Authorization"] = "Bearer " + state.token;
    return fetch(API_URL + path, {
      method: options.method || "GET",
      headers: headers,
      body: options.body ? JSON.stringify(options.body) : undefined
    }).then(function (res) {
      state.serverAwake = true;
      return res.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) { /* não-JSON */ }
        // Erro para a pessoa é sempre data.message (português); data.error
        // é só o código técnico interno, guardado em err.code.
        if (res.status === 401) {
          setToken(null);
          state.me = null;
          var err401 = new Error((data && data.message) || "Sua sessão expirou. Entre novamente.");
          err401.status = 401;
          err401.code = data && data.error;
          err401.data = data;
          throw err401;
        }
        if (!res.ok || (data && data.ok === false)) {
          var err = new Error((data && data.message) ||
            "Algo deu errado (erro " + res.status + "). Tente novamente.");
          err.status = res.status;
          err.code = data && data.error;
          err.data = data;
          throw err;
        }
        return data || {};
      });
    }, function () {
      throw new Error("Sem conexão com o servidor. Verifique sua internet e tente de novo.");
    });
  }

  function applyState(data) {
    if (!data) return;
    if (data.token) setToken(data.token);
    if (data.me) state.me = data.me;
    if (data.profile) state.profile = normalizeProfile(data.profile);
    if (data.rankings) state.rankings = data.rankings;
    if (Array.isArray(data.history)) state.history = data.history;
    if (typeof data.recoveryAvailable === "boolean") state.recoveryAvailable = data.recoveryAvailable;
    if (data.dailyDate) state.dailyDate = data.dailyDate;
    if (data.serverNow) state.serverNow = data.serverNow;
    if (state.me && state.me.favoriteClub && state.profile && !state.profile.favoriteClub) {
      state.profile.favoriteClub = state.me.favoriteClub;
    }
  }
  function normalizeProfile(p) {
    p = p || {};
    return {
      favoriteClub: p.favoriteClub || null,
      collection: Array.isArray(p.collection) ? p.collection.slice() : [],
      achievements: Array.isArray(p.achievements) ? p.achievements.slice() : [],
      stats: normalizeStats(p.stats),
      levelProgress: normalizeLevelProgress(p.levelProgress)
    };
  }
  function normalizeStats(s) {
    s = s || {};
    var sp = s.specialsCreated || {};
    return {
      gamesPlayed: s.gamesPlayed || 0,
      totalScore: s.totalScore || 0,
      bestCombo: s.bestCombo || 0,
      dailyPlayed: s.dailyPlayed || 0,
      levelsCompleted: s.levelsCompleted || 0,
      records: s.records || 0,
      specialsCreated: {
        line: sp.line || 0, bomb: sp.bomb || 0,
        diagonal: sp.diagonal || 0, golden: sp.golden || 0
      },
      clearedByClub: (s.clearedByClub && typeof s.clearedByClub === "object") ? s.clearedByClub : {}
    };
  }
  function normalizeLevelProgress(lp) {
    lp = lp || {};
    return {
      unlocked: Math.max(1, lp.unlocked || 1),
      stars: (lp.stars && typeof lp.stars === "object") ? lp.stars : {},
      best: (lp.best && typeof lp.best === "object") ? lp.best : {}
    };
  }

  /* ---------- Utilidades de tela ---------- */
  var appEl = document.getElementById("app");
  var tabbarEl = document.getElementById("tabbar");
  var topbarUserEl = document.getElementById("topbarUser");
  var topbarNickEl = document.getElementById("topbarNick");
  var toastEl = document.getElementById("toast");
  var modalRoot = document.getElementById("modalRoot");
  var toastTimer = null;

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function fmt(n) { return Number(n || 0).toLocaleString("pt-BR"); }
  function toast(msg, ms) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, ms || 3200);
  }
  function crestImg(clubId, alt) {
    return '<img src="assets/' + clubId + '.png" alt="' + esc(alt || "") + '" loading="eager" decoding="async" draggable="false">';
  }
  // Pré-carrega e decodifica os escudos da rodada antes de as peças entrarem,
  // para nenhuma peça nova engasgar ao cair no tabuleiro.
  var crestCache = {};
  function preloadCrests(clubIds) {
    return Promise.all((clubIds || []).map(function (clubId) {
      if (!crestCache[clubId]) {
        crestCache[clubId] = new Promise(function (resolve) {
          var img = new Image();
          img.onload = function () {
            if (img.decode) img.decode().then(resolve, resolve);
            else resolve();
          };
          img.onerror = resolve;
          img.src = "assets/" + clubId + ".png";
        });
      }
      return crestCache[clubId];
    }));
  }
  function miniPiece(clubId, extraClass) {
    var club = CLUB_BY_ID[clubId];
    if (!club) return "";
    return '<span class="mini-piece' + (club.light ? " light" : "") + (extraClass ? " " + extraClass : "") +
      '" style="background:linear-gradient(150deg,' + club.color + ',' + club.color2 + ')" title="' +
      esc(club.name) + '">' + crestImg(clubId, club.name) + "</span>";
  }
  function favoriteClubId() {
    return (state.profile && state.profile.favoriteClub) ||
           (state.me && state.me.favoriteClub) || null;
  }
  function updateChrome() {
    var logged = !!state.me;
    tabbarEl.hidden = !logged || !!game.active;
    topbarUserEl.hidden = !logged || !!game.active || !!game.starting;
    if (logged) topbarNickEl.textContent = state.me.nickname || "";
    Array.prototype.forEach.call(tabbarEl.querySelectorAll(".tab-btn"), function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-tab") === state.tab);
    });
  }
  var loggingOut = false;
  document.getElementById("logoutBtn").addEventListener("click", function () {
    if (game.active || loggingOut) return;
    loggingOut = true;
    // Revoga a sessão no servidor antes de limpar o estado local;
    // se a chamada falhar (sem rede, sessão já expirada), sai local mesmo assim.
    var revoke = state.token
      ? api("/api/logout", { method: "POST", body: {} }).catch(function () { /* sai local */ })
      : Promise.resolve();
    revoke.then(function () {
      loggingOut = false;
      setToken(null);
      state.me = null; state.profile = null; state.rankings = null; state.history = [];
      toast("Você saiu. Até a próxima partida!");
      renderAuth("login");
    });
  });
  tabbarEl.addEventListener("click", function (ev) {
    var btn = ev.target.closest(".tab-btn");
    if (!btn || game.active) return;
    state.tab = btn.getAttribute("data-tab");
    renderTab();
  });

  /* ---------- Som (WebAudio) e vibração ---------- */
  var audioCtx = null;
  function beep(freq, dur, type, delay, vol) {
    if (!state.prefs.sound) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume();
      var t = audioCtx.currentTime + (delay || 0);
      var osc = audioCtx.createOscillator();
      var gain = audioCtx.createGain();
      osc.type = type || "sine";
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(vol || 0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.start(t); osc.stop(t + dur + 0.02);
    } catch (e) { /* sem áudio */ }
  }
  var SFX = {
    select: function () { beep(660, 0.06, "sine", 0, 0.05); },
    swap: function () { beep(440, 0.08, "triangle", 0, 0.07); beep(560, 0.08, "triangle", 0.05, 0.07); },
    invalid: function () { beep(180, 0.14, "square", 0, 0.05); },
    match: function (combo) {
      var base = 520 + Math.min(combo, 8) * 60;
      beep(base, 0.1, "triangle", 0, 0.1);
      beep(base * 1.25, 0.1, "triangle", 0.06, 0.1);
      beep(base * 1.5, 0.14, "triangle", 0.12, 0.1);
    },
    special: function () { beep(880, 0.16, "sawtooth", 0, 0.06); beep(1320, 0.2, "sawtooth", 0.08, 0.06); },
    boom: function () { beep(120, 0.35, "sawtooth", 0, 0.14); beep(70, 0.4, "triangle", 0.02, 0.16); },
    win: function () { [523, 659, 784, 1046].forEach(function (f, i) { beep(f, 0.22, "triangle", i * 0.13, 0.12); }); },
    lose: function () { [392, 330, 262].forEach(function (f, i) { beep(f, 0.24, "triangle", i * 0.16, 0.1); }); }
  };
  function vibrate(pattern) {
    if (!state.prefs.vibration) return;
    try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (e) {}
  }

  /* ---------- Telas de acesso (login obrigatório) ---------- */
  // Tela inicial com peças iguais às da rodada: escudo real do clube
  // dentro da peça colorida, só clubes atuais e sem peça verde.
  var HERO_CLUBS = ["flamengo", "criciuma", "corinthians", "gremio", "barcelona", "roma", "real-madrid", "borussia-dortmund"];
  function heroHtml() {
    return '<section class="hero">' +
      "<h1>Jewels <span class=\"gold\">Clubs</span></h1>" +
      "<p>O match-3 dos escudos: combine clubes do Brasil ou da elite da Europa, " +
      "crie peças especiais com borda dourada e suba no ranking.</p>" +
      '<div class="hero-crests">' + HERO_CLUBS.map(function (id) { return miniPiece(id); }).join("") + "</div>" +
      '<div class="hero-points"><span>⚽ 24 clubes</span><span>🏆 Ranking e amigos</span>' +
      "<span>📅 Desafio do Dia</span><span>🆓 Grátis, sem prêmios</span></div>" +
      "</section>";
  }
  function configNoticeHtml() {
    if (API_CONFIGURED) return "";
    return '<div class="notice">🛠️ O servidor do Jewels Clubs está em preparação. ' +
      "O cadastro e o login serão liberados assim que ele entrar no ar.</div>";
  }
  // Mesmo filtro básico do servidor: apelido ofensivo não entra no
  // ranking. Normaliza acentos/caixa/separadores/trocas por números e
  // confere por palavra/início/fim, sem barrar apelido normal de torcedor
  // nem palavra comum que só contém o trecho ("Computador10").
  var OFFENSIVE_NICKNAME_STEMS = [
    "puta", "puto", "putaria", "caralho", "porra", "merda", "bosta",
    "foda", "fodase", "fodao", "cuzao", "cuzinho", "arrombado", "babaca",
    "otario", "corno", "chifrudo", "viado", "bicha", "traveco", "macaco",
    "nazi", "hitler", "estupro", "estuprador", "pedofilo", "pedofilia",
    "fuck", "shit", "bitch", "asshole", "dick", "pussy", "cunt",
    "nigger", "nigga", "faggot", "retard", "whore", "slut", "rape",
    "rapist", "pedophile"
  ];
  var NICKNAME_NOT_ALLOWED_MSG =
    "Esse apelido não pode aparecer no ranking. Escolha outro apelido, por favor. 🙂";
  var SAFE_NICKNAME_PREFIXES = [
    "computador", "disputa", "reputacao", "deputado", "amputado"
  ];
  function offensiveNickname(value) {
    var spaced = String(value || "")
      .replace(/([a-zà-ÿ])([A-ZÀ-Þ])/g, "$1 $2")
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[@4]/g, "a").replace(/0/g, "o").replace(/[1!|]/g, "i")
      .replace(/3/g, "e").replace(/[5$]/g, "s").replace(/7/g, "t")
      .replace(/[^a-z0-9]+/g, " ").trim();
    if (!spaced) return false;
    var tokens = spaced.split(" ").filter(Boolean);
    var compact = tokens.join("");
    var candidates = tokens.concat([compact, compact.replace(/(.)\1+/g, "$1")]);
    tokens.forEach(function (token) { candidates.push(token.replace(/(.)\1+/g, "$1")); });
    return candidates.some(function (candidate) {
      var core = candidate.replace(/^[0-9]+|[0-9]+$/g, "");
      if (SAFE_NICKNAME_PREFIXES.some(function (safe) { return core.indexOf(safe) === 0; })) return false;
      if (core === "cu" || core === "kkk") return true;
      return OFFENSIVE_NICKNAME_STEMS.some(function (stem) {
        var stemCollapsed = stem.replace(/(.)\1+/g, "$1");
        return core === stem || core === stemCollapsed ||
          core.indexOf(stem) === 0 || core.slice(-stem.length) === stem ||
          core.indexOf(stemCollapsed) === 0 ||
          core.slice(-stemCollapsed.length) === stemCollapsed;
      });
    });
  }
  // Faixa clara de projeto demonstrativo (padrão Leaf Tech/Museu),
  // visível antes do formulário de login e de cadastro.
  var DEMO_BANNER_HTML =
    '<p class="demo-banner" role="note">🧪 <strong>Projeto demonstrativo</strong> — ' +
    "pode testar com dados fictícios. Use uma senha exclusiva deste teste, " +
    "diferente das suas outras senhas.</p>";
  var PRIVACY_NOTE_HTML =
    '<p class="privacy-note">🔒 Privacidade: seu e-mail é usado só para login e ' +
    "recuperação de senha. Seu apelido aparece no ranking.</p>";
  var FAN_NOTE_HTML =
    '<p class="footer-note">Projeto de fã, sem afiliação oficial com os clubes.<br>' +
    "Jogo gratuito, só por pontos e ranking — sem dinheiro, sem apostas e sem prêmios.</p>";
  function passwordField(id, label, autocomplete, hint) {
    return '<div class="field"><label for="' + id + '">' + label + "</label>" +
      '<div class="password-wrap"><input id="' + id + '" type="password" autocomplete="' + autocomplete +
      '" required minlength="6" placeholder="••••••••">' +
      '<button type="button" class="password-toggle" data-toggle="' + id + '" aria-label="Mostrar ou ocultar senha">👁️</button></div>' +
      (hint ? '<div class="hint">' + hint + "</div>" : "") + "</div>";
  }
  function bindPasswordToggles(root) {
    Array.prototype.forEach.call(root.querySelectorAll("[data-toggle]"), function (btn) {
      btn.addEventListener("click", function () {
        var input = document.getElementById(btn.getAttribute("data-toggle"));
        if (input) input.type = input.type === "password" ? "text" : "password";
      });
    });
  }
  function setFormBusy(form, busy, busyText) {
    var btn = form.querySelector('button[type="submit"]');
    if (!btn) return;
    if (busy) {
      form.dataset.submitting = "1";
      form.setAttribute("aria-busy", "true");
      btn.dataset.original = btn.textContent;
      btn.textContent = busyText || "Aguarde…";
      btn.disabled = true;
      // Servidor gratuito pode demorar para acordar na primeira vez:
      // avisa com calma, sem travar a tela e sem precisar tocar de novo.
      clearTimeout(form._slowTimer);
      form._slowTimer = setTimeout(function () {
        if (form.dataset.submitting !== "1") return;
        var box = form.querySelector(".form-wait");
        if (!box) {
          box = document.createElement("div");
          box.className = "form-wait";
          box.setAttribute("role", "status");
          form.appendChild(box);
        }
        box.innerHTML = '<span class="spinner spinner-small" aria-hidden="true"></span>' +
          "Acordando o servidor… pode levar alguns segundos na primeira vez. " +
          "Não precisa tocar de novo. ☕";
        box.hidden = false;
      }, 2500);
    } else {
      delete form.dataset.submitting;
      form.removeAttribute("aria-busy");
      clearTimeout(form._slowTimer);
      var waitBox = form.querySelector(".form-wait");
      if (waitBox) waitBox.hidden = true;
      btn.textContent = btn.dataset.original || btn.textContent;
      btn.disabled = !API_CONFIGURED;
    }
  }
  // Acorda o servidor gratuito em segundo plano enquanto a pessoa digita,
  // para o login/cadastro não pagar o cold start inteiro no envio.
  var warmUpPromise = null;
  function warmUpServer() {
    if (!API_CONFIGURED || state.serverAwake) return;
    if (warmUpPromise) return;
    warmUpPromise = api("/api/config").then(function (data) {
      applyState(data);
      var note = document.getElementById("recoveryNote");
      if (note) note.hidden = state.recoveryAvailable !== false;
    }).catch(function () { /* o envio mostra o erro, se houver */ })
      .then(function () { warmUpPromise = null; });
  }
  function showFormError(form, msg) {
    var box = form.querySelector(".form-error");
    if (!box) {
      box = document.createElement("div");
      box.className = "form-error";
      form.insertBefore(box, form.firstChild);
    }
    box.textContent = msg;
    box.hidden = false;
  }
  function afterAuth(data) {
    applyState(data);
    state.tab = "play";
    toast("Bem-vindo(a), " + (state.me ? state.me.nickname : "jogador(a)") + "! ⚽");
    renderTab();
    // Completa rankings/histórico se a resposta de login vier enxuta
    if (!state.rankings) refreshState(true);
  }
  function refreshState(silent) {
    return api("/api/state").then(function (data) {
      applyState(data);
      if (!game.active && state.me) renderTab();
      return data;
    }).catch(function (err) {
      if (err.status === 401) { renderAuth("login"); }
      else if (!silent) toast(err.message);
      throw err;
    });
  }

  function renderAuth(mode) {
    state.me = null;
    updateChrome();
    var formHtml = "";
    if (mode === "register") {
      formHtml =
        '<form id="authForm" novalidate>' +
        '<div class="field"><label for="nickname">Apelido de jogador</label>' +
        '<input id="nickname" type="text" autocomplete="nickname" required minlength="3" maxlength="20" placeholder="Ex.: Torcedor10">' +
        '<div class="hint">De 3 a 20 caracteres. É o nome que aparece no ranking.</div></div>' +
        '<div class="field"><label for="email">E-mail</label>' +
        '<input id="email" type="email" autocomplete="email" required placeholder="voce@email.com"></div>' +
        passwordField("password", "Senha", "new-password", "Mínimo de 8 caracteres.") +
        PRIVACY_NOTE_HTML +
        '<button type="submit" class="btn btn-primary btn-block"' + (API_CONFIGURED ? "" : " disabled") + ">Criar conta e jogar</button>" +
        "</form>" +
        '<div class="auth-links">Já tem conta? <button type="button" data-go="login">Entrar</button></div>';
    } else if (mode === "recover") {
      formHtml =
        '<form id="recoverRequestForm" novalidate>' +
        "<p style=\"color:var(--muted);margin-top:0\">Informe o e-mail da conta. Enviaremos um código para você criar uma nova senha.</p>" +
        '<div class="field"><label for="email">E-mail</label>' +
        '<input id="email" type="email" autocomplete="email" required placeholder="voce@email.com"></div>' +
        '<button type="submit" class="btn btn-primary btn-block"' + (API_CONFIGURED ? "" : " disabled") + ">Enviar código</button>" +
        "</form>" +
        '<div class="auth-links">Lembrou a senha? <button type="button" data-go="login">Entrar</button></div>';
    } else if (mode === "recover-confirm") {
      formHtml =
        '<form id="recoverConfirmForm" novalidate>' +
        '<div class="form-ok">Se o e-mail estiver cadastrado, o código foi enviado. Confira sua caixa de entrada (e o spam).</div>' +
        '<div class="field"><label for="email">E-mail</label>' +
        '<input id="email" type="email" autocomplete="email" required placeholder="voce@email.com"></div>' +
        '<div class="field"><label for="code">Código recebido</label>' +
        '<input id="code" type="text" inputmode="numeric" autocomplete="one-time-code" required placeholder="Ex.: 123456"></div>' +
        passwordField("password", "Nova senha", "new-password", "Mínimo de 8 caracteres.") +
        '<button type="submit" class="btn btn-primary btn-block"' + (API_CONFIGURED ? "" : " disabled") + ">Trocar senha</button>" +
        "</form>" +
        '<div class="auth-links"><button type="button" data-go="recover">Pedir outro código</button> · ' +
        '<button type="button" data-go="login">Entrar</button></div>';
    } else {
      formHtml =
        '<form id="authForm" novalidate>' +
        '<div class="field"><label for="email">E-mail</label>' +
        '<input id="email" type="email" autocomplete="email" required placeholder="voce@email.com"></div>' +
        passwordField("password", "Senha", "current-password") +
        '<button type="submit" class="btn btn-primary btn-block"' + (API_CONFIGURED ? "" : " disabled") + ">Entrar e jogar</button>" +
        "</form>" +
        '<div class="auth-links"><button type="button" data-go="recover">Esqueci minha senha</button></div>';
    }
    var tabsHtml = (mode === "login" || mode === "register")
      ? '<div class="auth-tabs"><button type="button" data-go="login" class="' + (mode === "login" ? "active" : "") + '">Entrar</button>' +
        '<button type="button" data-go="register" class="' + (mode === "register" ? "active" : "") + '">Criar conta</button></div>'
      : '<h2 style="margin-top:0">Recuperar senha</h2>';
    var recoveryNote = "";
    if (mode === "login" && API_CONFIGURED) {
      recoveryNote = '<p class="free-note" id="recoveryNote"' +
        (state.recoveryAvailable === false ? "" : " hidden") +
        ">Recuperação de senha por e-mail indisponível no momento.</p>";
    }
    var demoBanner = (mode === "login" || mode === "register") ? DEMO_BANNER_HTML : "";
    appEl.innerHTML =
      '<div class="auth-wrap">' + heroHtml() +
      '<section class="auth-card">' + configNoticeHtml() + demoBanner + tabsHtml + formHtml + recoveryNote +
      FAN_NOTE_HTML +
      "</section></div>";
    warmUpServer();
    bindPasswordToggles(appEl);
    Array.prototype.forEach.call(appEl.querySelectorAll("[data-go]"), function (btn) {
      btn.addEventListener("click", function () { renderAuth(btn.getAttribute("data-go")); });
    });

    var authForm = document.getElementById("authForm");
    if (authForm) {
      authForm.addEventListener("submit", function (ev) {
        ev.preventDefault();
        if (!API_CONFIGURED || authForm.dataset.submitting === "1") return;
        var email = document.getElementById("email").value.trim();
        var password = document.getElementById("password").value;
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showFormError(authForm, "Informe um e-mail válido.");
        if (password.length < 8) return showFormError(authForm, "A senha precisa ter pelo menos 8 caracteres.");
        var nickname = mode === "register" ? document.getElementById("nickname").value.trim() : "";
        if (mode === "register") {
          if (nickname.length < 3 || nickname.length > 20) {
            return showFormError(authForm, "O apelido precisa ter de 3 a 20 caracteres.");
          }
          if (offensiveNickname(nickname)) {
            return showFormError(authForm, NICKNAME_NOT_ALLOWED_MSG);
          }
        }
        setFormBusy(authForm, true, mode === "register" ? "Criando conta…" : "Entrando…");
        var request;
        if (mode === "register") {
          request = api("/api/register", { method: "POST", body: { nickname: nickname, email: email, password: password } });
        } else {
          request = api("/api/login", { method: "POST", body: { email: email, password: password } });
        }
        request.then(afterAuth).catch(function (err) {
          setFormBusy(authForm, false);
          showFormError(authForm, err.message);
        });
      });
    }
    var recoverRequest = document.getElementById("recoverRequestForm");
    if (recoverRequest) {
      recoverRequest.addEventListener("submit", function (ev) {
        ev.preventDefault();
        if (!API_CONFIGURED || recoverRequest.dataset.submitting === "1") return;
        var email = document.getElementById("email").value.trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showFormError(recoverRequest, "Informe um e-mail válido.");
        setFormBusy(recoverRequest, true, "Enviando…");
        api("/api/password-reset/request", { method: "POST", body: { email: email } })
          .then(function () {
            renderAuth("recover-confirm");
            var emailInput = document.getElementById("email");
            if (emailInput) emailInput.value = email;
          })
          .catch(function (err) {
            setFormBusy(recoverRequest, false);
            showFormError(recoverRequest, err.message);
          });
      });
    }
    var recoverConfirm = document.getElementById("recoverConfirmForm");
    if (recoverConfirm) {
      recoverConfirm.addEventListener("submit", function (ev) {
        ev.preventDefault();
        if (!API_CONFIGURED || recoverConfirm.dataset.submitting === "1") return;
        var email = document.getElementById("email").value.trim();
        var code = document.getElementById("code").value.trim();
        var password = document.getElementById("password").value;
        if (!email || !code) return showFormError(recoverConfirm, "Informe o e-mail e o código recebido.");
        if (password.length < 8) return showFormError(recoverConfirm, "A nova senha precisa ter pelo menos 8 caracteres.");
        setFormBusy(recoverConfirm, true, "Trocando senha…");
        api("/api/password-reset/confirm", { method: "POST", body: { email: email, code: code, password: password } })
          .then(function (data) {
            if (data && data.token) { afterAuth(data); return; }
            toast("Senha trocada! Entre com a nova senha. ✅");
            renderAuth("login");
            var emailInput = document.getElementById("email");
            if (emailInput) emailInput.value = email;
          })
          .catch(function (err) {
            setFormBusy(recoverConfirm, false);
            showFormError(recoverConfirm, err.message);
          });
      });
    }
  }

  /* ---------- Fases (12) e conquistas ---------- */
  // objective: score = atingir pontos | collect = coletar escudos do clube em destaque
  //            marked = limpar as casas marcadas (gelo)
  var LEVELS = [
    { level: 1,  league: "br", difficulty: "easy",   moves: 25, objective: { type: "score",   target: 800 },   stars: [800, 1400, 2200] },
    { level: 2,  league: "eu", difficulty: "easy",   moves: 25, objective: { type: "collect", target: 25 },    stars: [700, 1300, 2000] },
    { level: 3,  league: "br", difficulty: "normal", moves: 28, objective: { type: "marked",  target: 12 },    stars: [900, 1600, 2400] },
    { level: 4,  league: "eu", difficulty: "normal", moves: 28, objective: { type: "score",   target: 1800 },  stars: [1800, 2600, 3600] },
    { level: 5,  league: "br", difficulty: "normal", moves: 28, objective: { type: "collect", target: 40 },    stars: [1200, 2000, 3000] },
    { level: 6,  league: "eu", difficulty: "normal", moves: 30, objective: { type: "marked",  target: 20 },    stars: [1400, 2200, 3200] },
    { level: 7,  league: "br", difficulty: "hard",   moves: 30, objective: { type: "score",   target: 2600 },  stars: [2600, 3600, 4800] },
    { level: 8,  league: "eu", difficulty: "hard",   moves: 30, objective: { type: "collect", target: 55 },    stars: [1800, 2800, 4000] },
    { level: 9,  league: "br", difficulty: "hard",   moves: 30, objective: { type: "marked",  target: 28 },    stars: [2000, 3000, 4200] },
    { level: 10, league: "eu", difficulty: "hard",   moves: 32, objective: { type: "score",   target: 3400 },  stars: [3400, 4600, 6000] },
    { level: 11, league: "br", difficulty: "hard",   moves: 32, objective: { type: "collect", target: 70 },    stars: [2400, 3600, 5000] },
    { level: 12, league: "eu", difficulty: "hard",   moves: 32, objective: { type: "marked",  target: 36 },    stars: [2800, 4000, 5600] }
  ];
  function objectiveText(objective, featuredClubId) {
    if (!objective) return "";
    if (objective.type === "score") return "Faça " + fmt(objective.target) + " pontos";
    if (objective.type === "collect") {
      var name = featuredClubId && CLUB_BY_ID[featuredClubId] ? CLUB_BY_ID[featuredClubId].name : "do clube em destaque";
      return "Colete " + objective.target + " escudos " + (featuredClubId ? "do " + name : name);
    }
    if (objective.type === "marked") return "Limpe as " + objective.target + " casas marcadas ❄";
    return "";
  }
  var ACHIEVEMENTS = [
    { id: "first-match", icon: "⚽", name: "Estreia", desc: "Jogue sua primeira partida", value: function (p) { return p.stats.gamesPlayed; }, target: 1 },
    { id: "score-1000", icon: "🎯", name: "Mil pontos", desc: "Faça 1.000 pontos em uma partida", value: function (p, me) { return me.bestScore || 0; }, target: 1000 },
    { id: "score-3000", icon: "🔥", name: "Três mil", desc: "Faça 3.000 pontos em uma partida", value: function (p, me) { return me.bestScore || 0; }, target: 3000 },
    { id: "score-5000", icon: "👑", name: "Rei dos escudos", desc: "Faça 5.000 pontos em uma partida", value: function (p, me) { return me.bestScore || 0; }, target: 5000 },
    { id: "combo-3", icon: "💥", name: "Combo x3", desc: "Alcance uma cascata de 3 combinações seguidas", value: function (p) { return p.stats.bestCombo; }, target: 3 },
    { id: "combo-5", icon: "🌋", name: "Combo x5", desc: "Alcance uma cascata de 5 combinações seguidas", value: function (p) { return p.stats.bestCombo; }, target: 5 },
    { id: "special-line", icon: "↔️", name: "Linha de ouro", desc: "Crie uma peça Linha (4 em linha)", value: function (p) { return p.stats.specialsCreated.line; }, target: 1 },
    { id: "special-bomb", icon: "💣", name: "Explosão", desc: "Crie uma Bomba (formato L ou T)", value: function (p) { return p.stats.specialsCreated.bomb; }, target: 1 },
    { id: "special-diagonal", icon: "✖️", name: "Diagonal X", desc: "Crie uma Diagonal (quadrado 2x2)", value: function (p) { return p.stats.specialsCreated.diagonal; }, target: 1 },
    { id: "special-golden", icon: "🏅", name: "Bola de Ouro", desc: "Crie uma Bola de Ouro (5 em linha)", value: function (p) { return p.stats.specialsCreated.golden; }, target: 1 },
    { id: "specials-25", icon: "✨", name: "Colecionador de especiais", desc: "Crie 25 peças especiais no total", value: function (p) { var s = p.stats.specialsCreated; return s.line + s.bomb + s.diagonal + s.golden; }, target: 25 },
    { id: "daily-1", icon: "📅", name: "Desafio aceito", desc: "Jogue o Desafio do Dia", value: function (p) { return p.stats.dailyPlayed; }, target: 1 },
    { id: "daily-7", icon: "🗓️", name: "Semana perfeita", desc: "Jogue o Desafio do Dia 7 vezes", value: function (p) { return p.stats.dailyPlayed; }, target: 7 },
    { id: "levels-6", icon: "🗺️", name: "Meio caminho", desc: "Complete 6 fases", value: function (p) { return countCompletedLevels(p); }, target: 6 },
    { id: "levels-12", icon: "🏁", name: "Todas as fases", desc: "Complete as 12 fases", value: function (p) { return countCompletedLevels(p); }, target: 12 },
    { id: "collection-12", icon: "🛡️", name: "Meia coleção", desc: "Desbloqueie 12 escudos na coleção", value: function (p) { return p.collection.length; }, target: 12 },
    { id: "collection-24", icon: "🌎", name: "Coleção completa", desc: "Desbloqueie os 24 escudos", value: function (p) { return p.collection.length; }, target: 24 },
    { id: "record", icon: "📈", name: "Novo recorde", desc: "Quebre seu recorde pessoal", value: function (p) { return p.stats.records; }, target: 1 },
    { id: "games-25", icon: "🎮", name: "Veterano", desc: "Jogue 25 partidas", value: function (p) { return p.stats.gamesPlayed; }, target: 25 }
  ];
  function countCompletedLevels(profile) {
    var stars = profile.levelProgress.stars || {};
    return Object.keys(stars).filter(function (k) { return stars[k] > 0; }).length;
  }
  function evaluateAchievements() {
    if (!state.profile || !state.me) return [];
    var newly = [];
    ACHIEVEMENTS.forEach(function (ach) {
      if (state.profile.achievements.indexOf(ach.id) === -1 &&
          ach.value(state.profile, state.me) >= ach.target) {
        state.profile.achievements.push(ach.id);
        newly.push(ach);
      }
    });
    return newly;
  }
  function syncProgress() {
    if (!state.profile) return Promise.resolve();
    return api("/api/progress", {
      method: "POST",
      body: {
        collection: state.profile.collection,
        achievements: state.profile.achievements,
        stats: state.profile.stats,
        levelProgress: state.profile.levelProgress
      }
    }).then(function (data) { applyState(data); }).catch(function (err) {
      if (err.status === 401) renderAuth("login");
    });
  }

  /* ---------- Tela Jogar ---------- */
  var DIFFICULTIES = {
    easy: { label: "Fácil", clubs: 5 },
    normal: { label: "Normal", clubs: 6 },
    hard: { label: "Difícil", clubs: 7 }
  };
  function howToHtml() {
    var sample = function (clubId, badge) {
      var club = CLUB_BY_ID[clubId];
      return '<span class="mini-piece' + (club.light ? " light" : "") + '" style="background:linear-gradient(150deg,' +
        club.color + "," + club.color2 + ');border:3px solid var(--accent);position:relative">' +
        crestImg(clubId, club.name) +
        '<span class="special-badge">' + badge + "</span></span>";
    };
    return '<section class="card"><h3>📖 Como jogar</h3>' +
      '<p style="color:var(--muted);margin-top:0">Arraste um escudo para o lado (a troca acontece durante o arrasto) ' +
      "ou toque em dois escudos vizinhos. Combine 3 ou mais iguais para pontuar. " +
      "Cada rodada usa só clubes do Brasil <strong>ou</strong> só da Europa, nunca misturados.</p>" +
      '<div class="howto-grid">' +
      '<div class="howto-item">' + sample("flamengo", "↔") + "<div><strong>4 em linha = Linha</strong>" +
      "<p>Borda dourada. Ao combinar, limpa a fileira inteira (↔) ou a coluna inteira (↕).</p></div></div>" +
      '<div class="howto-item">' + sample("chelsea", "◎") + "<div><strong>L ou T = Bomba</strong>" +
      "<p>Forme um L ou T do mesmo escudo. Ao combinar, explode uma área 3x3.</p></div></div>" +
      '<div class="howto-item">' + sample("roma", "✕") + "<div><strong>Quadrado 2x2 = Diagonal X</strong>" +
      "<p>Quatro escudos iguais em quadrado. Ao combinar, limpa as duas diagonais.</p></div></div>" +
      '<div class="howto-item">' + sample("real-madrid", "★") + "<div><strong>5 em linha = Bola de Ouro</strong>" +
      "<p>Troque com um escudo vizinho (ou combine) para limpar todos daquele escudo, em cadeia.</p></div></div>" +
      "</div>" +
      '<p style="color:var(--muted);margin-bottom:0">💡 Especiais atingidas por outra explosão disparam em cadeia. ' +
      "Trocar <strong>duas especiais</strong> vizinhas dispara um efeito combinado ampliado. " +
      "Cascatas seguidas multiplicam os pontos. Sem jogadas possíveis, o tabuleiro é embaralhado.</p></section>";
  }
  function renderPlay() {
    var me = state.me, profile = state.profile || normalizeProfile(null);
    var fav = favoriteClubId();
    var starsTotal = Object.keys(profile.levelProgress.stars).reduce(function (sum, k) {
      return sum + (profile.levelProgress.stars[k] || 0);
    }, 0);
    appEl.innerHTML =
      '<div class="welcome">' + (fav ? miniPiece(fav) : miniPiece("flamengo")) +
      '<div class="welcome-info"><h2>Olá, ' + esc(me.nickname) + "! 👋</h2>" +
      "<p>" + (fav ? "Clube do coração: <strong>" + esc(CLUB_BY_ID[fav].name) + "</strong> (sem vantagem de pontos)" :
        "Escolha seu clube do coração no Perfil ❤️") + "</p></div>" +
      '<div class="stat-chips"><span class="chip">🏆 Recorde <strong>' + fmt(me.bestScore) + "</strong></span>" +
      '<span class="chip">⭐ Fases <strong>' + starsTotal + "/36</strong></span>" +
      '<span class="chip">🛡️ Coleção <strong>' + profile.collection.length + "/24</strong></span></div></div>" +

      '<div class="new-game-cta"><button type="button" class="btn btn-primary btn-big" id="newGameBtn">▶ Nova partida</button>' +
      '<p>Modo de jogo e dificuldade ficam no menu de nova partida. ' +
      "Os clubes são sempre sorteados: só brasileiros ou só europeus, nunca misturados.</p></div>" +
      howToHtml() +
      '<p class="footer-note">Projeto de fã, sem afiliação oficial com os clubes.<br>' +
      "Jewels Clubs é gratuito e feito para se divertir: pontos e ranking, sem dinheiro e sem prêmios.<br>" +
      "Escudos dos clubes obtidos via Wikipédia/Wikimedia (créditos em assets/CREDITOS.md).</p>";

    document.getElementById("newGameBtn").addEventListener("click", function () {
      openNewGameMenu();
    });
  }

  /* Menu separado de nova partida: modo e dificuldade só existem aqui,
     aberto pelo botão Nova partida. Cancelar preserva a rodada atual. */
  function openNewGameMenu(preset, onCancel) {
    preset = preset || {};
    var profile = state.profile || normalizeProfile(null);
    var sel = {
      mode: preset.mode || "classic",
      difficulty: preset.difficulty || state.difficulty || "normal",
      level: preset.level || Math.min(profile.levelProgress.unlocked, LEVELS.length)
    };
    var wasActive = game.active && !game.finished;
    if (wasActive) clearInterval(game.timerId); // relógio pausa com o menu aberto

    function modeCard(mode, title, desc, chips) {
      return '<button type="button" class="mode-card' + (sel.mode === mode ? " selected" : "") +
        '" data-menu-mode="' + mode + '" aria-pressed="' + (sel.mode === mode) + '"><h3>' + title + "</h3><p>" + desc +
        '</p><div class="mode-meta">' + chips + "</div></button>";
    }
    function renderMenu() {
      var dailyLabel = state.dailyDate
        ? "Desafio de " + formatDailyDate(state.dailyDate)
        : "A mesma rodada para todo mundo, hoje";
      var difficultyHtml;
      if (sel.mode === "daily") {
        difficultyHtml = '<p class="menu-note">📅 O Desafio do Dia é sempre Normal (6 clubes), ' +
          "com a mesma liga, clubes e tabuleiro para todos hoje.</p>";
      } else if (sel.mode === "levels") {
        difficultyHtml = '<p class="menu-note">🗺️ Nas Fases, a dificuldade e a liga fazem parte de cada fase.</p>' +
          '<div class="level-grid">' + LEVELS.map(function (lv) {
            var unlocked = lv.level <= profile.levelProgress.unlocked;
            var stars = profile.levelProgress.stars[lv.level] || 0;
            return '<button type="button" class="level-btn' + (sel.level === lv.level ? " selected" : "") +
              '" data-menu-level="' + lv.level + '"' + (unlocked ? "" : " disabled") + ">" +
              '<span class="num">' + lv.level + "</span>" +
              (unlocked
                ? '<span class="stars">' + "★".repeat(stars) + "☆".repeat(3 - stars) + "</span>"
                : '<span class="stars">🔒</span>') +
              '<span class="obj">' + esc(objectiveText(lv.objective, null)) + "<br>" +
              LEAGUE_NAMES[lv.league] + " · " + DIFFICULTIES[lv.difficulty].label + " · " + lv.moves + " mov.</span></button>";
          }).join("") + "</div>";
      } else {
        difficultyHtml = '<div class="difficulty-row"><span class="label">Dificuldade</span>' +
          '<div class="seg" role="group" aria-label="Dificuldade">' +
          Object.keys(DIFFICULTIES).map(function (key) {
            return '<button type="button" data-menu-difficulty="' + key + '" class="' +
              (sel.difficulty === key ? "active" : "") + '">' + DIFFICULTIES[key].label +
              " (" + DIFFICULTIES[key].clubs + " clubes)</button>";
          }).join("") + "</div></div>";
      }
      modalRoot.innerHTML =
        '<div class="modal-backdrop" id="newGameBackdrop"><div class="modal menu-modal" role="dialog" aria-modal="true" aria-label="Nova partida">' +
        "<h2>▶ Nova partida</h2>" +
        '<p class="menu-note">Escolha o modo e a dificuldade. Os clubes são sorteados a cada partida: ' +
        "somente brasileiros ou somente europeus, nunca misturados.</p>" +
        (wasActive
          ? '<div class="notice">⚠️ Confirmar encerra a rodada atual sem salvar a pontuação. ' +
            "Cancelar mantém tabuleiro, clubes, placar e movimentos como estão.</div>"
          : "") +
        '<div class="mode-grid">' +
        modeCard("classic", "🎯 Clássico",
          "30 movimentos para fazer o máximo de pontos. A liga (Brasil ou Europa) é sorteada a cada partida.",
          '<span class="chip">30 movimentos</span>') +
        modeCard("clock", "⏱️ Contra o Relógio",
          "60 segundos, movimentos ilimitados. Combine rápido e aproveite as cascatas!",
          '<span class="chip">60 segundos</span>') +
        modeCard("daily", "📅 Desafio do Dia",
          esc(dailyLabel) + ": mesma liga, mesmos clubes e mesmo tabuleiro para todos os jogadores. 30 movimentos.",
          '<span class="chip">30 movimentos</span><span class="chip">Ranking do dia</span>') +
        modeCard("levels", "🗺️ Fases",
          "12 fases com objetivos: atingir pontos, coletar escudos do clube em destaque ou limpar as casas marcadas ❄. Ganhe até 3 estrelas por fase.",
          '<span class="chip">12 fases</span>') +
        "</div>" + difficultyHtml +
        '<div class="modal-actions">' +
        '<button type="button" class="btn btn-ghost" id="newGameCancel">Cancelar</button>' +
        '<button type="button" class="btn btn-primary" id="newGameConfirm">Começar partida</button>' +
        "</div></div></div>";

      Array.prototype.forEach.call(modalRoot.querySelectorAll("[data-menu-mode]"), function (btn) {
        btn.addEventListener("click", function () { sel.mode = btn.getAttribute("data-menu-mode"); renderMenu(); });
      });
      Array.prototype.forEach.call(modalRoot.querySelectorAll("[data-menu-difficulty]"), function (btn) {
        btn.addEventListener("click", function () { sel.difficulty = btn.getAttribute("data-menu-difficulty"); renderMenu(); });
      });
      Array.prototype.forEach.call(modalRoot.querySelectorAll("[data-menu-level]"), function (btn) {
        btn.addEventListener("click", function () { sel.level = Number(btn.getAttribute("data-menu-level")); renderMenu(); });
      });
      document.getElementById("newGameCancel").addEventListener("click", cancelNewGame);
      document.getElementById("newGameConfirm").addEventListener("click", function () {
        closeModal();
        state.difficulty = sel.difficulty;
        startMatch(sel.mode, sel.mode === "levels" ? sel.level : null,
          { difficulty: sel.difficulty, replaceActive: wasActive });
      });
      document.getElementById("newGameBackdrop").addEventListener("click", function (ev) {
        if (ev.target === ev.currentTarget) cancelNewGame();
      });
    }
    function cancelNewGame() {
      closeModal();
      if (wasActive && game.active && !game.finished) startTimerIfNeeded(); // retoma o relógio
      if (onCancel) onCancel();
    }
    renderMenu();
  }

  function formatDailyDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
    if (!m) return String(iso || "");
    return m[3] + "/" + m[2] + "/" + m[1];
  }

  /* ---------- Ranking e amigos ---------- */
  function rankingRows(list, scoreField) {
    if (!list || !list.length) {
      return '<div class="empty-state">Ninguém por aqui ainda.<br>Jogue uma partida para aparecer no ranking! ⚽</div>';
    }
    return '<div class="rank-list">' + list.map(function (item, idx) {
      var pos = idx + 1;
      var medal = pos === 1 ? "🥇" : pos === 2 ? "🥈" : pos === 3 ? "🥉" : pos + "º";
      var fav = item.favoriteClub && CLUB_BY_ID[item.favoriteClub] ? item.favoriteClub : null;
      var score = item[scoreField] != null ? item[scoreField] : item.bestScore;
      var removeBtn = (state.rankingTab === "friends" && item.isFriend && !item.isMe)
        ? '<button type="button" class="btn btn-danger btn-small" data-remove-friend="' + esc(item.id) + '">Remover</button>'
        : "";
      return '<div class="rank-row' + (item.isMe ? " me" : "") + '">' +
        '<div class="rank-pos">' + medal + "</div>" +
        (fav ? miniPiece(fav) : '<span class="mini-piece" style="background:linear-gradient(150deg,#323a63,#1c2240);font-size:1.2rem">⚽</span>') +
        '<div class="rank-info"><div class="nick">' + esc(item.nickname) + (item.isMe ? " (você)" : "") + "</div>" +
        '<div class="sub">' + (fav ? "❤️ " + esc(CLUB_BY_ID[fav].name) + " · " : "") +
        fmt(item.gamesPlayed) + " partida(s)</div></div>" +
        '<div class="rank-score"><div class="score">' + fmt(score) + '</div><div class="sub">' +
        (scoreField === "dailyScore" ? "pontos hoje" : "recorde") + "</div></div>" + removeBtn + "</div>";
    }).join("") + "</div>";
  }
  function renderRanking() {
    var rankings = state.rankings || { general: [], friends: [], daily: [] };
    var tabs = [
      { key: "general", label: "🌎 Geral" },
      { key: "friends", label: "👥 Amigos" },
      { key: "daily", label: "📅 Desafio do Dia" }
    ];
    var list = rankings[state.rankingTab] || [];
    var scoreField = state.rankingTab === "daily" ? "dailyScore" : "bestScore";
    var friendCode = state.me.friendCode || "—";
    appEl.innerHTML =
      '<h2 class="page-title">🏆 Ranking</h2>' +
      '<p class="page-sub">Recorde pessoal no Geral e entre Amigos; pontos do dia no Desafio do Dia' +
      (state.dailyDate ? " (" + formatDailyDate(state.dailyDate) + ")" : "") + ".</p>" +
      '<div class="seg rank-tabs" role="group" aria-label="Tipo de ranking">' +
      tabs.map(function (t) {
        return '<button type="button" data-rank-tab="' + t.key + '" class="' +
          (state.rankingTab === t.key ? "active" : "") + '">' + t.label + "</button>";
      }).join("") + "</div>" +
      rankingRows(list, scoreField) +
      '<section class="card" style="margin-top:18px"><h3>👥 Amigos</h3>' +
      "<p style=\"color:var(--muted)\">Compartilhe seu código para um amigo te adicionar, ou adicione alguém pelo código dele.</p>" +
      '<div class="friend-code-box"><span>Seu código:</span><span class="friend-code">' + esc(friendCode) + "</span>" +
      '<button type="button" class="btn btn-ghost btn-small" id="copyCodeBtn">Copiar</button></div>' +
      '<div style="height:14px"></div>' +
      '<form class="inline-form" id="addFriendForm">' +
      '<input id="friendCodeInput" type="text" placeholder="Código do amigo" maxlength="24" autocomplete="off" aria-label="Código do amigo">' +
      '<button type="submit" class="btn btn-primary">Adicionar amigo</button></form></section>';

    Array.prototype.forEach.call(appEl.querySelectorAll("[data-rank-tab]"), function (btn) {
      btn.addEventListener("click", function () {
        state.rankingTab = btn.getAttribute("data-rank-tab");
        renderRanking();
      });
    });
    document.getElementById("copyCodeBtn").addEventListener("click", function () {
      var done = function () { toast("Código copiado! 📋"); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(friendCode).then(done, function () { toast("Seu código: " + friendCode); });
      } else toast("Seu código: " + friendCode);
    });
    document.getElementById("addFriendForm").addEventListener("submit", function (ev) {
      ev.preventDefault();
      var code = document.getElementById("friendCodeInput").value.trim();
      if (!code) return toast("Informe o código do amigo.");
      var btn = ev.target.querySelector('button[type="submit"]');
      btn.disabled = true; btn.textContent = "Adicionando…";
      api("/api/friends/add", { method: "POST", body: { code: code } })
        .then(function (data) {
          applyState(data);
          state.rankingTab = "friends";
          toast("Amigo adicionado! 👥");
          renderRanking();
        })
        .catch(function (err) {
          btn.disabled = false; btn.textContent = "Adicionar amigo";
          if (err.status === 401) renderAuth("login"); else toast(err.message);
        });
    });
    Array.prototype.forEach.call(appEl.querySelectorAll("[data-remove-friend]"), function (btn) {
      btn.addEventListener("click", function () {
        if (!window.confirm("Remover esse amigo da sua lista?")) return;
        btn.disabled = true;
        api("/api/friends/remove", { method: "POST", body: { accountId: btn.getAttribute("data-remove-friend") } })
          .then(function (data) { applyState(data); toast("Amigo removido."); renderRanking(); })
          .catch(function (err) {
            btn.disabled = false;
            if (err.status === 401) renderAuth("login"); else toast(err.message);
          });
      });
    });
  }

  /* ---------- Coleção ---------- */
  function renderCollection() {
    var profile = state.profile || normalizeProfile(null);
    var fav = favoriteClubId();
    function clubCards(league) {
      return CLUBS.filter(function (c) { return c.league === league; }).map(function (club) {
        var unlocked = profile.collection.indexOf(club.id) !== -1;
        var count = profile.stats.clearedByClub[club.id] || 0;
        return '<div class="club-card' + (unlocked ? "" : " locked") + '">' + miniPiece(club.id) +
          '<div class="club-name">' + esc(club.name) + (fav === club.id ? ' <span class="heart">❤️</span>' : "") + "</div>" +
          '<div class="club-sub">' + (unlocked ? fmt(count) + " escudo(s) coletado(s)" : "🔒 Ainda não coletado") + "</div></div>";
      }).join("");
    }
    appEl.innerHTML =
      '<h2 class="page-title">🛡️ Coleção de escudos</h2>' +
      '<p class="page-sub">Você desbloqueou <strong>' + profile.collection.length + " de 24</strong> escudos. " +
      "Combine escudos de um clube em qualquer partida para desbloqueá-lo aqui.</p>" +
      '<h3 class="section-title">🇧🇷 Brasil</h3><div class="club-grid">' + clubCards("br") + "</div>" +
      '<h3 class="section-title">🇪🇺 Europa</h3><div class="club-grid">' + clubCards("eu") + "</div>";
  }

  /* ---------- Conquistas ---------- */
  function renderAchievements() {
    var profile = state.profile || normalizeProfile(null);
    var unlockedCount = profile.achievements.length;
    appEl.innerHTML =
      '<h2 class="page-title">⭐ Conquistas</h2>' +
      '<p class="page-sub">Você desbloqueou <strong>' + unlockedCount + " de " + ACHIEVEMENTS.length + "</strong> conquistas.</p>" +
      '<div class="ach-list">' + ACHIEVEMENTS.map(function (ach) {
        var value = Math.min(ach.value(profile, state.me), ach.target);
        var unlocked = profile.achievements.indexOf(ach.id) !== -1;
        return '<div class="ach-row' + (unlocked ? " unlocked" : " locked") + '">' +
          '<div class="ach-icon">' + ach.icon + "</div>" +
          '<div class="ach-info"><div class="ach-name">' + esc(ach.name) + "</div>" +
          '<div class="ach-desc">' + esc(ach.desc) + "</div>" +
          '<div class="progress-track" style="margin-top:7px"><div class="progress-fill" style="width:' +
          Math.round((value / ach.target) * 100) + '%"></div></div></div>' +
          '<div class="ach-status' + (unlocked ? "" : " locked") + '">' +
          (unlocked ? "✅ Feita" : fmt(value) + "/" + fmt(ach.target)) + "</div></div>";
      }).join("") + "</div>";
  }

  /* ---------- Perfil ---------- */
  function renderProfile() {
    var me = state.me, profile = state.profile || normalizeProfile(null);
    var fav = favoriteClubId();
    var stats = profile.stats;
    var specialsTotal = stats.specialsCreated.line + stats.specialsCreated.bomb +
      stats.specialsCreated.diagonal + stats.specialsCreated.golden;
    function clubCards(league) {
      return CLUBS.filter(function (c) { return c.league === league; }).map(function (club) {
        return '<button type="button" class="club-card' + (fav === club.id ? " favorite" : "") +
          '" data-favorite="' + club.id + '" aria-pressed="' + (fav === club.id) + '">' + miniPiece(club.id) +
          '<div class="club-name">' + esc(club.name) + (fav === club.id ? ' <span class="heart">❤️</span>' : "") + "</div>" +
          '<div class="club-sub">' + (fav === club.id ? "Clube do coração" : "Tocar para escolher") + "</div></button>";
      }).join("");
    }
    var historyHtml = state.history && state.history.length
      ? state.history.slice(0, 10).map(function (h) {
          var modeName = { classic: "🎯 Clássico", clock: "⏱️ Contra o Relógio", daily: "📅 Desafio do Dia", levels: "🗺️ Fase" }[h.mode] || esc(h.mode || "Partida");
          if (h.mode === "levels" && h.level) modeName += " " + h.level;
          var when = h.finishedAt || h.createdAt || h.date || "";
          var whenText = "";
          if (when) {
            var d = new Date(when);
            if (!isNaN(d)) whenText = d.toLocaleDateString("pt-BR") + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
          }
          return '<div class="history-row"><span>' + modeName +
            (h.league ? ' <span class="muted">· ' + (LEAGUE_NAMES[h.league] || esc(h.league)) + "</span>" : "") +
            (whenText ? ' <span class="muted">· ' + whenText + "</span>" : "") + "</span>" +
            "<strong>" + fmt(h.score) + " pts</strong></div>";
        }).join("")
      : '<p style="color:var(--muted)">Nenhuma partida ainda. Bora jogar! ⚽</p>';

    appEl.innerHTML =
      '<h2 class="page-title">👤 Perfil</h2>' +
      '<div class="welcome">' + (fav ? miniPiece(fav) : miniPiece("flamengo")) +
      '<div class="welcome-info"><h2>' + esc(me.nickname) + "</h2>" +
      "<p>" + esc(me.email || "") + "</p>" +
      '<p>Código de amigo: <strong>' + esc(me.friendCode || "—") + "</strong></p></div>" +
      '<div class="stat-chips"><span class="chip">🏆 Recorde <strong>' + fmt(me.bestScore) + "</strong></span></div></div>" +

      '<section class="card"><h3>📊 Estatísticas</h3><div class="stats-grid">' +
      statBox(fmt(stats.gamesPlayed), "Partidas jogadas") +
      statBox(fmt(me.bestScore), "Recorde pessoal") +
      statBox(fmt(stats.totalScore), "Pontos no total") +
      statBox("x" + fmt(stats.bestCombo), "Maior combo") +
      statBox(fmt(specialsTotal), "Especiais criadas") +
      statBox(fmt(stats.dailyPlayed), "Desafios do Dia") +
      statBox(countCompletedLevels(profile) + "/12", "Fases completas") +
      statBox(profile.collection.length + "/24", "Escudos na coleção") +
      "</div></section>" +

      '<section class="card"><h3>❤️ Clube do coração</h3>' +
      '<p style="color:var(--muted);margin-top:0">Aparece no seu perfil e no ranking. É só carinho: não dá vantagem de pontos.</p>' +
      '<h4 class="section-title">🇧🇷 Brasil</h4><div class="club-grid">' + clubCards("br") + "</div>" +
      '<h4 class="section-title">🇪🇺 Europa</h4><div class="club-grid">' + clubCards("eu") + "</div></section>" +

      '<section class="card"><h3>⚙️ Preferências</h3>' +
      toggleRow("soundToggle", "🔊 Som", "Efeitos sonoros das combinações e especiais", state.prefs.sound) +
      toggleRow("vibrationToggle", "📳 Vibração", "Vibrar ao combinar e explodir especiais (celular)", state.prefs.vibration) +
      "</section>" +

      '<section class="card"><h3>🕘 Últimas partidas</h3>' + historyHtml + "</section>" +

      '<button type="button" class="btn btn-danger btn-block" id="profileLogoutBtn">Sair da conta</button>' +
      '<p class="footer-note">Projeto de fã, sem afiliação oficial com os clubes.<br>' +
      "Jewels Clubs — gratuito, sem dinheiro e sem prêmios.</p>";

    function statBox(value, label) {
      return '<div class="stat-box"><div class="stat-value">' + value + '</div><div class="stat-label">' + label + "</div></div>";
    }
    function toggleRow(id, label, sub, checked) {
      return '<div class="toggle-row"><div><div class="t-label">' + label + '</div><div class="t-sub">' + sub + "</div></div>" +
        '<label class="switch"><input type="checkbox" id="' + id + '"' + (checked ? " checked" : "") +
        '><span class="track"></span></label></div>';
    }
    Array.prototype.forEach.call(appEl.querySelectorAll("[data-favorite]"), function (btn) {
      btn.addEventListener("click", function () {
        var clubId = btn.getAttribute("data-favorite");
        if (clubId === favoriteClubId()) return;
        btn.disabled = true;
        api("/api/profile", { method: "POST", body: { favoriteClub: clubId } })
          .then(function (data) {
            applyState(data);
            if (state.profile) state.profile.favoriteClub = clubId;
            if (state.me) state.me.favoriteClub = clubId;
            toast("Clube do coração: " + CLUB_BY_ID[clubId].name + " ❤️");
            renderProfile();
          })
          .catch(function (err) {
            btn.disabled = false;
            if (err.status === 401) renderAuth("login"); else toast(err.message);
          });
      });
    });
    document.getElementById("soundToggle").addEventListener("change", function (ev) {
      state.prefs.sound = ev.target.checked; savePrefs();
      if (state.prefs.sound) SFX.select();
    });
    document.getElementById("vibrationToggle").addEventListener("change", function (ev) {
      state.prefs.vibration = ev.target.checked; savePrefs();
      if (state.prefs.vibration) vibrate(40);
    });
    document.getElementById("profileLogoutBtn").addEventListener("click", function () {
      document.getElementById("logoutBtn").click();
    });
  }

  function renderTab() {
    if (game.active || game.starting) return; // rodada em andamento não troca de tela
    if (!state.me) { renderAuth("login"); return; }
    updateChrome();
    window.scrollTo(0, 0);
    if (state.tab === "ranking") renderRanking();
    else if (state.tab === "collection") renderCollection();
    else if (state.tab === "achievements") renderAchievements();
    else if (state.tab === "profile") renderProfile();
    else renderPlay();
  }

  /* ---------- Partida ---------- */
  var MODE_INFO = {
    classic: { name: "🎯 Clássico", short: "Clássico" },
    clock: { name: "⏱️ Contra o Relógio", short: "Contra o Relógio" },
    daily: { name: "📅 Desafio do Dia", short: "Desafio do Dia" },
    levels: { name: "🗺️ Fase", short: "Fases" }
  };
  var SPECIAL_BADGES = { "line-h": "↔", "line-v": "↕", bomb: "◎", diagonal: "✕", golden: "★" };
  var game = {
    active: false, busy: false, board: null, clubs: [], league: null,
    mode: null, difficulty: "normal", level: null, matchId: null,
    rng: null, score: 0, movesLeft: null, movesUsed: 0,
    timeLeft: null, timerId: null, startedAtMs: 0, objective: null,
    featuredClub: null, marked: {}, markedTotal: 0, markedCleared: 0,
    collectedFeatured: 0, selected: null, hintCells: null, hintTimer: null,
    pieceEls: {}, stats: null, finished: false, dailyDate: null,
    starting: false, matchSeq: 0, queuedSwap: null
  };
  // Pacote de velocidade (26/12/2026): tempos ~30% mais curtos que os
  // anteriores (troca 150, inválida 160, explosão 190, queda 300).
  var TIMING = { swap: 105, invalid: 112, clear: 133, fall: 210 };
  function freshMatchStats() {
    return {
      maxCombo: 0,
      specialsCreated: { line: 0, bomb: 0, diagonal: 0, golden: 0 },
      clearedByClub: {}
    };
  }
  function wait(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

  function startMatch(mode, level, options) {
    options = options || {};
    // Uma rodada por vez: cliques repetidos/respostas atrasadas nunca
    // substituem o tabuleiro de uma partida já em andamento. A única troca
    // permitida é a confirmada no menu de Nova partida (replaceActive).
    if (game.starting) return;
    if (game.active && !game.finished && !options.replaceActive) return;
    var replacing = !!(game.active && options.replaceActive && !game.finished);
    if (replacing) { clearInterval(game.timerId); clearTimeout(game.hintTimer); }
    game.starting = true;
    var startSeq = ++game.matchSeq;
    var difficulty = mode === "daily" ? "normal"
      : mode === "levels" ? LEVELS[level - 1].difficulty
      : (options.difficulty || state.difficulty);
    appEl.innerHTML = '<div class="loading-card"><div class="spinner"></div><p>Preparando a partida…</p></div>';
    api("/api/matches/start", {
      method: "POST",
      body: { mode: mode, difficulty: difficulty, level: mode === "levels" ? level : null }
    }).then(function (data) {
      if (startSeq !== game.matchSeq || (game.active && !game.finished && !replacing)) return;
      game.starting = false;
      setupMatch(mode, level, difficulty, data);
    }).catch(function (err) {
      if (startSeq !== game.matchSeq) return;
      game.starting = false;
      if (err.status === 401) { renderAuth("login"); return; }
      toast(err.message, 4500);
      if (replacing && game.board) {
        // Falhou ao iniciar a nova: a rodada anterior volta como estava.
        game.active = true;
        game.finished = false;
        renderGame();
        startTimerIfNeeded();
        scheduleHint();
        return;
      }
      state.tab = "play";
      renderTab();
    });
  }

  function setupMatch(mode, level, difficulty, data) {
    var levelDef = mode === "levels" ? LEVELS[level - 1] : null;
    // Clubes do servidor (autoridade); valida liga única e ids conhecidos.
    var clubs = Array.isArray(data.clubs) ? data.clubs.filter(function (id) { return CLUB_BY_ID[id]; }) : [];
    var league = data.league && LEAGUE_NAMES[data.league] ? data.league : null;
    if (clubs.length < 4 || new Set(clubs).size !== clubs.length ||
        (league && clubs.some(function (id) { return CLUB_BY_ID[id].league !== league; }))) {
      var fallbackRng = Engine.makeRng(String(data.seed || Date.now()));
      league = league || (levelDef ? levelDef.league : Engine.pickLeague(fallbackRng));
      clubs = Engine.selectClubs(league, DIFFICULTIES[difficulty].clubs, fallbackRng);
    }
    if (!league) league = CLUB_BY_ID[clubs[0]].league;

    var objective = (data.objective && data.objective.type) ? data.objective
      : levelDef ? JSON.parse(JSON.stringify(levelDef.objective)) : null;
    var featuredClub = null;
    if (objective && objective.type === "collect") {
      featuredClub = objective.clubId && clubs.indexOf(objective.clubId) !== -1
        ? objective.clubId : clubs[0];
      objective.clubId = featuredClub;
    }

    game.active = true;
    game.busy = false;
    game.finished = false;
    game.mode = mode;
    game.level = level;
    game.difficulty = difficulty;
    game.matchId = data.matchId || null;
    game.league = league;
    game.clubs = clubs;
    game.dailyDate = data.dailyDate || state.dailyDate || null;
    game.rng = Engine.makeRng(String(data.seed != null ? data.seed : (mode + "-" + Date.now())));
    game.board = Engine.createBoard(clubs, game.rng);
    game.score = 0;
    game.movesUsed = 0;
    game.movesLeft = mode === "clock" ? null
      : (typeof data.moveLimit === "number" ? data.moveLimit
        : levelDef ? levelDef.moves : 30);
    game.timeLeft = mode === "clock"
      ? (typeof data.timeLimitSec === "number" ? data.timeLimitSec : 60)
      : null;
    game.objective = objective;
    game.featuredClub = featuredClub;
    game.collectedFeatured = 0;
    game.selected = null;
    game.queuedSwap = null;
    game.hintCells = null;
    game.pieceEls = {};
    game.stats = freshMatchStats();
    game.startedAtMs = Date.now();
    // Casas marcadas (gelo) das fases: posições determinísticas pela seed.
    game.marked = {};
    game.markedTotal = 0;
    game.markedCleared = 0;
    if (objective && objective.type === "marked") {
      var positions = [];
      for (var r = 0; r < 8; r++) for (var c = 0; c < 8; c++) positions.push([r, c]);
      var chosen = Engine.shuffle(positions, game.rng).slice(0, Math.min(objective.target, 64));
      chosen.forEach(function (pos) { game.marked[Engine.key(pos[0], pos[1])] = true; });
      game.markedTotal = chosen.length;
    }
    var setupSeq = game.matchSeq;
    preloadCrests(clubs).then(function () {
      if (setupSeq !== game.matchSeq || !game.active) return;
      renderGame();
      startTimerIfNeeded();
      scheduleHint();
    });
  }

  function objectiveProgress() {
    if (!game.objective) return null;
    var o = game.objective;
    if (o.type === "score") return { current: game.score, target: o.target };
    if (o.type === "collect") return { current: game.collectedFeatured, target: o.target };
    if (o.type === "marked") return { current: game.markedCleared, target: game.markedTotal || o.target };
    return null;
  }
  function objectiveMet() {
    var p = objectiveProgress();
    if (!p) return true;
    return p.current >= p.target;
  }

  function renderGame() {
    updateChrome();
    var title = MODE_INFO[game.mode].name + (game.mode === "levels" ? " " + game.level : "");
    var leagueText = (game.league === "br" ? "🇧🇷 Brasil" : "🇪🇺 Europa") + " · " +
      DIFFICULTIES[game.difficulty].label + " (" + game.clubs.length + " clubes)" +
      (game.mode === "daily" && game.dailyDate ? " · " + formatDailyDate(game.dailyDate) : "");
    var cellsHtml = "";
    for (var r = 0; r < 8; r++) for (var c = 0; c < 8; c++) {
      cellsHtml += '<div class="board-cell' + (game.marked[Engine.key(r, c)] ? " marked" : "") +
        '" data-cell="' + r + "-" + c + '"></div>';
    }
    var objectiveHtml = "";
    if (game.objective) {
      objectiveHtml = '<div class="objective-bar"><div class="obj-text"><span>🎯 ' +
        esc(objectiveText(game.objective, game.featuredClub)) + '</span><span id="objProgressText"></span></div>' +
        '<div class="progress-track"><div class="progress-fill" id="objProgressFill"></div></div></div>';
    }
    appEl.innerHTML =
      '<div class="game-wrap">' +
      '<div class="game-head"><div><h2>' + title + '</h2><div class="game-league">' + leagueText + "</div></div>" +
      '<div class="game-head-btns"><button type="button" class="btn btn-primary btn-small" id="newGameBtn">▶ Nova partida</button>' +
      '<button type="button" class="btn btn-ghost btn-small" id="quitBtn">Encerrar partida</button></div></div>' +
      '<div class="hud">' +
      '<div class="hud-box"><div class="hud-label">Pontos</div><div class="hud-value" id="hudScore">0</div></div>' +
      (game.mode === "clock"
        ? '<div class="hud-box" id="hudTimeBox"><div class="hud-label">Tempo</div><div class="hud-value" id="hudTime">' + game.timeLeft + "s</div></div>"
        : '<div class="hud-box"><div class="hud-label">Movimentos</div><div class="hud-value" id="hudMoves">' + game.movesLeft + "</div></div>") +
      '<div class="hud-box"><div class="hud-label">Recorde</div><div class="hud-value">' + fmt(state.me.bestScore) + "</div></div>" +
      "</div>" + objectiveHtml +
      '<div class="board-frame" id="boardFrame" role="application" aria-label="Tabuleiro 8 por 8 do Jewels Clubs">' +
      '<div class="board-cells">' + cellsHtml + "</div>" +
      '<div class="fx-layer" id="fxLayer"></div>' +
      '<div class="combo-banner" id="comboBanner"></div>' +
      "</div>" +
      '<div class="game-actions">' +
      '<button type="button" class="btn btn-ghost btn-small" id="hintBtn">💡 Dica</button>' +
      '<button type="button" class="btn btn-ghost btn-small" id="soundBtn">' + (state.prefs.sound ? "🔊 Som ligado" : "🔇 Som desligado") + "</button>" +
      '<button type="button" class="btn btn-ghost btn-small" id="vibrationBtn">' + (state.prefs.vibration ? "📳 Vibração ligada" : "📴 Vibração desligada") + "</button>" +
      "</div>" +
      '<p class="footer-note">Arraste um escudo ou toque em dois vizinhos para trocar.<br>' +
      "Combine 4, 5, L/T ou quadrado 2x2 para criar especiais de borda dourada.</p>" +
      "</div>";

    var frame = document.getElementById("boardFrame");
    // Cria as peças (entrada com queda suave)
    for (var rr = 0; rr < 8; rr++) for (var cc = 0; cc < 8; cc++) {
      createPieceEl(game.board[rr][cc], rr, cc, rr - 8);
    }
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { layoutPieces(); });
    });
    bindBoardPointer(frame);
    startPerfMonitor();
    document.getElementById("newGameBtn").addEventListener("click", function () {
      if (game.busy || game.finished || game.starting) return;
      openNewGameMenu({ mode: game.mode, difficulty: game.difficulty, level: game.level });
    });
    document.getElementById("quitBtn").addEventListener("click", function () {
      if (game.busy || game.finished) return;
      if (window.confirm("Encerrar a partida agora e salvar a pontuação atual?")) finishMatch();
    });
    document.getElementById("hintBtn").addEventListener("click", function () { showHint(true); });
    document.getElementById("soundBtn").addEventListener("click", function (ev) {
      state.prefs.sound = !state.prefs.sound; savePrefs();
      ev.target.textContent = state.prefs.sound ? "🔊 Som ligado" : "🔇 Som desligado";
      if (state.prefs.sound) SFX.select();
    });
    document.getElementById("vibrationBtn").addEventListener("click", function (ev) {
      state.prefs.vibration = !state.prefs.vibration; savePrefs();
      ev.target.textContent = state.prefs.vibration ? "📳 Vibração ligada" : "📴 Vibração desligada";
      if (state.prefs.vibration) vibrate(40);
    });
    updateHud();
    window.scrollTo(0, 0);
  }

  function pieceInnerHtml(piece) {
    var club = CLUB_BY_ID[piece.club];
    var badge = piece.special ? '<span class="special-badge">' + SPECIAL_BADGES[piece.special] + "</span>" : "";
    return '<span class="piece-inner" style="background:linear-gradient(150deg,' + club.color + "," + club.color2 + ')">' +
      crestImg(piece.club, club.name) + "</span>" + badge;
  }
  function createPieceEl(piece, r, c, fromRow) {
    var frame = document.getElementById("boardFrame");
    if (!frame) return null;
    var club = CLUB_BY_ID[piece.club];
    var el = document.createElement("div");
    el.className = "piece" + (club.light ? " light" : "") +
      (piece.special ? " special special-" + piece.special : "");
    el.dataset.pieceId = piece.id;
    el.setAttribute("role", "button");
    el.setAttribute("aria-label", club.name + (piece.special ? " especial" : ""));
    el.innerHTML = pieceInnerHtml(piece);
    var startRow = typeof fromRow === "number" ? fromRow : r;
    el.style.transform = "translate(" + (c * 100) + "%," + (startRow * 100) + "%)";
    frame.appendChild(el);
    game.pieceEls[piece.id] = el;
    return el;
  }
  function refreshPieceEl(piece) {
    var el = game.pieceEls[piece.id];
    if (!el) return;
    var club = CLUB_BY_ID[piece.club];
    el.className = "piece" + (club.light ? " light" : "") +
      (piece.special ? " special special-" + piece.special : "");
    el.innerHTML = pieceInnerHtml(piece);
  }
  function layoutPieces() {
    for (var r = 0; r < 8; r++) for (var c = 0; c < 8; c++) {
      var piece = game.board[r][c];
      if (!piece) continue;
      var el = game.pieceEls[piece.id];
      if (el && !el.classList.contains("dragging")) {
        el.style.transform = "translate(" + (c * 100) + "%," + (r * 100) + "%)";
      }
    }
  }
  function updateHud() {
    var scoreEl = document.getElementById("hudScore");
    if (scoreEl) scoreEl.textContent = fmt(game.score);
    var movesEl = document.getElementById("hudMoves");
    if (movesEl) movesEl.textContent = game.movesLeft;
    var timeEl = document.getElementById("hudTime");
    if (timeEl) {
      timeEl.textContent = Math.max(0, game.timeLeft) + "s";
      var box = document.getElementById("hudTimeBox");
      if (box) box.classList.toggle("urgent", game.timeLeft <= 10);
    }
    var p = objectiveProgress();
    if (p) {
      var text = document.getElementById("objProgressText");
      var fill = document.getElementById("objProgressFill");
      if (text) text.textContent = fmt(Math.min(p.current, p.target)) + " / " + fmt(p.target) +
        (p.current >= p.target ? " ✅" : "");
      if (fill) fill.style.transform = "scaleX(" + Math.min(1, p.current / p.target) + ")";
    }
  }
  function showCombo(combo) {
    var banner = document.getElementById("comboBanner");
    if (!banner || combo < 2) return;
    banner.textContent = "Combo x" + combo + "! 🔥";
    banner.classList.add("show");
    setTimeout(function () { banner.classList.remove("show"); }, 750);
  }
  function floatPoints(r, c, points) {
    var fx = document.getElementById("fxLayer");
    if (!fx) return;
    var el = document.createElement("div");
    el.className = "float-points";
    el.textContent = "+" + fmt(points);
    el.style.left = ((c + 0.5) / 8 * 100) + "%";
    el.style.top = ((r + 0.5) / 8 * 100) + "%";
    fx.appendChild(el);
    setTimeout(function () { el.remove(); }, 650);
  }
  // Partículas adaptativas: mede o ritmo de quadros e reduz a quantidade
  // se o aparelho estiver pesado, para manter a fluidez da jogada.
  var frameEmaMs = 16, lastFrameAt = 0, perfLoopOn = false;
  function startPerfMonitor() {
    if (perfLoopOn) return;
    perfLoopOn = true;
    requestAnimationFrame(function tick(now) {
      if (lastFrameAt) {
        var delta = Math.min(100, now - lastFrameAt);
        frameEmaMs = frameEmaMs * 0.9 + delta * 0.1;
      }
      lastFrameAt = now;
      if (game.active) requestAnimationFrame(tick);
      else { perfLoopOn = false; lastFrameAt = 0; }
    });
  }
  function particleCount() {
    if (frameEmaMs > 26) return 2;
    if (frameEmaMs > 19) return 4;
    return 6;
  }
  function spawnParticles(r, c, color) {
    var fx = document.getElementById("fxLayer");
    if (!fx || fx.childElementCount > 90) return;
    var count = particleCount();
    for (var i = 0; i < count; i++) {
      var dot = document.createElement("div");
      dot.className = "particle";
      dot.style.background = color;
      dot.style.left = ((c + 0.5) / 8 * 100) + "%";
      dot.style.top = ((r + 0.5) / 8 * 100) + "%";
      fx.appendChild(dot);
      var angle = Math.random() * Math.PI * 2;
      var dist = 26 + Math.random() * 34;
      dot.animate([
        { transform: "translate(-50%,-50%) scale(1)", opacity: 1 },
        { transform: "translate(calc(-50% + " + Math.cos(angle) * dist + "px), calc(-50% + " +
            Math.sin(angle) * dist + "px)) scale(.2)", opacity: 0 }
      ], { duration: 294 + Math.random() * 140, easing: "cubic-bezier(.17,.67,.35,1)" })
        .onfinish = (function (d) { return function () { d.remove(); }; })(dot);
    }
  }

  /* ---------- Interação: arrasto que dispara a troca + toque-toque ---------- */
  function cellFromEvent(frame, ev) {
    var rect = frame.getBoundingClientRect();
    var c = Math.floor((ev.clientX - rect.left) / rect.width * 8);
    var r = Math.floor((ev.clientY - rect.top) / rect.height * 8);
    if (r < 0 || r > 7 || c < 0 || c > 7) return null;
    return [r, c];
  }
  function clearSelection() {
    game.selected = null;
    Array.prototype.forEach.call(document.querySelectorAll(".piece.selected"), function (el) {
      el.classList.remove("selected");
    });
  }
  function selectCell(r, c) {
    clearSelection();
    game.selected = [r, c];
    var piece = game.board[r][c];
    var el = piece && game.pieceEls[piece.id];
    if (el) el.classList.add("selected");
    SFX.select();
  }
  function bindBoardPointer(frame) {
    var drag = null;
    frame.addEventListener("pointerdown", function (ev) {
      if (game.finished || !game.active) return;
      var cell = cellFromEvent(frame, ev);
      if (!cell) return;
      ev.preventDefault();
      try { frame.setPointerCapture(ev.pointerId); } catch (e) {}
      var rect = frame.getBoundingClientRect();
      drag = {
        startCell: cell, startX: ev.clientX, startY: ev.clientY,
        cellSize: rect.width / 8, swapped: false, pointerId: ev.pointerId
      };
      clearHint();
    });
    frame.addEventListener("pointermove", function (ev) {
      if (!drag || drag.swapped || game.finished) return;
      var dx = ev.clientX - drag.startX;
      var dy = ev.clientY - drag.startY;
      var piece = game.board[drag.startCell[0]][drag.startCell[1]];
      var el = piece && game.pieceEls[piece.id];
      // A peça acompanha o dedo/mouse (limitada à vizinhança); durante a
      // cascata o gesto só é registrado para a fila, sem mover a peça.
      if (el && !game.busy) {
        var limit = drag.cellSize * 0.85;
        var ox = Math.max(-limit, Math.min(limit, dx));
        var oy = Math.max(-limit, Math.min(limit, dy));
        if (Math.abs(dx) > Math.abs(dy)) oy = 0; else ox = 0;
        el.classList.add("dragging");
        el.style.transform = "translate(calc(" + (drag.startCell[1] * 100) + "% + " + ox + "px), calc(" +
          (drag.startCell[0] * 100) + "% + " + oy + "px))";
      }
      // Ao passar do limiar, a troca dispara na hora (sem esperar soltar)
      var threshold = Math.max(22, drag.cellSize * 0.32);
      if (Math.max(Math.abs(dx), Math.abs(dy)) >= threshold) {
        var dir = Math.abs(dx) > Math.abs(dy)
          ? [0, dx > 0 ? 1 : -1]
          : [dy > 0 ? 1 : -1, 0];
        var target = [drag.startCell[0] + dir[0], drag.startCell[1] + dir[1]];
        drag.swapped = true;
        if (el) el.classList.remove("dragging");
        clearSelection();
        if (target[0] >= 0 && target[0] < 8 && target[1] >= 0 && target[1] < 8) {
          attemptSwap(drag.startCell, target);
        } else {
          layoutPieces();
        }
      }
    });
    function endDrag(ev) {
      if (!drag) return;
      var wasSwap = drag.swapped;
      var startCell = drag.startCell;
      drag = null;
      if (wasSwap) { if (!game.busy) layoutPieces(); return; }
      if (game.finished) return;
      if (!game.busy) layoutPieces();
      // Toque: seleciona ou troca com a vizinha selecionada
      var cell = cellFromEvent(frame, ev) || startCell;
      if (game.selected) {
        var sel = game.selected;
        var dist = Math.abs(sel[0] - cell[0]) + Math.abs(sel[1] - cell[1]);
        if (dist === 1) {
          clearSelection();
          attemptSwap(sel, cell);
          return;
        }
        if (dist === 0) { clearSelection(); return; }
      }
      selectCell(cell[0], cell[1]);
      scheduleHint();
    }
    frame.addEventListener("pointerup", endDrag);
    frame.addEventListener("pointercancel", function () {
      drag = null;
      layoutPieces();
    });
  }

  function clearHint() {
    game.hintCells = null;
    Array.prototype.forEach.call(document.querySelectorAll(".piece.hint"), function (el) {
      el.classList.remove("hint");
    });
  }
  function scheduleHint() {
    clearTimeout(game.hintTimer);
    game.hintTimer = setTimeout(function () { showHint(false); }, 6000);
  }
  function showHint(manual) {
    if (!game.active || game.busy || game.finished) return;
    clearHint();
    var move = Engine.findPossibleMove(game.board);
    if (!move) return;
    game.hintCells = move;
    move.forEach(function (cell) {
      var piece = game.board[cell[0]][cell[1]];
      var el = piece && game.pieceEls[piece.id];
      if (el) el.classList.add("hint");
    });
    if (manual) SFX.select();
    setTimeout(clearHint, 2600);
  }

  /* ---------- Troca e resolução (cascatas) ---------- */
  // Fila de jogada: gesto feito durante explosão/queda/cascata fica
  // guardado (só o mais recente) e executa assim que o tabuleiro libera.
  // A fila carrega a sequência da partida: nunca executa em tabuleiro trocado.
  function queueSwap(a, b) {
    if (!game.active || game.finished) return;
    if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) !== 1) return;
    if (b[0] < 0 || b[0] > 7 || b[1] < 0 || b[1] > 7) return;
    game.queuedSwap = { a: a.slice(), b: b.slice(), seq: game.matchSeq };
    markQueuedCells();
    SFX.select();
  }
  function markQueuedCells() {
    Array.prototype.forEach.call(document.querySelectorAll(".board-cell.queued"), function (el) {
      el.classList.remove("queued");
    });
    if (!game.queuedSwap) return;
    [game.queuedSwap.a, game.queuedSwap.b].forEach(function (cell) {
      var el = document.querySelector('[data-cell="' + cell[0] + "-" + cell[1] + '"]');
      if (el) el.classList.add("queued");
    });
  }
  function drainQueuedSwap() {
    var queued = game.queuedSwap;
    game.queuedSwap = null;
    markQueuedCells();
    if (!queued || queued.seq !== game.matchSeq) return false;
    if (!game.active || game.finished || game.busy) return false;
    if (game.mode !== "clock" && game.movesLeft <= 0) return false;
    if (game.mode === "clock" && game.timeLeft <= 0) return false;
    attemptSwap(queued.a, queued.b);
    return true;
  }
  function attemptSwap(a, b) {
    if (game.finished || !game.active) return;
    if (game.busy) { queueSwap(a, b); return; }
    if (game.mode !== "clock" && game.movesLeft <= 0) return;
    if (game.mode === "clock" && game.timeLeft <= 0) return;
    clearHint();
    clearTimeout(game.hintTimer);
    var pa = game.board[a[0]][a[1]];
    var pb = game.board[b[0]][b[1]];
    if (!pa || !pb) return;
    game.busy = true;
    var swapSeq = game.matchSeq;
    SFX.swap();
    Engine.swapCells(game.board, a, b);
    layoutPieces();

    var bothSpecial = pa.special && pb.special;
    var goldenSwap = !bothSpecial && (pa.special === "golden" || pb.special === "golden");
    wait(TIMING.swap).then(function () {
      if (swapSeq !== game.matchSeq || !game.active) { game.busy = false; return; }
      if (bothSpecial) {
        consumeMove();
        var cells = Engine.comboBlast(game.board, b, a);
        SFX.boom(); vibrate([40, 30, 70]);
        return resolveClears(cells, 1).then(afterResolution);
      }
      if (goldenSwap) {
        consumeMove();
        var goldenPos = pa.special === "golden" ? b : a;
        var otherClub = pa.special === "golden" ? pb.club : pa.club;
        var goldenCells = Engine.specialBlast(game.board, goldenPos[0], goldenPos[1], "golden", otherClub);
        SFX.boom(); vibrate([40, 30, 70]);
        return resolveClears(goldenCells, 1).then(afterResolution);
      }
      if (Engine.hasMatch(game.board)) {
        consumeMove();
        return resolveBoard([a, b], 1).then(afterResolution);
      }
      // Troca inválida: volta sem gastar movimento
      Engine.swapCells(game.board, a, b);
      layoutPieces();
      SFX.invalid(); vibrate(25);
      return wait(TIMING.invalid).then(function () {
        game.busy = false;
        if (!drainQueuedSwap()) scheduleHint();
      });
    }).catch(function () {
      game.busy = false;
    });
  }
  function consumeMove() {
    game.movesUsed++;
    if (game.mode !== "clock") game.movesLeft = Math.max(0, game.movesLeft - 1);
    updateHud();
  }
  function afterResolution() {
    game.busy = false;
    if (game.finished) return;
    if (!Engine.findPossibleMove(game.board)) {
      toast("Sem jogadas possíveis: embaralhando o tabuleiro 🔀");
      Engine.reshuffle(game.board, game.rng);
      for (var r = 0; r < 8; r++) for (var c = 0; c < 8; c++) refreshPieceEl(game.board[r][c]);
      layoutPieces();
    }
    updateHud();
    if (game.mode === "clock") {
      if (game.timeLeft <= 0) { game.queuedSwap = null; finishMatch(); }
      else if (!drainQueuedSwap()) scheduleHint();
    } else if (game.movesLeft <= 0) {
      game.queuedSwap = null;
      finishMatch();
    } else if (!drainQueuedSwap()) {
      scheduleHint();
    }
  }

  // Resolve combinações em cascata a partir do tabuleiro atual.
  function resolveBoard(swapped, combo) {
    var plan = Engine.planClear(game.board, swapped);
    if (!plan) return Promise.resolve();
    var protect = {};
    plan.create.forEach(function (s) { protect[Engine.key(s.r, s.c)] = true; });
    var expanded = Engine.expandChain(game.board, plan.clear, protect);
    return applyClear(expanded.cells, plan.create, combo, expanded.triggered.length)
      .then(function () { return resolveBoard(null, combo + 1); });
  }
  // Resolve uma explosão direta (especial/combo) e depois as cascatas.
  function resolveClears(cells, combo) {
    var expanded = Engine.expandChain(game.board, cells, {});
    return applyClear(expanded.cells, [], combo, expanded.triggered.length)
      .then(function () { return resolveBoard(null, combo + 1); });
  }

  function applyClear(cells, creations, combo, triggeredCount) {
    game.stats.maxCombo = Math.max(game.stats.maxCombo, combo);
    var protect = {};
    creations.forEach(function (s) { protect[Engine.key(s.r, s.c)] = true; });
    var toClear = cells.filter(function (cell) { return !protect[Engine.key(cell[0], cell[1])]; });

    // Pontuação: 10 por peça x combo + bônus por especial criada/disparada
    var points = toClear.length * 10 * combo;
    creations.forEach(function (s) {
      points += s.type === "golden" ? 200 : s.type === "bomb" ? 120 : s.type === "diagonal" ? 100 : 60;
      var statKey = s.type === "golden" ? "golden" : s.type === "bomb" ? "bomb"
        : s.type === "diagonal" ? "diagonal" : "line";
      game.stats.specialsCreated[statKey]++;
    });
    points += (triggeredCount || 0) * 50;
    game.score += points;

    var centerR = 0, centerC = 0;
    toClear.forEach(function (cell) {
      var piece = game.board[cell[0]][cell[1]];
      if (piece) {
        game.stats.clearedByClub[piece.club] = (game.stats.clearedByClub[piece.club] || 0) + 1;
        if (game.featuredClub && piece.club === game.featuredClub) game.collectedFeatured++;
        spawnParticles(cell[0], cell[1], CLUB_BY_ID[piece.club].color);
      }
      if (game.marked[Engine.key(cell[0], cell[1])]) {
        delete game.marked[Engine.key(cell[0], cell[1])];
        game.markedCleared++;
        var cellEl = document.querySelector('[data-cell="' + cell[0] + "-" + cell[1] + '"]');
        if (cellEl) cellEl.classList.remove("marked");
      }
      centerR += cell[0]; centerC += cell[1];
    });
    if (toClear.length) {
      floatPoints(centerR / toClear.length, centerC / toClear.length, points);
    }
    if (combo >= 2) showCombo(combo);
    if (triggeredCount) { SFX.boom(); vibrate([35, 25, 60]); }
    else { SFX.match(combo); vibrate(combo >= 3 ? [25, 20, 40] : 18); }
    if (creations.length) SFX.special();
    updateHud();

    // Animação de limpeza
    toClear.forEach(function (cell) {
      var piece = game.board[cell[0]][cell[1]];
      var el = piece && game.pieceEls[piece.id];
      if (el) el.classList.add("clearing");
    });
    return wait(TIMING.clear).then(function () {
      toClear.forEach(function (cell) {
        var piece = game.board[cell[0]][cell[1]];
        if (piece) {
          var el = game.pieceEls[piece.id];
          if (el) el.remove();
          delete game.pieceEls[piece.id];
          game.board[cell[0]][cell[1]] = null;
        }
      });
      // Especiais nascem na casa da formação (a peça vira especial)
      creations.forEach(function (s) {
        var existing = game.board[s.r][s.c];
        if (existing) {
          existing.club = s.club;
          existing.special = s.type;
          refreshPieceEl(existing);
        } else {
          var piece = Engine.makePiece(s.club, s.type);
          game.board[s.r][s.c] = piece;
          createPieceEl(piece, s.r, s.c, s.r);
        }
      });
      // Queda com quique + reposição pela seed
      var spawned = Engine.applyGravity(game.board, game.clubs, game.rng);
      spawned.forEach(function (s) { createPieceEl(s.piece, s.r, s.c, s.fromRow); });
      var frame = document.getElementById("boardFrame");
      if (frame) void frame.offsetHeight; // força reflow p/ animar a queda
      Array.prototype.forEach.call(document.querySelectorAll(".piece"), function (el) {
        el.style.transition = "transform " + (TIMING.fall / 1000) + "s cubic-bezier(.34,1.45,.64,1)";
      });
      layoutPieces();
      return wait(TIMING.fall).then(function () {
        Array.prototype.forEach.call(document.querySelectorAll(".piece"), function (el) {
          el.style.transition = "";
        });
      });
    });
  }

  function startTimerIfNeeded() {
    clearInterval(game.timerId);
    if (game.mode !== "clock") return;
    game.timerId = setInterval(function () {
      if (!game.active || game.finished) { clearInterval(game.timerId); return; }
      game.timeLeft--;
      updateHud();
      if (game.timeLeft === 10) toast("⏱️ Últimos 10 segundos!");
      if (game.timeLeft <= 0) {
        clearInterval(game.timerId);
        if (!game.busy) finishMatch();
        // se estiver resolvendo cascata, afterResolution encerra
      }
    }, 1000);
  }

  /* ---------- Fim de partida, resultado e compartilhamento ---------- */
  function computeStars(met) {
    if (game.mode === "levels") {
      if (!met) return 0;
      var thresholds = LEVELS[game.level - 1].stars;
      var stars = 1;
      if (game.score >= thresholds[1]) stars = 2;
      if (game.score >= thresholds[2]) stars = 3;
      return stars;
    }
    if (game.score >= 3500) return 3;
    if (game.score >= 2000) return 2;
    if (game.score >= 800) return 1;
    return 0;
  }
  function finishMatch() {
    if (game.finished || !game.active) return;
    game.finished = true;
    game.queuedSwap = null;
    clearInterval(game.timerId);
    clearTimeout(game.hintTimer);
    var met = objectiveMet();
    var stars = computeStars(met);
    var durationMs = Date.now() - game.startedAtMs;
    var payload = {
      matchId: game.matchId,
      score: game.score,
      movesUsed: game.movesUsed,
      durationMs: durationMs,
      objectiveMet: met,
      stars: stars,
      stats: {
        maxCombo: game.stats.maxCombo,
        specialsCreated: game.stats.specialsCreated,
        clearedByClub: game.stats.clearedByClub,
        markedCleared: game.markedCleared || 0
      }
    };
    var result = {
      mode: game.mode, level: game.level, difficulty: game.difficulty,
      league: game.league, clubs: game.clubs.slice(),
      score: game.score, stars: stars, objectiveMet: met,
      objective: game.objective, featuredClub: game.featuredClub,
      maxCombo: game.stats.maxCombo, isRecord: false, saved: false,
      clearedByClub: Object.assign({}, game.stats.clearedByClub)
    };
    if (game.mode === "levels" ? (met && stars >= 2) : stars >= 2) SFX.win(); else SFX.lose();
    vibrate(met ? [50, 40, 90] : 60);

    api("/api/matches/finish", { method: "POST", body: payload })
      .then(function (data) {
        result.saved = true;
        result.isRecord = !!data.isRecord;
        applyState(data);
        return syncLocalProgressAfterMatch(result);
      })
      .catch(function (err) {
        if (err.status === 401) {
          closeModal();
          game.active = false;
          renderAuth("login");
          toast("Sua sessão expirou. Entre novamente.");
          return null;
        }
        result.saveError = err.message;
        // Mesmo sem salvar no servidor, atualiza a coleção local da sessão
        return syncLocalProgressAfterMatch(result, true);
      })
      .then(function (newAchievements) {
        if (!game.active) return;
        showResultModal(result, newAchievements || []);
      });
  }

  // Coleção, conquistas e fases: atualiza o perfil e sincroniza via /api/progress.
  // As estatísticas agregadas vêm da resposta do finish (sem contar duas vezes).
  function syncLocalProgressAfterMatch(result, offline) {
    if (!state.profile) state.profile = normalizeProfile(null);
    var profile = state.profile;
    Object.keys(result.clearedByClub).forEach(function (clubId) {
      if (result.clearedByClub[clubId] > 0 && profile.collection.indexOf(clubId) === -1) {
        profile.collection.push(clubId);
      }
    });
    if (offline) {
      // Sem resposta do servidor: aplica a partida nas estatísticas locais.
      profile.stats.gamesPlayed++;
      profile.stats.totalScore += result.score;
      profile.stats.bestCombo = Math.max(profile.stats.bestCombo || 0, result.maxCombo);
      if (result.mode === "daily") profile.stats.dailyPlayed++;
      Object.keys(result.clearedByClub).forEach(function (clubId) {
        profile.stats.clearedByClub[clubId] =
          (profile.stats.clearedByClub[clubId] || 0) + result.clearedByClub[clubId];
      });
      if (state.me && result.score > (state.me.bestScore || 0)) {
        state.me.bestScore = result.score;
        result.isRecord = true;
        profile.stats.records++;
      }
    } else if (result.isRecord) {
      profile.stats.records = Math.max(profile.stats.records, 1);
    }
    if (result.mode === "levels" && result.objectiveMet && result.stars > 0) {
      var lp = profile.levelProgress;
      lp.stars[result.level] = Math.max(lp.stars[result.level] || 0, result.stars);
      lp.best[result.level] = Math.max(lp.best[result.level] || 0, result.score);
      lp.unlocked = Math.min(LEVELS.length, Math.max(lp.unlocked, result.level + 1));
      profile.stats.levelsCompleted = countCompletedLevels(profile);
    }
    var newly = evaluateAchievements();
    if (offline) return Promise.resolve(newly);
    return syncProgress().then(function () { return newly; });
  }

  function closeModal() { modalRoot.innerHTML = ""; }
  function showResultModal(result, newAchievements) {
    var title, subtitle;
    if (result.mode === "levels") {
      title = result.objectiveMet ? "🎉 Fase " + result.level + " completa!" : "😅 Fase " + result.level + " não concluída";
      subtitle = result.objectiveMet ? "Objetivo cumprido! ✅" : "Objetivo não cumprido desta vez.";
    } else if (result.mode === "daily") {
      title = "📅 Desafio do Dia concluído!";
      subtitle = "Confira sua posição no ranking do dia.";
    } else if (result.mode === "clock") {
      title = "⏱️ Tempo esgotado!";
      subtitle = "Você combinou o máximo que conseguiu em 60 segundos.";
    } else {
      title = "🎯 Fim de partida!";
      subtitle = "Movimentos encerrados. Que tal tentar superar essa pontuação?";
    }
    var starsHtml = '<div class="stars-big">' +
      [1, 2, 3].map(function (i) {
        return i <= result.stars ? "★" : '<span class="off">★</span>';
      }).join("") + "</div>";
    var achHtml = newAchievements.length
      ? '<div class="form-ok" style="margin-top:14px">⭐ Nova(s) conquista(s): ' +
        newAchievements.map(function (a) { return a.icon + " " + esc(a.name); }).join(" · ") + "</div>"
      : "";
    var saveNote = result.saved
      ? ""
      : '<div class="notice" style="margin-top:14px">⚠️ Não foi possível salvar a pontuação no servidor' +
        (result.saveError ? " (" + esc(result.saveError) + ")" : "") + ". Ela valeu nesta sessão.</div>";
    var nextLevelBtn = (result.mode === "levels" && result.objectiveMet && result.level < LEVELS.length)
      ? '<button type="button" class="btn btn-turquoise" id="nextLevelBtn">Próxima fase ▶</button>' : "";
    modalRoot.innerHTML =
      '<div class="modal-backdrop"><div class="modal" role="dialog" aria-modal="true" aria-label="Resultado da partida">' +
      "<h2>" + title + "</h2><p style=\"color:var(--muted);margin:0\">" + subtitle + "</p>" +
      starsHtml +
      (result.isRecord ? '<div class="record-badge">🏆 Novo recorde pessoal!</div>' : "") +
      '<div class="big-score">' + fmt(result.score) + '</div><div style="color:var(--muted)">pontos</div>' +
      '<div class="result-lines">' +
      "<div><span>Modo</span><strong>" + MODE_INFO[result.mode].short +
        (result.mode === "levels" ? " " + result.level : "") + "</strong></div>" +
      "<div><span>Maior combo</span><strong>x" + result.maxCombo + "</strong></div>" +
      "<div><span>Seu recorde</span><strong>" + fmt(state.me ? state.me.bestScore : result.score) + " pts</strong></div>" +
      "</div>" + achHtml + saveNote +
      '<div class="modal-actions">' +
      '<button type="button" class="btn btn-primary" id="playAgainBtn">▶ Nova partida</button>' + nextLevelBtn +
      '<button type="button" class="btn btn-ghost" id="shareBtn">📸 Compartilhar resultado</button>' +
      '<button type="button" class="btn btn-ghost" id="backBtn">Voltar ao menu</button>' +
      "</div></div></div>";

    function leaveTo(tab) {
      closeModal();
      game.active = false;
      game.finished = false;
      state.tab = tab || "play";
      renderTab();
    }
    document.getElementById("backBtn").addEventListener("click", function () { leaveTo("play"); });
    document.getElementById("playAgainBtn").addEventListener("click", function () {
      openNewGameMenu(
        { mode: result.mode, difficulty: result.difficulty, level: result.level },
        function () { showResultModal(result, newAchievements); }
      );
    });
    var nextBtn = document.getElementById("nextLevelBtn");
    if (nextBtn) nextBtn.addEventListener("click", function () {
      closeModal();
      game.active = false; game.finished = false;
      startMatch("levels", result.level + 1);
    });
    document.getElementById("shareBtn").addEventListener("click", function () {
      shareResultImage(result);
    });
  }

  /* ---------- Compartilhar resultado em imagem (canvas) ---------- */
  function loadImage(src) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { resolve(null); };
      img.src = src;
    });
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function shareResultImage(result) {
    var size = 1080;
    var canvas = document.createElement("canvas");
    canvas.width = size; canvas.height = size;
    var ctx = canvas.getContext("2d");
    var grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, "#161b31");
    grad.addColorStop(1, "#0e1120");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    var glow = ctx.createRadialGradient(size * 0.85, size * 0.05, 50, size * 0.85, size * 0.05, 620);
    glow.addColorStop(0, "rgba(247,197,0,.35)");
    glow.addColorStop(1, "rgba(247,197,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, size, size);
    ctx.textAlign = "center";
    ctx.fillStyle = "#f4f6ff";
    ctx.font = "700 64px system-ui, sans-serif";
    ctx.fillText("Jewels Clubs", size / 2, 130);
    ctx.fillStyle = "#f7c500";
    ctx.font = "800 44px system-ui, sans-serif";
    ctx.fillText(MODE_INFO[result.mode].short + (result.mode === "levels" ? " " + result.level : ""), size / 2, 205);
    ctx.fillStyle = "#a7aed1";
    ctx.font = "500 40px system-ui, sans-serif";
    ctx.fillText(state.me ? state.me.nickname : "Jogador", size / 2, 275);
    ctx.fillStyle = "#f7c500";
    ctx.font = "900 190px system-ui, sans-serif";
    ctx.fillText(fmt(result.score), size / 2, 500);
    ctx.fillStyle = "#a7aed1";
    ctx.font = "600 42px system-ui, sans-serif";
    ctx.fillText("pontos" + (result.isRecord ? " · novo recorde! 🏆" : ""), size / 2, 565);
    ctx.font = "90px system-ui, sans-serif";
    ctx.fillStyle = "#f7c500";
    var stars = "";
    for (var i = 1; i <= 3; i++) stars += i <= result.stars ? "★ " : "☆ ";
    ctx.fillText(stars.trim(), size / 2, 680);

    ctx.fillStyle = "#a7aed1";
    ctx.font = "500 36px system-ui, sans-serif";
    ctx.fillText("Match-3 gratuito com escudos de clubes", size / 2, 830);
    ctx.fillText("domfelipe96.github.io/JewelsClubs", size / 2, 890);

    canvas.toBlob(function (blob) {
      if (!blob) { toast("Não foi possível gerar a imagem."); return; }
      var fileName = "jewels-clubs-resultado.png";
      var shareText = "Fiz " + fmt(result.score) + " pontos no Jewels Clubs (" +
        MODE_INFO[result.mode].short + ")! ⚽";
      var file = null;
      try { file = new File([blob], fileName, { type: "image/png" }); } catch (e) {}
      if (file && navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
        navigator.share({ files: [file], title: "Jewels Clubs", text: shareText })
          .catch(function () { downloadBlob(blob, fileName); });
      } else {
        downloadBlob(blob, fileName);
        toast("Imagem do resultado baixada! 📸");
      }
    }, "image/png");
  }
  function downloadBlob(blob, fileName) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  /* ---------- Inicialização ---------- */
  function init() {
    if (!API_CONFIGURED) {
      renderAuth("login");
      return;
    }
    if (!state.token) {
      // Mostra login/cadastro na hora; o servidor gratuito acorda em
      // segundo plano (warmUpServer) enquanto a pessoa digita.
      renderAuth("login");
      return;
    }
    var slowTimer = setTimeout(function () {
      var loadingText = document.getElementById("loadingText");
      if (loadingText) {
        loadingText.textContent =
          "Acordando o servidor… pode levar alguns segundos na primeira vez. ☕";
      }
    }, 2500);
    api("/api/config").then(function (data) {
      applyState(data);
    }).catch(function () { /* config é opcional para abrir a tela */ })
    .then(function () {
      return api("/api/state").then(function (data) {
        clearTimeout(slowTimer);
        applyState(data);
        state.tab = "play";
        renderTab();
      }).catch(function (err) {
        clearTimeout(slowTimer);
        renderAuth("login");
        if (err.status !== 401) toast(err.message, 4500);
      });
    });
  }
  init();
})();
}
