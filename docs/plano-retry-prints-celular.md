# Plano: repetir falhas em aparelho estável, prints passo a passo e "Rodar em…"

Versão 1 (2026-12-04), depois da crítica de UX e de arquitetura/automação. Fases 1–4 feitas em 2026-12-04.

## Por que

Comparando duas filas iguais, a falha intermitente principal (um ícone do menu "não apareceu")
só acontece em emulador com todos os emuladores ligados: a tela é desenhada pela CPU
(`-gpu swiftshader_indirect`), a rolagem do menu atrasa e passa do ícone. Em aparelho físico e no BrowserStack:
0 falhas desse tipo. Repetir a falha num aparelho estável separa "falha do emulador" de "falha real".

## Decisões

### F1. Repetir falhas em celular físico ou BrowserStack
- Opção da fila `retryOnStable` (ausente = desligada: filas antigas não mudam). No diálogo vem **ligada** e,
  ligada com "Tentativas extras" 0, passa para **1**.
- Regra: 1ª tentativa em qualquer celular. Depois de falhar (failed/timeout), a nova tentativa só vai para
  **físico ou BrowserStack** durante até **10 min** (`Item.stableUntil`); passou o prazo (sem físico, BrowserStack
  desligado ou conta cheia), vai para qualquer celular — a fila nunca trava.
- Prioridade: casos esperando aparelho estável pegam o físico/BrowserStack antes das 1ªs tentativas (passada
  prévia no scheduler).
- infra_error: 1ª tentativa como hoje; num caso já em repetição, continua só estável (não renova o prazo).
- `Attempt.deviceKind` (emulator/physical/cloud) para o painel mostrar onde cada tentativa rodou.
- Painel: status "Aguardando físico/BrowserStack" enquanto espera; caso que falhou no emulador e passou na
  repetição aparece como **"Passou na repetição"** (não some a instabilidade).
- `rerun_failed` copia a opção; `set_queue_retries` reabre com prazo; "Rodar de novo" manual vai para qualquer um.
- BrowserStack continua limitado pelo `bsBudget` (sessões da conta compartilhadas com o time + reserva).

### F2. Prints e passo a passo
- Opção da fila `shots`: **Só nas falhas** (padrão, como hoje) | **Todos os passos**.
- GI-App-Test: `GIAT_SHOTS=all` → print depois de cada ação (tap, type, swipe, back, pressKey…), de cada
  `expect*` e do passo que falhou; nunca depois de leituras (getText, isVisible, source, wait…). Arquivos em
  `steps/NNNN.png`, caminho em `steps[i].shot`; teto de 200 prints por caso. Mudança no repositório do GI-App-Test.
- Aviso na tela: "Todos os passos" deixa cada caso mais lento (0,5–2 s por print no emulador).
- Fazenda: prints de passo ficam em `steps/` (fora da lista de prints de falha); passos lidos do `giat.json`.
- Retenção: prints de passo apagados depois de 7 dias (limpeza diária no runner); a tela mostra "prints expirados".
- Robot (projeto intocável): listener próprio da fazenda (API v2) com `adb exec-out screencap` por keyword de
  usuário (profundidade 1–2) — **fase final**, nunca grava argumentos (podem ter senha).

### F3. Rodar um caso num celular escolhido
- Tela Testes: botão "Rodar em…" na linha do caso (menu ⋯) e na barra de seleção (vários casos).
- Diálogo: celulares agrupados por máquina (modelo, serial, Emulador/Físico/BrowserStack, estado), busca;
  prontos primeiro; desativados ou em manutenção aparecem desabilitados com o motivo. Abaixo: app, ambiente e
  prints (padrão **Todos os passos**). Botão "Rodar no {modelo}".
- Dados: `Item.pinSerial`; o caso só roda naquele celular, espera se estiver ocupado/offline (sem prazo; cancelar
  resolve). Passada prévia no scheduler para a fila fixada não ficar sem vez. iPhone: plataforma tem de bater.
- Nome sugerido: "{caso} em {modelo}"; detalhe da fila mostra "Preso a: {celular}".

### Diálogo de criar fila
- Sempre visível: Nome, Celulares (plataforma), App(s), divisão, Ambiente, Tentativas extras, "Repetir falhas em
  físico/BrowserStack", Prints.
- Recolhido em "Avançado" (com resumo no rótulo): Timeout, Esperas, Mesma conta, Fechar o app.

## Checklist

### Fase 1 — F1 repetir em aparelho estável
- [x] types: `QueueOptions.retryOnStable`, `Item.stableUntil`, `Attempt.deviceKind`, input do create_queue
- [x] queue-logic: `stableUntil` em applyResult e setQueueRetries; buildQueue com a opção
- [x] scheduler: `FreeDevice.kind`, `now`, elegibilidade estável com prazo, passada prévia
- [x] runner: kind no dispatch, deviceKind na tentativa, rerun_failed copia
- [x] testes unitários (scheduler, queue-logic, runner)
- [x] diálogo (switch ligado, tentativas = 1) + detalhe (aguardando, passou na repetição, tipo do aparelho)
- [x] e2e

### Fase 2 — F3 "Rodar em…"
- [x] types: `Item.pinSerial`, input `pinSerial`
- [x] scheduler: pin + passada prévia; runner valida celular/plataforma
- [x] diálogo "Rodar em…" (linha e barra de seleção) + "Preso a" no detalhe
- [x] testes unitários + e2e

### Fase 3 — F2 prints e passo a passo (GI-App-Test)
- [x] GI-App-Test: gancho depois de cada passo, `GIAT_SHOTS`, `steps/NNNN.png`, teto
- [x] fazenda: opção `shots`, env `GIAT_SHOTS`, cópia de `steps/` separada, rota serve os prints
- [x] aba "Passo a passo (N)" no detalhe do caso: ir para a falha, "só ações com print", miniaturas lazy (lista simples: até ~200 prints por caso)
- [x] retenção de 7 dias
- [x] testes unitários + e2e (GI-App-Test simulado com passos)

### Fase 4 — Diálogo reorganizado (Avançado) e deploy
- [x] seção Avançado com resumo
- [x] bateria completa, deploy (com fila parada)

### Fase 5 — Robot (depois)
- [ ] listener de passos v2 com screencap; passos do output.xml na mesma aba
