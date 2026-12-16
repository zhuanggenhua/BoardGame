#!/usr/bin/env bash
set -euo pipefail

CONTAINER_NAME="${BG_GAME_SERVER_CONTAINER:-boardgame-game-server}"
THRESHOLD_PERCENT="${BG_GAME_SERVER_CPU_THRESHOLD:-${BG_GAME_SERVER_CPU_RESTART_THRESHOLD:-80}}"
SAMPLE_COUNT="${BG_GAME_SERVER_CPU_SAMPLE_COUNT:-3}"
SAMPLE_INTERVAL_SECONDS="${BG_GAME_SERVER_CPU_SAMPLE_INTERVAL_SECONDS:-20}"
COOLDOWN_SECONDS="${BG_GAME_SERVER_CPU_RESTART_COOLDOWN_SECONDS:-600}"
FEEDBACK_COOLDOWN_SECONDS="${BG_GAME_SERVER_CPU_FEEDBACK_COOLDOWN_SECONDS:-600}"
LOG_SINCE="${BG_GAME_SERVER_CPU_LOG_SINCE:-10m}"
EVIDENCE_DIR="${BG_GAME_SERVER_CPU_EVIDENCE_DIR:-./logs/game-server-cpu-watch}"
EVIDENCE_RETENTION_DAYS="${BG_GAME_SERVER_CPU_EVIDENCE_RETENTION_DAYS:-7}"
EVIDENCE_CLEANUP_STAMP="${BG_GAME_SERVER_CPU_EVIDENCE_CLEANUP_STAMP:-/tmp/boardgame-game-server-cpu-watch.last-cleanup}"
HISTORY_LOG="${BG_GAME_SERVER_CPU_HISTORY_LOG:-$EVIDENCE_DIR/restart-history.log}"
STATE_FILE="${BG_GAME_SERVER_CPU_STATE_FILE:-/tmp/boardgame-game-server-cpu-watch.last-restart}"
FEEDBACK_STATE_FILE="${BG_GAME_SERVER_CPU_FEEDBACK_STATE_FILE:-/tmp/boardgame-game-server-cpu-watch.last-feedback}"
LOCK_FILE="${BG_GAME_SERVER_CPU_LOCK_FILE:-/tmp/boardgame-game-server-cpu-watch.lock}"
ENABLE_RESTART="${BG_GAME_SERVER_CPU_WATCH_RESTART:-0}"
ENABLE_FEEDBACK="${BG_GAME_SERVER_CPU_FEEDBACK:-1}"
FEEDBACK_URL="${BG_GAME_SERVER_CPU_FEEDBACK_URL:-http://127.0.0.1/internal/feedback/system}"
FEEDBACK_TOKEN="${BG_GAME_SERVER_CPU_FEEDBACK_TOKEN:-${INTERNAL_FEEDBACK_TOKEN:-}}"
ENABLE_CPU_PROFILE="${BG_GAME_SERVER_CPU_PROFILE:-1}"
CPU_PROFILE_DURATION_SECONDS="${BG_GAME_SERVER_CPU_PROFILE_DURATION_SECONDS:-8}"
CPU_PROFILE_TIMEOUT_SECONDS="${BG_GAME_SERVER_CPU_PROFILE_TIMEOUT_SECONDS:-20}"
HOST_ID="${BG_GAME_SERVER_CPU_HOST_ID:-$(hostname 2>/dev/null || echo unknown-host)}"
ENVIRONMENT="${BG_GAME_SERVER_CPU_ENVIRONMENT:-production}"
CPU_PROFILE_INSPECTOR_PORT=9229
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CPU_PROFILE_HELPER="$SCRIPT_DIR/capture-node-cpu-profile.mjs"

