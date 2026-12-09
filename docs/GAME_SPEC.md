# MESA DE OURO — Especificação do jogo

## 1. Visão

Jogo de tênis de mesa competitivo em 3D para navegador (computador e celular). O jogador cria um atleta e disputa o circuito mundial até o nº 1. Também há partida rápida contra a CPU, partida local para 2 jogadores e um modo de treino. A partida precisa ser decidida por habilidade: posicionamento, escolha do golpe, timing e mira.

Pilares:

1. **Física crível:** a bola se comporta como uma bola de 40 mm de verdade. O spin muda a trajetória e o quique.
2. **Escolha com risco:** cada golpe tem uma recompensa e um risco. Não existe botão "sempre certo".
3. **CPU com personalidade:** atacante, equilibrado e defensor jogam de jeitos diferentes.
4. **Progressão:** a carreira tem ranking, torneios com chave e evolução de atributos.

## 2. Mundo e unidades

- Metros, segundos e rad/s. A mesa fica centrada na origem, com o comprimento no eixo Z.
- Mesa: 2,74 × 1,525 m, tampo a 0,76 m do chão. Rede com 15,25 cm de altura, passando 15,25 cm de cada lado.
- Jogador 0 fica no lado z > 0 e o jogador 1 no lado z < 0.
- A simulação roda em passo fixo de 1/240 s. O **ritmo** (opção) escala o tempo da simulação: Lento 0,55, Normal 0,72, Rápido 0,86 e Real 1,0.

## 3. Física da bola (`src/game/physics.ts`)

| Item | Modelo |
|---|---|
| Gravidade | 9,81 m/s² |
| Arrasto | a = −0,11·\|v\|·v |
| Magnus | a = 0,0012·(ω × v) |
| Decaimento do spin | ω ·= e^(−0,15·dt) |
| Quique na mesa | restituição 0,89. Impulso de atrito no ponto de contato até o rolamento (casca esférica, fator 0,4), limitado por μ = 0,28 |
| Rede | Corpo: a bola volta com 12% da velocidade. Fita: perde velocidade e passa ou volta (55% passa) |
| Chão | restituição 0,6 |

**Solver inverso (`solveShot`):** dado o ponto de contato, o alvo na mesa, o spin e o tempo de voo desejado, ajusta a velocidade inicial por iteração até a bola cair no alvo. Se a trajetória não passa a rede com folga, aumenta o tempo de voo.

**Solver de saque (`solveServe`):** procura em grade o ponto do primeiro quique (do lado de quem saca) e o tempo até ele. O segundo quique tem que cair do outro lado, perto do alvo, com folga sobre a rede. Se não houver solução, recentraliza o alvo e aprofunda (plano B).

## 4. Regras (`src/game/rules.ts`)

- `MatchScore`: game até 11 com 2 de vantagem e melhor de N. O saque vai de 2 em 2 e alterna a cada ponto a partir do 10–10. O primeiro sacador alterna a cada game. Detecta game point, match point, igual e a troca de lado aos 5 pontos do game decisivo.
- `Referee`: uma máquina de estados do rali.

| Fase | Evento | Resultado |
|---|---|---|
| `serve_own` | quique do lado de quem saca | → `serve_opp` |
| `serve_own` | quique do outro lado | ponto do receptor (saque inválido) |
| `serve_opp` | quique do receptor | → `receive`, ou **let** se tocou a rede |
| `serve_opp` | 2º quique do lado de quem saca | ponto do receptor |
| `rally_opp` | quique do adversário | → `receive` |
| `rally_opp` | quique do próprio lado | ponto do adversário (na rede) |
| `receive` | 2º quique | ponto de quem bateu |
| qualquer | chão ou fora de alcance | ponto conforme a fase (fora ou não devolveu) |

A rebatida só vale na fase `receive`, ou seja, depois de exatamente um quique do lado de quem rebate.

## 5. Golpes (`src/game/shots.ts`)

