#!/bin/zsh
set -eu
cd "${0:A:h}"
port="${PORT:-8787}"
if [[ ! "$port" =~ '^[0-9]{1,5}$' ]]; then print '端口无效'; exit 1; fi
if ! /usr/bin/curl --noproxy '*' -sf --max-time 2 "http://127.0.0.1:$port/app.webmanifest" | /usr/bin/grep -q '"AnkleScope R4"'; then
  print '请先双击「启动踝界.command」，保持服务运行。'
  exit 1
fi
adb_path="${commands[adb]:-}"
if [[ -z "$adb_path" && -x "$HOME/Library/Android/sdk/platform-tools/adb" ]]; then
  adb_path="$HOME/Library/Android/sdk/platform-tools/adb"
fi
if [[ -x "$adb_path" ]] && [[ "$("$adb_path" -d get-state 2>/dev/null || true)" == "device" ]]; then
  "$adb_path" -d reverse --no-rebind "tcp:$port" "tcp:$port" || {
    print '未覆盖已有的端口映射。请检查 adb -d reverse --list。'
    exit 1
  }
  print "USB 端口已映射。安卓 Chrome 打开 http://localhost:$port/ 。"
  print "测试结束可运行 adb -d reverse --remove tcp:$port"
else
  print '打开安卓开发者选项和 USB 调试，使用数据线连接 Mac，确认本机授权。'
  print '电脑 Chrome 打开 chrome://inspect/#devices，勾选 Discover USB devices。'
  print "点 Port forwarding，左栏填 $port，右栏填 127.0.0.1:$port ，启用并点 Done。"
  print "安卓 Chrome 打开 http://localhost:$port/ ，或扫描康复师工作台的邀请二维码。"
  print '测试结束关闭端口转发和 USB 调试。'
fi
