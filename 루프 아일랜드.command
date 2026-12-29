#!/bin/zsh
# Finder에서 여는 로컬 실행기. 터미널을 닫거나 Ctrl+C로 종료한다.
set -eu
cd -- "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null || ! node -e 'process.exit(Number(process.versions.node.split(".")[0])<24?1:0)'; then
  versions=("$HOME"/.nvm/versions/node/v24.*/bin(N/om))
  if (( ${#versions} )); then
    export PATH="${versions[1]}:$PATH"
  fi
fi
if ! command -v npm >/dev/null || ! node -e 'process.exit(Number(process.versions.node.split(".")[0])<24?1:0)'; then
  print '루프 아일랜드를 시작하려면 Node.js 24 이상이 필요해요.'
  exit 1
fi
print ''
print '   Loop Island  ·  루프 아일랜드'
print '   브라우저에서 아래에 표시되는 게임 주소를 여세요.'
print '   종료하려면 이 창에서 Ctrl+C를 누르세요.'
print ''
if [[ ! -f .env && -z "${LOOP_ISLAND_OIDC_CLIENT_SECRET:-}" && -f ../auth-api-nest/dist/app.module.js && -d ../auth-api-nest/node_modules/pg ]] && command -v postgres >/dev/null && command -v initdb >/dev/null; then
  print '   임시 OhAuth 체험판입니다. 종료 시 계정과 진행 기록이 지워져요.'
  print '   기록을 이 기기에 계속 보관하려면 터미널에서 npm run dev로 실행하세요.'
  print ''
  exec node scripts/test-workspace-auth.mjs --play
fi
exec node --env-file-if-exists=.env server/index.mjs
