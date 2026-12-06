#!/usr/bin/env bash
# The repository's brand guard (principle 4.5, decision 0018).
#
# The plugin is a standalone product, so nothing in this tree names another product of ours. The check reads every
# tracked file and every file not yet added, and the paths too: a file called after a product names it as plainly as a
# line of code. The names are assembled from fragments, so this script carries none of them and needs no exemption.
#
#   scripts/check-brand.sh              check the tree
#   scripts/check-brand.sh --self-test  prove the check fails on a planted compound name and a planted path, passes a
#                                       word such as `prune` that merely contains the third name, and passes the tree

set -Eeuo pipefail

repo_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
# The fragments keep this file itself clean of the names it bans.
one="jel""ly"
two="to""qan"
three="ru""ne"
# The first two names are banned anywhere, because a compound or camelCase name still names the product. The third is
# banned at a word edge, because an ordinary word such as `prune` contains its letters. `_` is a word character in
# every language here, so the edge is any byte that is not a letter or a digit.
banned="${one}|${two}|(^|[^[:alnum:]])${three}s?([^[:alnum:]]|$)"

files() {
  git -C "$repo_root" ls-files -z --cached --others --exclude-standard
}

check() {
  local root="$1" path bad=0
  while IFS= read -r -d '' path; do
    case "$path" in
      node_modules/* | .cache/* | site/* | .git/* | *.woff2 | *.png | *.jpg | *.jpeg | *.gif | *.ico | *.pdf) continue ;;
    esac
    if printf '%s' "$path" | grep -q -i -E -- "$banned"; then
      printf '%s: the path names a product brand\n' "$path" >&2
      bad=1
    fi
    if grep -a -q -i -E -- "$banned" "$root/$path" 2>/dev/null; then
      printf '%s: names a product brand\n' "$path" >&2
      bad=1
    fi
  done < <(cd "$root" && files)
  return "$bad"
}

if [ "${1:-}" = "--self-test" ]; then
  # A compound name fails, even without a word edge before it.
  plant="$(mktemp -d "$repo_root/.brand-plant.XXXXXX")"
  trap 'rm -rf "$plant"' EXIT
  printf 'the hey%s name\n' "$one" >"$plant/compound.txt"
  if check "$repo_root"; then
    printf 'the guard passed a planted compound name\n' >&2
    exit 1
  fi
  rm -rf "$plant"

  # An ordinary word that contains the third name passes.
  plant="$(mktemp -d "$repo_root/.brand-plant.XXXXXX")"
  printf 'prune the list\n' >"$plant/clean.txt"
  if ! check "$repo_root"; then
    printf 'the guard failed on an ordinary word\n' >&2
    exit 1
  fi
  rm -rf "$plant"

  # A path that names a product fails, even when no file text does.
  plant="$(mktemp -d "$repo_root/.brand-plant.XXXXXX")"
  mkdir "$plant/${one}-path"
  printf 'clean\n' >"$plant/${one}-path/clean.txt"
  if check "$repo_root"; then
    printf 'the guard passed a planted path\n' >&2
    exit 1
  fi
  rm -rf "$plant"
  trap - EXIT

  if ! check "$repo_root"; then
    printf 'the guard fails on the tree\n' >&2
    exit 1
  fi
  printf 'the brand guard fails on a planted compound name and path, passes prune, and passes the tree\n'
  exit 0
fi

check "$repo_root"
