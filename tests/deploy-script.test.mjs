import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

const source = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8')
const shell = '/bin/bash'
const script = 'scripts/deploy-loop-island-prod.sh'
const name = 'loop-island'
const secret = 'synthetic-env-file-only-0123456789'
const old = 'a'.repeat(64), fresh = 'b'.repeat(64)

// PATH에는 아래 대역과 필요한 파일 도구만 둔다. 실제 Git, Docker, curl, Node를 호출하지 않는다.
// 컨테이너의 ID는 변경되지 않는다. 각 조작 직후 이름과 실행 상태를 다음 호출에 넘긴다.
const mock = String.raw`#!/bin/bash
set -eu
event() { printf '%s\n' "$*" >> "$SIM/events"; }
reject() { printf '%s\n' "$*" >> "$SIM/unsafe"; exit 90; }
printf '%s\n' "$@" >> "$SIM/args"
for last in "$@"; do :; done
case "$0" in
  */git)
    case "$*" in
      'symbolic-ref --short HEAD') echo main ;;
      'status --porcelain --untracked-files=no') ;;
      'rev-parse --git-dir') echo .git ;;
      'pull --ff-only origin main') event pull ;;
      'rev-parse HEAD') echo "$REV" ;;
      'rev-parse FETCH_HEAD') if [[ $MODE == ahead ]]; then echo another-revision; else echo "$REV"; fi ;;
      "archive $REV "*)
        [[ " $* " == *' server '* && " $* " == *' public '* && " $* " != *' .env '* ]] || reject 'unsafe build paths'
        printf 'tracked-runtime-only\n' ;;
      *) reject "unknown git call: $1" ;;
    esac
    exit 0 ;;
  */curl)
    [[ " $* " == *' -H Host: code.lafamila.xyz '* ]] || reject 'wrong host'
    [[ $(cat "$SIM/$NEW") == 'loop-island true' ]] || reject 'candidate is not serving'
    case "$last" in
      http://127.0.0.1:3056/healthz)
        event health
        echo '{"ok":true}' ;;
      http://127.0.0.1:3056/api/account)
        event account
        if [[ $MODE == rollback ]]; then
          echo '{"configured":false,"account":null,"loginUrl":null,"revision":0,"progress":null}'
        else
          echo '{"configured":true,"account":null,"loginUrl":"https://code.lafamila.xyz/auth/login","revision":0,"progress":null}'
        fi ;;
      *) reject 'non-loopback or unrecognized probe' ;;
    esac
    exit 0 ;;
esac

case "$1" in
  info) ;;
  network) [[ "$*" == 'network inspect teddy-infra' ]] || reject 'network' ;;
  build)
    [[ $last == - && $(cat) == tracked-runtime-only ]] || reject 'build context'
    while [[ $# -gt 1 && $1 != --iidfile ]]; do shift; done
    [[ $1 == --iidfile && $2 == .git/*/image-id ]] || reject 'image ID destination'
    echo "$IMAGE" > "$2"
    event build ;;
  ps)
    for id in "$OLD" "$NEW"; do
      [[ -s "$SIM/$id" ]] || continue
      read -r container running < "$SIM/$id"
      case "$last" in
        volume=loop-island-saves) if [[ $running == true ]]; then echo "$id"; fi ;;
        name=*) IFS='=' read -r _ pattern <<< "$last"; if [[ /$container =~ $pattern ]]; then echo "$id"; fi ;;
        *) reject 'unknown listing' ;;
      esac
    done
    if [[ $last == volume=loop-island-saves && $MODE == writer ]]; then echo another-writer; fi ;;
  inspect)
    [[ -s "$SIM/$last" ]] || reject 'unknown container ID'
    read -r container running < "$SIM/$last"
    case "$*" in
      *xyz.lafamila.service*) if [[ $MODE == owner ]]; then echo someone-else; else echo loop-island; fi ;;
      *Mounts*)
        [[ $* == *'/app/.data'* && $* == *'{{.Type}}:{{.Name}}'* ]] || reject 'wrong mount inspection'
        if [[ $MODE == volume ]]; then echo volume:other; else echo volume:loop-island-saves; fi ;;
      *.State.Running*) echo "$running" ;;
      *.Name*) echo "/$container" ;;
      *.Config.Image*) echo loop-island:latest ;;
      *) reject 'unrestricted inspect' ;;
    esac ;;
  run)
    [[ " $* " == *' --rm '* && " $* " == *' --network none '* && $* == *"$IMAGE node server/preflight.mjs" ]] || reject 'unisolated preflight'
    event preflight
    if [[ $MODE == preflight ]]; then exit 1; fi ;;
  create)
    [[ $last == "$IMAGE" && " $* " == *' --name loop-island.candidate '* ]] || reject 'candidate identity'
    [[ " $* " == *' --label xyz.lafamila.service=loop-island '* ]] || reject 'service label'
    [[ " $* " == *' --network teddy-infra '* && " $* " == *' 127.0.0.1:3056:3056 '* ]] || reject 'network binding'
    [[ " $* " == *' type=volume,source=loop-island-saves,target=/app/.data '* ]] || reject 'save volume'
    [[ " $* " == *" --env-file $PWD/.env "* ]] || reject 'env file'
    echo 'loop-island.candidate false' > "$SIM/$NEW"
    event create
    echo "$NEW" ;;
  tag) [[ $2 == "$IMAGE" && $3 == loop-island:latest ]] || reject 'unknown image'; event tag ;;
  stop|rename|start|rm)
    id=$last
    if [[ $1 == rename ]]; then id=$2; fi
    [[ $id == "$OLD" || $id == "$NEW" ]] && [[ -s "$SIM/$id" ]] || reject 'unrelated container mutation'
    read -r container running < "$SIM/$id"
    who=old; other=$NEW
    if [[ $id == "$NEW" ]]; then who=new; other=$OLD; fi
    event "$1 $who"
    case "$1" in
      stop) running=false ;;
      rename) container=$3 ;;
      start)
        [[ $container == loop-island ]] || reject 'starting with incorrect name'
        if [[ ( $MODE == uncertain || $MODE == stopped ) && $id == "$NEW" ]]; then exit 1; fi
        if [[ -s "$SIM/$other" ]]; then
          read -r _ active < "$SIM/$other"
          [[ $active == false ]] || reject 'simultaneous SQLite writers'
        fi
        running=true ;;
      rm)
        [[ $running == false && " $* " != *' -v '* && " $* " != *' --volumes '* ]] || reject 'unsafe removal'
        if [[ $MODE == uncertain && $id == "$NEW" ]]; then exit 1; fi
        : > "$SIM/$id"
        exit 0 ;;
    esac
    echo "$container $running" > "$SIM/$id" ;;
  *) reject "unexpected Docker command: $1" ;;
esac
`

