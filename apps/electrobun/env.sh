# Source this. Keeps Hutch (Electrobun's build tool), its downloads and its HOME inside the repository.
source "$(dirname "${BASH_SOURCE[0]}")/../../scripts/env.sh"
export HUTCH_HOME="$NC_ROOT/.cache/hutch" HOME="$NC_ROOT/.cache/hutch-home" CI=1
export XDG_CACHE_HOME="$HOME/.cache" XDG_DATA_HOME="$HOME/.local/share" XDG_CONFIG_HOME="$HOME/.config" XDG_STATE_HOME="$HOME/.local/state"
mkdir -p "$HUTCH_HOME" "$HOME"