usage() {
  cat <<'EOF'
Usage:
  BG_GAME_SERVER_CPU_WATCH_RESTART=1 bash scripts/deploy/watch-game-server-cpu.sh

Environment:
  BG_GAME_SERVER_CONTAINER                 container name, default boardgame-game-server
  BG_GAME_SERVER_CPU_THRESHOLD             sustained CPU percent threshold, default 80
  BG_GAME_SERVER_CPU_RESTART_THRESHOLD     legacy alias for threshold
  BG_GAME_SERVER_CPU_SAMPLE_COUNT          sample count, default 3
  BG_GAME_SERVER_CPU_SAMPLE_INTERVAL_SECONDS sample interval, default 20
  BG_GAME_SERVER_CPU_RESTART_COOLDOWN_SECONDS cooldown after restart, default 600
  BG_GAME_SERVER_CPU_FEEDBACK_COOLDOWN_SECONDS cooldown after feedback, default 600
  BG_GAME_SERVER_CPU_EVIDENCE_DIR          evidence output dir, default ./logs/game-server-cpu-watch
  BG_GAME_SERVER_CPU_HISTORY_LOG           append-only decision log, default $BG_GAME_SERVER_CPU_EVIDENCE_DIR/restart-history.log
  BG_GAME_SERVER_CPU_WATCH_RESTART         set to 1 to actually restart; default 0 only records evidence
  BG_GAME_SERVER_CPU_FEEDBACK              set to 0 to disable internal feedback; default 1
  BG_GAME_SERVER_CPU_FEEDBACK_URL          internal feedback URL, default http://127.0.0.1/internal/feedback/system
  BG_GAME_SERVER_CPU_FEEDBACK_TOKEN        internal feedback token; defaults to INTERNAL_FEEDBACK_TOKEN
  BG_GAME_SERVER_CPU_PROFILE               set to 0 to skip V8 CPU profile capture; default 1
  BG_GAME_SERVER_CPU_PROFILE_DURATION_SECONDS V8 CPU profile duration before restart, default 8
  BG_GAME_SERVER_CPU_PROFILE_TIMEOUT_SECONDS hard capture timeout, default 20
  BG_GAME_SERVER_CPU_HOST_ID               stable machine identifier; default hostname
  BG_GAME_SERVER_CPU_ENVIRONMENT            deployment environment label; default production
  Inspector 由 Node 外部调试信号在容器 loopback 的默认端口 9229 打开
EOF
}

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  usage
  exit 0
fi

timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$EVIDENCE_DIR"
prune_old_evidence() {
  if ! [[ "$EVIDENCE_RETENTION_DAYS" =~ ^[0-9]+$ ]] || (( EVIDENCE_RETENTION_DAYS <= 0 )); then
    return 0
  fi
  local now_ts last_ts=0
  now_ts="$(date +%s)"
  if [[ -f "$EVIDENCE_CLEANUP_STAMP" ]]; then
    last_ts="$(cat "$EVIDENCE_CLEANUP_STAMP" 2>/dev/null || echo 0)"
  fi
  if [[ "$last_ts" =~ ^[0-9]+$ ]] && (( now_ts - last_ts < 21600 )); then
    return 0
  fi
  printf '%s\n' "$now_ts" >"$EVIDENCE_CLEANUP_STAMP" 2>/dev/null || true
  find "$EVIDENCE_DIR" -maxdepth 1 -type f -name '*-*.txt' -mtime +"$EVIDENCE_RETENTION_DAYS" -delete 2>/dev/null || true
}
prune_old_evidence
evidence_file="$EVIDENCE_DIR/$timestamp-$CONTAINER_NAME.txt"
last_decision="unknown"
last_reason="unknown"
last_restarted="no"
cpu_profile_status="not_attempted"
cpu_profile_file=""
profile_started_at=""
profile_finished_at=""

json_escape() {
  local value="${1:-}"
  value="${value//\\/\\\\}"
  value="${value//\"/\\\"}"
  value="${value//$'\n'/\\n}"
  value="${value//$'\r'/\\r}"
  value="${value//$'\t'/\\t}"
  printf '%s' "$value"
}