function simulate(t, mode) {
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'loop deploy-')))
  t.after(() => rmSync(repo, { recursive: true, force: true }))
  const sim = join(repo, 'sandbox')
  const bin = join(repo, 'bin')
  for (const dir of ['sandbox', 'bin', '.git', 'server', 'scripts', 'docs/deploy']) {
    mkdirSync(join(repo, dir), { recursive: true })
  }
  const template = 'docs/deploy/production.env.example'
  const env = source(template).replace(/^LOOP_ISLAND_OIDC_CLIENT_SECRET=$/m, 'LOOP_ISLAND_OIDC_CLIENT_SECRET=' + secret)
  assert.ok(env.includes(secret))
  for (const path of [script, template]) writeFileSync(join(repo, path), source(path))
  for (const path of ['Dockerfile', 'server/index.mjs']) writeFileSync(join(repo, path), '')
  writeFileSync(join(repo, '.env'), env, { mode: 0o600 })
  for (const command of ['git', 'docker', 'curl']) writeFileSync(join(bin, command), mock, { mode: 0o700 })
  for (const tool of ['dirname', 'awk', 'mkdir', 'cat', 'rmdir', 'rm', 'sleep']) {
    symlinkSync(existsSync('/bin/' + tool) ? '/bin/' + tool : '/usr/bin/' + tool, join(bin, tool))
  }
  for (const file of ['args', 'events', 'unsafe', fresh]) writeFileSync(join(sim, file), '')
  const existing = mode === 'reserved' ? name + '.previous' : name
  const running = mode !== 'stopped'
  writeFileSync(join(sim, old), mode === 'first' ? '' : existing + ' ' + running + '\n')

  const result = spawnSync(shell, [script], {
    cwd: repo, encoding: 'utf8', timeout: 12_000,
    env: {
      HOME: repo, TMPDIR: repo, PATH: bin, LOOP_ISLAND_READY_TIMEOUT: '1',
      SIM: sim, MODE: mode, OLD: old, NEW: fresh, IMAGE: 'sha256:' + 'd'.repeat(64), REV: 'c'.repeat(40),
    },
  })
  assert.ifError(result.error)
  assert.equal(result.signal, null)
  const read = file => readFileSync(join(sim, file), 'utf8').trim()
  assert.ok(![result.stdout, result.stderr, read('args')].some(s => s.includes(secret)), 'secret leaked to output or argv')
  assert.equal(read('unsafe'), '')
  assert.deepEqual(readdirSync(join(repo, '.git')), [], 'deployment lock leaked')
  assert.ok(readFileSync(join(repo, '.env'), 'utf8') === env, 'env file changed')
  return { status: result.status, error: result.stderr, events: read('events').split('\n'), old: read(old), fresh: read(fresh) }
}

