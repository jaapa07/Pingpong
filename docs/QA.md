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

**Desempenho:** de 240 a 290 draw calls e cerca de 22 a 25 mil triângulos por quadro, contando a passada de sombra. Isso está dentro do orçamento de um celular intermediário. A resolução cai sozinha (até 0,75×) se o FPS ficar baixo.

## Pendências conhecidas, não bloqueantes

- **"TROCA DE LADO":** no game decisivo a chamada aparece, mas os atletas não trocam fisicamente de lado. É só visual e não afeta as regras.
- **Draw calls:** os atletas são feitos de várias peças. Juntar as geometrias (*merge*) reduziria as chamadas, se aparecer lentidão em celulares antigos.
- **Aparelhos reais:** este QA é por emulação. O desempenho real de GPU e o comportamento de tela cheia e de trava de orientação no iOS Safari precisam ser confirmados num aparelho.

## Como repetir

```bash
npm run build && npx vite preview --port 5198
npm test        # regras e física
npm run typecheck
```

Os scripts Playwright usados aqui (telas por aparelho, partida, memória) seguem o mesmo padrão: `chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader'] })`, `devices['Pixel 7 landscape']` etc. Em teste, `window.__game` expõe `match`, `screens`, `renderer` e `scene`.
