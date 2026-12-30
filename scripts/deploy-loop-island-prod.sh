#!/usr/bin/env bash
# Deploy the main branch of lafamila/loop-island-mono-node on Synology.
set -Eeuo pipefail

usage() {
  cat <<'HELP'
Usage: scripts/deploy-loop-island-prod.sh [--dry-run | --help]

Copy docs/deploy/production.env.example to .env, fill in the OhAuth secret.
--dry-run validates an existing env file and prints the plan offline.
It also works without a .env file in a fresh checkout.

Optional settings in the calling shell:
  LOOP_ISLAND_ENV_FILE        <checkout>/.env
  LOOP_ISLAND_DOCKER_NETWORK  teddy-infra
  LOOP_ISLAND_HOST_PORT       3056 (127.0.0.1 only)
  LOOP_ISLAND_VOLUME          loop-island-saves (mounted at /app/.data)
  LOOP_ISLAND_READY_TIMEOUT   90 (seconds)
HELP
}

die() { printf 'Loop Island: %s\n' "$*" >&2; exit 1; }
log() { printf '\n==> %s\n' "$*"; }

repo=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)
env_file=${LOOP_ISLAND_ENV_FILE:-"$repo/.env"}
[[ $env_file == /* ]] || env_file="$PWD/$env_file"
template="$repo/docs/deploy/production.env.example"
network=${LOOP_ISLAND_DOCKER_NETWORK:-teddy-infra}
port=${LOOP_ISLAND_HOST_PORT:-3056}
volume=${LOOP_ISLAND_VOLUME:-loop-island-saves}
timeout=${LOOP_ISLAND_READY_TIMEOUT:-90}
name=loop-island
image=loop-island:latest
base="http://127.0.0.1:$port"
old='' candidate='' lock=''
running=false cutover=false committed=false

# Read Docker KEY=value lines as data. Never source .env or log its values.
check_env() {
  [[ -f $env_file && -r $env_file ]] || die "Missing or unreadable env file: $env_file"
  awk '
    function bad(key) {
      print "Invalid production setting: " key
      failed=1
      exit 1
    }
    { sub(/\r$/, "") }
    /^[[:space:]]*(#|$)/ {next}
    {
      if (!match($0, /^[A-Z][A-Z0-9_]*=/)) bad("line " FNR)
      key=substr($0,1,RLENGTH-1)
      value=substr($0,RLENGTH+1)
      if (NR==FNR) { expected[key]=value; next }
      if (!(key in expected)) bad("unknown key on line " FNR)
      if (seen[key]++) bad(key " (duplicate)")
      if (key=="LOOP_ISLAND_OIDC_CLIENT_SECRET") {
        if (value=="" || value ~ /[[:space:]"\047]/ || value ~ /^(replace_with_|<)/) bad(key)
      } else if (key=="AUTH_HTTP_TIMEOUT_MS" || key=="LOOP_ISLAND_OIDC_TRANSACTION_TTL_SECONDS") {
        if (value !~ /^[1-9][0-9]*$/ || value+0 > (key=="AUTH_HTTP_TIMEOUT_MS" ? 30000 : 600)) bad(key)
      } else if (value!=expected[key]) bad(key)
    }
    END { if (!failed) for (key in expected) if (!(key in seen)) bad(key " (missing)") }
  ' "$template" "$env_file" >&2 || die 'Check docs/deploy/production.env.example'
}

lookup() {
  docker ps -aq --no-trunc --filter "name=^/${1//./\\.}$"
}

check_previous() {
  local reserved occupied owner source mounted writers
  for reserved in "$name.previous" "$name.candidate"; do
    occupied=$(lookup "$reserved")
    [[ -z $occupied ]] || die "Inspect existing $reserved before retrying"
  done
  old=$(lookup "$name")
  if [[ -n $old ]]; then
    owner=$(docker inspect -f '{{index .Config.Labels "xyz.lafamila.service"}}' "$old")
    if [[ -z $owner || $owner == '<no value>' ]]; then
      # The original README used an unlabelled loop-island:local container.
      source=$(docker inspect -f '{{.Config.Image}}' "$old")
      [[ $source == loop-island:local || $source == "$image" ]] || die "Unrecognized container $name"
    elif [[ $owner != loop-island ]]; then
      die "Refusing to replace unrelated container $name"
    fi
    mounted=$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/app/.data"}}{{.Type}}:{{.Name}}{{end}}{{end}}' "$old")
    [[ $mounted == "volume:$volume" ]] || die "Existing /app/.data mount differs from volume $volume"
    running=$(docker inspect -f '{{.State.Running}}' "$old")
  fi
  writers=$(docker ps -q --no-trunc --filter "volume=$volume")
  [[ -z $writers || $writers == "$old" ]] || die "Another running container is using $volume"
}

# Always operate on the IDs captured by this run. Never remove a data volume.
finish() {
  local rc=$? restored=true
  trap - EXIT
  trap '' INT TERM HUP
  set +e
  if ! "$committed"; then
    if [[ -n $candidate ]]; then
      if [[ $(docker inspect -f '{{.State.Running}}' "$candidate") == true ]]; then
        docker stop -t 30 "$candidate" >/dev/null
      fi
      docker rm -f "$candidate" >/dev/null || restored=false
    fi
    if "$cutover" && "$restored" && [[ -n $old ]]; then
      log "Restoring previous container $name"
      if [[ $(docker inspect -f '{{.Name}}' "$old") != "/$name" ]]; then
        docker rename "$old" "$name" || restored=false
      fi
      if "$running" && "$restored"; then docker start "$old" >/dev/null || restored=false; fi
    fi
    "$restored" || printf 'Manual recovery needed. Inspect old=%s candidate=%s volume=%s\n' "$old" "$candidate" "$volume" >&2
  fi
  rm -f "$lock/image-id"
  rmdir "$lock"
  exit "$rc"
}

wait_for_ready() {
  local deadline=$((SECONDS + timeout)) status account
  local -a probe=(-q --noproxy '*' -fsS --max-time 3 -H 'Host: code.lafamila.xyz')
  while ((SECONDS < deadline)); do
    [[ $(docker inspect -f '{{.State.Running}}' "$candidate") == true ]] || die 'New container stopped before readiness'
    if status=$(curl "${probe[@]}" "$base/healthz" 2>/dev/null) && [[ $status == '{"ok":true}' ]] &&
       account=$(curl "${probe[@]}" "$base/api/account" 2>/dev/null) &&
       [[ $account == *'"configured":true,'* && $account == *'"loginUrl":"https://code.lafamila.xyz/auth/login"'* ]]; then
      return
    fi
    sleep 1
  done
  die "Readiness timed out at $base/healthz or /api/account"
}

main() {
  local dry=false tool dirty revision built
  if (($#)); then
    (($# == 1)) || { usage >&2; exit 2; }
    case $1 in
      --dry-run) dry=true ;;
      -h|--help) usage; return ;;
      *) usage >&2; exit 2 ;;
    esac
  fi
  [[ $port =~ ^[1-9][0-9]{0,4}$ ]] && ((port <= 65535)) || die 'Invalid LOOP_ISLAND_HOST_PORT'
  [[ $timeout =~ ^[1-9][0-9]{0,3}$ ]] || die 'Invalid LOOP_ISLAND_READY_TIMEOUT'
  [[ $volume =~ ^[a-zA-Z0-9][a-zA-Z0-9_.-]+$ ]] || die 'Invalid LOOP_ISLAND_VOLUME'
  [[ $network =~ ^[a-zA-Z0-9][a-zA-Z0-9_.-]+$ && $network != host && $network != none ]] ||
    die 'Invalid LOOP_ISLAND_DOCKER_NETWORK'
  if "$dry"; then
    if [[ -e $env_file || -n ${LOOP_ISLAND_ENV_FILE:-} ]]; then
      check_env
      printf 'Production env passed local validation: %s\n' "$env_file"
    else
      printf 'Missing %s. Copy docs/deploy/production.env.example and set LOOP_ISLAND_OIDC_CLIENT_SECRET before deployment.\n' "$env_file"
    fi
    printf '%s\n' "DRY RUN: $repo" \
      "Verify clean main, network $network and git pull --ff-only origin main" \
      "Build tracked runtime files and preflight --env-file $env_file" \
      "Preserve $volume:/app/.data and replace $name on 127.0.0.1:$port:3056" \
      "Check $base/healthz and /api/account for https://code.lafamila.xyz (timeout ${timeout}s)" \
      "Tag $image on success or restore the previous container on failure."
    return
  fi

  for tool in git docker curl awk; do command -v "$tool" >/dev/null || die "Missing command: $tool"; done
  cd "$repo"
  [[ -f Dockerfile && -f server/index.mjs && -f $template ]] || die 'Not a Loop Island checkout'
  [[ -f $env_file && -r $env_file ]] || die "Provision the production env file: $env_file"
  [[ $(git symbolic-ref --short HEAD) == main ]] || die 'Deploy from main'
  dirty=$(git status --porcelain --untracked-files=no)
  [[ -z $dirty ]] || die 'Tracked files have local changes'
  lock="$(git rev-parse --git-dir)/loop-island-deploy.lock"
  mkdir "$lock" || die "Deployment lock exists or cannot be created: $lock"
  trap finish EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM HUP

  log 'Check Docker and update main'
  docker info >/dev/null
  docker network inspect "$network" >/dev/null
  git pull --ff-only origin main
  revision=$(git rev-parse HEAD)
  [[ $revision == "$(git rev-parse FETCH_HEAD)" ]] || die 'Local main contains unpublished commits'
  check_env

  log "Build $revision"
  git archive "$revision" Dockerfile .dockerignore package.json public server |
    docker build --iidfile "$lock/image-id" -
  built=$(cat "$lock/image-id")
  [[ -n $built ]] || die 'Build did not return an image ID'
  check_previous
  local -a settings=(--env-file "$env_file" --mount "type=volume,source=$volume,target=/app/.data")
  log 'Check OhAuth settings, web assets and SQLite access offline'
  docker run --rm --network none "${settings[@]}" "$built" node server/preflight.mjs
  candidate=$(docker create --name "$name.candidate" --label xyz.lafamila.service=loop-island \
    --label "org.opencontainers.image.revision=$revision" --init --restart unless-stopped \
    --network "$network" "${settings[@]}" -p "127.0.0.1:$port:3056" "$built")
  [[ -n $candidate ]] || die 'Container creation did not return an ID'

  log 'Switch containers and check the game and login settings'
  cutover=true
  if [[ -n $old ]]; then
    if "$running"; then docker stop -t 30 "$old" >/dev/null; fi
    docker rename "$old" "$name.previous"
  fi
  docker rename "$candidate" "$name"
  docker start "$candidate" >/dev/null
  wait_for_ready
  docker tag "$built" "$image"
  committed=true
  if [[ -n $old ]]; then
    docker rm "$old" >/dev/null || die "New version is ready. Review the stopped $name.previous container."
  fi
  log "Loop Island ready at $base/healthz ($revision)"
}

main "$@"
