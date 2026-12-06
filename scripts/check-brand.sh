#!/usr/bin/env bash
# The repository's brand guard (principle 4.5, decision 0018).
#
# The plugin is a standalone product, so nothing in this tree names another product of ours. The check reads every
# tracked file and every file not yet added, and the paths too: a file called after a product names it as plainly as a
# line of code. The names are assembled from fragments, so this script carries none of them and needs no exemption.
#
#   scripts/check-brand.sh              check the tree
#   scripts/check-brand.sh --self-test  prove the check fails on a planted name and passes the tree

set -Eeuo pipefail

repo_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
# The fragments keep this file itself clean of the names it bans.
one="jel""ly"
two="to""qan"
three="ru""ne"
# A name is banned at a word edge, so an ordinary word that merely contains its letters still passes. `_` is a word
# character in every language here, so the edge is any byte that is not a letter or a digit.
banned="(^|[^[:alnum:]])(${one}|${two}|${three}s?)([^[:alnum:]]|$)"

files() {
  git -C "$repo_root" ls-files -z --cached --others --exclude-standard
}

check() {
  local root="$1" path bad=0
  while IFS= read -r -d '' path; do
    case "$path" in
      node_modules/* | .cache/* | site/* | .git/*) continue ;;
    esac
    if printf '%s' "$path" | grep -q -i -E -- "$banned"; then
      printf '%s: the path names a product brand\n' "$path" >&2
      bad=1
    fi
    if grep -I -q -i -E -- "$banned" "$root/$path" 2>/dev/null; then
      printf '%s: names a product brand\n' "$path" >&2
      bad=1
    fi
  done < <(cd "$root" && files)
  return "$bad"
}

if [ "${1:-}" = "--self-test" ]; then
  plant="$(mktemp "$repo_root/.brand-plant.XXXXXX")"
  trap 'rm -f "$plant"' EXIT
  printf 'the %s name\n' "$one" >"$plant"
  if check "$repo_root"; then
    printf 'the guard passed a planted name\n' >&2
    exit 1
  fi
  rm -f "$plant"
  trap - EXIT
  if ! check "$repo_root"; then
    printf 'the guard fails on the tree\n' >&2
    exit 1
  fi
  printf 'the brand guard fails on a planted name and passes the tree\n'
  exit 0
fi

check "$repo_root"