const options = { skip: !existsSync(shell) && 'NAS deploy checks require Bash' }
for (const mode of ['first', 'update']) {
  test('mock NAS ' + mode + ' deployment verifies both routes before tagging or retiring a writer', options, t => {
    const run = simulate(t, mode)
    assert.equal(run.status, 0, run.error)
    assert.equal(run.old, '')
    assert.equal(run.fresh, name + ' true')
    assert.deepEqual(run.events, [
      'pull', 'build', 'preflight', 'create', ...(mode === 'update' ? ['stop old', 'rename old'] : []),
      'rename new', 'start new', 'health', 'account', 'tag', ...(mode === 'update' ? ['rm old'] : []),
    ])
  })
}

for (const [mode, reason] of Object.entries({
  owner: /unrelated/,
  volume: /mount differs/,
  writer: /Another running container/,
  reserved: /loop-island\.previous/,
})) {
  test('mock NAS rejects a conflict before replacing the running game (' + mode + ')', options, t => {
    const run = simulate(t, mode)
    assert.notEqual(run.status, 0)
    assert.match(run.error, reason)
    assert.ok(run.events.every(event => ['pull', 'build'].includes(event)))
    assert.equal(run.old, mode === 'reserved' ? name + '.previous true' : name + ' true')
    assert.equal(run.fresh, '')
  })
}

test('mock NAS refuses unpublished commits and leaves the running game untouched on preflight failure', options, t => {
  for (const mode of ['ahead', 'preflight']) {
    const run = simulate(t, mode)
    assert.notEqual(run.status, 0)
    assert.deepEqual(run.events, mode === 'ahead' ? ['pull'] : ['pull', 'build', 'preflight'])
    assert.equal(run.old, name + ' true')
    assert.equal(run.fresh, '')
  }
})

test('mock NAS preserves an intentionally stopped game if the new container fails to start', options, t => {
  const run = simulate(t, 'stopped')
  assert.notEqual(run.status, 0)
  assert.equal(run.old, name + ' false')
  assert.equal(run.fresh, '')
  assert.deepEqual(run.events.slice(-3), ['start new', 'rm new', 'rename old'])
})

test('mock NAS rolls back to the same container ID if the game is healthy but login is not configured', options, t => {
  const run = simulate(t, 'rollback')
  assert.notEqual(run.status, 0)
  assert.match(run.error, /Readiness timed out/)
  assert.ok(run.events.includes('health') && run.events.includes('account'))
  assert.ok(!run.events.includes('tag') && !run.events.includes('rm old'))
  assert.deepEqual(run.events.slice(-4), ['stop new', 'rm new', 'rename old', 'start old'])
  assert.equal(run.old, name + ' true')
  assert.equal(run.fresh, '')
})

test('mock NAS never restarts the previous writer if candidate removal is uncertain', options, t => {
  const run = simulate(t, 'uncertain')
  assert.notEqual(run.status, 0)
  assert.match(run.error, /Manual recovery needed/)
  assert.equal(run.old, name + '.previous false')
  assert.equal(run.fresh, name + ' false')
  assert.equal(run.events.at(-1), 'rm new')
  assert.ok(!run.events.includes('start old'))
})