record_decision() {
  local decision="$1"
  local reason="$2"
  local restarted="$3"
  last_decision="$decision"
  last_reason="$reason"
  last_restarted="$restarted"
  local average="${average_cpu:-n/a}"
  local high="${high_samples:-n/a}"
  local samples="${SAMPLE_COUNT:-n/a}"
  local line
  line="$(printf '%s container=%s decision=%s restarted=%s reason=%q averageCpu=%s highSamples=%s/%s threshold=%s evidence=%s' \
    "$timestamp" "$CONTAINER_NAME" "$decision" "$restarted" "$reason" "$average" "$high" "$samples" "$THRESHOLD_PERCENT" "$evidence_file")"
  printf '%s\n' "$line" >>"$HISTORY_LOG"
  {
    echo
    echo "# decision"
    printf '%s\n' "$line"
  } >>"$evidence_file"
}

capture_slow_ai_window() {
  local label="$1" since="$2" until="$3"
  local -a pipeline_status=(0 0 0)
  {
    echo "## slow AI decisions and recoveries: $label"
    echo "logsSince=$since logsUntil=$until"
    if command -v timeout >/dev/null 2>&1; then
      # Docker adds UTC timestamps even when the application logger uses local time.
      timeout 5 docker logs --timestamps --since "$since" --until "$until" "$CONTAINER_NAME" 2>&1 \
        | grep -F -e 'online-ai-slow-decision' -e 'online-ai-slow-recovery' | tail -n 50 \
        || pipeline_status=("${PIPESTATUS[@]}")
      if (( pipeline_status[0] != 0 || pipeline_status[1] > 1 || pipeline_status[2] != 0 )); then
        echo "logWindowStatus=read_failed status=${pipeline_status[*]}"
      elif (( pipeline_status[1] == 1 )); then
        echo 'logWindowStatus=no_slow_ai_records'
      else
        echo 'logWindowStatus=captured'
      fi
    else
      echo 'logWindowStatus=timeout_command_missing'
    fi
    echo
  } >>"$evidence_file"
}

capture_decision_lifecycle() {
  local until="$1"
  local -a decision_log_status=(0 0 0)
  {
    echo '## recent AI decision lifecycle (bounded lookback)'
    echo "logsSince=${decision_lookback_started_at} logsUntil=${until}"
    if command -v timeout >/dev/null 2>&1; then
      timeout 5 docker logs --timestamps --since "$decision_lookback_started_at" --until "$until" "$CONTAINER_NAME" 2>&1 \
        | grep -F 'online-ai-decision-lifecycle' | tail -n 100 \
        || decision_log_status=("${PIPESTATUS[@]}")
      if (( decision_log_status[0] != 0 || decision_log_status[1] > 1 || decision_log_status[2] != 0 )); then
        echo "decisionLogStatus=read_failed status=${decision_log_status[*]}"
      elif (( decision_log_status[1] == 1 )); then
        echo 'decisionLogStatus=no_records'
      else
        echo 'decisionLogStatus=captured'
      fi
    else
      echo 'decisionLogStatus=timeout_command_missing'
    fi
    echo
  } >>"$evidence_file"
}

