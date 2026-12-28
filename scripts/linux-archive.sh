#!/usr/bin/env bash
# Run as a regular user inside the pinned extracted Chromium source tree.
# Arguments are the project root and a directory containing the offline toolchain.
set -euo pipefail
repo="$(realpath "$1")"
packages="$(realpath "$2")"
test -f chrome/VERSION
test -f "$repo/core/revision.json"
python3 "$repo/scripts/chromium.py" --src . --patch-only
mkdir -p third_party/llvm-build/Release+Asserts third_party/rust-toolchain third_party/node/linux build/linux/debian_bullseye_amd64-sysroot buildtools/linux64 out/Orla
(cd "$packages" && sha256sum -c "$repo/core/toolchain.sha256")
tar xJf "$packages/clang.tar.xz" -C third_party/llvm-build/Release+Asserts
printf '%s\n' 'llvmorg-24-init-17044-gc3223914-1' >third_party/llvm-build/Release+Asserts/cr_build_revision
tar xJf "$packages/rust.tar.xz" -C third_party/rust-toolchain
tar xJf "$packages/sysroot.tar.xz" -C build/linux/debian_bullseye_amd64-sysroot
tar xzf "$packages/node.tar.gz" -C third_party/node/linux
unzip -qo "$packages/gn.zip" gn -d buildtools/linux64
chmod +x buildtools/linux64/gn
cp "$repo/core/args.gn" out/Orla/args.gn
buildtools/linux64/gn gen out/Orla
ninja -C out/Orla -j "${JOBS:-4}" chrome
