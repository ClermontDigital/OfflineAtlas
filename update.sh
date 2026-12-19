#!/bin/sh
# Downloads the map and the place names into data/. Run it once to set up, then whenever you want a newer map.
#   ./update.sh            get whatever is missing or older than 90 days
#   ./update.sh --force    get everything again
# With ATLAS_SATELLITE=yes in .env it also gets the satellite pictures, once.
# An interrupted download carries on where it stopped. The old map stays in place until the new one is complete.
set -eu
cd "$(dirname "$0")"
[ -f .env ] && { set -a; . ./.env; set +a; }
REGION=${ATLAS_REGION:-australia-oceania/australia}
COUNTRY=${ATLAS_COUNTRY:-AU}
RATE=${ATLAS_RATE-4M}
MAX_AGE=90
FORCE=${1:-}
mkdir -p data/places
map=data/osm-vector.mbtiles
url="https://download.geofabrik.de/$REGION/${REGION##*/}-shortbread-1.0.mbtiles"

say() { echo "$(date '+%F %T') $*"; }
# carries on from where it stopped after a dropped connection, and gives up after five tries that bring nothing
# (curl's own --retry throws away what that run has downloaded, which hurts with files this big)
get() {
  fails=0; stop=${ATLAS_MAX_TIME:+$(($(date +%s) + ATLAS_MAX_TIME))}
  while :; do
    had=$(held "$2"); rc=0
    curl -fSL -C - --connect-timeout 30 --speed-limit 1000 --speed-time 120 ${RATE:+--limit-rate "$RATE"} \
      ${stop:+--max-time "$((stop - $(date +%s)))"} ${ATLAS_QUIET:+-s} -o "$2" "$1" || rc=$?
    [ "$rc" -ne 0 ] || return 0
    if [ "$(held "$2")" -gt "$had" ]; then fails=0; else fails=$((fails + 1)); fi
    [ "$fails" -lt 5 ] || return "$rc"
    [ -z "$stop" ] || [ "$((stop - $(date +%s)))" -gt 60 ] || return "$rc"
    sleep 20
  done
}
held() { if [ -f "$1" ]; then bytes "$1"; else echo 0; fi; }
bytes() { wc -c < "$1" | tr -d ' '; }
# not every NAS has unzip
unpack() {
  if command -v unzip >/dev/null; then unzip -p "$1" "$2"
  elif command -v 7z >/dev/null; then 7z x -so "$1" "$2" 2>/dev/null
  elif command -v python3 >/dev/null; then python3 -c 'import sys,zipfile; sys.stdout.buffer.write(zipfile.ZipFile(sys.argv[1]).read(sys.argv[2]))' "$1" "$2"
  else say "Needs unzip, 7z or python3" >&2; exit 1; fi
}
due() { [ -n "$FORCE" ] || [ ! -f "$1" ] || [ -n "$(find "$1" -mtime +$MAX_AGE)" ]; }

if due "$map"; then
  headers=$(curl -fsSIL --connect-timeout 30 "$url" | tr -d '\r') || { say "No ready-made map at $url"; exit 1; }
  want=$(echo "$headers" | awk 'tolower($1)=="content-length:"{n=$2} END{print n}')
  build=$(echo "$headers" | awk 'tolower($1)=="last-modified:"{sub(/^[^ ]+ /,""); b=$0} END{print b}')
  # the file is rebuilt every day, so only carry on with a part that came from the same build
  [ "$build" = "$(cat $map.build 2>/dev/null || true)" ] || rm -f $map.part
  echo "$build" > $map.build
  free=$(df -P -k data | awk 'NR==2{print $4}')
  if [ "$((want / 1024))" -gt "$free" ]; then say "Not enough room: the map needs $((want / 1048576)) MB"; exit 1; fi
  say "Map: downloading $((want / 1048576)) MB, built $build"
  [ -f $map.part ] && [ "$(bytes $map.part)" = "$want" ] || get "$url" $map.part
  if [ "$(bytes $map.part)" = "$want" ] && [ "$(head -c 15 $map.part)" = "SQLite format 3" ]; then
    mv $map.part $map; touch $map; say "Map: ready. Restart the container to use it: docker compose restart"
  else say "Map: the download isn't right, run this again"; exit 1; fi
else say "Map: up to date"; fi

