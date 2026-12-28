"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../src/app");
const { MemoryStore } = require("../src/store");
const game = require("../src/game");

async function boot(t, envExtra = {}, fetchImpl) {
  let clock = Date.UTC(2026, 11, 26, 15, 0, 0); // 12:00 em America/Sao_Paulo
  const store = new MemoryStore();
  const server = createApp({
    store,
    env: { ALLOWED_ORIGINS: "https://domfelipe96.github.io", ...envExtra },
    now: () => clock,
    fetchImpl,
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  async function req(method, path, { token, body, origin, headers } = {}) {
    const res = await fetch(base + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(origin ? { Origin: origin } : {}),
        ...(headers || {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, headers: res.headers, json: await res.json().catch(() => ({})) };
  }
  return { req, store, advance: (ms) => { clock += ms; } };
}

let seq = 0;
async function register(req, nickname) {
  seq += 1;
  const res = await req("POST", "/api/register", {
    body: { nickname: nickname || `Jogador${seq}`, email: `jogador${seq}@exemplo.com`, password: "senha-segura-1" },
  });
  assert.equal(res.status, 201, JSON.stringify(res.json));
  return res.json;
}

function validFinish(match, overrides = {}) {
  return {
    matchId: match.matchId, score: 5000, movesUsed: 10, durationMs: 18000,
    stats: {
      maxCombo: 3,
      specialsCreated: { line: 1, bomb: 0, diagonal: 0, golden: 0 },
      clearedByClub: { [match.clubs[0]]: 60, [match.clubs[1]]: 40 },
    },
    ...overrides,
  };
}

test("health e config", async (t) => {
  const { req } = await boot(t);
  const health = await req("GET", "/api/health");
  assert.deepEqual(health.json, { ok: true, service: "jewelsclubs-api" });
  const config = await req("GET", "/api/config");
  assert.equal(config.json.ok, true);
  assert.equal(config.json.recoveryAvailable, false);
  assert.equal(config.json.nicknameFilter, true);
  assert.equal(config.json.dailyDate, "2026-12-26");
  assert.equal(typeof config.json.serverNow, "number");
});

test("register, login, senha errada e sem token 401", async (t) => {
  const { req } = await boot(t);
  const created = await register(req, "Felipe");
  assert.equal(created.me.role, "player");
  assert.match(created.me.friendCode, /^JC-[A-Z0-9]{6}$/);
  assert.ok(created.rankings.general.length >= 1);
  assert.ok(created.profile && Array.isArray(created.history));

  const wrong = await req("POST", "/api/login", {
    body: { email: created.me.email, password: "senha-errada-1" },
  });
  assert.equal(wrong.status, 401);
  // Erro exibido é data.message em português; data.error é só código técnico.
  assert.equal(wrong.json.error, "invalid_credentials");
  assert.equal(wrong.json.message, "E-mail ou senha incorretos.");

  const login = await req("POST", "/api/login", {
    body: { email: created.me.email, password: "senha-segura-1" },
  });
  assert.equal(login.status, 200);
  assert.ok(login.json.token);

  assert.equal((await req("GET", "/api/state")).status, 401);
  assert.equal((await req("GET", "/api/state", { token: "invalido" })).status, 401);
  const state = await req("GET", "/api/state", { token: login.json.token });
  assert.equal(state.status, 200);
  assert.equal(state.json.me.nickname, "Felipe");

  await req("POST", "/api/logout", { token: login.json.token, body: {} });
  assert.equal((await req("GET", "/api/state", { token: login.json.token })).status, 401);
});

test("apelido ofensivo é recusado e apelido normal de torcedor entra", async (t) => {
  const { req, advance } = await boot(t);
  const ofensivos = [
    "Puta10", "p.u.t.a", "F0d4-se", "ViadoFC", "Cuzão", "puuuta",
    "Caralho10", "FuckYou", "NaziFC", "xMerda",
  ];
  for (const [i, nickname] of ofensivos.entries()) {
    const res = await req("POST", "/api/register", {
      body: { nickname, email: `ofensivo${i}@exemplo.com`, password: "senha-segura-1" },
    });
    assert.equal(res.status, 400, nickname);
    assert.equal(res.json.error, "nickname_not_allowed", nickname);
    assert.match(res.json.message, /Escolha outro apelido/);
  }
  advance(16 * 60 * 1000); // sai da janela do limite de cadastros
  // Normais de torcedor e palavras comuns que só contêm o trecho.
  for (const nickname of ["FielTorcedor", "Mengao10", "Timao1910", "Computador10", "DisputaFC"]) {
    const created = await register(req, nickname);
    assert.equal(created.me.nickname, nickname);
    assert.equal(created.me.role, "player");
  }
});

test("start/finish válido, idempotente e atualiza recorde/histórico", async (t) => {
  const { req, advance } = await boot(t);
  const user = await register(req);
  const start = await req("POST", "/api/matches/start", {
    token: user.token, body: { mode: "classico", difficulty: "normal" },
  });
  assert.equal(start.status, 201);
  assert.equal(start.json.clubs.length, 6);
  assert.equal(start.json.moveLimit, 30);
  assert.equal(start.json.timeLimitSec, null);
  assert.equal(start.json.objective, null);

  advance(20000);
  const finish = await req("POST", "/api/matches/finish", {
    token: user.token, body: validFinish(start.json),
  });
  assert.equal(finish.status, 200, JSON.stringify(finish.json));
  assert.equal(finish.json.isRecord, true);
  assert.equal(finish.json.me.bestScore, 5000);
  assert.equal(finish.json.me.gamesPlayed, 1);
  assert.equal(finish.json.history.length, 1);
  assert.equal(finish.json.history[0].mode, "classic");
  assert.ok(finish.json.profile.collection.includes(start.json.clubs[0]));
  assert.ok(finish.json.profile.achievements.includes("first-match"));

  const again = await req("POST", "/api/matches/finish", {
    token: user.token, body: validFinish(start.json, { score: 9000 }),
  });
  assert.equal(again.status, 200);
  assert.equal(again.json.match.score, 5000);
  assert.equal(again.json.me.gamesPlayed, 1);
});

test("finish abusivo é recusado (teto, instantâneo, clube fora, estrelas inválidas)", async (t) => {
  const { req, advance } = await boot(t);
  const user = await register(req);

  const s1 = (await req("POST", "/api/matches/start", {
    token: user.token, body: { mode: "classico", difficulty: "normal" },
  })).json;
  advance(20000);
  const abusive = await req("POST", "/api/matches/finish", {
    token: user.token, body: validFinish(s1, { score: 999999 }),
  });
  assert.equal(abusive.status, 400);

  const foreign = validFinish(s1);
  foreign.stats.clearedByClub = { flamengo: 10, corinthians: 10, santos: 10 };
  // Garante ao menos um clube fora da partida:
  const outside = game.CLUB_IDS.find((id) => !s1.clubs.includes(id));
  foreign.stats.clearedByClub = { [outside]: 100 };
  assert.equal((await req("POST", "/api/matches/finish", {
    token: user.token, body: foreign,
  })).status, 400);

  assert.equal((await req("POST", "/api/matches/finish", {
    token: user.token, body: validFinish(s1, { stars: 9 }),
  })).status, 400);

  const s2 = (await req("POST", "/api/matches/start", {
    token: user.token, body: { mode: "classico", difficulty: "normal" },
  })).json;
  advance(100); // instantâneo para 10 movimentos
  assert.equal((await req("POST", "/api/matches/finish", {
    token: user.token, body: validFinish(s2, { durationMs: 50 }),
  })).status, 400);
});

test("relogio: placar proporcional ao tempo real e finish válido aos 60s", async (t) => {
  const { req, advance } = await boot(t);
  const user = await register(req);
  const start = (await req("POST", "/api/matches/start", {
    token: user.token, body: { mode: "relogio", difficulty: "normal" },
  })).json;
  assert.equal(start.timeLimitSec, 60);
  assert.equal(start.moveLimit, null);

  advance(10000);
  const early = validFinish(start, { score: 70000, movesUsed: 50, durationMs: 9000 });
  early.stats.clearedByClub = { [start.clubs[0]]: 500 };
  assert.equal((await req("POST", "/api/matches/finish", {
    token: user.token, body: early,
  })).status, 400);

  advance(51000);
  const ok = validFinish(start, { score: 20000, movesUsed: 40, durationMs: 60000 });
  ok.stats.clearedByClub = { [start.clubs[0]]: 200 };
  const done = await req("POST", "/api/matches/finish", { token: user.token, body: ok });
  assert.equal(done.status, 200, JSON.stringify(done.json));
});

test("desafio do dia determinístico entre contas e ranking diário", async (t) => {
  const { req, advance } = await boot(t);
  const a = await register(req);
  const b = await register(req);
  const startA = (await req("POST", "/api/matches/start", {
    token: a.token, body: { mode: "desafio-dia", difficulty: "dificil" },
  })).json;
  const startB = (await req("POST", "/api/matches/start", {
    token: b.token, body: { mode: "desafio-dia" },
  })).json;
  assert.equal(startA.seed, startB.seed);
  assert.equal(startA.league, startB.league);
  assert.deepEqual(startA.clubs, startB.clubs);
  assert.equal(startA.clubs.length, 6); // normal forçado
  assert.equal(startA.difficulty, "normal");
  assert.equal(startA.moveLimit, 30);
  assert.equal(startA.dailyDate, "2026-12-26");

  advance(20000);
  const finish = await req("POST", "/api/matches/finish", {
    token: a.token, body: validFinish(startA),
  });
  assert.equal(finish.status, 200);
  assert.equal(finish.json.rankings.daily[0].id, a.me.id);
  assert.equal(finish.json.rankings.daily[0].dailyScore, 5000);
  assert.equal(finish.json.history[0].dailyDate, "2026-12-26");
});

test("ligas nunca misturadas, slots distintos e whitelist exata de 24 clubes", async (t) => {
  assert.equal(game.CLUB_IDS.length, 24);
  assert.deepEqual([...game.CLUB_IDS].sort(), [
    "arsenal", "atletico-mg", "barcelona", "bayern-de-munique", "borussia-dortmund",
    "botafogo", "chelsea", "corinthians", "criciuma", "cruzeiro", "flamengo",
    "gremio", "inter-de-milao", "juventus", "liverpool", "manchester-city",
    "milan", "psg", "real-madrid", "roma", "santos", "sao-paulo", "tottenham", "vasco",
  ].sort());
  assert.equal(game.CLUBS.filter((c) => c.league === "brasileira").length, 10);
  assert.equal(game.CLUBS.filter((c) => c.league === "europeia").length, 14);

  const { req } = await boot(t);
  const user = await register(req);
  for (const difficulty of ["facil", "normal", "dificil"]) {
    for (let i = 0; i < 8; i += 1) {
      const start = (await req("POST", "/api/matches/start", {
        token: user.token, body: { mode: "classico", difficulty },
      })).json;
      const clubs = start.clubs.map((id) => game.CLUB_BY_ID.get(id));
      assert.ok(clubs.every((c) => game.PUBLIC_LEAGUE[c.league] === start.league), "liga misturada");
      assert.equal(new Set(clubs.map((c) => c.colorSlot)).size, clubs.length, "slot repetido");
      assert.equal(clubs.length, game.DIFFICULTY_CLUBS[difficulty]);
    }
  }
});

test("fases: objetivo determinístico e finish coerente", async (t) => {
  const { req, advance } = await boot(t);
  const user = await register(req);
  const start = (await req("POST", "/api/matches/start", {
    token: user.token, body: { mode: "fases", difficulty: "normal", level: 1 },
  })).json;
  assert.equal(start.objective.type, "score");
  assert.equal(start.objective.target, 800);
  assert.ok(start.moveLimit >= 22 && start.moveLimit <= 30);

  advance(20000);
  const body = validFinish(start, { score: 6000, objectiveMet: true, stars: 2 });
  body.stats.clearedByClub = { [start.clubs[0]]: 60 };
  const done = await req("POST", "/api/matches/finish", { token: user.token, body });
  assert.equal(done.status, 200, JSON.stringify(done.json));
  assert.equal(done.json.profile.levelProgress.stars["1"], 2);
  assert.equal(done.json.profile.levelProgress.unlocked, 2);
});

test("contrato do frontend: aliases, fases 1-12 e perfil sincronizado", async (t) => {
  const { req } = await boot(t);
  const user = await register(req);
  for (const [mode, difficulty, clubs] of [["classic", "easy", 5], ["clock", "hard", 7], ["daily", "hard", 6]]) {
    const start = (await req("POST", "/api/matches/start", {
      token: user.token, body: { mode, difficulty },
    })).json;
    assert.equal(start.mode, mode);
    assert.equal(start.clubs.length, clubs);
    assert.ok(["br", "eu"].includes(start.league));
  }
  const expected = [
    ["br", "easy", 25, "score"], ["eu", "easy", 25, "collect"],
    ["br", "normal", 28, "marked"], ["eu", "normal", 28, "score"],
    ["br", "normal", 28, "collect"], ["eu", "normal", 30, "marked"],
    ["br", "hard", 30, "score"], ["eu", "hard", 30, "collect"],
    ["br", "hard", 30, "marked"], ["eu", "hard", 32, "score"],
    ["br", "hard", 32, "collect"], ["eu", "hard", 32, "marked"],
  ];
  for (let level = 1; level <= 12; level += 1) {
    const start = (await req("POST", "/api/matches/start", {
      token: user.token, body: { mode: "levels", difficulty: "normal", level },
    })).json;
    assert.deepEqual([start.league, start.difficulty, start.moveLimit, start.objective.type], expected[level - 1]);
    if (start.objective.type === "collect") assert.ok(start.clubs.includes(start.objective.clubId));
  }
  assert.equal(user.profile.stats.bestCombo, 0);
  assert.deepEqual(user.profile.levelProgress, { unlocked: 1, stars: {}, best: {} });
});

test("amigos por código: mútuo, ranking de amigos, sem e-mail de terceiros, remoção mútua", async (t) => {
  const { req } = await boot(t);
  const a = await register(req);
  const b = await register(req);
  const added = await req("POST", "/api/friends/add", {
    token: a.token, body: { code: b.me.friendCode.toLowerCase() },
  });
  assert.equal(added.status, 200, JSON.stringify(added.json));
  const friendItem = added.json.rankings.friends.find((i) => i.id === b.me.id);
  assert.ok(friendItem && friendItem.isFriend);
  assert.equal(friendItem.email, undefined);

  const stateB = await req("GET", "/api/state", { token: b.token });
  assert.ok(stateB.json.rankings.friends.some((i) => i.id === a.me.id && i.isFriend));

  const removed = await req("POST", "/api/friends/remove", {
    token: a.token, body: { accountId: b.me.id },
  });
  assert.equal(removed.status, 200);
  assert.ok(!removed.json.rankings.friends.some((i) => i.id === b.me.id));
  const stateB2 = await req("GET", "/api/state", { token: b.token });
  assert.ok(!stateB2.json.rankings.friends.some((i) => i.id === a.me.id));

  assert.equal((await req("POST", "/api/friends/add", {
    token: a.token, body: { code: "JC-000000" },
  })).status, 404);
  assert.equal((await req("POST", "/api/friends/add", {
    token: a.token, body: { code: a.me.friendCode },
  })).status, 404);
});

test("profile e progress sanitizado e monotônico", async (t) => {
  const { req } = await boot(t);
  const user = await register(req);
  const profile = await req("POST", "/api/profile", {
    token: user.token, body: { favoriteClub: "flamengo" },
  });
  assert.equal(profile.json.me.favoriteClub, "flamengo");
  assert.equal(profile.json.profile.favoriteClub, "flamengo");
  assert.equal((await req("POST", "/api/profile", {
    token: user.token, body: { favoriteClub: "clube-inventado" },
  })).status, 400);

  const progress = await req("POST", "/api/progress", {
    token: user.token,
    body: {
      collection: ["flamengo", "clube-inventado", "flamengo", 42],
      achievements: ["first-match", "conquista-inventada"],
      stats: { totalScore: 999999999, bestCombo: 999, specialsCreated: { line: 5, bomb: -3 } },
      levelProgress: { unlocked: 99, stars: { 1: 9, 9999: 3 }, best: { 1: 12345 } },
    },
  });
  assert.equal(progress.status, 200, JSON.stringify(progress.json));
  assert.deepEqual(progress.json.profile.collection, ["flamengo"]);
  assert.ok(progress.json.profile.achievements.includes("first-match"));
  assert.ok(!progress.json.profile.achievements.includes("conquista-inventada"));
  assert.equal(progress.json.profile.stats.totalScore, game.STAT_CAPS.totalScore);
  assert.equal(progress.json.profile.stats.bestCombo, game.STAT_CAPS.bestCombo);
  assert.equal(progress.json.profile.stats.specialsCreated.line, 5);
  assert.equal(progress.json.profile.levelProgress.stars["1"], 3);
  assert.equal(progress.json.profile.levelProgress.stars["9999"], undefined);

  const lower = await req("POST", "/api/progress", {
    token: user.token,
    body: { collection: [], stats: { totalScore: 1 }, levelProgress: { stars: { 1: 1 } } },
  });
  assert.deepEqual(lower.json.profile.collection, ["flamengo"]); // união, não apaga
  assert.equal(lower.json.profile.stats.totalScore, game.STAT_CAPS.totalScore); // máximo
  assert.equal(lower.json.profile.levelProgress.stars["1"], 3); // máximo
});

test("reset sem Brevo retorna 503 honesto", async (t) => {
  const { req } = await boot(t);
  const user = await register(req);
  const res = await req("POST", "/api/password-reset/request", { body: { email: user.me.email } });
  assert.equal(res.status, 503);
  assert.equal(res.json.error, "recovery_unavailable");
});

test("reset com mock Brevo: código inválido recusado, válido troca a senha", async (t) => {
  let sent = null;
  const fetchImpl = async (url, options) => {
    sent = { url, options, payload: JSON.parse(options.body) };
    return { ok: true, status: 201 };
  };
  const { req } = await boot(t, {
    JEWELSCLUBS_BREVO_API_KEY: "chave-de-teste",
    JEWELSCLUBS_BREVO_SENDER_EMAIL: "remetente@exemplo.com",
  }, fetchImpl);
  const user = await register(req);
  assert.equal((await req("GET", "/api/config")).json.recoveryAvailable, true);

  const requested = await req("POST", "/api/password-reset/request", { body: { email: user.me.email } });
  assert.equal(requested.status, 200);
  assert.ok(sent && sent.url.includes("api.brevo.com"));
  const code = sent.payload.textContent.match(/\b(\d{6})\b/)[1];

  const wrongCode = code === "000000" ? "000001" : "000000";
  assert.equal((await req("POST", "/api/password-reset/confirm", {
    body: { email: user.me.email, code: wrongCode, password: "nova-senha-123" },
  })).status, 400);

  assert.equal((await req("POST", "/api/password-reset/confirm", {
    body: { email: user.me.email, code, password: "nova-senha-123" },
  })).status, 200);

  assert.equal((await req("POST", "/api/login", {
    body: { email: user.me.email, password: "senha-segura-1" },
  })).status, 401);
  assert.equal((await req("POST", "/api/login", {
    body: { email: user.me.email, password: "nova-senha-123" },
  })).status, 200);
  // Sessões antigas foram revogadas na troca de senha.
  assert.equal((await req("GET", "/api/state", { token: user.token })).status, 401);
});

test("rotas de gestão retornam 404", async (t) => {
  const { req } = await boot(t);
  const user = await register(req);
  for (const path of ["/api/manager", "/api/manager/users", "/api/admin", "/api/admin/x", "/api/gestor", "/api/gestor/painel"]) {
    assert.equal((await req("GET", path, { token: user.token })).status, 404, path);
    assert.equal((await req("POST", path, { token: user.token, body: {} })).status, 404, path);
    assert.equal((await req("GET", path)).status, 404, path);
  }
});

test("CORS: origem negada 403, origem permitida recebe cabeçalho", async (t) => {
  const { req } = await boot(t);
  const denied = await req("GET", "/api/health", { origin: "https://site-malicioso.example" });
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get("access-control-allow-origin"), null);
  const allowed = await req("GET", "/api/health", { origin: "https://domfelipe96.github.io" });
  assert.equal(allowed.status, 200);
  assert.equal(allowed.headers.get("access-control-allow-origin"), "https://domfelipe96.github.io");
  assert.equal(allowed.headers.get("x-content-type-options"), "nosniff");
});

test("segurança: cadastro duplicado genérico, sem enumeração de contas", async (t) => {
  const { req } = await boot(t);
  const created = await register(req, "TorcedorSeguro");
  const sameEmail = await req("POST", "/api/register", {
    body: { nickname: "OutroApelido", email: created.me.email, password: "senha-segura-1" },
  });
  const sameNickname = await req("POST", "/api/register", {
    body: { nickname: "torcedorseguro", email: "outro@exemplo.com", password: "senha-segura-1" },
  });
  for (const res of [sameEmail, sameNickname]) {
    assert.equal(res.status, 409);
    assert.equal(res.json.error, "registration_unavailable");
    assert.doesNotMatch(res.json.message, /já possui cadastro|já está em uso/);
  }
  assert.equal(sameEmail.json.message, sameNickname.json.message);
  // Login: conta inexistente e senha errada, mesma resposta genérica.
  const unknown = await req("POST", "/api/login", {
    body: { email: "ninguem@exemplo.com", password: "senha-segura-1" },
  });
  const wrong = await req("POST", "/api/login", {
    body: { email: created.me.email, password: "senha-errada-1" },
  });
  assert.equal(unknown.status, 401);
  assert.deepEqual(unknown.json, wrong.json);
});

test("segurança: rate limit por e-mail com Retry-After e headers", async (t) => {
  const { req } = await boot(t);
  let last;
  for (let i = 0; i < 21; i += 1) {
    // IPs forjados diferentes no início do XFF não escapam do limite por e-mail.
    last = await req("POST", "/api/login", {
      body: { email: "alvo@exemplo.com", password: "senha-errada-1" },
      headers: { "X-Forwarded-For": `10.0.0.${i}, 203.0.113.7` },
    });
  }
  assert.equal(last.status, 429);
  assert.equal(last.json.error, "rate_limited");
  assert.ok(last.headers.get("retry-after"));
  assert.equal(last.headers.get("x-frame-options"), "DENY");
  assert.match(last.headers.get("content-security-policy"), /default-src 'none'/);
  assert.ok(last.headers.get("permissions-policy"));
  assert.ok(last.headers.get("strict-transport-security"));
});

test("segurança: TOKEN_SECRET usa HMAC e aceita sessão legada na transição", async (t) => {
  const { sha256, hmacSha256 } = require("../src/security");
  const secret = "segredo-de-teste-longo-e-aleatorio";
  const { req, store } = await boot(t, { TOKEN_SECRET: secret });
  const created = await register(req, "ComHmac");
  const sessions = [...store.sessions.values()];
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].tokenHash, hmacSha256(secret, created.token));
  assert.notEqual(sessions[0].tokenHash, sha256(created.token));
  // Sessão antiga (hash legado) continua válida após ligar o segredo.
  const legacyToken = "token-legado-de-teste";
  await store.createSession({
    tokenHash: sha256(legacyToken), accountId: created.me.id,
    createdAt: Date.now(), expiresAt: Date.now() + 60000,
  });
  assert.equal((await req("GET", "/api/state", { token: legacyToken })).status, 200);
  assert.equal((await req("GET", "/api/state", { token: created.token })).status, 200);
});

test("dados fictícios de teste são aceitos sem travar a validação", async (t) => {
  const { req } = await boot(t);
  const res = await req("POST", "/api/register", {
    body: { nickname: "Teste123", email: "teste@teste.com", password: "senha-de-teste" },
  });
  assert.equal(res.status, 201, JSON.stringify(res.json));
  assert.equal(res.json.me.role, "player");
});