capture_high_cpu_root_cause_evidence() {
  {
    echo
    echo "# high CPU root-cause evidence"
    echo "captureId=$capture_id"
    echo "diagnosticContract=trigger-condition-and-process-snapshot-only"
    echo "note=This section is not a root cause by itself. It preserves process/thread/container evidence so the next incident can be diagnosed instead of only restarted."
    echo
  } >>"$evidence_file"

  capture_slow_ai_window 'sustained CPU samples' "$sampling_started_at" "$sampling_finished_at"
  capture_decision_lifecycle "$sampling_finished_at"

  local host_pid
  echo "## host process identity" >>"$evidence_file"
  host_pid="$(docker inspect --format '{{.State.Pid}}' "$CONTAINER_NAME" 2>/dev/null || true)"
  if [[ -n "$host_pid" && "$host_pid" != "0" ]]; then
    {
      echo "hostPid=$host_pid"
      ps -o pid,ppid,pcpu,pmem,stat,etime,args -p "$host_pid" 2>&1 || true
      echo
      echo "## host thread snapshot"
      ps -L -o pid,tid,pcpu,pmem,stat,etime,comm -p "$host_pid" 2>&1 || true
      echo
      echo "## host /proc status"
      cat "/proc/$host_pid/status" 2>&1 || true
      echo
      echo "## host /proc sched"
      cat "/proc/$host_pid/sched" 2>&1 || true
      echo
      echo "## host /proc limits"
      cat "/proc/$host_pid/limits" 2>&1 || true
      echo
      echo "## host /proc cgroup"
      cat "/proc/$host_pid/cgroup" 2>&1 || true
      echo
      echo "## host fd sample"
      ls -la "/proc/$host_pid/fd" 2>&1 | head -200 || true
      echo
    } >>"$evidence_file"
  else
    echo "hostPid=unavailable" >>"$evidence_file"
  fi

  {
    echo "## container process snapshot"
    docker exec "$CONTAINER_NAME" sh -lc '
      echo "# pid1 cmdline";
      tr "\000" " " </proc/1/cmdline 2>/dev/null || true;
      echo;
      echo "# pid1 status";
      cat /proc/1/status 2>/dev/null || true;
      echo;
      echo "# pid1 sched";
      cat /proc/1/sched 2>/dev/null || true;
      echo;
      echo "# pid1 limits";
      cat /proc/1/limits 2>/dev/null || true;
      echo;
      echo "# pid1 cgroup";
      cat /proc/1/cgroup 2>/dev/null || true;
      echo;
      echo "# thread status sample";
      for task in /proc/1/task/*; do
        tid="${task##*/}";
        echo "## tid=$tid";
        grep -E "^(Name|State|Pid|PPid|Threads|voluntary_ctxt_switches|nonvoluntary_ctxt_switches):" "$task/status" 2>/dev/null || true;
        cat "$task/stat" 2>/dev/null || true;
      done;
      echo;
      echo "# open fd sample";
      ls -la /proc/1/fd 2>/dev/null | head -200 || true;
      echo;
      echo "# process list";
      ps -eo pid,ppid,pcpu,pmem,stat,etime,args 2>/dev/null || ps 2>/dev/null || true;
    ' 2>&1 || true
  } >>"$evidence_file"
}

