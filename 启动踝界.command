#!/bin/zsh
set -eu
cd "${0:A:h}"
umask 077
# No package installation is needed to run the included build.
node_bin=""
for candidate in "${commands[node]:-}" /opt/homebrew/bin/node /usr/local/bin/node "$HOME"/.nvm/versions/node/*/bin/node(NOn); do
  if [[ -n "$candidate" && -x "$candidate" ]] && "$candidate" --experimental-sqlite -e 'require("node:sqlite"); const [a,b]=process.versions.node.split(".").map(Number); if(a<22||a===22&&b<11)process.exit(1)' >/dev/null 2>&1; then
    node_bin="$candidate"
    break
  fi
done
if [[ -z "$node_bin" ]]; then
  print '请先安装 Node.js 22.11 或更高版本。建议使用 Node.js 24。'
  exit 1
fi
port="${PORT:-8787}"
url="http://127.0.0.1:$port"
if [[ -n "${AS_ORIGIN:-}" ]]; then url="$AS_ORIGIN"; fi
if [[ -z "${AS_ORIGIN:-}" ]] && /usr/bin/curl --noproxy '*' --max-time 2 -sf "$url/app.webmanifest" | /usr/bin/grep -q '"AnkleScope R4"'; then
  print "踝界服务已运行  $url"
  if [[ "${AS_NO_OPEN:-0}" != "1" ]]; then /usr/bin/open "$url"; fi
  exit 0
fi
print '请保持此窗口开启。按 Control + C 停止服务。'
print "训练端  $url"
print "康复师  $url/therapist?mode=clinic"
if [[ "${AS_NO_OPEN:-0}" != "1" ]]; then
  (
    for attempt in {1..30}; do
      if /usr/bin/curl --noproxy '*' --max-time 1 -sf "$url/app.webmanifest" | /usr/bin/grep -q '"AnkleScope R4"'; then
        /usr/bin/open "$url"
        break
      fi
      /bin/sleep 0.2
    done
  ) &
fi
exec "$node_bin" --experimental-sqlite server/start.mjs
