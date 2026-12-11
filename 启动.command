#!/bin/zsh
# 双击这个文件启动先天易记录工具，并在浏览器里打开。关掉这个窗口就停止。
cd "$(dirname "$0")" || exit 1
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"

if ! command -v node >/dev/null 2>&1; then
  echo "没有找到 Node.js。请先安装：https://nodejs.org"
  read -r "?按回车键关闭"
  exit 1
fi

PORT="${PORT:-8317}"
export PORT

# 等服务起来后再打开浏览器。
(
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    if curl -s -o /dev/null "http://localhost:$PORT/"; then
      open "http://localhost:$PORT/"
      exit 0
    fi
    sleep 0.3
  done
) &

node server.js
