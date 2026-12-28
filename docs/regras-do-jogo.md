# Regras do jogo — Jewels Clubs

Match-3 com escudos de clubes: tabuleiro 8x8, escudo dentro de peça
colorida pela cor predominante, peças especiais com borda dourada
(combinar 4 limpa uma linha; combinar 5 limpa todos daquele clube).
As regras abaixo são as que o servidor impõe; a fonte única é
`backend/src/game.js`.

## Clubes e ligas

Whitelist fechada de 24 clubes (ids slug). Ligas **nunca misturadas**
numa partida: a liga é sorteada no servidor e todos os clubes vêm dela.

- **Brasileira (10):** flamengo, corinthians, sao-paulo, santos, gremio,
  cruzeiro, atletico-mg, criciuma, botafogo, vasco.
- **Europeia (14):** bayern-de-munique, liverpool, arsenal, chelsea, psg,
  inter-de-milao, manchester-city, barcelona, real-madrid, tottenham,
  juventus, milan, borussia-dortmund, roma.

## Slots de cor

Cada clube tem um **slot** = cor predominante da peça (inspirada no
escudo/uniforme, ajustada para contraste no tabuleiro). Numa partida entra
**no máximo um clube por slot**, então as peças sempre têm cores distintas,
mesmo com 7 clubes. Cada liga tem 8 slots disponíveis.

| Slot | Brasileira | Europeia |
|---|---|---|
| vermelho | flamengo | bayern-de-munique, liverpool, arsenal, milan |
| preto | corinthians, botafogo | inter-de-milao, juventus |
| branco | sao-paulo, vasco | real-madrid, tottenham |
| cinza | santos | — |
| azul-claro | gremio | manchester-city |
| azul | cruzeiro | chelsea, psg |
| dourado | atletico-mg | — |
| vinho | — | barcelona |
| amarelo | criciuma | borussia-dortmund |
| laranja | — | roma |

## Dificuldade

| Dificuldade | Clubes sorteados |
|---|---|
| facil | 5 |
| normal | 6 |
| dificil | 7 |

O sorteio usa a seed da partida (PRNG determinístico xmur3+mulberry32):
embaralha os slots da liga e escolhe um clube por slot.

## Tela da partida

Na partida em andamento, **não há fileira de escudos nem nomes dos clubes
da rodada abaixo do tabuleiro**, em nenhum modo ou dificuldade. Abaixo do
tabuleiro ficam só as ações do jogo (dica, som e vibração). Coleção, clube
do coração e demais telas seguem exibindo escudos normalmente.

## Modos

Na interface, modo e dificuldade só aparecem no **menu separado de Nova
partida** (botão Nova partida na tela inicial, na rodada e no resultado).
Nenhum seletor fica visível na tela da rodada em andamento; cancelar o menu
preserva tabuleiro, clubes, placar e movimentos, e confirmar inicia a nova
partida com clubes sorteados somente brasileiros ou somente europeus
(o Desafio do Dia mantém a rodada do dia).

- **classico** — 30 movimentos, sem limite de tempo.
- **relogio** — 60 segundos, sem limite de movimentos (teto antiabuso de
  120 movimentos no finish). `moveLimit: null`, `timeLimitSec: 60`.
- **fases** — nível 1, 2, 3, ... (12+ incluído) com objetivo e movimentos
  determinísticos por nível:
  - movimentos: `22 + (nível % 5) * 2` (22 a 30);
  - objetivo alterna por nível: coletar peças de um clube da partida
    (meta `15 + 5*ciclo`), alcançar pontuação (`8000 + 4000*ciclo`) ou
    limpar casas marcadas (`12 + 4*ciclo`), onde `ciclo = floor((nível-1)/3)`;
  - estrelas 0–3 só neste modo; objetivo cumprido exige ≥1 estrela.
- **desafio-dia** — seed determinística derivada só da data em
  America/Sao_Paulo (`jewelsclubs-desafio-dia-AAAA-MM-DD`): liga e clubes
  iguais para todos no dia, dificuldade normal forçada (6 clubes),
  30 movimentos. O melhor placar do dia alimenta o ranking diário.

## Validação antiabuso no finish

O servidor confere, antes de gravar (recusa com 400 e mensagem em português):

1. A partida existe, pertence à conta e está ativa. Finish repetido é
   **idempotente**: devolve o resultado gravado sem contar de novo.
2. `score`, `movesUsed` e `durationMs` inteiros ≥ 0; partida encerrada em
   até 6 horas do início; `durationMs` não pode passar do tempo real no
   servidor (+5s de tolerância).
