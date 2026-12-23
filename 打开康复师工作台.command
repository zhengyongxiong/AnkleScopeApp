#!/bin/zsh
set -eu
cd "${0:A:h}"
port="${PORT:-8787}"
url="http://127.0.0.1:$port"
if ! /usr/bin/curl --noproxy '*' --max-time 2 -sf "$url/app.webmanifest" | /usr/bin/grep -q '"AnkleScope R4"'; then
  print '请先双击「启动踝界.command」，保持服务运行。'
  exit 1
fi
file="${AS_DATA:-$PWD/.private}/therapist.txt"
if [[ -s "$file" ]]; then
  print '请将本机打开的康复师密钥粘贴到登录页。请勿发送给训练者或出现在投屏中。'
  if [[ "${AS_NO_OPEN:-0}" != "1" ]]; then /usr/bin/open -t "$file"; fi
else
  print '请使用启动该服务时提供的 THERAPIST_KEY 登录。'
fi
if [[ "${AS_NO_OPEN:-0}" != "1" ]]; then /usr/bin/open "$url/therapist?mode=clinic"; fi
