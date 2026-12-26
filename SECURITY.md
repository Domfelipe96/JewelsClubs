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
- Token de sessão aleatório de 32 bytes; no banco fica **só o hash SHA-256**.
  Sessão vale 30 dias (TTL no MongoDB). Logout revoga o token; trocar a
  senha revoga todas as sessões da conta.
- Recuperação de senha: código de 6 dígitos, válido por 30 minutos, máximo
  de 5 tentativas, guardado só como hash, enviado pela Brevo transacional
  com chave exclusiva do projeto. Sem Brevo configurado, a API responde
  `recoveryAvailable: false` e o pedido retorna 503 — nunca finge envio.
  A resposta não revela se o e-mail tem cadastro.

## Superfície HTTP

- CORS restrito a `ALLOWED_ORIGINS` (padrão `https://domfelipe96.github.io`);
  origem fora da lista recebe 403 sem cabeçalho CORS.
- Cabeçalhos de segurança em toda resposta (`nosniff`, `X-Frame-Options:
  DENY`, CSP `default-src 'none'`, `Referrer-Policy: no-referrer`,
  `Cache-Control: no-store`).
- Corpo limitado a 32 KB; JSON inválido retorna 400.
- Rate limit por IP em cadastro, login, recuperação e início/fim de partida.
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
(`/backend`) e GitHub Actions; action de checkout fixada por SHA.

## Relatar problema

Encontrou algo? Avise o dono do projeto (@Domfelipe96) em particular, sem
publicar detalhes exploráveis nem dados de jogadores.
