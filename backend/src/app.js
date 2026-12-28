"use strict";

const http = require("node:http");
const crypto = require("node:crypto");
const { hashPassword, verifyPassword, sha256, hmacSha256, randomToken, safeEqual } = require("./security");
const game = require("./game");

const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const RESET_MS = 30 * 60 * 1000;
const BODY_LIMIT = 32 * 1024;
const MATCH_FINISH_WINDOW_MS = 6 * 60 * 60 * 1000;
const FRIEND_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

const isInt = (v) => Number.isInteger(v);
const clampInt = (v, min, max) => Math.min(max, Math.max(min, v));

function createApp(options = {}) {
  const store = options.store;
  const env = options.env || process.env;
  const now = options.now || (() => Date.now());
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const allowedOrigins = String(env.ALLOWED_ORIGINS || "https://domfelipe96.github.io")
    .split(",").map((item) => item.trim()).filter(Boolean);
  const rateBuckets = new Map();
  const tokenSecret = String(env.TOKEN_SECRET || "").trim();
  const tokenHash = (value) => tokenSecret ? hmacSha256(tokenSecret, value) : sha256(value);
  const tokenHashCandidates = (value) =>
    tokenSecret ? [hmacSha256(tokenSecret, value), sha256(value)] : [sha256(value)];
  let dummyHashPromise = null;
  const dummyPasswordHash = () => {
    if (!dummyHashPromise) dummyHashPromise = hashPassword(randomToken());
    return dummyHashPromise;
  };

  const recoveryConfigured = () =>
    Boolean(env.JEWELSCLUBS_BREVO_API_KEY && env.JEWELSCLUBS_BREVO_SENDER_EMAIL);

  const SECURITY_HEADERS = {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
    "Cross-Origin-Resource-Policy": "cross-origin",
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  };
  function send(res, status, body, origin, extraHeaders) {
    const payload = JSON.stringify(body);
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Length": Buffer.byteLength(payload),
      ...SECURITY_HEADERS,
      ...(origin ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : {}),
      ...(extraHeaders || {}),
    });
    res.end(payload);
  }
  const fail = (res, status, code, message, origin) =>
    send(res, status, { ok: false, error: code, message }, origin,
      status === 429 ? { "Retry-After": "900" } : undefined);

  function clientIp(req) {
    const forwarded = String(req.headers["x-forwarded-for"] || "")
      .split(",").map((item) => item.trim()).filter(Boolean);
    // Atrás do proxy da hospedagem, o último endereço é o acrescentado por
    // ele; os da frente podem ser forjados pelo cliente.
    return forwarded.length ? forwarded[forwarded.length - 1]
      : String(req.socket.remoteAddress || "unknown");
  }
  function rateLimited(req, bucket, limit, windowMs, subject) {
    const current = now();
    if (rateBuckets.size > 10000) {
      for (const [key, entries] of rateBuckets) {
        const fresh = entries.filter((t) => current - t < windowMs);
        if (fresh.length) rateBuckets.set(key, fresh); else rateBuckets.delete(key);
      }
    }
    const keys = [`${bucket}:ip:${clientIp(req)}`];
    if (subject) keys.push(`${bucket}:subject:${sha256(String(subject).toLowerCase())}`);
    let limited = false;
    for (const key of keys) {
      const entries = (rateBuckets.get(key) || []).filter((t) => current - t < windowMs);
      entries.push(current);
      rateBuckets.set(key, entries);
      if (entries.length > limit) limited = true;
    }
    return limited;
  }

  async function readBody(req) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > BODY_LIMIT) {
        const error = new Error("body_too_large");
        error.status = 413;
        throw error;
      }
      chunks.push(chunk);
    }
    if (!chunks.length) return {};
    try {
      const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("bad");
      return parsed;
    } catch {
      const error = new Error("invalid_json");
      error.status = 400;
      throw error;
    }
  }

  function cleanNickname(value) {
    const nickname = String(value || "").trim().replace(/\s+/g, " ");
    return /^[\p{L}\p{N}][\p{L}\p{N} _.-]{2,23}$/u.test(nickname) ? nickname : null;
  }
  // Filtro básico de apelidos ofensivos (o apelido aparece no ranking
  // público). Normaliza acentos, caixa, separadores, camelCase e trocas
  // comuns de letras por números/símbolos (ex.: "p.u.t.4", "F0d4-se").
  // A checagem é por palavra/início/fim, para não barrar apelidos normais
  // de torcedor nem palavras comuns que só contêm o trecho (ex.:
  // "Computador10", "DisputaFC", "FielTorcedor").
  const OFFENSIVE_NICKNAME_STEMS = [
    "puta", "puto", "putaria", "caralho", "porra", "merda", "bosta",
    "foda", "fodase", "fodao", "cuzao", "cuzinho", "arrombado", "babaca",
    "otario", "corno", "chifrudo", "viado", "bicha", "traveco", "macaco",
    "nazi", "hitler", "estupro", "estuprador", "pedofilo", "pedofilia",
    "fuck", "shit", "bitch", "asshole", "dick", "pussy", "cunt",
    "nigger", "nigga", "faggot", "retard", "whore", "slut", "rape",
    "rapist", "pedophile",
  ];
  function normalizeNicknameForFilter(value) {
    return String(value || "")
      .replace(/([a-zà-ÿ])([A-ZÀ-Þ])/g, "$1 $2")
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[@4]/g, "a").replace(/0/g, "o").replace(/[1!|]/g, "i")
      .replace(/3/g, "e").replace(/[5$]/g, "s").replace(/7/g, "t")
      .replace(/[^a-z0-9]+/g, " ").trim();
  }
  const SAFE_NICKNAME_PREFIXES = [
    "computador", "disputa", "reputacao", "deputado", "amputado",
  ];
  function offensiveNickname(value) {
    const spaced = normalizeNicknameForFilter(value);
    if (!spaced) return false;
    const tokens = spaced.split(" ").filter(Boolean);
    const compact = tokens.join("");
    const collapsed = compact.replace(/(.)\1+/g, "$1");
    const candidates = new Set([...tokens, compact, collapsed]);
    for (const token of tokens) candidates.add(token.replace(/(.)\1+/g, "$1"));
    for (const candidate of candidates) {
      const core = candidate.replace(/^[0-9]+|[0-9]+$/g, "");
      if (SAFE_NICKNAME_PREFIXES.some((safe) => core.startsWith(safe))) continue;
      if (core === "cu" || core === "kkk") return true;
      for (const stem of OFFENSIVE_NICKNAME_STEMS) {
        const stemCollapsed = stem.replace(/(.)\1+/g, "$1");
        if (core === stem || core === stemCollapsed ||
            core.startsWith(stem) || core.endsWith(stem) ||
            core.startsWith(stemCollapsed) || core.endsWith(stemCollapsed)) {
          return true;
        }
      }
    }
    return false;
  }
  function cleanEmail(value) {
    const email = String(value || "").trim().toLowerCase();
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 254 ? email : null;
  }
  const validPassword = (v) => typeof v === "string" && v.length >= 8 && v.length <= 128;
  const validClubOrNull = (v) =>
    v === null || v === undefined || v === "" ? null
      : game.CLUB_BY_ID.has(v) ? v : undefined; // undefined = inválido

  function emptyStats() {
    return {
      gamesPlayed: 0, totalScore: 0, bestCombo: 0, dailyPlayed: 0,
      levelsCompleted: 0, records: 0,
      specialsCreated: { line: 0, bomb: 0, diagonal: 0, golden: 0 },
      clearedByClub: {},
    };
  }
  function emptyProfile() {
    return {
      favoriteClub: null, collection: [], achievements: [],
      stats: emptyStats(), levelProgress: { unlocked: 1, stars: {}, best: {} },
    };
  }
  function profileOf(account) {
    const raw = account.profile || {};
    const p = { ...emptyProfile(), ...raw };
    p.favoriteClub = account.favoriteClub ?? p.favoriteClub ?? null;
    p.collection = Array.isArray(raw.collection) ? raw.collection : [];
    p.achievements = Array.isArray(raw.achievements) ? raw.achievements : [];
    const rs = raw.stats || {};
    const sp = rs.specialsCreated || {};
    p.stats = {
      ...emptyStats(), ...rs,
      bestCombo: rs.bestCombo ?? rs.maxCombo ?? 0,
      specialsCreated: {
        line: sp.line ?? rs.specialsLine ?? 0,
        bomb: sp.bomb ?? rs.specialsBomb ?? 0,
        diagonal: sp.diagonal ?? rs.specialsDiagonal ?? 0,
        golden: sp.golden ?? rs.specialsGolden ?? 0,
      },
      clearedByClub: rs.clearedByClub && typeof rs.clearedByClub === "object" ? rs.clearedByClub : {},
    };
    delete p.stats.maxCombo; delete p.stats.clearedTotal;
    delete p.stats.specialsLine; delete p.stats.specialsBomb;
    delete p.stats.specialsDiagonal; delete p.stats.specialsGolden;
    const lp = raw.levelProgress || {};
    if (lp.stars || lp.best || lp.unlocked) {
      p.levelProgress = {
        unlocked: Math.max(1, Math.min(12, lp.unlocked || 1)),
        stars: lp.stars || {}, best: lp.best || {},
      };
    } else {
      const stars = {}; const best = {}; let unlocked = 1;
      for (const [key, entry] of Object.entries(lp)) {
        const level = Number(key);
        if (!Number.isInteger(level) || level < 1 || level > 12 || !entry) continue;
        if (entry.stars) stars[key] = entry.stars;
        if (entry.bestScore) best[key] = entry.bestScore;
        if (entry.completed) unlocked = Math.max(unlocked, Math.min(12, level + 1));
      }
      p.levelProgress = { unlocked, stars, best };
    }
    return p;
  }
  function meOf(account) {
    return {
      id: account.id,
      nickname: account.nickname,
      email: account.email,
      friendCode: account.friendCode,
      favoriteClub: account.favoriteClub ?? null,
      bestScore: account.bestScore || 0,
      gamesPlayed: account.gamesPlayed || 0,
      createdAt: account.createdAt,
      role: "player",
    };
  }
  function rankingItem(account, viewer, dailyDate) {
    return {
      id: account.id,
      nickname: account.nickname,
      favoriteClub: account.favoriteClub ?? null,
      bestScore: account.bestScore || 0,
      dailyScore: account.dailyBest && account.dailyBest.date === dailyDate
        ? account.dailyBest.score || 0 : 0,
      gamesPlayed: account.gamesPlayed || 0,
      isMe: account.id === viewer.id,
      isFriend: (viewer.friends || []).includes(account.id),
    };
  }
  function publicMatch(m) {
    return {
      id: m.id, mode: game.PUBLIC_MODE[m.mode] || m.mode,
      difficulty: game.PUBLIC_DIFFICULTY[m.difficulty] || m.difficulty, level: m.level ?? null,
      league: game.PUBLIC_LEAGUE[m.league] || m.league, clubs: m.clubs, seed: m.seed, dailyDate: m.dailyDate,
      score: m.score ?? null, movesUsed: m.movesUsed ?? null,
      durationMs: m.durationMs ?? null, objectiveMet: m.objectiveMet ?? null,
      stars: m.stars ?? null, stats: m.stats ?? null,
      startedAt: m.startedAt, finishedAt: m.finishedAt ?? null, status: m.status,
    };
  }

  async function stateFor(account) {
    const dailyDate = game.dailyDateFor(now());
    const [accounts, history] = await Promise.all([
      store.listAccounts(), store.listMatches(account.id, 20),
    ]);
    const items = accounts.map((a) => rankingItem(a, account, dailyDate));
    const byBest = [...items].sort((a, b) =>
      b.bestScore - a.bestScore || b.gamesPlayed - a.gamesPlayed || a.nickname.localeCompare(b.nickname));
    const friendIds = new Set([account.id, ...(account.friends || [])]);
    return {
      me: meOf(account),
      profile: profileOf(account),
      rankings: {
        general: byBest.slice(0, 100),
        friends: byBest.filter((i) => friendIds.has(i.id)),
        daily: [...items].filter((i) => i.dailyScore > 0)
          .sort((a, b) => b.dailyScore - a.dailyScore || a.nickname.localeCompare(b.nickname))
          .slice(0, 100),
      },
      history: history.map((m) => ({
        id: m.id, mode: game.PUBLIC_MODE[m.mode] || m.mode,
        difficulty: game.PUBLIC_DIFFICULTY[m.difficulty] || m.difficulty, level: m.level ?? null,
        league: game.PUBLIC_LEAGUE[m.league] || m.league, clubs: m.clubs, score: m.score, movesUsed: m.movesUsed,
        stars: m.stars ?? null, objectiveMet: m.objectiveMet ?? null,
        dailyDate: m.dailyDate, finishedAt: m.finishedAt,
      })),
      recoveryAvailable: recoveryConfigured(),
      dailyDate,
      serverNow: now(),
    };
  }

  async function createSession(accountId) {
    const token = randomToken();
    await store.createSession({
      tokenHash: tokenHash(token), accountId,
      createdAt: now(), expiresAt: now() + SESSION_MS,
    });
    return token;
  }
  async function authenticate(req) {
    const header = String(req.headers.authorization || "");
    if (!header.startsWith("Bearer ")) return null;
    const token = header.slice(7).trim();
    if (!token) return null;
    let session = null;
    for (const hash of tokenHashCandidates(token)) {
      session = await store.getSessionByHash(hash);
      if (session) break;
    }
    if (!session || session.expiresAt <= now()) return null;
    const account = await store.getAccountById(session.accountId);
    return account ? { account, token } : null;
  }

  async function newFriendCode() {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      let suffix = "";
      for (let i = 0; i < 6; i += 1) {
        suffix += FRIEND_CODE_ALPHABET[crypto.randomInt(FRIEND_CODE_ALPHABET.length)];
      }
      const code = `JC-${suffix}`;
      if (!(await store.getAccountByFriendCode(code))) return code;
    }
    throw new Error("friend_code_unavailable");
  }

  // ---- Sanitização/mescla monotônica do progresso vindo do cliente ----
  function sanitizeProgress(current, body) {
    const profile = profileOf({ profile: current, favoriteClub: current.favoriteClub });
    if (Array.isArray(body.collection)) {
      const incoming = body.collection.filter((id) => game.CLUB_BY_ID.has(id));
      profile.collection = [...new Set([...profile.collection, ...incoming])].slice(0, 24);
    }
    if (Array.isArray(body.achievements)) {
      const incoming = body.achievements.filter((id) => game.ACHIEVEMENT_IDS.includes(id));
      profile.achievements = [...new Set([...profile.achievements, ...incoming])];
    }
    if (body.stats && typeof body.stats === "object" && !Array.isArray(body.stats)) {
      const stats = { ...emptyStats(), ...profile.stats };
      for (const [key, cap] of Object.entries(game.STAT_CAPS)) {
        const raw = key === "bestCombo" ? (body.stats.bestCombo ?? body.stats.maxCombo) : body.stats[key];
        if (typeof raw === "number" && Number.isFinite(raw)) {
          stats[key] = Math.max(stats[key] || 0, clampInt(Math.floor(raw), 0, cap));
        }
      }
      const spIn = body.stats.specialsCreated || {};
      stats.specialsCreated = { ...(profile.stats.specialsCreated || {}) };
      for (const key of ["line", "bomb", "diagonal", "golden"]) {
        const raw = spIn[key];
        if (typeof raw === "number" && Number.isFinite(raw)) {
          stats.specialsCreated[key] = Math.max(stats.specialsCreated[key] || 0,
            clampInt(Math.floor(raw), 0, 100000));
        }
      }
      stats.clearedByClub = { ...(profile.stats.clearedByClub || {}) };
      const clearedIn = body.stats.clearedByClub;
      if (clearedIn && typeof clearedIn === "object" && !Array.isArray(clearedIn)) {
        for (const [clubId, raw] of Object.entries(clearedIn)) {
          if (!game.CLUB_BY_ID.has(clubId)) continue;
          if (typeof raw === "number" && Number.isFinite(raw)) {
            stats.clearedByClub[clubId] = Math.max(stats.clearedByClub[clubId] || 0,
              clampInt(Math.floor(raw), 0, 1000000));
          }
        }
      }
      profile.stats = stats;
    }
    if (body.levelProgress && typeof body.levelProgress === "object"
        && !Array.isArray(body.levelProgress)) {
      const current = profile.levelProgress;
      const stars = { ...current.stars }; const best = { ...current.best };
      let unlocked = current.unlocked || 1;
      const incomingStars = body.levelProgress.stars || {};
      const incomingBest = body.levelProgress.best || {};
      for (let level = 1; level <= 12; level += 1) {
        const key = String(level);
        const rawStars = incomingStars[key];
        if (isInt(rawStars)) stars[key] = Math.max(stars[key] || 0, clampInt(rawStars, 0, 3));
        const rawBest = incomingBest[key];
        if (isInt(rawBest)) best[key] = Math.max(best[key] || 0, clampInt(rawBest, 0, 100000));
        if ((stars[key] || 0) > 0) unlocked = Math.max(unlocked, Math.min(12, level + 1));
      }
      if (isInt(body.levelProgress.unlocked)) {
        unlocked = Math.max(unlocked, clampInt(body.levelProgress.unlocked, 1, 12));
      }
      profile.levelProgress = { unlocked, stars, best };
      profile.stats.levelsCompleted = Math.max(profile.stats.levelsCompleted || 0,
        Object.values(stars).filter((v) => v > 0).length);
    }
    return profile;
  }

  function deriveAchievements(account, profile) {
    const earned = new Set(profile.achievements.filter((id) => game.ACHIEVEMENT_IDS.includes(id)));
    const stats = profile.stats || emptyStats();
    const sp = stats.specialsCreated || {};
    const add = (cond, id) => { if (cond) earned.add(id); };
    add((account.gamesPlayed || stats.gamesPlayed || 0) >= 1, "first-match");
    add((account.gamesPlayed || stats.gamesPlayed || 0) >= 25, "games-25");
    add((account.bestScore || 0) >= 1000, "score-1000");
    add((account.bestScore || 0) >= 3000, "score-3000");
    add((account.bestScore || 0) >= 5000, "score-5000");
    add((stats.bestCombo || 0) >= 3, "combo-3");
    add((stats.bestCombo || 0) >= 5, "combo-5");
    add((sp.line || 0) >= 1, "special-line");
    add((sp.bomb || 0) >= 1, "special-bomb");
    add((sp.diagonal || 0) >= 1, "special-diagonal");
    add((sp.golden || 0) >= 1, "special-golden");
    add(((sp.line || 0) + (sp.bomb || 0) + (sp.diagonal || 0) + (sp.golden || 0)) >= 25, "specials-25");
    add((stats.dailyPlayed || 0) >= 1, "daily-1");
    add((stats.dailyPlayed || 0) >= 7, "daily-7");
    const completed = Object.values(profile.levelProgress.stars || {}).filter((v) => v > 0).length;
    add(completed >= 6, "levels-6");
    add(completed >= 12, "levels-12");
    add(profile.collection.length >= 12, "collection-12");
    add(profile.collection.length >= 24, "collection-24");
    add((stats.records || 0) >= 1, "record");
    profile.achievements = [...earned];
    return profile;
  }

  async function sendResetEmail(email, code) {
    const response = await fetchImpl("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "api-key": env.JEWELSCLUBS_BREVO_API_KEY,
      },
      body: JSON.stringify({
        sender: { name: "Jewels Clubs", email: env.JEWELSCLUBS_BREVO_SENDER_EMAIL },
        to: [{ email }],
        subject: "Jewels Clubs: código para redefinir sua senha",
        textContent: `Seu código de recuperação do Jewels Clubs é ${code}. Ele vale por 30 minutos e só pode ser usado uma vez. Se não foi você que pediu, ignore este e-mail.`,
      }),
    });
    if (!response.ok) throw new Error("brevo_failed");
  }

  // ---- Validação antiabuso do finish. Retorna {error} ou dados limpos. ----
  function validateFinish(match, body) {
    const bad = (message) => ({ error: message });
    const { score, movesUsed, durationMs } = body;
    if (!isInt(score) || score < 0) return bad("Pontuação inválida.");
    if (!isInt(movesUsed) || movesUsed < 0) return bad("Movimentos inválidos.");
    if (!isInt(durationMs) || durationMs < 0) return bad("Duração inválida.");
    const serverElapsed = now() - match.startedAt;
    if (serverElapsed > MATCH_FINISH_WINDOW_MS) return bad("Partida expirada. Comece uma nova.");
    if (durationMs > serverElapsed + 5000) return bad("Duração incompatível com o servidor.");

    const moveCap = match.mode === "relogio" ? game.RELOGIO_MOVE_CAP : match.moveLimit;
    if (movesUsed > moveCap) return bad("Movimentos acima do limite da partida.");
    if (score > game.scoreCapFor(match)) return bad("Pontuação acima do teto da partida.");
    if (movesUsed === 0 && score > 0) return bad("Pontuação sem movimentos.");
    if (movesUsed > 0 && score > movesUsed * game.SCORE_PER_MOVE_CAP[match.difficulty]
        && match.mode !== "relogio") {
      return bad("Pontuação incompatível com os movimentos usados.");
    }
    // Não terminar instantaneamente com placar: no mínimo ~300ms de servidor
    // por movimento usado (bem abaixo do ritmo humano normal).
    if (score > 0 && serverElapsed < movesUsed * 300) {
      return bad("Partida encerrada rápido demais para essa pontuação.");
    }
    if (match.mode === "relogio") {
      if (durationMs > (game.RELOGIO_TIME_LIMIT_SEC + 15) * 1000) {
        return bad("Duração acima do tempo do modo relógio.");
      }
      // Pontuação proporcional ao tempo real decorrido no servidor
      // (tolerância de rede de 2s): sair aos 10s não rende placar de 60s.
      const fraction = Math.min(1, (serverElapsed + 2000) / (game.RELOGIO_TIME_LIMIT_SEC * 1000));
      if (score > Math.floor(game.scoreCapFor(match) * fraction)) {
        return bad("Pontuação incompatível com o tempo decorrido.");
      }
    }

    const statsIn = body.stats && typeof body.stats === "object" ? body.stats : {};
    const maxCombo = statsIn.maxCombo ?? 0;
    if (!isInt(maxCombo) || maxCombo < 0 || maxCombo > 20) return bad("Combo inválido.");
    const specialsIn = statsIn.specialsCreated && typeof statsIn.specialsCreated === "object"
      ? statsIn.specialsCreated : {};
    const specialsCreated = {};
    for (const key of ["line", "bomb", "diagonal", "golden"]) {
      const value = specialsIn[key] ?? 0;
      if (!isInt(value) || value < 0 || value > Math.max(movesUsed, 0)) {
        return bad("Peças especiais inválidas.");
      }
      specialsCreated[key] = value;
    }
    const clearedIn = statsIn.clearedByClub && typeof statsIn.clearedByClub === "object"
      && !Array.isArray(statsIn.clearedByClub) ? statsIn.clearedByClub : {};
    const clearedByClub = {};
    let clearedTotal = 0;
    for (const [clubId, value] of Object.entries(clearedIn)) {
      if (!match.clubs.includes(clubId)) return bad("Clube fora da partida nas estatísticas.");
      if (!isInt(value) || value < 0 || value > movesUsed * 50) {
        return bad("Peças coletadas inválidas.");
      }
      clearedByClub[clubId] = value;
      clearedTotal += value;
    }
    if (score > 0 && clearedTotal === 0) return bad("Pontuação sem peças coletadas.");
    if (clearedTotal > movesUsed * 50) return bad("Peças coletadas acima do plausível.");
    if (movesUsed > 0 && clearedTotal > 0 && clearedTotal < movesUsed) {
      return bad("Peças coletadas incompatíveis com os movimentos.");
    }
    if (clearedTotal > 0 && score > clearedTotal * 500) {
      return bad("Pontuação incompatível com as peças coletadas.");
    }

    let objectiveMet = null;
    let stars = null;
    if (match.mode === "fases") {
      if (typeof body.objectiveMet !== "boolean") return bad("Informe se o objetivo foi cumprido.");
      if (!isInt(body.stars) || body.stars < 0 || body.stars > 3) return bad("Estrelas inválidas.");
      objectiveMet = body.objectiveMet;
      stars = body.stars;
      if (objectiveMet && stars < 1) return bad("Objetivo cumprido exige ao menos 1 estrela.");
      if (!objectiveMet && stars > 0) return bad("Estrelas exigem objetivo cumprido.");
      const obj = match.objective;
      if (obj && obj.type === "score") {
        if (objectiveMet && score < obj.target) return bad("Objetivo de pontuação não alcançado.");
        if (!objectiveMet && score >= obj.target) return bad("Resultado incoerente com o objetivo.");
      }
      if (obj && obj.type === "collect" && objectiveMet
          && (clearedByClub[obj.clubId] || 0) < obj.target) {
        return bad("Objetivo de coleta não alcançado.");
      }
      if (obj && obj.type === "marked") {
        const markedCleared = body.stats && body.stats.markedCleared;
        if (!isInt(markedCleared) || markedCleared < 0 || markedCleared > 64) {
          return bad("Casas marcadas inválidas.");
        }
        if (objectiveMet && markedCleared < obj.target) {
          return bad("Objetivo de casas marcadas não alcançado.");
        }
      }
    } else {
      // Fora das fases, estrelas são só exibição do resultado (0..3).
      if (body.objectiveMet !== undefined && typeof body.objectiveMet !== "boolean"
          && body.objectiveMet !== null) return bad("Objetivo inválido.");
      if (body.stars !== undefined && body.stars !== null
          && (!isInt(body.stars) || body.stars < 0 || body.stars > 3)) {
        return bad("Estrelas inválidas.");
      }
      objectiveMet = typeof body.objectiveMet === "boolean" ? body.objectiveMet : null;
      stars = isInt(body.stars) ? body.stars : null;
    }

    return {
      data: {
        score, movesUsed, durationMs, objectiveMet, stars,
        stats: { maxCombo, specialsCreated, clearedByClub },
        clearedTotal,
      },
    };
  }

  const server = http.createServer(async (req, res) => {
    const origin = allowedOrigins.includes(req.headers.origin) ? req.headers.origin : null;
    try {
      if (req.method === "OPTIONS") {
        if (!origin) return fail(res, 403, "origin_not_allowed", "Origem não permitida.");
        res.writeHead(204, {
          ...SECURITY_HEADERS,
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization",
          "Access-Control-Max-Age": "600",
          Vary: "Origin",
        });
        return res.end();
      }
      if (req.headers.origin && !origin) {
        return fail(res, 403, "origin_not_allowed", "Origem não permitida.");
      }

      const url = new URL(req.url, "http://localhost");
      const path = url.pathname.replace(/\/+$/, "") || "/";
      const method = req.method;

      // Não existe gestão neste produto: toda conta é jogadora.
      if (/^\/api\/(manager|admin|gestor)(\/|$)/.test(path)) {
        return fail(res, 404, "not_found", "Rota não encontrada.", origin);
      }
      if (method === "GET" && path === "/api/health") {
        return send(res, 200, { ok: true, service: "jewelsclubs-api" }, origin);
      }
      if (method === "GET" && path === "/api/config") {
        return send(res, 200, {
          ok: true,
          recoveryAvailable: recoveryConfigured(),
          nicknameFilter: true,
          dailyDate: game.dailyDateFor(now()),
          serverNow: now(),
        }, origin);
      }

      const body = method === "POST" ? await readBody(req) : {};

      if (method === "POST" && path === "/api/register") {
        if (rateLimited(req, "register", 10, 15 * 60 * 1000, cleanEmail(body.email))) {
          return fail(res, 429, "rate_limited", "Muitas tentativas. Aguarde alguns minutos.", origin);
        }
        const nickname = cleanNickname(body.nickname);
        const email = cleanEmail(body.email);
        const favoriteClub = validClubOrNull(body.favoriteClub);
        if (!nickname || !email || !validPassword(body.password) || favoriteClub === undefined) {
          return fail(res, 400, "invalid_input",
            "Confira apelido, e-mail e senha (mínimo de 8 caracteres).", origin);
        }
        if (offensiveNickname(nickname)) {
          return fail(res, 400, "nickname_not_allowed",
            "Esse apelido não pode aparecer no ranking. Escolha outro apelido, por favor. 🙂", origin);
        }
        // Resposta genérica: não revela se o e-mail já tem cadastro nem
        // qual dos dois dados colidiu (sem enumeração de contas).
        if ((await store.getAccountByEmail(email))
            || (await store.getAccountByNicknameLower(nickname.toLowerCase()))) {
          return fail(res, 409, "registration_unavailable",
            "Não foi possível concluir o cadastro com esses dados. Se você já tem conta, entre ou recupere a senha; ou escolha outro apelido.", origin);
        }
        const account = await store.createAccount({
          nickname, nicknameLower: nickname.toLowerCase(), email,
          passwordHash: await hashPassword(body.password),
          role: "player", favoriteClub,
          friendCode: await newFriendCode(), friends: [],
          bestScore: 0, gamesPlayed: 0, dailyBest: null,
          profile: { ...emptyProfile(), favoriteClub },
          createdAt: now(),
        });
        const token = await createSession(account.id);
        return send(res, 201, { ok: true, token, ...(await stateFor(account)) }, origin);
      }

      if (method === "POST" && path === "/api/login") {
        if (rateLimited(req, "login", 20, 15 * 60 * 1000, cleanEmail(body.email))) {
          return fail(res, 429, "rate_limited", "Muitas tentativas. Aguarde alguns minutos.", origin);
        }
        const email = cleanEmail(body.email);
        const account = email ? await store.getAccountByEmail(email) : null;
        // Sem conta, verifica contra um hash descartável para o tempo de
        // resposta não revelar se o e-mail existe.
        const storedHash = account ? account.passwordHash : await dummyPasswordHash();
        const passwordOk = validPassword(body.password)
          ? await verifyPassword(body.password, storedHash) : false;
        if (!account || !passwordOk) {
          return fail(res, 401, "invalid_credentials", "E-mail ou senha incorretos.", origin);
        }
        const token = await createSession(account.id);
        return send(res, 200, { ok: true, token, ...(await stateFor(account)) }, origin);
      }

      if (method === "POST" && path === "/api/password-reset/request") {
        if (rateLimited(req, "reset-request", 5, 15 * 60 * 1000, cleanEmail(body.email))) {
          return fail(res, 429, "rate_limited", "Muitas tentativas. Aguarde alguns minutos.", origin);
        }
        if (!recoveryConfigured()) {
          return fail(res, 503, "recovery_unavailable",
            "Recuperação de senha temporariamente indisponível.", origin);
        }
        const email = cleanEmail(body.email);
        const account = email ? await store.getAccountByEmail(email) : null;
        if (account) {
          const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
          await store.deleteResets(email);
          await store.createReset({
            email, codeHash: tokenHash(`${email}:${code}`), attempts: 0,
            createdAt: now(), expiresAt: now() + RESET_MS,
          });
          try {
            await sendResetEmail(email, code);
          } catch {
            await store.deleteResets(email);
            return fail(res, 503, "recovery_unavailable",
              "Não foi possível enviar o código agora. Tente novamente.", origin);
          }
        }
        return send(res, 200, {
          ok: true, message: "Se houver cadastro com esse e-mail, o código foi enviado.",
        }, origin);
      }

      if (method === "POST" && path === "/api/password-reset/confirm") {
        if (rateLimited(req, "reset-confirm", 10, 15 * 60 * 1000, cleanEmail(body.email))) {
          return fail(res, 429, "rate_limited", "Muitas tentativas. Aguarde alguns minutos.", origin);
        }
        const email = cleanEmail(body.email);
        const code = String(body.code || "").trim();
        if (!email || !/^\d{6}$/.test(code) || !validPassword(body.password)) {
          return fail(res, 400, "invalid_input",
            "Confira e-mail, código e nova senha (mínimo de 8 caracteres).", origin);
        }
        const reset = await store.getLatestReset(email);
        const codeMatches = reset && tokenHashCandidates(`${email}:${code}`)
          .some((hash) => safeEqual(reset.codeHash, hash));
        const invalid = !reset || reset.expiresAt <= now() || reset.attempts >= 5
          || !codeMatches;
        if (invalid) {
          if (reset && reset.expiresAt > now() && reset.attempts < 5) {
            await store.updateReset(reset.id, { attempts: (reset.attempts || 0) + 1 });
          }
          return fail(res, 400, "invalid_code", "Código inválido ou expirado.", origin);
        }
        const account = await store.getAccountByEmail(email);
        if (!account) return fail(res, 400, "invalid_code", "Código inválido ou expirado.", origin);
        await store.updateAccount(account.id, { passwordHash: await hashPassword(body.password) });
        await store.deleteResets(email);
        await store.deleteSessionsForAccount(account.id);
        return send(res, 200, { ok: true, message: "Senha redefinida. Entre com a nova senha." }, origin);
      }

      const auth = await authenticate(req);
      if (!auth) return fail(res, 401, "unauthorized", "Entre na sua conta para continuar.", origin);
      const { account } = auth;

      if (method === "POST" && path === "/api/logout") {
        for (const hash of tokenHashCandidates(auth.token)) {
          await store.deleteSession(hash);
        }
        return send(res, 200, { ok: true }, origin);
      }
      if (method === "GET" && path === "/api/state") {
        return send(res, 200, { ok: true, ...(await stateFor(account)) }, origin);
      }

      if (method === "POST" && path === "/api/profile") {
        const favoriteClub = validClubOrNull(body.favoriteClub);
        if (favoriteClub === undefined) {
          return fail(res, 400, "invalid_club", "Clube favorito inválido.", origin);
        }
        const profile = { ...profileOf(account), favoriteClub };
        const updated = await store.updateAccount(account.id, { favoriteClub, profile });
        return send(res, 200, { ok: true, ...(await stateFor(updated)) }, origin);
      }

      if (method === "POST" && path === "/api/progress") {
        const profile = deriveAchievements(account, sanitizeProgress(profileOf(account), body));
        const updated = await store.updateAccount(account.id, { profile });
        return send(res, 200, { ok: true, ...(await stateFor(updated)) }, origin);
      }

      if (method === "POST" && path === "/api/friends/add") {
        const code = String(body.code || "").trim().toUpperCase();
        if (!/^JC-[A-Z0-9]{6}$/.test(code)) {
          return fail(res, 400, "invalid_code", "Código de amigo inválido.", origin);
        }
        const target = await store.getAccountByFriendCode(code);
        if (!target || target.id === account.id) {
          return fail(res, 404, "friend_not_found", "Jogador não encontrado.", origin);
        }
        const mine = new Set(account.friends || []);
        mine.add(target.id);
        const theirs = new Set(target.friends || []);
        theirs.add(account.id);
        await store.updateAccount(target.id, { friends: [...theirs] });
        const updated = await store.updateAccount(account.id, { friends: [...mine] });
        const profile = deriveAchievements(updated, profileOf(updated));
        const finalAccount = await store.updateAccount(account.id, { profile });
        return send(res, 200, { ok: true, ...(await stateFor(finalAccount)) }, origin);
      }

      if (method === "POST" && path === "/api/friends/remove") {
        const targetId = String(body.accountId || "");
        const target = targetId ? await store.getAccountById(targetId) : null;
        if (!target || target.id === account.id) {
          return fail(res, 404, "friend_not_found", "Jogador não encontrado.", origin);
        }
        await store.updateAccount(target.id, {
          friends: (target.friends || []).filter((id) => id !== account.id),
        });
        const updated = await store.updateAccount(account.id, {
          friends: (account.friends || []).filter((id) => id !== target.id),
        });
        return send(res, 200, { ok: true, ...(await stateFor(updated)) }, origin);
      }

      if (method === "POST" && path === "/api/matches/start") {
        if (rateLimited(req, "match-start", 60, 15 * 60 * 1000)) {
          return fail(res, 429, "rate_limited", "Muitas partidas seguidas. Aguarde um pouco.", origin);
        }
        const mode = game.MODE_ALIASES[game.normalizeKey(body.mode || "classico")];
        const difficulty = game.DIFFICULTY_ALIASES[game.normalizeKey(body.difficulty || "normal")];
        if (!mode || !game.MODES.includes(mode)) {
          return fail(res, 400, "invalid_mode", "Modo de jogo inválido.", origin);
        }
        if (!difficulty || !game.DIFFICULTY_CLUBS[difficulty]) {
          return fail(res, 400, "invalid_difficulty", "Dificuldade inválida.", origin);
        }
        let level = null;
        if (mode === "fases") {
          level = body.level ?? 1;
          if (!isInt(level) || level < 1 || level > 12) {
            return fail(res, 400, "invalid_level", "Nível inválido.", origin);
          }
        }
        const dailyDate = game.dailyDateFor(now());
        const seed = mode === "desafio-dia"
          ? game.dailySeed(dailyDate)
          : crypto.randomBytes(16).toString("hex");
        const config = game.matchConfig({ mode, difficulty, level, seed });
        const match = await store.createMatch({
          accountId: account.id, status: "active",
          mode, difficulty: config.difficulty, level,
          league: config.league, clubs: config.clubs, seed, dailyDate,
          moveLimit: config.moveLimit, timeLimitSec: config.timeLimitSec,
          objective: config.objective, startedAt: now(),
        });
        return send(res, 201, {
          ok: true, matchId: match.id, seed, league: game.PUBLIC_LEAGUE[config.league],
          clubs: config.clubs, dailyDate, startedAt: match.startedAt,
          serverNow: now(), moveLimit: config.moveLimit,
          timeLimitSec: config.timeLimitSec, objective: config.objective,
          mode: game.PUBLIC_MODE[mode], difficulty: game.PUBLIC_DIFFICULTY[config.difficulty], level,
        }, origin);
      }

      if (method === "POST" && path === "/api/matches/finish") {
        if (rateLimited(req, "match-finish", 120, 15 * 60 * 1000)) {
          return fail(res, 429, "rate_limited", "Muitas tentativas. Aguarde um pouco.", origin);
        }
        const match = await store.getMatch(String(body.matchId || ""));
        if (!match || match.accountId !== account.id) {
          return fail(res, 404, "match_not_found", "Partida não encontrada.", origin);
        }
        if (match.status === "finished") {
          // Idempotente: devolve o gravado, sem contar de novo.
          const state = await stateFor(account);
          return send(res, 200, {
            ok: true, match: publicMatch(match), me: state.me,
            profile: state.profile, rankings: state.rankings,
            history: state.history, isRecord: Boolean(match.isRecord),
          }, origin);
        }
        const { error, data } = validateFinish(match, body);
        if (error) return fail(res, 400, "invalid_result", error, origin);

        const isRecord = data.score > (account.bestScore || 0);
        const finished = await store.finishMatchIfActive(match.id, {
          status: "finished", score: data.score, movesUsed: data.movesUsed,
          durationMs: data.durationMs, objectiveMet: data.objectiveMet,
          stars: data.stars, stats: data.stats, isRecord, finishedAt: now(),
        });
        if (!finished) {
          const recorded = await store.getMatch(match.id);
          const state = await stateFor(account);
          return send(res, 200, {
            ok: true, match: publicMatch(recorded), me: state.me,
            profile: state.profile, rankings: state.rankings,
            history: state.history, isRecord: Boolean(recorded.isRecord),
          }, origin);
        }

        const profile = profileOf(account);
        profile.collection = [...new Set([
          ...profile.collection,
          ...Object.entries(data.stats.clearedByClub)
            .filter(([, v]) => v > 0).map(([clubId]) => clubId),
        ])].slice(0, 24);
        const stats = { ...emptyStats(), ...profile.stats };
        stats.gamesPlayed = (account.gamesPlayed || 0) + 1;
        stats.totalScore = Math.min(game.STAT_CAPS.totalScore, (stats.totalScore || 0) + data.score);
        stats.bestCombo = Math.max(stats.bestCombo || 0, data.stats.maxCombo);
        stats.specialsCreated = { ...emptyStats().specialsCreated, ...(stats.specialsCreated || {}) };
        for (const key of ["line", "bomb", "diagonal", "golden"]) {
          stats.specialsCreated[key] = (stats.specialsCreated[key] || 0) + data.stats.specialsCreated[key];
        }
        stats.clearedByClub = { ...(stats.clearedByClub || {}) };
        for (const [clubId, value] of Object.entries(data.stats.clearedByClub)) {
          stats.clearedByClub[clubId] = (stats.clearedByClub[clubId] || 0) + value;
        }
        if (isRecord && (account.bestScore || 0) > 0) stats.records = (stats.records || 0) + 1;
        if (match.mode === "desafio-dia") stats.dailyPlayed = (stats.dailyPlayed || 0) + 1;
        if (match.mode === "fases" && data.objectiveMet) {
          const key = String(match.level);
          const lp = profile.levelProgress;
          lp.stars = { ...lp.stars, [key]: Math.max(lp.stars[key] || 0, data.stars) };
          lp.best = { ...lp.best, [key]: Math.max(lp.best[key] || 0, data.score) };
          lp.unlocked = Math.max(lp.unlocked || 1, Math.min(12, match.level + 1));
          profile.levelProgress = lp;
          stats.levelsCompleted = Object.values(lp.stars).filter((v) => v > 0).length;
        }
        profile.stats = stats;

        const patch = {
          gamesPlayed: (account.gamesPlayed || 0) + 1,
          bestScore: Math.max(account.bestScore || 0, data.score),
          profile,
        };
        if (match.mode === "desafio-dia") {
          const prevDaily = account.dailyBest && account.dailyBest.date === match.dailyDate
            ? account.dailyBest.score || 0 : 0;
          patch.dailyBest = { date: match.dailyDate, score: Math.max(prevDaily, data.score) };
        }
        // Conquistas deriváveis usam os valores já atualizados.
        deriveAchievements({ ...account, ...patch }, profile);
        const updated = await store.updateAccount(account.id, patch);
        const state = await stateFor(updated);
        return send(res, 200, {
          ok: true, match: publicMatch(finished), me: state.me,
          profile: state.profile, rankings: state.rankings,
          history: state.history, isRecord,
        }, origin);
      }

      return fail(res, 404, "not_found", "Rota não encontrada.", origin);
    } catch (error) {
      const status = error.status || 500;
      if (status >= 500) console.error("jewelsclubs-api error:", error.message);
      return fail(res, status,
        status === 413 ? "body_too_large" : status === 400 ? "invalid_json" : "server_error",
        status === 413 ? "Pedido muito grande."
          : status === 400 ? "Pedido inválido." : "Algo deu errado. Tente novamente.",
        origin);
    }
  });

  return server;
}

module.exports = { createApp };