capture_v8_cpu_profile() {
  {
    echo
    echo "## V8 CPU profile"
    echo "profileEnabled=$ENABLE_CPU_PROFILE"
    echo "profileDurationSeconds=$CPU_PROFILE_DURATION_SECONDS"
    echo "profileTimeoutSeconds=$CPU_PROFILE_TIMEOUT_SECONDS"
    echo "profileInspectorPort=$CPU_PROFILE_INSPECTOR_PORT"
  } >>"$evidence_file"

  if [[ "$ENABLE_CPU_PROFILE" != "1" ]]; then
    cpu_profile_status="disabled"
    echo "cpuProfileStatus=$cpu_profile_status" >>"$evidence_file"
    return 0
  fi
  if [[ ! "$CPU_PROFILE_DURATION_SECONDS" =~ ^[1-9][0-9]*$ ]] || [[ ! "$CPU_PROFILE_TIMEOUT_SECONDS" =~ ^[1-9][0-9]*$ ]]; then
    cpu_profile_status="invalid_configuration"
    echo "cpuProfileStatus=$cpu_profile_status" >>"$evidence_file"
    return 0
  fi
  if [[ ! -f "$CPU_PROFILE_HELPER" ]]; then
    cpu_profile_status="helper_missing"
    echo "cpuProfileStatus=$cpu_profile_status helper=$CPU_PROFILE_HELPER" >>"$evidence_file"
    return 0
  fi
  if ! command -v timeout >/dev/null 2>&1; then
    cpu_profile_status="timeout_command_missing"
    echo "cpuProfileStatus=$cpu_profile_status" >>"$evidence_file"
    return 0
  fi

  local remote_helper="/tmp/boardgame-cpu-profile-$timestamp.mjs"
  local remote_profile="/tmp/boardgame-cpu-profile-$timestamp.cpuprofile"
  local local_profile="$EVIDENCE_DIR/$timestamp-$CONTAINER_NAME.cpuprofile"
  local duration_ms=$((CPU_PROFILE_DURATION_SECONDS * 1000))

  if ! docker cp "$CPU_PROFILE_HELPER" "$CONTAINER_NAME:$remote_helper" >>"$evidence_file" 2>&1; then
    cpu_profile_status="helper_copy_failed"
    echo "cpuProfileStatus=$cpu_profile_status" >>"$evidence_file"
    return 0
  fi

  # The Inspector is only opened on the container loopback interface. The process is restarted
  # immediately after this bounded capture, so the debugger cannot remain available externally.
  if ! docker exec "$CONTAINER_NAME" node -e '
const pid = Number(process.argv[1]);
if (!Number.isInteger(pid) || pid <= 0 || typeof process._debugProcess !== "function") process.exit(2);
process._debugProcess(pid);
' 1 >>"$evidence_file" 2>&1; then
    cpu_profile_status="inspector_activation_failed"
    echo "cpuProfileStatus=$cpu_profile_status" >>"$evidence_file"
    docker exec "$CONTAINER_NAME" rm -f "$remote_helper" >>"$evidence_file" 2>&1 || true
    return 0
  fi

  profile_started_at="$(date -u +%Y-%m-%dT%H:%M:%S.%3NZ)"
  echo "profileCaptureStartedAt=$profile_started_at" >>"$evidence_file"
  if ! timeout "$CPU_PROFILE_TIMEOUT_SECONDS" docker exec "$CONTAINER_NAME" node "$remote_helper" \
    --duration-ms "$duration_ms" \
    --inspector-port "$CPU_PROFILE_INSPECTOR_PORT" \
    --output "$remote_profile" >>"$evidence_file" 2>&1; then
    cpu_profile_status="capture_failed_or_timed_out"
    echo "cpuProfileStatus=$cpu_profile_status" >>"$evidence_file"
    docker exec "$CONTAINER_NAME" rm -f "$remote_helper" "$remote_profile" >>"$evidence_file" 2>&1 || true
    return 0
  fi
  profile_finished_at="$(date -u +%Y-%m-%dT%H:%M:%S.%3NZ)"
  echo "profileCaptureFinishedAt=$profile_finished_at" >>"$evidence_file"
  if ! docker cp "$CONTAINER_NAME:$remote_profile" "$local_profile" >>"$evidence_file" 2>&1; then
    cpu_profile_status="profile_copy_failed"
    echo "cpuProfileStatus=$cpu_profile_status" >>"$evidence_file"
    docker exec "$CONTAINER_NAME" rm -f "$remote_helper" "$remote_profile" >>"$evidence_file" 2>&1 || true
    return 0
  fi

  cpu_profile_status="captured"
  cpu_profile_file="$local_profile"
  {
    echo "cpuProfileStatus=$cpu_profile_status"
    echo "cpuProfileFile=$cpu_profile_file"
  } >>"$evidence_file"
  docker exec "$CONTAINER_NAME" rm -f "$remote_helper" "$remote_profile" >>"$evidence_file" 2>&1 || true
}

