#!/usr/bin/env bash
# libNativeWrapper.so is linked against libayatana-appindicator3, which this machine does not have.
# Fetches Arch's own packages into .cache and copies the five libraries to $1. Nothing is installed.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/../../../scripts/env.sh"
D="$NC_ROOT/.cache/ayatana"; mkdir -p "$D/x" "$1"
while read -r sum file; do
  [ -f "$D/$file" ] || curl -fsSL -o "$D/$file" "https://archive.archlinux.org/packages/${file:0:1}/$(sed -E 's/-[^-]+-[^-]+-[^-]+$//' <<<"$file")/$file"
  echo "$sum  $D/$file" | sha256sum -c --quiet
  tar -C "$D/x" --zstd -xf "$D/$file"
done <"$(dirname "${BASH_SOURCE[0]}")/tray-libs.sha256"
for so in libayatana-appindicator3.so.1 libayatana-indicator3.so.7 libayatana-ido3-0.4.so.0 libdbusmenu-glib.so.4 libdbusmenu-gtk3.so.4; do
  cp -L "$D/x/usr/lib/$so" "$1/$so"
done
