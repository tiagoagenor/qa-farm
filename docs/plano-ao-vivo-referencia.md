# Plano: "Ao vivo × referência" (comparar uma fila rodando com outra)

Versão 1 (2026-12-04), depois da crítica do especialista em análise de testes e de UX. Feito em 2026-12-04.

## O que é

Enquanto uma fila (B) roda, ela é comparada com uma fila de referência (A) em uma tela própria
(`/filas/[id]/ao-vivo`) que se atualiza sozinha: duas linhas que se cruzam, barras para cima (começou a falhar)
e para baixo (corrigido), e a lista das divergências mais recentes.

## Decisões

### Quando escolher a referência
- **Na criação** (opcional): campo "Comparar com" na seção Avançado, já preenchido com a fila anterior do mesmo
  projeto/ambiente com mais casos em comum; dá para trocar ou escolher "Nenhuma". O resumo do Avançado mostra
  "· compara com {fila}".
- **No meio da execução**: botão "Ao vivo" no detalhe da fila. Sem referência, a tela abre com a sugestão em
  destaque ("Usar {fila}") e "Escolher outra…" (mesmo modal do Comparar).
- Pode trocar a qualquer momento: o gráfico é recalculado do zero a partir dos casos, nada se perde.
- Dado: `Queue.baselineId` (opcional) + comando `set_queue_baseline`.

### Comparação justa (o ponto central)
As filas rodam em ordens diferentes e em vários celulares. Comparar "% concluído de A" com "% concluído de B"
faz as linhas se cruzarem sem mudança real. Por isso a comparação é **pareada por caso**:
- X = casos de B já decididos (passou/falhou) **que também estão decididos em A**, na ordem em que B terminou.
- Linha B = falhas acumuladas de B nesses casos; linha A (tracejada) = falhas de A **nos mesmos casos**.
- B acima de A = neste trecho B está pior que A. Cruzamento marcado com ◆ ("B passou A no caso 87").
- Barras por bloco de 10 casos: ▲ começaram a falhar (vermelho), ▼ corrigidos (verde).
- Casos só em B (novos), só em A (removidos) e inconclusivos (infra, configuração, cancelado) ficam **fora das
  linhas**, em contadores ao lado.

### Repetições (retry)
- Vale o **resultado final** (igual ao Comparar de hoje): passou na repetição = aprovado na linha, mas ganha
  marcador oco âmbar ◌ e entra no KPI "Instáveis".
- **Falha provisória**: falhou na 1ª tentativa e ainda vai repetir → não entra na linha nem nas barras até
  decidir (senão as barras sobem e depois somem). Aparece no feed como "aguardando repetição".
- Selo de instabilidade pelo tipo de aparelho (`deviceKind`): falhou no emulador e passou no físico/BrowserStack
  = **"instável – emulador"** (sinal da fazenda, não do app); falhou também no físico = regressão **confirmada**.
- Aviso fixo se A e B têm tentativas extras / "repetir em físico" diferentes.

### Avisos para não tirar conclusão errada
- Projeto diferente: não deixa escolher. Ambiente, plataforma ou versão do app diferente: aviso no topo.
- Menos de 5 casos pareados: "Aguardando casos em comum (3/5)". Menos de 30% dos casos em comum: aviso sugerindo
  outra referência. Sempre mostrar "184 de 296 pareados".
- Várias regressões com o mesmo erro (`group`): "10 começaram a falhar · 2 causas".

### Tela (1400px)
```
← Fila                                           [⇄ Trocar referência] [Comparação completa]
Ao vivo × referência   ● Rodando 62% · atualiza a cada 5 s
[ A (referência): nome · data · HML · ✓ ]  vs  [ B (esta fila): nome · data · HML · ▶ 62% ]
[Começaram a falhar 7 ▲] [Corrigidos 3 ▼] [Instáveis 4 ◌] [Pareados 184/296] [Faltam 112]
┌ Falhas acumuladas nos mesmos casos ───────────────┬ Divergências recentes ──┐
│  ── B   ‐‐ A   ◆ cruzamento   ◌ passou na repetição│ ▲ caso X       12 s     │
│  área entre as linhas: vermelha se B>A, verde B<A  │ ▼ caso Y       40 s     │
├ Saldo por bloco de 10 casos ──────────────────────┤ ◌ caso Z       1 min    │
│  ▲ começaram a falhar  ▼ corrigidos                │ (clique abre o caso)    │
└───────────────────────────────────────────────────┴─────────────────────────┘
```
- Gráfico em SVG feito à mão (como o Sparkline das Máquinas): sem biblioteca nova, tema claro/escuro já funciona.
- Atualiza a cada 5 s enquanto B roda (pausa com a aba escondida); X fixo no total de B, Y só cresce (sem pulos).
- Acessível: linhas sólida/tracejada, ▲/▼/◆/◌ além da cor; `aria-label` com o resumo; link "ver como tabela".

## Checklist

### Fase 1 — modelo
- [x] `Queue.baselineId`, input do create_queue, comando `set_queue_baseline` (valida mesmo projeto)
- [x] núcleo `live-compare.ts`: série pareada, cruzamentos, blocos de 10, falha provisória, instável por tipo
- [x] casar casos também pela plataforma (fila Android + iPhone "cada caso nos dois")
- [x] sugestão de referência (mesmo projeto/ambiente, mais casos em comum)
- [x] testes unitários (ordem embaralhada não cria cruzamento falso; provisória; instável; sem par)

### Fase 2 — tela
- [x] rota `/filas/[id]/ao-vivo` + API
- [x] cabeçalho A×B, KPIs, gráfico de linhas, barras, feed, estados vazios e avisos
- [x] botão "Ao vivo" no detalhe da fila; "Comparar com" no Avançado do diálogo de criação

### Fase 3 — testes e deploy
- [x] e2e (escolher referência na criação e no meio; gráfico e feed aparecem)
- [ ] bateria completa, deploy com fila parada (autorizado: "quando finalizar pode subir")

## Junto (pedido de 2026-12-04)
- [x] Link "Vídeo e logs no BrowserStack" também na lista da fila, ao lado do print (botão "BS")
- [x] "Repetir falhas em": caixas separadas Celular físico / BrowserStack (padrão: as duas; nenhuma = qualquer
  celular). `QueueOptions.retryOn` (ausente = os dois); a espera de 10 min só conta tipos ativos na fazenda.
