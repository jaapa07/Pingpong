# MESA DE OURO — Tênis de mesa competitivo 3D

Jogo de tênis de mesa (ping pong) em 3D, feito com **Three.js + TypeScript + Vite**, no mesmo padrão do *Grand Slam Arcade*: física de verdade, regras oficiais, CPU com estilos de jogo, carreira com ranking mundial, replays e interface 100% HTML/CSS.

**Jogar online:** [jaapa07.github.io/Pingpong](https://jaapa07.github.io/Pingpong/) (o GitHub Pages publica a cada push no `main`).

## PC e celular

O mesmo jogo roda no navegador do **computador** (teclado, mouse ou controle) e do **celular ou tablet** (controles de toque). Também pode ser **instalado como app**, com ícone próprio, tela cheia e funcionamento **offline** já depois da primeira abertura:

| Aparelho | Como instalar |
|---|---|
| **Android** (Chrome) | No menu do jogo, toque em **Instalar o app**, ou use o menu do Chrome → *Instalar app* / *Adicionar à tela inicial*. |
| **iPhone / iPad** (Safari) | Toque em **Compartilhar** → **Adicionar à Tela de Início**. O menu do jogo mostra esse passo a passo. |
| **PC** (Chrome ou Edge) | Clique em **Instalar o app** no menu, ou no ícone de instalar na barra de endereço. O jogo abre na própria janela, com atalho na área de trabalho e no menu Iniciar. |

No celular, ao começar uma partida o jogo entra em tela cheia e trava na horizontal (onde o navegador permite). Se o aparelho estiver em pé, ele pausa e pede para girar, com a opção **Jogar assim mesmo**. Os gráficos já começam no modo **Leve**, e a raquete vibra a cada golpe. Num PC com tela de toque, os controles de toque aparecem no primeiro toque. A tela cheia também fica em **Opções** e na **Pausa**.

## Rodar

```bash
npm install
npm run dev          # http://localhost:5173
```

Outros comandos: `npm test` (regras e física), `npm run typecheck`, `npm run build` (gera `dist/`).

## Modos

| Modo | O que é |
|---|---|
| **Carreira** | Crie seu atleta (nome, país, estilo, visual, atributos e dificuldade, que fica fixa) e suba do nº 64 ao nº 1 do mundo. Seis torneios, cada um até 3 vezes por temporada, com chave, pontos de ranking, XP, prêmios e títulos. Os rivais também pontuam e evoluem. O XP melhora os atributos e os prêmios compram equipamento na **Loja**. O **Histórico** mostra suas estatísticas. Tudo fica salvo no navegador. |
| **Partida rápida** | Você contra um dos 8 rivais. Escolha a arena, o formato (1 game ou melhor de 3, 5 ou 7) e a dificuldade (Iniciante, Amador, Profissional, Lenda). |
| **2 jogadores** | Duas pessoas no mesmo teclado, ou com dois controles, com câmera lateral. |
| **Treino** | Uma máquina lança bolas com efeitos variados. Acerte o alvo amarelo em 60 segundos, com combo e recorde. |
| **Tutorial** | 4 etapas curtas na máquina de bolas: devolver, acertar o tempo, responder ao corte e mirar. Aparece em destaque para quem ainda não fez. |
| **Desafio do dia** | Um adversário, arena e dificuldade diferentes a cada dia (iguais para todo mundo na mesma data). |
| **Conquistas** | 15 conquistas (ace, rali de 20, virada, vencer a Lenda, nº 1 do mundo...) com aviso na tela. |

## Controles

| Ação | Teclado | Mouse | Controle | Toque |
|---|---|---|---|---|
| Mover (só no modo Manual) | W A S D / setas | posição do mouse | analógico | analógico virtual |
| Topspin | J ou Espaço | clique esquerdo | A | TOP |
| Corte (backspin) | K | clique direito | B | CORTE |
| Smash | L | roda para cima | X / Y | SMASH |
| Flick | I | roda para baixo | LB / RB | FLICK |
| Mirar | direção segurada no contato (↑ fundo, ↓ curta) | apontar (Automático) ou movimento no contato (Manual) | analógico | analógico |
| Saque | golpe escolhe o tipo e lança a bola, aperte de novo na faixa amarela | igual | igual | igual |
| Pausa | Esc ou P | botão II | Start | botão II |

As teclas do jogo solo podem ser trocadas em **Opções → Teclado → Trocar teclas**: clique na ação e aperte a tecla nova (se ela já era de outra ação, as duas trocam; Esc, P, Enter e Tab são reservadas). As setas e o Espaço continuam valendo enquanto não forem usados em outra ação.

No modo 2 jogadores (teclas fixas): **J1** usa W A S D com F (topspin), G (corte), H (smash) e T (flick). **J2** usa as setas com M ou 1 (topspin), vírgula ou 2 (corte), ponto ou 3 (smash) e barra ou 5 (flick).

**Movimento automático (padrão):** o atleta corre sozinho até a bola depois de um tempo de reação, e você só cuida do golpe, da mira e do timing. Em **Opções → Movimento → Manual** você também controla o deslocamento.

**Ajudas visuais:** um alvo azul mostra na mesa adversária para onde vai a sua mira. Um anel branco encolhe até encaixar no anel do ponto de contato: quando ele fica dourado, é a hora de soltar.

**Segurar e soltar:** aperte o botão do golpe e segure. A barra de força enche (SEGURA → FORTE → MÁXIMA) e o atleta arma o braço. A raquete bate quando você **solta**.
- Um toque rápido é seguro, mas lento, e o adversário ataca fácil.
- A carga máxima é rápida, tem mais efeito e aperta o adversário. Em compensação, erra mais em bola difícil ou fora do tempo.
- Vale a pena carregar na bola alta e lenta.

**Dica:** solte o golpe quando o anel fechar, um pouco antes de a bola chegar. O timing aparece na tela (PERFEITO, BOM, ATRASADO, ADIANTADO) e muda a velocidade e a precisão do golpe. **Você faz todo golpe:** se não soltar no tempo, a bola passa e o ponto é do adversário. Soltar cedo demais fura, porque a raquete passa antes da bola. Segurar até a bola passar também perde o ponto. Quem preferir pode ligar **Opções → Ajudas → Bloqueio automático**: sem golpe, o atleta faz um bloqueio fraco.

## O que tem

- **Física:** gravidade, arrasto do ar, efeito Magnus (topspin, backspin e sidespin) e quique com atrito, que troca spin por velocidade: o topspin acelera e o backspin freia. Tem colisão com a rede e com a fita. Um solver inverso faz cada golpe cair onde foi mirado, passando por cima da rede, e um solver de saque garante o quique nos dois lados.
- **Regras oficiais:** game até 11 com 2 de vantagem, melhor de N, 2 saques para cada, alternância a cada ponto no 10–10, troca do primeiro sacador a cada game, let no saque que toca a rede, dois quiques, bola fora e troca de lado aos 5 pontos do game decisivo.
- **Golpes:** topspin, corte, smash, bloqueio e flick, cada um com velocidade, spin, profundidade e risco próprios. O erro cresce com timing ruim, golpe esticado, **pressão** (bola rápida, com muito efeito ou que obrigou a correr, e ralis longos), bola difícil e golpe errado para a bola (cortar topspin pesado faz a bola subir, smash em bola baixa vai para a rede). Também depende do atributo Controle.
- **3 tipos de saque:** rápido (longo, com topspin), curto (com backspin) e com efeito lateral.
- **IA:** prevê a trajetória com a mesma física do jogo, se posiciona com reação e leitura imperfeitas e escolhe o golpe conforme o estilo (atacante, equilibrado ou defensor), a altura da bola e o spin recebido. Mira longe do adversário. A força dela depende dos atributos e da dificuldade.
- **8 rivais fictícios** com estilo, apelido, biografia e atributos: Lúcia Ferraz, Diego Paredes, Ana Kowalska, Omar Haddad, Sofia Reinholt, Viktor Brann, Kenji Arata e Mei Lanxi (a nº 1). A carreira gera mais 55 atletas para completar o ranking.
- **3 arenas:** Clube Vila Esperança (piso de madeira), Arena Neon (luz baixa e neon) e Ginásio Ouro (arquibancada lotada e feixes de luz). Todas têm placas de patrocinadores fictícios, telão com o placar ao vivo, juiz e torcida animada.
- **Atletas 3D:** esqueleto com IK nos braços e nas pernas. Os pés ficam plantados e dão passos de verdade no deslocamento lateral, e a cabeça acompanha a bola. Em cada golpe a raquete vai até a bola: forehand com a borracha vermelha, backhand com a preta, e a face fica fechada no topspin e aberta no corte. Têm rosto (olhos, sobrancelhas, nariz, orelhas), cabelo (curto, raspado, longo com rabo de cavalo, coque com faixa), camisa com gola, faixas e número nas costas, munhequeira e tênis. Também animam saque (quicando a bola na mão antes de lançar), split-step (o saltinho de prontidão quando o adversário bate), rastro da raquete na cor do golpe, comemoração com punho fechado ou mão na cintura a cada ponto, e comemoração e derrota no fim da partida.
- **Apresentação:** Bola com faixa e marcas que mostram o giro do spin. A rede balança quando a bola bate. Rastro da bola com a cor do spin (vermelho para topspin, azul para backspin, dourado para smash), faíscas no impacto, anéis no quique e marcador de onde a bola vai quicar (assistência). Tem replay em câmera lenta com ângulo de TV nos melhores pontos, close no vencedor e confete na vitória.
- **HUD:** placar com games e indicador de saque, chamadas (GAME POINT, MATCH POINT, IGUAL, LET, FITA, TROCA DE LADO), velocidade em km/h, spin em rpm, medidor de saque e contador de rali. O ponto novo pula no placar.
- **Áudio:** batida na raquete pela intensidade, "toc" da mesa sintetizado, rede, torcida que reage ao tamanho do rali, aplausos, locução, música e jingles.
- **Feedback:** depois de cada erro seu, uma linha diz o porquê (atrasado 60 ms, topspin em corte pesado, smash em bola baixa...). Uma etiqueta no alto mostra o golpe e o efeito que vem do adversário, em texto e cor.
- **Opções:** volumes, ritmo do jogo (Lento, Normal, Rápido, Real), dificuldade padrão, câmera (Atrás, Alta, Dinâmica), gráficos, movimento (Automático ou Manual), ajudas (mira e timing), replays, efeitos de movimento (tremor e pausa no impacto, desligados sozinhos se o sistema pede menos movimento) e texto grande. Fica tudo salvo.
- **Robustez:** aviso com botão de recarregar se o navegador derrubar os gráficos (WebGL) ou houver erro inesperado. A música só baixa quando vai tocar.
- **Celular e app:** controles de toque automáticos (analógico e 4 botões, com vibração), layout para tela deitada e em pé, tela cheia, trava na horizontal, gráficos leves por padrão e resolução que cai sozinha se o FPS ficar baixo. É um PWA instalável no Android, iPhone e PC, com service worker para jogar offline.

## Controle (gamepad) e pausa

- **Esc**, **P** ou **Start** pausam e retomam. Durante o replay, Esc pula o replay.
- No gamepad, o direcional ou o analógico andam pelos botões dos menus, **A** confirma e **B** volta.
- **Enter** pula a apresentação e a tela de fim.
- Na carreira, sair da partida pede confirmação e conta como derrota por W.O.

## QA

O relatório do teste em PC e celular está em [docs/QA.md](docs/QA.md).

## Estrutura

```
src/
  core/    áudio (Web Audio), entrada (teclado, mouse, toque, gamepad), salvamento, plataforma (celular, tela cheia, instalação)
  data/    rivais, arenas, torneios, dificuldades
  game/    physics, rules (placar + árbitro), rally (zona, timing, pressão), shots, ai, match, career, achievements
  render/  atleta 3D procedural, câmera, efeitos, texturas em canvas
  world/   arena e torcida instanciada
  ui/      telas, HUD, CSS e fontes
tests/     regras, física, equilíbrio e carreira (vitest)
scripts/   simulador de equilíbrio (npm run balance)
docs/      GAME_SPEC.md: design do jogo
```

Créditos e licenças: `public/assets/CREDITS.md`, também na tela **Créditos** dentro do jogo.