| Golpe | Velocidade base | Spin base | Profundidade (fração do meio-campo) | Erro base | Uso |
|---|---|---|---|---|---|
| Topspin | 10,5 m/s | +260 rad/s | 55–90% | 0,075 | ataque padrão |
| Corte | 5,2 m/s | −190 rad/s | 30–88% | 0,055 | contra backspin e saque curto |
| Smash | 17 m/s | +60 rad/s | 60–90% | 0,11 | só com a bola alta |
| Bloqueio | 6,5 m/s | +40, devolve 25% do spin recebido | 45–86% | 0,06 | só da CPU, ou do humano com a ajuda Bloqueio automático ligada |
| Flick | 8,2 m/s | +150 rad/s | 50–88% | 0,09 | ataque em bola curta |

O erro final vem de (constantes em `TUNE`):
- erro base do golpe × 2,8
- timing: `(1 − timing) × 0,35`
- esticada: `stretch² × 0,12`
- Controle: multiplica o total por `1,25 − 0,55 × controle`
- **contra-golpes:** cada golpe tem a bola certa e a errada. Cortar topspin pesado perto da mesa faz a bola subir (longe da mesa é aceitável). Bloquear corte cai na rede. Topspin em corte pesado exige timing e Efeito. Topspin em bola curta fica sem espaço (use o flick); flick em bola longa com corte é um topspin pior. Smash abaixo de 22 cm do tampo é arriscado.
- **iniciativa:** atacar uma bola fácil (alta, lenta, sem pressão) dá mais velocidade e menos erro.
- **força (segurar e soltar, só o humano):** o golpe carrega enquanto o botão fica apertado (`CHARGE_FULL` = 0,4 s de jogo, cerca de 0,55 s no ritmo Normal). A batida acontece ao soltar, e o timing é medido no momento em que o botão é solto. A CPU joga com força neutra (1×). Valores por força `p`:
  - erro × `0,93 + p × (1,0 × max(0; 0,88 − timing) + 0,35 × (1 − fácil) − 0,06 × fácil)`
  - velocidade × `0,8 + 0,55 p`
  - spin × `0,85 + 0,4 p`
  - pressão sobre quem recebe: `+ max(0; p − 0,35) × 0,55`

  No simulador (nível Profissional, 700 pontos por linha), escolher a força conforme a bola dá 53% dos pontos, sempre o toque dá 52% e sempre a carga máxima dá 49%.
- pressão: `pressão × 0,15`
- dificuldade da CPU (`errMul`)

O golpe guarda a **causa** principal do erro; quando o humano perde o ponto, o HUD mostra essa causa em uma linha.

O erro vira ruído no alvo (X e Z) e na velocidade vertical, e pode mandar a bola na rede ou para fora. O efeito lateral do saque desvia a bola (`driftX`).

Atributos:

| Atributo | Efeito |
|---|---|
| Força | velocidade da bola |
| Efeito | quantidade de spin |
| Controle | precisão |
| Velocidade | deslocamento e alcance |
| Reflexo | janela de timing (humano) e tempo de reação (CPU) |

**Timing do humano** (`src/game/rally.ts`): o ideal é apertar 0,15 s antes do contato, com 25 ms de folga. A janela vale `0,09 + 0,06 × reflexo`. Bola rápida soma atraso de reação. Os rótulos são PERFEITO (> 0,85), BOM (> 0,6), ATRASADO e ADIANTADO.

**Mira:** a direção segurada no contato, relativa a quem bate. Para cima é fundo, para baixo é curta. Com o mouse, vale o movimento lateral e vertical no contato.

**Saques:**

| Saque | Profundidade | Spin | Velocidade |
|---|---|---|---|
| Rápido | 85–97% | topspin | alta |
| Curto | 42–58% | backspin com pouco lateral | baixa |
| Com efeito | 55–90% | lateral forte | média |

O timing do saque mede a distância entre a altura de contato e 20 cm acima do tampo. Abaixo de 13 cm o contato é automático e fraco.

## 6. Rebatida (zona de contato)

Um atleta pode rebater quando:
- a bola já quicou uma vez do lado dele (fase `receive`)
- ela está até 0,9 m à frente do corpo e no máximo 0,22 m atrás dele
- a distância lateral (no referencial de quem bate) fica entre −(alcance − 0,08) e alcance + 0,22 m. O alcance vai de 0,62 a 0,74 m, conforme a velocidade
- a altura fica entre 22 cm abaixo e 1,15 m acima do tampo