report_high_cpu_feedback() {
  local now_epoch="$1"
  local decision="${last_decision:-unknown}"
  local reason="${last_reason:-unknown}"
  local restarted="${last_restarted:-no}"

  if [[ "$ENABLE_FEEDBACK" != "1" ]]; then
    echo "[watch-game-server-cpu] internal feedback disabled" >>"$evidence_file"
    return 0
  fi
  if ! command -v curl >/dev/null 2>&1; then
    echo "[watch-game-server-cpu] curl not found; internal feedback skipped" >>"$evidence_file"
    return 0
  fi
  if [[ -z "$FEEDBACK_TOKEN" ]]; then
    echo "[watch-game-server-cpu] INTERNAL_FEEDBACK_TOKEN missing; internal feedback skipped" >>"$evidence_file"
    return 0
  fi

  local last_feedback_epoch
  if [[ -f "$FEEDBACK_STATE_FILE" ]]; then
    last_feedback_epoch="$(cat "$FEEDBACK_STATE_FILE" 2>/dev/null || echo 0)"
  else
    last_feedback_epoch=0
  fi
  if [[ "$last_feedback_epoch" =~ ^[0-9]+$ ]] && (( now_epoch - last_feedback_epoch < FEEDBACK_COOLDOWN_SECONDS )); then
    echo "[watch-game-server-cpu] internal feedback cooldown active; skipped" >>"$evidence_file"
    return 0
  fi

  local severity="high"
  if [[ "$decision" == "restart-failed" ]]; then
    severity="critical"
  fi

  local host_name
  host_name="$(hostname 2>/dev/null || echo unknown-host)"
  local content="[system][infra-cpu-watch] environment=${ENVIRONMENT} host=${HOST_ID} game-server CPU sustained high: average=${average_cpu}% highSamples=${high_samples}/${SAMPLE_COUNT} threshold=${THRESHOLD_PERCENT}% decision=${decision} restarted=${restarted}"
  local incident_key="infra-cpu-watch:${ENVIRONMENT}:${HOST_ID}:${CONTAINER_NAME}:${THRESHOLD_PERCENT}"
  local profile_evidence="process_thread_snapshot_in_evidence_file"
  if [[ "$cpu_profile_status" == "captured" ]]; then
    profile_evidence="process_thread_snapshot_and_v8_cpu_profile"
  fi
  local state_snapshot
  state_snapshot="{\"timestamp\":\"$(json_escape "$timestamp")\",\"host\":\"$(json_escape "$host_name")\",\"hostId\":\"$(json_escape "$HOST_ID")\",\"environment\":\"$(json_escape "$ENVIRONMENT")\",\"container\":\"$(json_escape "$CONTAINER_NAME")\",\"thresholdPercent\":${THRESHOLD_PERCENT},\"averageCpu\":${average_cpu},\"highSamples\":${high_samples},\"sampleCount\":${SAMPLE_COUNT},\"sampleIntervalSeconds\":${SAMPLE_INTERVAL_SECONDS},\"decision\":\"$(json_escape "$decision")\",\"reason\":\"$(json_escape "$reason")\",\"restarted\":\"$(json_escape "$restarted")\",\"rootCauseStatus\":\"not_determined_by_cpu_watch\",\"rootCauseEvidence\":\"$(json_escape "$profile_evidence")\",\"cpuProfileStatus\":\"$(json_escape "$cpu_profile_status")\",\"cpuProfileFile\":\"$(json_escape "$cpu_profile_file")\",\"evidenceFile\":\"$(json_escape "$evidence_file")\"}"
  local action_log="environment=${ENVIRONMENT}; hostId=${HOST_ID}; evidence=${evidence_file}; history=${HISTORY_LOG}; logsSince=${LOG_SINCE}; restartCooldownSeconds=${COOLDOWN_SECONDS}; feedbackCooldownSeconds=${FEEDBACK_COOLDOWN_SECONDS}; rootCauseStatus=not_determined_by_cpu_watch; rootCauseEvidence=${profile_evidence}; cpuProfileStatus=${cpu_profile_status}; cpuProfileFile=${cpu_profile_file}"
  local payload_file="$EVIDENCE_DIR/$timestamp-$CONTAINER_NAME-feedback.json"

  cat >"$payload_file" <<EOF
{
  "content": "$(json_escape "$content")",
  "source": "infra-cpu-watch",
  "type": "bug",
  "severity": "$severity",
  "status": "open",
  "autoReportKind": "cpu-sustained-high",
  "incidentKey": "$(json_escape "$incident_key")",
  "gameName": "infra",
  "contactInfo": "system:infra-cpu-watch",
  "actionLog": "$(json_escape "$action_log")",
  "stateSnapshot": "$(json_escape "$state_snapshot")",
  "diagnosticPacket": {
    "schemaVersion": 1,
    "captureId": "${capture_id}",
    "capturedAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
    "source": "server",
    "collectionStatus": "partial",
    "replayability": "unreplayable",
    "missingFields": []
  },
  "clientContext": {
    "route": "host-cpu-watch",
    "mode": "$(json_escape "${ENVIRONMENT}")",
    "gameId": "infra",
    "environment": "$(json_escape "${ENVIRONMENT}")",
    "hostId": "$(json_escape "${HOST_ID}")"
  },
  "errorContext": {
    "source": "infra-cpu-watch",
    "name": "cpu-sustained-high",
    "message": "$(json_escape "$reason")"
  }
}
EOF

  if curl -fsS --max-time 10 \
    -H 'Content-Type: application/json' \
    -H "X-Internal-Feedback-Token: $FEEDBACK_TOKEN" \
    -X POST "$FEEDBACK_URL" \
    --data-binary "@$payload_file" >>"$evidence_file" 2>&1; then
    printf '%s\n' "$now_epoch" >"$FEEDBACK_STATE_FILE"
    echo "[watch-game-server-cpu] internal feedback reported: $FEEDBACK_URL" >>"$evidence_file"
  else
    echo "[watch-game-server-cpu] internal feedback failed: $FEEDBACK_URL payload=$payload_file" >>"$evidence_file"
  fi
}

