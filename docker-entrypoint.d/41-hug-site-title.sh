#!/bin/sh
# 41-hug-site-title.sh: the site's name in the browser tab, from $HUG_SITE_TITLE.
#
# Writes /tmp/hug-site-title.conf (`set $hug_site_title "...";`), which nginx.conf includes
# and puts into <title> of the page it serves. BrandNameService reads that served title, so
# the tab, the home page and the about page all say the same name. Unset: "HugMesh".
# A name that could break out of the nginx string or the tag is refused, and "HugMesh" stays.
set -eu

OUT="${HUG_SITE_TITLE_CONF:-/tmp/hug-site-title.conf}"
TITLE="${HUG_SITE_TITLE:-}"

bad=""
case "$TITLE" in *[\<\>\"\$\\\;\{\}]*) bad=1 ;; esac
[ "$(printf '%s' "$TITLE" | tr -d '[:cntrl:]')" = "$TITLE" ] || bad=1
[ "${#TITLE}" -le 120 ] || bad=1
if [ -n "$bad" ]; then
  echo "41-hug-site-title: REFUSED HUG_SITE_TITLE (no < > \" \$ \\ ; { } or control characters, at most 120); using HugMesh" >&2
  TITLE=""
fi
printf 'set $hug_site_title "%s";\n' "$(printf '%s' "${TITLE:-HugMesh}" | sed 's/&/\&amp;/g')" > "$OUT"
echo "41-hug-site-title: ${TITLE:-HugMesh}"
