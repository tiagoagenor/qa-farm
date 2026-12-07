#!/usr/bin/env bash
# supervisor.sh — mantém o painel (web) e o runner do QA Farm vivos. Sem sudo: roda pelo crontab do usuário.
#
#   scripts/ops/supervisor.sh start     # sobe o que estiver parado (é o que o cron chama a cada minuto)
#   scripts/ops/supervisor.sh stop      # para web, runner e tela ao vivo (os celulares continuam ligados)
#   scripts/ops/supervisor.sh restart
#   scripts/ops/supervisor.sh status
set -uo pipefail

REPO="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$REPO" || exit 1
[ -f .env ] || { echo "Falta $REPO/.env (rode scripts/ops/install.sh)" >&2; exit 1; }
set -a
# shellcheck disable=SC1091
. ./.env
set +a

export PATH="$HOME/node/bin:$HOME/android-sdk/platform-tools:$HOME/jdk/bin:/usr/local/bin:/usr/bin:/bin"
export ANDROID_HOME="${ANDROID_SDK_ROOT:-$HOME/android-sdk}" ANDROID_SDK_ROOT="${ANDROID_SDK_ROOT:-$HOME/android-sdk}"
export JAVA_HOME="${JAVA_HOME:-$HOME/jdk}" QAFARM_REPO_ROOT="$REPO" NODE_ENV=production

DATA="${QAFARM_DATA_DIR:-$HOME/qa-farm-data}"
LOGS="$DATA/logs"
RUN="$DATA/run"
PORT="${PORT:-3000}"
mkdir -p "$LOGS" "$RUN" "$DATA/state"

# uma ação por vez: o "start" do cron espera um restart (deploy) terminar em vez de subir um segundo web.
# Os processos iniciados não herdam a trava (9>&- em cada start); status só lê, não trava.
if [ "${1:-start}" != status ]; then
  exec 9>"$RUN/supervisor-acao.lock"
  flock -w 180 9 || { echo "supervisor ocupado (outra ação em andamento)" >&2; exit 1; }
fi

ts() { date -u +%Y-%m-%dT%H:%M:%SZ; }
log() { echo "[$(ts)] $*" >> "$LOGS/supervisor.log"; }