O contato acontece quando a bola está descendo, chega perto do corpo ou está alta. Se a bola passar do corpo sem contato, é ponto do adversário.

**Esticada:** a distância até a posição ideal da bola: 0,45 m à direita do corpo no forehand (`FH_OFFSET`) e 0,05 m à esquerda no backhand (`BH_OFFSET`). Ela soma `esticada² × 0,12` ao erro.

**Pressão (0 a 1):** a corrida desde o golpe do adversário (`min(1, distância/1,1) × 0,55`) mais o tamanho do rali a partir do 6º golpe (+0,035 por golpe, até 0,45). É o que decide os ralis longos e premia abrir o ângulo.

## 6b. Movimento do jogador

- **Automático** (padrão): quando o adversário bate, o jogo prevê o ponto de contato com a mesma física (`predictContact`). Depois de uma reação de 0,08 a 0,16 s (conforme o reflexo), o atleta corre até lá na velocidade dos atributos. A direção (teclado, analógico, toque) e a posição do mouse servem só para mirar.
- **Manual:** o jogador move o atleta. A mira vem da direção segurada no contato ou do movimento do mouse.

**Ajudas visuais** (opção Ajudas):
- **Mira:** um alvo azul mostra na mesa adversária o ponto mirado (`aimPoint`), sem o erro.
- **Timing:** o jogo simula a bola até ela entrar na zona de rebatida. No ponto de contato, um anel encolhe até encaixar no anel-alvo 0,15 s antes do contato, que é o momento ideal de apertar. O anel fica dourado na janela ideal e verde depois de apertar.
- **Golpe perfeito e smash:** câmera lenta curta (*hitstop*) e faíscas douradas.

## 7. IA (`src/game/ai.ts`)

1. **Reação:** espera `reaction × (1,3 − 0,6 × reflexo)` depois do golpe do adversário.
2. **Leitura:** simula a trajetória com a física do jogo e escolhe o ponto de contato ideal: altura de 28 cm (12 cm para o defensor) e profundidade preferida do estilo.
3. **Erro de leitura:** desvio lateral que cresce com a velocidade e o spin da bola e diminui com o reflexo.
4. **Posição:** forehand sempre que possível. O corpo fica 0,45 m ao lado da bola no forehand (0,05 m no backhand) e 0,3 m atrás do contato.
5. **Golpe:** conforme a altura, o spin lido e a velocidade da bola. Bola alta: smash. Corte curto: flick ou corte. Corte longo: topspin (ou corte no defensor). Topspin rápido: bloqueio ou topspin. A IA **lê mal o spin** às vezes (menos nas dificuldades altas) e relê quando a bola bate na fita.
6. **Mira:** longe do adversário. Com bola fácil, ataca o ângulo aberto.
7. **Memória:** lembra de que lado erra mais e que saques deram ponto, e ajusta a escolha do saque.
8. **Timing:** ruído gaussiano que cai com reflexo alto e dificuldade alta.

| Dificuldade | Bônus nos atributos | Multiplicador de erro | Reação |
|---|---|---|---|
| Iniciante | −22 | 0,89 | 0,30 s |
| Amador | −8 | 0,74 | 0,20 s |
| Profissional | 0 | 0,65 | 0,13 s |
| Lenda | +8 | 0,58 | 0,08 s |

A curva foi calibrada com o simulador (`npm run balance`): um jogador bom faz cerca de 70% dos pontos no Iniciante e 40% na Lenda, com ralis médios de 6 a 9 golpes. O teste `tests/balance.test.ts` trava essa curva.

Na carreira o bônus é 0: a força vem só dos atributos do adversário. A dificuldade da carreira (escolhida ao criar e fixa) ajusta só o erro e a reação.

## 8. Carreira (`src/game/career.ts`)

- O ranking tem 64 atletas: os 8 rivais no topo, 55 gerados e você no nº 64.
- A temporada tem 6 torneios:

