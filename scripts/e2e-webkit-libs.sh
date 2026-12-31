#!/usr/bin/env bash
# Gives Playwright's WebKit the libraries a newer Ubuntu no longer packages.
#
# Playwright ships an Ubuntu 24.04 WebKit build to releases it does not know
# (26.04, Mint 27), and `playwright install-deps` then fails on libicu74 and
# libxml2. This takes both from Ubuntu's signed 24.04 archive and puts them in
# the browser's own library folder: no sudo, no system package changes.
# Run it again after a Playwright bump, which downloads a new browser.
set -euo pipefail

cd "$(dirname "$0")/.."

KEYRING=/usr/share/keyrings/ubuntu-archive-keyring.gpg
LIBS=/usr/lib/x86_64-linux-gnu

die() { echo "e2e-webkit-libs: $*" >&2; exit 1; }

[ "$(uname -sm)" = "Linux x86_64" ] || die "only for Linux x86_64"

launcher=$(node -p 'require("@playwright/test").webkit.executablePath()')
browser=$(dirname "$launcher")
[ -x "$launcher" ] || die "no WebKit at $browser: run pnpm exec playwright install webkit"

missing() {
  local dir file
  for dir in "$browser"/minibrowser-{gtk,wpe}; do
    find "$dir" -type f \( -name '*.so*' -o -perm -u+x \) -print0 |
      while IFS= read -r -d '' file; do
        LD_LIBRARY_PATH="$dir/lib:$dir/sys/lib" ldd "$file" 2>/dev/null || true
      done
  done | awk '/not found/ { print $1 }' | sort -u
}

before=$(missing)
if [ -z "$before" ]; then
  echo "WebKit has every library it needs: $browser"
  exit 0
fi

other=$(grep -vE '^(libicu[a-z0-9]+\.so\.74|libxml2\.so\.2)$' <<<"$before" || true)
[ -z "$other" ] || die "install these with your package manager first:
$other"

command -v apt-get >/dev/null && command -v dpkg-deb >/dev/null || die "needs apt-get and dpkg-deb"
[ -r "$KEYRING" ] || die "needs $KEYRING (package ubuntu-keyring)"

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp"/{state/lists/partial,cache/archives/partial,debs,root}
touch "$tmp/status"
cat >"$tmp/noble.sources" <<EOF
Types: deb
URIs: http://archive.ubuntu.com/ubuntu
Suites: noble noble-updates noble-security
Components: main
Architectures: amd64
Signed-By: $KEYRING
EOF

# A private apt root: signatures are checked, the system's own lists stay as they are.
noble_apt() {
  apt-get -qq \
    -o Dir::Etc::sourcelist="$tmp/noble.sources" -o Dir::Etc::sourceparts=/dev/null \
    -o Dir::Etc::preferences=/dev/null -o Dir::Etc::preferencesparts=/dev/null \
    -o Dir::State="$tmp/state" -o Dir::State::status="$tmp/status" -o Dir::Cache="$tmp/cache" \
    -o APT::Update::Error-Mode=any "$@"
}
noble_apt update
(cd "$tmp/debs" && noble_apt download libicu74 libxml2)
for deb in "$tmp"/debs/*.deb; do dpkg-deb -x "$deb" "$tmp/root"; done

for dir in "$browser"/minibrowser-{gtk,wpe}; do
  cp -a "$tmp/root$LIBS"/lib{icudata,icui18n,icuuc}.so.74* "$tmp/root$LIBS"/libxml2.so.2* "$dir/sys/lib/"
done

after=$(missing)
[ -z "$after" ] || die "still missing:
$after"
echo "WebKit has every library it needs: $browser"
