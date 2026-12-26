# Jewels Clubs

Jogo match-3 gratuito com escudos de clubes de futebol. Frontend estático
publicado no GitHub Pages e backend Node.js puro (`node:http`, sem
framework) no Render, com MongoDB Atlas próprio e recuperação de senha por
e-mail via Brevo. Contas, partidas validadas no servidor, rankings (geral,
amigos e desafio do dia), coleção, conquistas e fases.

Toda conta é jogadora (`role: "player"`). Não existe rota, aba ou conceito
de gestão neste produto: `/api/manager*`, `/api/admin*` e `/api/gestor*`
retornam 404.

> Site oficial: https://domfelipe96.github.io/JewelsClubs/
> API: https://jewelsclubs-api.onrender.com
>
> Cadastro liberado: a API oficial está no ar e o frontend aponta para ela
> (`API_CONFIGURED: true` em `config.js`).

## Estrutura

```
index.html, styles.css, app.js, config.js   frontend (GitHub Pages)
assets/                                      24 escudos + créditos
render.yaml                                  serviço jewelsclubs-api
backend/
  package.json          privado, Node >= 20, única dependência: mongodb
  src/server.js         entrada de produção (exige MONGODB_URI)
  src/app.js            API HTTP JSON, CORS, rate limit, validações
  src/store.js          MemoryStore (testes) e MongoStore (produção)
  src/security.js       scrypt, tokens, hashes
  src/game.js           clubes, ligas, slots de cor, seed, modos, tetos
  test/app.test.js      testes com node:test e MemoryStore (sem rede externa)
docs/
  regras-do-jogo.md
  arquitetura-e-seguranca.md
```

## Rodando localmente

```bash
cd backend
npm ci
npm test
npm audit --audit-level=high
```

Para subir o servidor é preciso um MongoDB próprio do projeto e as
variáveis de `.env.example` (somente nomes; valores reais nunca vão para o
repositório):

```bash
MONGODB_URI=... MONGODB_DB=jewelsclubs npm start
```

Sem `MONGODB_URI` o servidor encerra com erro — não há fallback inseguro
em produção. Sem as variáveis da Brevo, o jogo funciona normalmente e só a
recuperação de senha fica indisponível (`recoveryAvailable: false`).

## API (JSON)

CORS apenas para `ALLOWED_ORIGINS` (padrão `https://domfelipe96.github.io`).
Erros em português: `{ ok: false, error, message }`. Rotas autenticadas
exigem `Authorization: Bearer <token>` (sessão de 30 dias).

| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/health` | `{ ok, service: "jewelsclubs-api" }` |
| GET | `/api/config` | `{ ok, recoveryAvailable, dailyDate, serverNow }` |
| POST | `/api/register` | `{ nickname, email, password }` → `{ ok, token, ...state }` |
| POST | `/api/login` | `{ email, password }` → `{ ok, token, ...state }` |
| POST | `/api/password-reset/request` | `{ email }` — código de 6 dígitos por e-mail |
| POST | `/api/password-reset/confirm` | `{ email, code, password }` |
| GET | `/api/state` | `{ ok, me, profile, rankings, history, recoveryAvailable, dailyDate, serverNow }` |
| POST | `/api/profile` | `{ favoriteClub }` → state |
| POST | `/api/progress` | `{ collection, achievements, stats, levelProgress }` → state (sanitizado, mescla monotônica) |
| POST | `/api/friends/add` | `{ code }` (`JC-XXXXXX`) → state, amizade mútua |
| POST | `/api/friends/remove` | `{ accountId }` → state, remoção mútua |
| POST | `/api/matches/start` | `{ mode, difficulty, level }` → partida com seed/liga/clubes |
| POST | `/api/matches/finish` | resultado validado e idempotente |
| POST | `/api/logout` | `{ ok }` |

`state` = `me { id, nickname, email, friendCode, favoriteClub, bestScore,
gamesPlayed, createdAt, role }`, `profile { favoriteClub, collection,
achievements, stats, levelProgress }`, `rankings { general, friends, daily }`
(itens `{ id, nickname, favoriteClub, bestScore, dailyScore, gamesPlayed,
isMe, isFriend }` — nunca e-mail de terceiros) e `history` (últimas 20
partidas com modo, dificuldade, liga, placar, `dailyDate` e `finishedAt`).

Regras completas, modos, slots de cor e tetos antiabuso em
[docs/regras-do-jogo.md](docs/regras-do-jogo.md). Decisões de segurança em
[docs/arquitetura-e-seguranca.md](docs/arquitetura-e-seguranca.md) e
[SECURITY.md](SECURITY.md).
