#!/bin/sh
# 45-hug-login-remote.sh: where pages load the sign-in part from, set at container
# start from $HUG_LOGIN_REMOTE_ENTRY. Unset, nothing is written and the shell uses
# its own manifest (/login/remoteEntry.json).
#
# Adds one line to /tmp/hug-runtime.js, which 40-hug-games-origin.sh has just
# rewritten; that is why this file sorts after it. The value is a path on this
# site or an https address, ending in /remoteEntry.json. Anything else is refused
# LOUDLY and treated as unset. The page checks once more that an https address is
# on its own host or below it: this file is code that runs in a signed-in page.
set -eu

RUNTIME_OUT="${HUG_RUNTIME_OUT:-/tmp/hug-runtime.js}"
ENTRY="${HUG_LOGIN_REMOTE_ENTRY:-}"
[ -n "$ENTRY" ] || exit 0

SEG='[A-Za-z0-9_-][A-Za-z0-9._-]*'
HOST='[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(:[0-9]{1,5})?'
# grep reads line by line, so a value with a line break could pass on one good line.
if [ "$(printf '%s' "$ENTRY" | wc -l)" -ne 0 ] \
   || ! printf '%s' "$ENTRY" | grep -Eq "^(https://$HOST)?(/$SEG)+/remoteEntry\.json\$"; then
  echo "45-hug-login-remote: REFUSED HUG_LOGIN_REMOTE_ENTRY='$ENTRY' (want /path/remoteEntry.json or https://host/path/remoteEntry.json); using /login/remoteEntry.json" >&2
  exit 0
fi
printf '// Written at container start by 45-hug-login-remote.sh from HUG_LOGIN_REMOTE_ENTRY.\nglobalThis.__HUG_LOGIN_REMOTE_ENTRY__ = "%s";\n' "$ENTRY" >> "$RUNTIME_OUT"
echo "45-hug-login-remote: sign-in remote $ENTRY"