if command -v flock >/dev/null 2>&1; then
  exec 9>"$LOCK_FILE"
  if ! flock -n 9; then
    echo "[watch-game-server-cpu] another watch process is running; lock=$LOCK_FILE" >&2
    exit 0
  fi
fi

if ! command -v docker >/dev/null 2>&1; then
  echo "[watch-game-server-cpu] docker command not found" >&2
  record_decision "error" "docker_command_not_found" "no"
  exit 1
fi

if ! docker inspect "$CONTAINER_NAME" >/dev/null 2>&1; then
  echo "[watch-game-server-cpu] container not found: $CONTAINER_NAME" >&2
  record_decision "error" "container_not_found" "no"
  exit 1
fi

cpu_samples=()
high_samples=0

{
  echo "# game-server CPU watch"
  echo "timestamp=$timestamp"
  echo "container=$CONTAINER_NAME"
  echo "thresholdPercent=$THRESHOLD_PERCENT"
  echo "sampleCount=$SAMPLE_COUNT"
  echo "sampleIntervalSeconds=$SAMPLE_INTERVAL_SECONDS"
  echo "restartEnabled=$ENABLE_RESTART"
  echo "feedbackEnabled=$ENABLE_FEEDBACK"
  echo "feedbackUrl=$FEEDBACK_URL"
  echo
} >>"$evidence_file"

decision_lookback_started_at="$(date -u -d '5 minutes ago' +%Y-%m-%dT%H:%M:%SZ)"
sampling_started_at="$(date -u +%Y-%m-%dT%H:%M:%S.%3NZ)"
for ((i = 1; i <= SAMPLE_COUNT; i += 1)); do
  raw_stats="$(docker stats --no-stream --format '{{.CPUPerc}} {{.MemUsage}} {{.PIDs}}' "$CONTAINER_NAME")"
  cpu_percent="$(printf '%s\n' "$raw_stats" | awk '{ gsub(/%/, "", $1); print $1 }')"
  cpu_samples+=("$cpu_percent")
  awk -v cpu="$cpu_percent" -v threshold="$THRESHOLD_PERCENT" 'BEGIN { exit !(cpu + 0 >= threshold + 0) }' && high_samples=$((high_samples + 1))
  printf '[watch-game-server-cpu] sample=%s/%s cpu=%s%% raw="%s"\n' "$i" "$SAMPLE_COUNT" "$cpu_percent" "$raw_stats" | tee -a "$evidence_file"
  if [[ "$i" -lt "$SAMPLE_COUNT" ]]; then
    sleep "$SAMPLE_INTERVAL_SECONDS"
  fi
done
sampling_finished_at="$(date -u +%Y-%m-%dT%H:%M:%S.%3NZ)"

