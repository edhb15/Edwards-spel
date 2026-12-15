#!/bin/sh
# Kopierar spelen från EoJ-spel hit (games/<spel>/ och shared/), så att världen kör sina egna kopior.
# Kör igen när ett spel har ändrats i EoJ-spel:
#
#   tools/sync-eoj-games.sh [sökväg till EoJ-spel]      (standard: ../EoJ-spel bredvid det här repot)
#
# Bara filer som är incheckade i EoJ-spel kopieras. Spelen som bara finns här (Skrämma läraren,
# Palmera Bay) rörs inte.
set -eu

ROOT=$(cd "$(dirname "$0")/.." && pwd)
SRC=$(cd "${1:-$ROOT/../EoJ-spel}" && pwd)
git -C "$SRC" rev-parse --verify -q HEAD >/dev/null || { echo "Hittar inget EoJ-spel-repo i $SRC" >&2; exit 1; }
cd "$ROOT"

# Ta bort de gamla kopiorna först, så att filer som tagits bort i EoJ-spel försvinner även här.
for dir in $(git -C "$SRC" ls-tree -d --name-only HEAD games/); do
  rm -rf "$dir"
done
rm -rf shared

git -C "$SRC" archive HEAD games shared | tar -x --exclude='.DS_Store' -f -
echo "Kopierade spelen från EoJ-spel $(git -C "$SRC" rev-parse --short HEAD)"
