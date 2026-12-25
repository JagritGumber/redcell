# Source this. Keeps every toolchain and cache inside the repository.
NC_ROOT="${NC_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")/.." && pwd)}"
export NC_ROOT
export BLOOD_CACHE_DIR="$NC_ROOT/.cache/blood"
export BLOOD_CC="$NC_ROOT/scripts/wgpu-cc"
[ -d "$NC_ROOT/vendor/wgpu-small/lib" ] && _w=wgpu-small || _w=wgpu; export NC_WGPU="${NC_WGPU:-$NC_ROOT/vendor/$_w}"
export BUN_INSTALL_CACHE_DIR="$NC_ROOT/.cache/bun"
export CARGO_HOME="$NC_ROOT/.cache/cargo"
export TMPDIR="$NC_ROOT/.cache/tmp"
export PATH="$NC_ROOT/scripts/shims:$NC_ROOT/vendor/toolchain:${PATH//$NC_ROOT\/scripts\/shims:/}"
export BLOOD_PKG_CACHE="$NC_ROOT/.cache/blood-pkgs"
export RUSTUP_TOOLCHAIN=stable
