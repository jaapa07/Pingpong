# Relatório de QA: PC e celular

Este relatório cobre a rodada de melhoria completa do jogo e das animações. O teste foi feito em um navegador Chromium automatizado (Playwright) com WebGL em software (SwiftShader). Ele simula cada aparelho com a resolução, o toque e o user agent corretos.

## Aparelhos testados

| Perfil | Resolução (CSS) | Entrada |
|---|---|---|
| PC Full HD | 1920×1080 | teclado e mouse |
| PC notebook | 1366×768 | teclado e mouse |
| PC HD | 1280×720 | teclado e mouse |
| iPhone SE, em pé | 320×568 | toque |
| iPhone SE, deitado | 568×320 | toque |
| Pixel 7, deitado | 863×360 | toque |
| iPhone 14 Pro Max, deitado | 932×430 | toque |
| iPad, deitado | 1080×810 | toque |

## O que foi verificado

1. **Telas (13 no PC e 9 no celular):** título, menu, partida rápida, 2 jogadores, opções, ajuda, créditos, criação de carreira e as abas da carreira (torneios, ranking, evolução, histórico) e a chave. Em cada tela o teste procurou:
   - rolagem horizontal;
   - elementos cortados fora da tela;
   - texto truncado;
   - alvos de toque menores que 44 px.
2. **Partida:**
   - sobreposição entre os elementos do HUD (placar, pausa, analógico, botões, dica, rali, info do golpe, medidor);
   - tamanho dos botões de toque;
   - 12 s de jogo com golpes por tecla ou toque;
   - placar andando;
   - pausa e retomada (Esc no PC, botão II no celular);
   - sair da partida;
   - erros no console.
3. **Memória:** geometrias e texturas na GPU (`renderer.info`) antes e depois de várias partidas seguidas.
4. **Desempenho:** draw calls, triângulos e escala de resolução. O FPS medido no SwiftShader é de CPU e serve só para comparar entre os aparelhos.
5. **Revisão de código** focada em entrada, pausa, fluxo de telas e ciclo de vida da partida.

## Bugs encontrados e corrigidos

| # | Onde | Problema | Correção |
|---|---|---|---|
| 1 | PC | Esc na partida abria o menu em vez de pausar | Esc ou P pausam e retomam. O Esc da pilha de telas não vaza mais para o jogo |
| 2 | Celular | Depois do primeiro toque, o jogo ficava preso no modo de toque, e o analógico parado continuava valendo | O analógico só vale enquanto está pressionado (`touch.held`) |
| 3 | PC | Depois de usar o mouse, teclado e gamepad não voltavam a mandar no movimento | Direção pelo teclado ou gamepad desliga o modo mouse |
| 4 | Treino | O resultado era entregue duas vezes (tempo esgotado + sair) | O resultado só é emitido uma vez (`emit`), e o timer é limpo no `dispose` |
| 5 | Celular | O modo 2 jogadores aparecia, mas não tinha como jogar no toque | O botão fica desativado no celular sem gamepad, com explicação |
| 6 | Carreira | Sair da partida não contava como derrota | Pede confirmação e registra derrota por W.O. |
| 7 | PC | Enter não pulava a apresentação nem a tela de fim | `Input.endFrame()` foi movido para depois da máquina de estados |
| 8 | Celular | Um analógico preso passava para a partida seguinte | `clearAll` e `hud.dispose` zeram o estado de toque |
| 9 | Gamepad | Não dava para retomar nem navegar nos menus | Start pausa e retoma. Direcional ou analógico movem o foco, A confirma e B volta |
| 10 | Todos | Vazamento de memória na GPU: cada partida deixava 7 texturas para trás (placas, piso, telão, número nas costas e o shadow map da luz) | `src/render/dispose.ts` libera todas as texturas dos materiais e o shadow map das luzes. Depois de 3 partidas seguidas: 10 texturas e 86 geometrias, estável |
| 11 | Todos | Minimizar o app durante um replay não pausava | `visibilitychange` também pausa no replay |
| 12 | Celular deitado | A dica de ajuda ficava em cima do placar em telas baixas (≤430 px) | A dica fica embaixo, entre o analógico e os botões |
| 13 | Celular | "Apagar carreira" tinha 21 px de altura, difícil de tocar | Links-botão com 44 px de altura em telas de toque |
| 14 | iPhone SE em pé | Nomes cortados no ranking ("Mei La…") | Colunas mais estreitas abaixo de 420 px |

## Resultado final

| Perfil | Telas | HUD na partida | Pausa / retomar | Sair → menu | Erros |
|---|---|---|---|---|---|
| PC 1920×1080 | ok | ok | ok | ok | nenhum |
| PC 1366×768 | ok | — | — | — | nenhum |
| PC 1280×720 | ok | ok | ok | ok | nenhum |
| iPhone SE (em pé / deitado) | ok | ok (botões 52 e 66 px) | ok | ok | nenhum |
| Pixel 7 deitado | ok | ok (botões 52 e 66 px) | ok | ok | nenhum |
| iPhone 14 Pro Max deitado | ok | — | — | — | nenhum |
| iPad deitado | ok | ok (botões 60 e 78 px) | ok | ok | nenhum |

