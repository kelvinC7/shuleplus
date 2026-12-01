#!/bin/bash
# Persist HTTP-level Nginx tuning for ShulePlus.
#
# Written to /etc/nginx/conf.d/ so regenerating vhosts
# (scripts/generate-shuleplus-apex-nginx.sh, scripts/generate-nginx-modules.sh)
# never wipes it — vhost files are re-created on every deploy.
#
# Why: the IAM access token travels in the Authorization header and grows with
# every module/permission. Nginx defaults (8k header line, HTTP/2 field limit)
# answer oversized requests by resetting the stream, which the browser reports as
#   net::ERR_HTTP2_PROTOCOL_ERROR / net::ERR_CONNECTION_CLOSED
# and axios as a bare "Network Error" with no HTTP status.
#
# Usage: sudo bash scripts/ensure-nginx-tuning.sh
set -uo pipefail

CONF="${NGINX_TUNING_CONF:-/etc/nginx/conf.d/00-shuleplus-tuning.conf}"

NGINX_VER="$(nginx -v 2>&1 | sed -n 's#.*nginx/\([0-9][0-9.]*\).*#\1#p')"

# http2_max_field_size / http2_max_header_size were removed in nginx 1.19.7
# (large_client_header_buffers covers HTTP/2 from that version on).
HTTP2_LINES=""
if [ -n "$NGINX_VER" ] && [ "$NGINX_VER" != "1.19.7" ]; then
  if [ "$(printf '%s\n%s\n' "$NGINX_VER" "1.19.7" | sort -V | tail -1)" = "1.19.7" ]; then
    HTTP2_LINES="http2_max_field_size 64k;
http2_max_header_size 128k;"
  fi
fi

TMP="$(mktemp)"
cat > "$TMP" <<EOF
# Managed by ShulePlus — scripts/ensure-nginx-tuning.sh. Do not hand-edit.
# Large IAM tokens + many parallel module requests: keep generous header limits
# so Nginx never resets the request (ERR_HTTP2_PROTOCOL_ERROR / ERR_CONNECTION_CLOSED).
client_header_buffer_size 4k;
large_client_header_buffers 8 32k;
server_names_hash_max_size 1024;
server_names_hash_bucket_size 64;
${HTTP2_LINES}
EOF

if [ -f "$CONF" ] && cmp -s "$TMP" "$CONF"; then
  rm -f "$TMP"
  echo "nginx tuning already up to date ($CONF)"
  exit 0
fi

cp "$TMP" "$CONF"
rm -f "$TMP"

if nginx -t >/dev/null 2>&1; then
  systemctl reload nginx
  echo "nginx tuning applied ($CONF, nginx ${NGINX_VER:-unknown}) and nginx reloaded"
else
  rm -f "$CONF"
  echo "ERROR: nginx -t failed with the tuning config; removed $CONF" >&2
  nginx -t || true
  exit 1
fi
