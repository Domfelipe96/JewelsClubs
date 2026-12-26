# Contribuindo — Jewels Clubs (backend)

## Antes de começar

- Node.js >= 20. Sem framework: `node:http` puro + driver `mongodb` é a
  única dependência permitida sem discussão prévia.
- Nunca versione segredo, `.env` real ou dado de outro projeto. Use
  `.env.example` (só nomes) como referência.
- Toda conta é jogadora: não adicione rota, aba ou conceito de gestão.

## Fluxo

1. Crie uma branch a partir da `main` atualizada.
2. Implemente com testes (`backend/test/app.test.js`, `node:test`,
   MemoryStore, sem rede externa; Brevo sempre mockado).
3. Rode localmente:
   ```bash
   cd backend
   npm ci
   npm test
   npm audit --audit-level=high
   ```
4. Se o contrato da API ou as regras mudarem, atualize README e `docs/`
   no mesmo PR.
5. Abra o PR preenchendo o template e aguarde o CI verde e a revisão do
   dono (@Domfelipe96, CODEOWNERS).

## Convenções

- Erros da API em português, formato `{ ok: false, error, message }`.
- Regras compartilháveis (clubes, ligas, seed, tetos) vivem em
  `backend/src/game.js`, sem dependências e sem segredos.
- Ligas brasileira e europeia nunca se misturam numa partida; a whitelist
  de 24 clubes e os slots de cor são contrato do jogo.
- Validação nova de resultado precisa de teste de abuso recusado e de
  partida legítima aceita.