| Torneio | Arena | Chave | Formato | Exige ranking |
|---|---|---|---|---|
| Copa do Clube | Clube | 8 | melhor de 3 | livre |
| Open Regional | Clube | 8 | melhor de 3 | nº 56 |
| Desafio Neon | Neon | 8 | melhor de 5 | nº 40 |
| Campeonato Nacional | Neon | 16 | melhor de 5 | nº 30 |
| Masters Mesa de Ouro | Ginásio Ouro | 8 | melhor de 5 | nº 16 |
| Mundial Mesa de Ouro | Ginásio Ouro | 16 | melhor de 7 | nº 10 |

- **Chave:** um quarto da chave é cabeça de chave pelo ranking; o resto, você incluído, é sorteado. As outras partidas são simuladas por probabilidade logística da diferença de geral (escala 10).
- **Inscrições:** cada torneio até 3 vezes por temporada. A temporada vira depois de 6 torneios ou quando não sobra torneio disponível.
- **Pontos:** ao fechar o torneio, todos os pontos viram `pontos × 0,95 + ganhos`. Você ganha os pontos da fase; a CPU da chave ganha metade dos pontos da fase que alcançou, e todos ganham pontos de "outros eventos" proporcionais ao próprio nível (com teto, para o topo não inflar).
- **Evolução da CPU:** finalistas ganham +1 num atributo; na virada de temporada os atributos oscilam (os atletas gerados tendem a subir).
- **XP e prêmios** por fase. O XP compra atributos (1 a 4 XP por ponto). Os prêmios compram equipamento na Loja: madeira (Força), borracha (Efeito), empunhadura (Controle) e tênis (Velocidade), 3 níveis de +2 cada, valendo nas partidas.
- **Estatísticas:** partidas, aproveitamento, games, maior sequência de vitórias, melhor ranking, finais e gasto em equipamento.
- **Salvamento:** `localStorage` (`mesa-de-ouro:carreira-v1`, formato versão 2). Um save da versão 1 é migrado sozinho, com cópia em `mesa-de-ouro:carreira-backup`.

## 8b. Tutorial, conquistas e desafio do dia

- **Tutorial:** treino com a máquina em 5 etapas (devolver 3 bolas, 2 com timing BOM, 2 com carga MÁXIMA bem no tempo, 2 respostas a corte com topspin ou corte, 2 no alvo). A instrução muda conforme PC ou toque.
- **Conquistas** (`src/game/achievements.ts`): 15, salvas em `mesa-de-ouro:conquistas`.
- **Desafio do dia:** adversário, arena, dificuldade (Amador ou acima) e formato sorteados com a data como semente. Vale uma vitória por dia.

- **Plataformas (`src/core/platform.ts`):** detecta toque e celular. Gráficos *Leve* por padrão no celular e resolução limitada (1× no Leve, 1,6× no Alta). Na partida, pede tela cheia e trava a orientação na horizontal. Em retrato, pausa com o aviso "Gire o celular" (ou o jogador escolhe jogar assim mesmo). Vibração nos golpes. Bloqueia zoom por gesto e menu de contexto.
- **App instalável (PWA):** `public/manifest.webmanifest` (tela cheia, horizontal, ícones normal e *maskable*) e `public/sw.js`. O service worker busca a página na rede primeiro e serve os arquivos com hash, sons e fontes do cache, então o jogo funciona offline depois da primeira visita. O botão **Instalar o app** usa o `beforeinstallprompt` (Chrome e Edge, no PC e no Android). No iPhone, mostra o passo a passo do Safari.

## 10. Testes

`npm test` cobre:
- placar: 11 com 2 de vantagem, rodízio do saque, match point e troca de lado
- árbitro: saque válido, falta, let, fora e dois quiques
- física: o solver acerta o alvo com topspin e com backspin, a bola baixa passa a rede, o topspin acelera e o backspin freia, e o saque quica dos dois lados
- equilíbrio: a curva de dificuldade e o tamanho dos ralis no simulador
- carreira: migração do save, dificuldade fixa, limite de inscrições, estatísticas, ranking da CPU e loja

## 11. Ideias futuras

- Online (WebRTC) e ranking entre amigos
- Duplas
- Atletas com modelos e animações capturadas