if due data/places/places.tsv; then
  say "Place names: downloading"
  rm -f data/places.zip data/admin1.txt
  get "https://download.geonames.org/export/dump/$COUNTRY.zip" data/places.zip
  get "https://download.geonames.org/export/dump/admin1CodesASCII.txt" data/admin1.txt
  # name, kind, state, latitude, longitude, population: the kinds worth looking up on a map
  unpack data/places.zip "$COUNTRY.txt" | awk -F'\t' -v cc="$COUNTRY" '
    NR==FNR { if (index($1, cc ".") == 1) state[substr($1, length(cc) + 2)] = $2; next }
    ($7=="P" && $8!="PPLQ" && $8!="PPLH" && $8!="PPLW") ||
    $8 ~ /^(HMSD|STM|WLL|WTRH|SPNG|DAM|LK|RSV|RES|PRK|MT|HLL|ISL|BCH|BAY|HSP|AIRP|RSTN)$/ {
      printf "%s\t%s\t%s\t%.4f\t%.4f\t%s\n", $2, $8, state[$11], $5, $6, $15 }' data/admin1.txt - > data/places.new
  rm -f data/places.zip data/admin1.txt
  [ "$(wc -l < data/places.new)" -gt 100 ] || { rm -f data/places.new; say "Place names: the download isn't right, run this again"; exit 1; }
  mv data/places.new data/places/places.tsv; say "Place names: $(wc -l < data/places/places.tsv | tr -d ' ') ready"
else say "Place names: up to date"; fi

# the bigger towns, for when the whole country is in view
towns=data/places/towns.json
if [ ! -f $towns ] || [ -n "$(find data/places/places.tsv update.sh -newer $towns)" ]; then
  awk -F'\t' 'BEGIN { printf "{\"type\":\"FeatureCollection\",\"features\":[" }
    $2 ~ /^PPL[A-Z0-9]*$/ && $2 !~ /^PPL[XL]$/ && $6 >= 2500 {
      gsub(/["\\]/, "", $1)
      printf "%s{\"type\":\"Feature\",\"properties\":{\"name\":\"%s\",\"pop\":%d,\"capital\":%s},\"geometry\":{\"type\":\"Point\",\"coordinates\":[%s,%s]}}", (n++ ? "," : ""), $1, $6, ($2 ~ /^PPL[AC]$/ ? "true" : "false"), $5, $4 }
    END { print "]}" }' data/places/places.tsv > data/towns.new && mv data/towns.new $towns
fi

# road names for the Finder, read out of the map itself
if [ ! -f data/places/roads/index.json ] || [ -n "$(find $map roads.py -newer data/places/roads/index.json)" ]; then
  if command -v python3 >/dev/null; then
    say "Road names: reading them from the map (a few minutes on a computer, up to an hour on a small NAS)"
    if made=$(nice -n 19 python3 roads.py 2>&1); then say "Road names: $made"; else say "Road names: that didn't work, so the Finder only knows places. $(echo "$made" | tail -1)"; fi
  else say "Road names: needs python3, so the Finder only knows places"; fi
fi

# satellite pictures: optional, and only ever fetched once because they don't go out of date
photos=data/satellite.versatiles
if [ "${ATLAS_SATELLITE:-no}" = yes ] && { [ -n "$FORCE" ] || [ ! -f $photos ]; }; then
  bounds=${ATLAS_BOUNDS:-$(tr -d ' \n' < web/atlas.config.json | sed 's/.*"bounds":\[\([^]]*\)\].*/\1/')}
  image=$(sed -n 's/^ *image: *//p' docker-compose.yml)
  say "Satellite: downloading $bounds (10 minutes to an hour for Australia, and it starts again if it's interrupted)"
  mkdir -p data/satellite
  docker run --rm --memory 256m --user 0 -v "$PWD/data/satellite:/out" "$image" convert --bbox "$bounds" --max-zoom "${ATLAS_SATELLITE_ZOOM:-12}" \
    https://download.versatiles.org/satellite-raster/satellite-raster.versatiles /out/satellite.versatiles > data/satellite/log.txt 2>&1 || { say "Satellite: that didn't work, see data/satellite/log.txt"; exit 1; }
  mv data/satellite/satellite.versatiles $photos
  say "Satellite: $(($(bytes $photos) / 1048576)) MB ready. Restart the container to use it: docker compose restart"
fi

# what this copy is, for the page to show: the dates of its map, place names and pictures
day() { date -r "$1" +%F 2>/dev/null || true; }
mapday=$(awk '{ m = index("JanFebMarAprMayJunJulAugSepOctNovDec", $3); if (m && $4 > 2000) printf "%04d-%02d-%02d", $4, (m + 2) / 3, $2 }' $map.build 2>/dev/null || true)
mapday=${mapday:-$(day $map)}
# is there a newer Offline Atlas? (fine if there's no internet to ask)
latest=$(curl -fsS -m 15 https://api.github.com/repos/ClermontDigital/OfflineAtlas/releases/latest 2>/dev/null | sed -n 's/.*"tag_name": *"v\{0,1\}\([0-9.]*\)".*/\1/p' || true)
printf '{"map":"%s","places":"%s","satellite":"%s","latest":"%s"}\n' "$mapday" "$(day data/places/places.tsv)" "$([ -f $photos ] && day $photos)" "$latest" > data/edition.new
mv data/edition.new data/places/edition.json
say "Offline Atlas $(sed 's/[^0-9.]//g' web/version.json), map of $mapday${latest:+, newest version is $latest}"