3. Movimentos dentro do limite (relogio: teto generoso de 120).
4. **Teto de placar** por modo/dificuldade:
   - pontos por movimento usado: facil 2500, normal 2000, dificil 1500
     (clássico/desafio/fases: teto = movimentos do modo × esse valor —
     ex.: clássico normal = 60.000; e o placar também não passa de
     `movesUsed × teto por movimento`);
   - relogio: facil 90.000, normal 75.000, dificil 60.000, e ainda
     proporcional ao tempo real decorrido no servidor (com 2s de
     tolerância de rede): sair aos 10s não rende placar de 60s.
     `durationMs` máximo 75s.
5. Ritmo mínimo: placar > 0 exige ao menos ~300ms de servidor por
   movimento usado (nada de terminar instantaneamente com placar alto).
6. Estatísticas plausíveis: `maxCombo` 0–20; cada especial
   (line/bomb/diagonal/golden) ≤ movimentos usados; `clearedByClub` só com
   clubes da partida, cada um ≤ `movesUsed × 50`, soma entre `movesUsed` e
   `movesUsed × 50`, e placar ≤ soma × 500. Placar > 0 exige peças coletadas.
7. `objectiveMet`/`stars` só em fases e coerentes: objetivo de pontuação
   confere com o placar; objetivo de coleta confere com `clearedByClub`.

Ao gravar, o servidor atualiza recorde (`bestScore`), `gamesPlayed`,
melhor do dia (só desafio-dia), coleção (clubes coletados na partida),
estatísticas acumuladas, progresso da fase e conquistas deriváveis
(primeira partida, recordes, colecionador, combos, especiais, desafio do
dia, fases, primeiro amigo).

## Progresso do cliente

`POST /api/progress` aceita coleção, conquistas, estatísticas e progresso
de fases, sempre sanitizado (whitelists e tetos) e mesclado de forma
**monotônica**: coleção/conquistas são união, estatísticas ficam com o
máximo razoável e estrelas por fase nunca diminuem.

## Velocidade e transição das jogadas

Pacote aprovado por Felipe em 26/12/2026:

- **Fila de jogada:** arrastar/tocar a próxima peça durante explosão, queda
  e cascata guarda o gesto (só o mais recente, com destaque nas casas) e
  executa assim que o tabuleiro libera, sem toque perdido. A fila carrega a
  sequência da partida e nunca executa em tabuleiro trocado; é descartada
  ao encerrar a rodada ou sem movimentos/tempo.
- **Tempos ~30% mais curtos:** troca 150→105ms, volta da inválida
  160→112ms, explosão 190→133ms e queda 300→210ms, mantendo quique,
  partículas e o visual dinâmico.
- **GPU:** animações da partida só com `transform`/`opacity`, sem sombras
  externas nem filtros nos escudos das peças durante a jogada.
- **Escudos pré-carregados:** os clubes da rodada são carregados e
  decodificados antes de as peças entrarem.
- **Partículas adaptativas:** a quantidade por explosão (6/4/2) segue o
  ritmo de quadros medido, reduzindo se o aparelho estiver pesado.

## Tela inicial

As peças da tela inicial (login/cadastro) são iguais às da rodada:
escudo real do clube dentro da peça colorida pela cor predominante,
ocupando cerca de 78% da peça com respiro proporcional à própria peça
e sem corte. Nada de pedras/gemas genéricas; só clubes atuais do jogo
(com Criciúma e Roma, sem clubes removidos) e nenhuma peça verde.

## Divulgação pública (cadastro e espera)

- **Apelido no ranking:** cadastro recusa apelido ofensivo no cliente e
  no servidor (normalizando acentos, caixa, separadores e trocas por
  números), com mensagem amigável pedindo outro apelido. Apelido normal
  de torcedor e palavra comum que só contém o trecho não são barrados.
- **Faixa demonstrativa:** login e cadastro exibem, antes do formulário,
  "Projeto demonstrativo — pode testar com dados fictícios. Use uma
  senha exclusiva deste teste, diferente das suas outras senhas."
- **Erro em português e logout de verdade:** o front exibe sempre
  `data.message` (mensagem em português da API), nunca o código técnico
  `data.error`; sair pela interface chama `POST /api/logout` revogando
  a sessão no servidor antes de limpar o estado local (se a chamada
  falhar, sai local mesmo assim).
- **Privacidade e fã:** o cadastro avisa que o e-mail é usado só para
  login/recuperação e que o apelido aparece no ranking; cadastro e
  rodapés exibem "Projeto de fã, sem afiliação oficial com os clubes".
- **Servidor acordando:** login/cadastro aparecem na hora e o servidor
  gratuito é acordado em segundo plano; se o envio passar de ~2,5s,
  a tela mostra "Acordando o servidor… pode levar alguns segundos na
  primeira vez", sem travar a tela e sem duplicar o envio.
