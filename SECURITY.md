# Segurança — Jewels Clubs

## Princípios

- **Segredos fora do repositório.** Só nomes de variáveis em `.env.example`.
  Valores reais vivem apenas na configuração secreta do servidor (hospedagem
  e MongoDB Atlas próprios do Jewels Clubs, chave Brevo separada do projeto).
  Se um segredo vazar, rotacione imediatamente e invalide o antigo.
- **Sem gestão.** Toda conta é jogadora (`role: "player"`). Não há rota,
  aba ou conceito de administração; `/api/manager*`, `/api/admin*` e
  `/api/gestor*` retornam 404.
- **Banco próprio.** Banco `jewelsclubs` no MongoDB Atlas, sem compartilhar
  dados nem credenciais com outros projetos.

## Autenticação e sessões

- Senhas com **scrypt** (N=16384, r=8, p=1, salt aleatório de 16 bytes),
  verificação em tempo constante. Senha nunca é guardada nem devolvida.
- Token de sessão aleatório de 32 bytes; no banco fica **só o hash**
  (HMAC-SHA-256 com `TOKEN_SECRET` dedicado — nunca derivado da URI do
  banco — quando a variável está configurada no servidor; sem ela, hash
  SHA-256 do token aleatório, e a leitura aceita os dois formatos na
  transição, sem derrubar sessões). Sessão vale 30 dias (TTL no MongoDB).
  Logout revoga o token; trocar a senha revoga todas as sessões da conta.
  O código de recuperação usa o mesmo HMAC quando configurado.
- Recuperação de senha: código de 6 dígitos, válido por 30 minutos, máximo
  de 5 tentativas, guardado só como hash, enviado pela Brevo transacional
  com chave exclusiva do projeto. Sem Brevo configurado, a API responde
  `recoveryAvailable: false` e o pedido retorna 503 — nunca finge envio.
  A resposta não revela se o e-mail tem cadastro. Cadastro com e-mail ou
  apelido já usados responde de forma genérica, sem dizer qual colidiu, e
  o login verifica um hash descartável quando a conta não existe, para o
  tempo de resposta não revelar cadastro (sem enumeração de contas).

## Superfície HTTP

- CORS restrito a `ALLOWED_ORIGINS` (padrão `https://domfelipe96.github.io`);
  origem fora da lista recebe 403 sem cabeçalho CORS.
- Cabeçalhos de segurança em toda resposta da API (`nosniff`,
  `X-Frame-Options: DENY`, CSP `default-src 'none'`,
  `Referrer-Policy: no-referrer`, `Cache-Control: no-store`,
  `Permissions-Policy` restritiva, `Cross-Origin-Resource-Policy` e HSTS).
  O frontend (GitHub Pages) leva CSP restritiva via `<meta>` e
  `referrer: no-referrer`; dados do usuário entram no HTML sempre
  escapados (`esc()`).
- Corpo limitado a 32 KB; JSON inválido retorna 400.
- Rate limit por IP (último endereço do `X-Forwarded-For`, o acrescentado
  pelo proxy) **e por e-mail** em cadastro, login e recuperação, e por IP
  em início/fim de partida; excesso retorna 429 com `Retry-After`.
- Rankings e amigos nunca expõem e-mail de terceiros; amizade é por código
  `JC-XXXXXX` único por conta.

## Integridade do jogo

Partidas nascem no servidor (seed, liga e clubes sorteados lá; desafio do
dia determinístico pela data em America/Sao_Paulo) e o resultado é validado
com tetos por modo/dificuldade, compatibilidade de movimentos, duração
conferida contra o relógio do servidor e estatísticas plausíveis. O finish
é idempotente: repetir não conta duas vezes. Detalhes e tetos em
[docs/regras-do-jogo.md](docs/regras-do-jogo.md). É uma validação antiabuso
básica — o cliente continua sendo a fonte do placar dentro dos tetos.

## Dependências e CI

Única dependência de produção: driver oficial `mongodb`. CI confere
arquivos obrigatórios, varre segredos versionados, valida sintaxe, roda os
testes e `npm audit --audit-level=high`. Dependabot semanal para npm
(`/backend`) e GitHub Actions; action de checkout fixada por SHA. No
GitHub: secret scanning e push protection ativos, Dependabot security
updates ativo e `main` protegida contra force-push e exclusão. Histórico
git varrido em 27/12/2026 sem credencial commitada (só `.env.example`,
sem valores).

## Relatar problema

Encontrou algo? Avise o dono do projeto (@Domfelipe96) em particular, sem
publicar detalhes exploráveis nem dados de jogadores.
