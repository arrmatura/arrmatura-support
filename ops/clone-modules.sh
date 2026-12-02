#!/usr/bin/env bash
#
# Usage: arrmatura-support clone-modules
#
# Clones the library checkouts missing from the libs folder (the one holding arrmatura-support, ~/Projects/libs).
# The list is hardcoded: add a line when a new library appears. Existing checkouts are left untouched.

set -eu

libs="$(dirname "$(cd "$(dirname "$0")/.." && pwd)")"

repos="
arrmatura/api-gmail
arrmatura/api-gmail-reader
arrmatura/api-google
arrmatura/api-mtproto
arrmatura/api-support
arrmatura/api-testing
arrmatura/api-youtube
arrmatura/arrmatura
arrmatura/arrmatura-books
arrmatura/arrmatura-brain
arrmatura/arrmatura-configs
arrmatura/arrmatura-host
arrmatura/arrmatura-markdown
arrmatura/arrmatura-meta
arrmatura/arrmatura-vibe
arrmatura/arrmatura-web
arrmatura/ultimus
arrmatura/ultimus-date
alitskevich/firebasis
arrmatura/arrmatura-support
"

for repo in $repos; do
  dest="$libs/${repo#*/}"
  if [ -d "$dest" ]; then
    echo "present: $dest"
  else
    git clone "https://github.com/$repo.git" "$dest"
    echo "cloned: $dest"
  fi
done