alive() { # $1 = pidfile, $2 = trecho esperado no comando
  local pid; pid=$(cat "$1" 2>/dev/null) || return 1
  [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null && tr '\0' ' ' < "/proc/$pid/cmdline" 2>/dev/null | grep -Eq -- "$2"
}

rotate_logs() { # mantém cada log com no máximo ~50 MB (preserva os últimos 10 MB)
  local f
  for f in "$LOGS"/*.log; do
    [ -f "$f" ] || continue
    if [ "$(stat -c %s "$f" 2>/dev/null || echo 0)" -gt 52428800 ]; then
      tail -c 10485760 "$f" > "$f.tmp" && cat "$f.tmp" > "$f" && rm -f "$f.tmp"
    fi
  done
}

start_web() {
  alive "$RUN/web.pid" "next-server|next start" && return 0
  # já existe um painel NOSSO ouvindo na porta (pid gravado errado): adota em vez de subir outro
  local p
  p=$(ss -ltnpH "sport = :$PORT" 2>/dev/null | grep -o 'pid=[0-9]*' | head -1 | cut -d= -f2)
  if [ -n "$p" ] && [ "$(ps -o user= -p "$p" 2>/dev/null)" = "$(id -un)" ] && tr '\0' ' ' < "/proc/$p/cmdline" 2>/dev/null | grep -Eq "next-server|next start"; then
    echo "$p" > "$RUN/web.pid"
    return 0
  fi
  # painel anterior ainda soltando a porta (restart): espera até 10 s
  for _ in $(seq 1 20); do ss -ltnH "sport = :$PORT" 2>/dev/null | grep -q . || break; sleep 0.5; done
  log "subindo web na porta $PORT"
  setsid nohup "$REPO/node_modules/.bin/next" start -H 0.0.0.0 -p "$PORT" >> "$LOGS/web.log" 2>&1 < /dev/null 9>&- &
  echo $! > "$RUN/web.pid"
}

runner_heartbeat_age() { # segundos desde o último heartbeat (999999 se não houver)
  local hb; hb=$(grep -o '"heartbeatAt": *"[^"]*"' "$DATA/state/runner.json" 2>/dev/null | sed 's/.*"\([^"]*\)"$/\1/')
  [ -n "$hb" ] || { echo 999999; return; }
  echo $(( $(date -u +%s) - $(date -u -d "$hb" +%s 2>/dev/null || echo 0) ))
}

start_runner() {
  if alive "$RUN/runner.pid" "runner.mjs"; then
    # vivo mas travado (sem heartbeat há 2 min) → reinicia
    if [ "$(runner_heartbeat_age)" -gt 120 ]; then
      log "runner sem heartbeat há $(runner_heartbeat_age)s — reiniciando"
    else
      return 0
    fi
  fi
  stop_runner # nenhum runner órfão (ex.: de antes de um reboot) pode continuar segurando a trava
  log "subindo runner"
  # a trava fica num fd do próprio node (exec), então o pid gravado é o do node e matar esse pid
  # solta a trava — com "flock … node" o pid era do flock e o node ficava órfão segurando a trava
  LOCK="$DATA/state/runner.flock" RUNNER="$REPO/dist/runner.mjs" setsid nohup bash -c \
    'exec 8>"$LOCK"; flock -n 8 || { echo "runner: trava ocupada"; exit 1; }; exec node "$RUNNER"' \
    >> "$LOGS/runner.log" 2>&1 < /dev/null 9>&- &
  echo $! > "$RUN/runner.pid"
}

stop_runner() { # para o runner do pid file e qualquer outro runner.mjs deste usuário (órfãos)
  local pids
  pids=$( { cat "$RUN/runner.pid" 2>/dev/null; pgrep -u "$(id -u)" -f "node $REPO/dist/runner.mjs"; } | sort -u)
  [ -z "$pids" ] && return 0
  kill $pids 2>/dev/null
  for _ in $(seq 1 20); do pgrep -u "$(id -u)" -f "node $REPO/dist/runner.mjs" > /dev/null || break; sleep 0.5; done
  pkill -9 -u "$(id -u)" -f "node $REPO/dist/runner.mjs" 2>/dev/null
  rm -f "$RUN/runner.pid"
}

start_screen() { # tela ao vivo (scrcpy no painel); se cair, o resto do painel segue igual
  alive "$RUN/screen.pid" "screen.mjs" && return 0
  [ -f "$REPO/dist/screen.mjs" ] || return 0
  log "subindo serviço de tela na porta ${QAFARM_SCREEN_PORT:-3001}"
  setsid nohup node "$REPO/dist/screen.mjs" >> "$LOGS/screen.log" 2>&1 < /dev/null 9>&- &
  echo $! > "$RUN/screen.pid"
}

start_gimock() { # GI-Mock (ambiente MOCK do GI-App-Test): só se QAFARM_GIMOCK_DIR estiver no .env
  [ -n "${QAFARM_GIMOCK_DIR:-}" ] && [ -f "$QAFARM_GIMOCK_DIR/server.js" ] || return 0
  alive "$RUN/gimock.pid" "server.js" && return 0
  log "subindo GI-Mock (porta ${QAFARM_GIMOCK_PORT:-?})"
  # roda com o .env do próprio GI-Mock (porta, Mongo, segredo), sem as variáveis do QA Farm
  cd "$QAFARM_GIMOCK_DIR" || return 0
  setsid nohup env -i HOME="$HOME" PATH="$PATH" NODE_ENV=production node server.js >> "$LOGS/gimock.log" 2>&1 < /dev/null 9>&- &
  echo $! > "$RUN/gimock.pid"
  cd "$REPO" || exit 1
}

stop_one() { # $1 = pidfile
  local pid; pid=$(cat "$1" 2>/dev/null) || return 0
  [ -n "$pid" ] || return 0
  kill -TERM "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null
  for _ in $(seq 1 20); do kill -0 "$pid" 2>/dev/null || break; sleep 0.5; done
  kill -KILL "-$pid" 2>/dev/null || kill -KILL "$pid" 2>/dev/null
  rm -f "$1"
}

status() {
  alive "$RUN/web.pid" "next-server|next start" && echo "web:    rodando (pid $(cat "$RUN/web.pid"), porta $PORT)" || echo "web:    parado"
  alive "$RUN/runner.pid" "runner.mjs" && echo "runner: rodando (pid $(cat "$RUN/runner.pid"), heartbeat há $(runner_heartbeat_age)s)" || echo "runner: parado"
  alive "$RUN/screen.pid" "screen.mjs" && echo "tela:   rodando (pid $(cat "$RUN/screen.pid"), porta ${QAFARM_SCREEN_PORT:-3001})" || echo "tela:   parado"
  [ -n "${QAFARM_GIMOCK_DIR:-}" ] || return 0
  alive "$RUN/gimock.pid" "server.js" && echo "gimock: rodando (pid $(cat "$RUN/gimock.pid"), porta ${QAFARM_GIMOCK_PORT:-?})" || echo "gimock: parado"
}

case "${1:-start}" in
  start) rotate_logs; start_web; start_runner; start_screen; start_gimock ;;
  stop) stop_one "$RUN/screen.pid"; stop_runner; stop_one "$RUN/web.pid"; log "parado" ;;
  restart) stop_one "$RUN/screen.pid"; stop_runner; stop_one "$RUN/web.pid"; start_web; start_runner; start_screen; start_gimock; log "reiniciado" ;;
  restart-gimock) stop_one "$RUN/gimock.pid"; start_gimock ;;
  status) status ;;
  *) echo "Uso: $0 start|stop|restart|restart-gimock|status" >&2; exit 1 ;;
esac