average_cpu="$(printf '%s\n' "${cpu_samples[@]}" | awk '{ sum += $1; count += 1 } END { if (count == 0) print "0"; else printf "%.2f", sum / count }')"

{
  echo
  echo "# host snapshot"
  uptime || true
  free -m || true
  df -h || true
  echo
  echo "# docker stats snapshot"
  docker stats --no-stream --format 'table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.PIDs}}' 2>/dev/null || true
  echo
  echo "# docker ps"
  docker ps || true
  echo
  echo "# docker inspect"
  docker inspect --format 'status={{.State.Status}} oomKilled={{.State.OOMKilled}} restartCount={{.RestartCount}} startedAt={{.State.StartedAt}} finishedAt={{.State.FinishedAt}}' "$CONTAINER_NAME"
  echo
  echo "# docker top"
  docker top "$CONTAINER_NAME" 2>&1 || true
  echo
  echo "# recent logs"
  docker logs --since "$LOG_SINCE" "$CONTAINER_NAME" 2>&1 || true
} >>"$evidence_file"

if [[ "$high_samples" -lt "$SAMPLE_COUNT" ]]; then
  record_decision "ok" "sustained_high_cpu_not_confirmed" "no"
  echo "[watch-game-server-cpu] OK: sustained high CPU not confirmed; highSamples=$high_samples/$SAMPLE_COUNT averageCpu=$average_cpu% evidence=$evidence_file"
  exit 0
fi

capture_id="cpu-$(printf '%s' "${ENVIRONMENT}:${HOST_ID}:${CONTAINER_NAME}:${THRESHOLD_PERCENT}:${timestamp}:$$" | sha256sum | awk '{print $1}')"
capture_high_cpu_root_cause_evidence

now_epoch="$(date +%s)"
if [[ -f "$STATE_FILE" ]]; then
  last_restart_epoch="$(cat "$STATE_FILE" 2>/dev/null || echo 0)"
else
  last_restart_epoch=0
fi

if [[ "$last_restart_epoch" =~ ^[0-9]+$ ]] && (( now_epoch - last_restart_epoch < COOLDOWN_SECONDS )); then
  record_decision "cooldown" "high_cpu_but_restart_cooldown_active" "no"
  report_high_cpu_feedback "$now_epoch"
  echo "[watch-game-server-cpu] HIGH but cooldown active: averageCpu=$average_cpu% highSamples=$high_samples/$SAMPLE_COUNT evidence=$evidence_file"
  exit 0
fi

if [[ "$ENABLE_RESTART" != "1" ]]; then
  record_decision "dry-run" "high_cpu_confirmed_but_restart_disabled" "no"
  report_high_cpu_feedback "$now_epoch"
  echo "[watch-game-server-cpu] HIGH dry-run: set BG_GAME_SERVER_CPU_WATCH_RESTART=1 to restart; averageCpu=$average_cpu% evidence=$evidence_file"
  exit 2
fi

capture_v8_cpu_profile
if [[ "$cpu_profile_status" == "captured" ]]; then
  capture_slow_ai_window 'V8 profile' "$profile_started_at" "$profile_finished_at"
fi
capture_decision_lifecycle "$(date -u +%Y-%m-%dT%H:%M:%S.%3NZ)"

echo "[watch-game-server-cpu] HIGH: restarting $CONTAINER_NAME; averageCpu=$average_cpu% evidence=$evidence_file"
if ! docker restart "$CONTAINER_NAME" >>"$evidence_file" 2>&1; then
  record_decision "restart-failed" "docker_restart_failed_after_high_cpu" "no"
  report_high_cpu_feedback "$now_epoch"
  echo "[watch-game-server-cpu] restart failed: $CONTAINER_NAME; evidence=$evidence_file" >&2
  exit 1
fi
printf '%s\n' "$now_epoch" >"$STATE_FILE"
record_decision "restarted" "sustained_high_cpu" "yes"
report_high_cpu_feedback "$now_epoch"
echo "[watch-game-server-cpu] restarted $CONTAINER_NAME"