**Desempenho:** de 240 a 290 draw calls e cerca de 22 a 25 mil triângulos por quadro, contando a passada de sombra. Isso está dentro do orçamento de um celular intermediário. A resolução cai sozinha (até 0,75×) se o FPS ficar baixo e volta a subir quando sobra folga.

## Segunda rodada: teste de ponta e melhorias

Depois do teste de ponta, o jogo passou por seis frentes, cada uma retestada:

| Frente | O que mudou | Como foi verificado |
|---|---|---|
| Bugs | 8 bugs confirmados corrigidos (Enter no título, ace, roda do mouse, save inválido, seeding etc.) | scripts Playwright por bug |
| Equilíbrio | contra-golpes, iniciativa, pressão, IA que lê mal o spin e aprende; curva calibrada | simulador (`npm run balance`) e robô no navegador |
| Feedback | motivo do erro, etiqueta do golpe adversário, sons por golpe | capturas em PC e celular |
| Carreira | dificuldade fixa, limite de inscrições, CPU que evolui, loja, estatísticas, save v2 | `tests/career.test.ts`, simulação de 8 temporadas, navegador |
| Técnico | menos alocação por quadro, música sob demanda, texto grande, reduzir movimento, falha de WebGL | navegador, sem erros de console |
| Novidades | tutorial, conquistas, desafio do dia | robô completou o tutorial; capturas em PC e Pixel 7 |

**Equilíbrio, antes e depois** (pontos de um jogador bom contra a CPU, simulador):

| | Iniciante | Amador | Profissional | Lenda |
|---|---|---|---|---|
| Antes | 91% | 81% | 62% | 39% |
| Depois | 70% | 59% | 54% | 40% |

O rali médio caiu de 11–22 para 6–9 golpes. Antes, só topspin vencia tudo; agora a estratégia que escolhe o golpe certo para a bola é a melhor, e mirar sempre no centro é seguro mas não dominante. No navegador, um robô com atributos 72 e timing preciso fez 88% dos pontos no Iniciante e 58% na Lenda (rali máximo 34).

## Troca de teclas (rodada 3)

| Verificação | Resultado |
|---|---|
| Trocar Topspin para U | ok, botão e aviso mostram "U" |
| Usar uma tecla já ocupada (U em Corte) | ok, as ações trocam (Topspin fica com K) |
| Tecla reservada (P) | recusada, com aviso |
| Esc durante a captura | cancela sem mudar nada e sem sair da tela |
| Recarregar a página | mapa salvo e reaplicado |
| Ajuda, dica de saque e tutorial | mostram as teclas escolhidas |
| Sacar com a tecla nova na partida | ok (J remapeado para corte lança o saque curto) |
| Save com tecla repetida, reservada ou inválida | volta ao padrão (teste automático) |

## Segurar e soltar (rodada 4)

| Verificação | Resultado |
|---|---|
| Teclado (eventos reais de keydown/keyup) | toque rápido = "segura"; segurar 0,45 s = "máxima"; barra e braço armado aparecem |
| Toque (Pixel 7, botão TOP) | mesma coisa; o botão fica aceso enquanto é segurado |
| Tutorial, 5 etapas por robô | concluído, incluindo a etapa "Carregue a força" |
| Segurar até a bola chegar | bate atrasado, com aviso "Segurou demais" |
| Fim do ponto com o botão apertado | a carga é cancelada e o braço volta |
| Erros no console | nenhum |

## Sem rebatida automática (rodada 5)

| Robô (teclado real, Partida rápida) | Resultado |
|---|---|
| Não aperta nada | a bola passa; aviso "Você não bateu" |
| Solta 0,5 s antes do ideal | "FUROU"; aviso "Soltou cedo demais" |
| Solta no anel | rebate normalmente |
| Erros no console | nenhum |

O bloqueio automático virou uma ajuda opcional (Opções → Ajudas), desligada por padrão.

## Pendências conhecidas, não bloqueantes

- **"TROCA DE LADO":** no game decisivo a chamada aparece, mas os atletas não trocam fisicamente de lado. É só visual e não afeta as regras.
- **Draw calls:** os atletas são feitos de várias peças. Juntar as geometrias (*merge*) reduziria as chamadas, se aparecer lentidão em celulares antigos.
- **Aparelhos reais:** este QA é por emulação. O desempenho real de GPU e o comportamento de tela cheia e de trava de orientação no iOS Safari precisam ser confirmados num aparelho.

## Como repetir

```bash
npm run build && npx vite preview --port 5198
npm test        # regras, física, equilíbrio, carreira e teclas
npm run balance # simulador de equilíbrio (modos: vs, levels, calib, diag)
npm run typecheck
```

Os scripts Playwright usados aqui (telas por aparelho, partida, memória) seguem o mesmo padrão: `chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader'] })`, `devices['Pixel 7 landscape']` etc. Em teste, `window.__game` expõe `match`, `screens`, `renderer` e `scene`.
