#!/usr/bin/env bash
#
# Usage: arrmatura-support check-paths [<pathspec>...]
#
# Fails when a file of the current git repo names the workspace (the folder that holds libs/) by its place on this
# machine: its absolute path, or the same from ~, $HOME or ${HOME}. Such a path breaks once the workspace moves, or on
# another machine. A script finds a sibling from its own path; a doc names it from the repo root, `../../libs/x`.
# It reads the tracked files and the new ones git does not ignore. A pathspec narrows them: ':!data/log.json' leaves one out.

set -u

workspace="$(cd -P "$(dirname "$0")" && cd -P ../../.. && pwd)" || exit 1
literal() { printf '%s' "$1" | sed 's/[][\.*^$+?(){}|]/\\&/g'; }

places="$(literal "$workspace")"
case "$workspace" in
  "$HOME"/*) places="$places|(~|[\$]HOME|[\$][{]HOME[}])$(literal "${workspace#"$HOME"}")" ;;
esac

git grep -nIE --untracked -e "($places)([^[:alnum:]_-]|\$)" -- "$@"
case $? in
  0) echo "❌ the lines above hardcode where the workspace lives: name the path relative to the repo root" >&2; exit 1 ;;
  1) exit 0 ;;
  *) echo "❌ git grep cannot search $PWD" >&2; exit 1 ;;
esac
