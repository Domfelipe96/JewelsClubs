# Arquitetura e segurança — Jewels Clubs (backend)

## Visão geral

Backend enxuto no mesmo padrão arquitetural dos outros jogos do projeto:
Node.js puro (`node:http`, sem framework), única dependência o driver
oficial `mongodb`, banco próprio (`jewelsclubs`) e e-mail transacional
Brevo com chave separada e exclusiva deste projeto. Sem frontend nem
assets neste repositório.

```
backend/src/
  server.js    entrada de produção: exige MONGODB_URI, sem fallback inseguro
  app.js       rotas, CORS, rate limit, validações, contrato JSON
  store.js     MemoryStore (testes) / MongoStore (produção), mesma interface
  security.js  scrypt, SHA-256/HMAC, tokens aleatórios, comparação segura
  game.js      regras compartilháveis: clubes, ligas, slots, seed, tetos
```

`game.js` não tem dependências nem segredos e pode ser reaproveitado pelo
cliente para montar o tabuleiro a partir da seed — o servidor continua
sendo a autoridade sobre liga, clubes, limites e validade do resultado.

## Dados (MongoDB, banco `jewelsclubs`)

Coleções: `accounts`, `sessions`, `matches`, `passwordResets`.

Índices:

- `accounts`: únicos em `email`, `nicknameLower` e `friendCode`;
  `bestScore` decrescente (ranking geral) e `dailyBest.date` +
  `dailyBest.score` (ranking diário).
- `sessions`: único em `tokenHash`; TTL em `expiresAt` (30 dias).
- `matches`: `accountId` + `finishedAt` (histórico), `accountId` +
  `status`, `dailyDate` + `score`.
- `passwordResets`: `email` + `createdAt`; TTL em `expiresAtDate` (30 min).

Finish de partida usa `findOneAndUpdate` com `status: "active"` — só o
primeiro finish grava; repetições devolvem o gravado (idempotência também
sob concorrência).

## Autenticação

- Senha: scrypt (N=16384, r=8, p=1), salt aleatório, verificação em tempo
  constante. Mínimo 8, máximo 128 caracteres.
- Sessão: token aleatório de 32 bytes entregue uma vez; no banco só o
  hash (HMAC-SHA-256 com `TOKEN_SECRET` dedicado, nunca derivado da URI
  do banco, quando configurado; leitura aceita o hash legado na transição,
  sem derrubar sessões). 30 dias de validade. Logout revoga; troca de
  senha revoga tudo. Cadastro duplicado responde genérico e login sem
  conta verifica hash descartável: sem enumeração de contas.
- Recuperação: código de 6 dígitos via Brevo, 30 minutos, 5 tentativas,
  só o hash guardado. Sem Brevo configurado: `recoveryAvailable: false`
  em `/api/config` e 503 honesto no pedido — o resto do jogo não depende
  do e-mail. A resposta não confirma existência de cadastro.
- Toda conta tem `role: "player"`. Não existe gestão: qualquer
  `/api/manager*`, `/api/admin*` ou `/api/gestor*` retorna 404, com ou sem
  login.

## HTTP

- CORS só para `ALLOWED_ORIGINS` (padrão `https://domfelipe96.github.io`);
  origem fora da lista: 403 sem cabeçalho CORS. Preflight tratado.
- Cabeçalhos de segurança em toda resposta (CSP `default-src 'none'`,
  `nosniff`, frame DENY, no-referrer, no-store, Permissions-Policy, CORP
  e HSTS); corpo até 32 KB; erros em português no formato
  `{ ok: false, error, message }`. Frontend com CSP via `<meta>` e dados
  do usuário escapados (`esc()`) em todo `innerHTML`.
- Rate limit por IP (último do `X-Forwarded-For`) e por e-mail nas rotas
  de conta (janela de 15 min): cadastro 10, login 20, pedido de reset 5,
  confirmação 10, início de partida 60, finish 120; 429 com `Retry-After`.
- Rankings/amigos nunca expõem e-mail de terceiros; amizade mútua por
  código `JC-XXXXXX` único (alfabeto sem caracteres ambíguos).

## Integridade do resultado

Partida nasce no servidor (seed aleatória, ou determinística pela data no
desafio do dia), com liga única e clubes de slots de cor distintos. O
finish valida tetos por modo/dificuldade, movimentos, duração contra o
relógio do servidor, estatísticas plausíveis e coerência de
objetivo/estrelas — tabela completa em `docs/regras-do-jogo.md`.

Limitação assumida: é antiabuso básico. Dentro dos tetos, o placar ainda
vem do cliente; replay completo da partida no servidor fica como evolução
possível, não como promessa atual.

## Configuração

Somente nomes em `.env.example`: `PORT`, `MONGODB_URI`,
`MONGODB_DB=jewelsclubs`, `ALLOWED_ORIGINS`,
`JEWELSCLUBS_BREVO_API_KEY`, `JEWELSCLUBS_BREVO_SENDER_EMAIL`,
`TOKEN_SECRET` (opcional, recomendado; sem ele o hash legado continua).
Valores reais apenas na configuração secreta do servidor. Sem
`MONGODB_URI` o processo encerra com erro.

## Testes e CI

`node:test` com MemoryStore e relógio injetável, sem rede externa (Brevo
mockado): cadastro/login, 401 sem token, start/finish válido e idempotente,
abuso recusado, relógio proporcional, desafio do dia determinístico, ligas
nunca misturadas, amigos mútuos, progresso sanitizado, reset com e sem
Brevo, rotas de gestão 404 e CORS negado. CI: arquivos obrigatórios,
varredura de segredos, `node --check`, `npm ci`, testes e
`npm audit --audit-level=high`; checkout fixado por SHA; Dependabot semanal.
