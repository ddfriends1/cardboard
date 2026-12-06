#!/bin/zsh
# 맥 앱 실행/빌드 도우미.
# 이 맥에는 아직 정식 지원되지 않는 macOS 27 SDK가 함께 깔려 있어 링크가 실패하므로,
# 현재 macOS 버전에 맞는 SDK가 있으면 그것을 쓰도록 SDKROOT를 정해 준다.
[ -f "$HOME/.cargo/env" ] && source "$HOME/.cargo/env"
if [ -z "$SDKROOT" ]; then
  major=$(sw_vers -productVersion | cut -d. -f1)
  for base in /Applications/Xcode.app/Contents/Developer/Platforms/MacOSX.platform/Developer/SDKs /Library/Developer/CommandLineTools/SDKs; do
    if [ -d "$base/MacOSX$major.sdk" ]; then export SDKROOT="$base/MacOSX$major.sdk"; break; fi
  done
fi
exec npx tauri "$@"
