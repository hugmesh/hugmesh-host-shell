#!/bin/sh
# 40-hug-games-origin.sh — the games origin for the 3D chat iframe, set at
# container start from $HUG_GAMES_URL.
#
# The Matrix remote's chat3d room frames the games portal at
# `${__HUG_GAMES_URL__}/_remotes/wasm-fragment/<slug>/index.html`
# (hugmesh-matrix-ui chat3d-bridge.ts). A federated remote runs under THIS
# document, so two things have to come from the shell, and both come from the
# one env value so they can never disagree:
#
#   /tmp/hug-runtime.js        sets globalThis.__HUG_GAMES_URL__ (index.html
#                              loads it; nginx.conf serves it no-store)
#   /tmp/hug-games-origin.conf `set $games_frame_src ...;`, included by
#                              nginx.conf into the CSP frame-src
#
# The value must be a bare https origin: https://host or https://host:port,
# lower case, no path, query or wildcard. Anything else is refused LOUDLY and
# treated as unset, so a typo can never widen frame-src. Unset or refused: the
# global is this site's own origin and frame-src stays 'self'. The remote's own
# default is a public site that 'self' forbids, while a stack without a separate
# games host serves the bundles here, at /_remotes/wasm-fragment/.
set -eu

RUNTIME_OUT="${HUG_RUNTIME_OUT:-/tmp/hug-runtime.js}"
CONF_OUT="${HUG_GAMES_ORIGIN_CONF:-/tmp/hug-games-origin.conf}"
URL="${HUG_GAMES_URL:-}"

if [ -n "$URL" ] && ! printf '%s' "$URL" | grep -Eq '^https://[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(:[0-9]{1,5})?$'; then
  echo "40-hug-games-origin: REFUSED HUG_GAMES_URL='$URL' (want https://host[:port], lower case, no path); using this site's own address" >&2
  URL=""
fi

if [ -n "$URL" ]; then
  printf '// Written at container start by 40-hug-games-origin.sh from HUG_GAMES_URL.\nglobalThis.__HUG_GAMES_URL__ = "%s";\n' "$URL" > "$RUNTIME_OUT"
  printf 'set $games_frame_src "%s";\n' "$URL" > "$CONF_OUT"
  echo "40-hug-games-origin: games origin $URL (global + CSP frame-src)"
else
  printf '// No HUG_GAMES_URL: the games are on this site.\nglobalThis.__HUG_GAMES_URL__ = globalThis.location.origin;\n' > "$RUNTIME_OUT"
  printf 'set $games_frame_src "";\n' > "$CONF_OUT"
  echo "40-hug-games-origin: no games origin; games on this site, frame-src stays 'self'"
fi
