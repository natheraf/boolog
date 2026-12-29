#!/usr/bin/env bash
set -euo pipefail

DIR="$HOME/actions-runner/boolog-previews"
ROUTER=boolog-preview-router
ORIGIN="${1:-}"

mkdir -p "$DIR/www" "$DIR/conf"
exec 9>"$DIR/.sync.lock"
flock 9

tmpdir=$(mktemp -d)
trap 'rm -rf "$tmpdir"' EXIT

ps_out=$(docker ps --format '{{.Label "com.docker.compose.project"}}\t{{.Names}}\t{{.Ports}}')

previews=$(
  printf '%s\n' "$ps_out" |
    awk -F'\t' '$1 ~ /^boolog-preview-pr[0-9]+$/ && $2 ~ /client/ && $3 ~ /->80\/tcp/ { print $1 "\t" $3 }' |
    while IFS=$'\t' read -r project ports; do
      port=$(printf '%s' "$ports" | sed -nE 's/^[^,]*:([0-9]+)->80\/tcp.*/\1/p')
      [ -n "$port" ] || continue
      printf '%s %s\n' "${project#boolog-preview-pr}" "$port"
    done | sort -k1,1n -u
)

# the root preview (project boolog-preview-root) serves / when it exists
root_port=$(
  printf '%s\n' "$ps_out" |
    awk -F'\t' '$1 == "boolog-preview-root" && $2 ~ /client/ && $3 ~ /->80\/tcp/ { print $3 }' |
    head -1 |
    sed -nE 's/^[^,]*:([0-9]+)->80\/tcp.*/\1/p'
)

# the trailing slash on proxy_pass strips the /N/ prefix before proxying to the PR's client
emit_location() {
  local n="$1" port="$2"
  printf '%s\n' "
    location = /${n} {
        return 301 /${n}/;
    }

    location /${n}/ {
        proxy_pass http://127.0.0.1:${port}/;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$http_x_forwarded_proto;
        proxy_buffering off;
    }"
}

generate_conf() {
  {
    printf '%s\n' 'server {
    listen 8103;
    server_name _;

    client_max_body_size 1g;
    proxy_connect_timeout 10s;
    proxy_read_timeout 600s;
    proxy_send_timeout 600s;

    # root-level API: whatever serves the root/legacy preview on :8104
    location /api {
        proxy_pass http://127.0.0.1:8104;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $http_x_forwarded_proto;
        proxy_buffering off;
    }

    location = /preview {
        return 301 /preview/;
    }

    location /preview/ {
        root /usr/share/nginx/html;
        try_files /index.html =404;
    }'
    if [ -n "$root_port" ]; then
      printf '%s\n' "
    # root preview active: / serves it; the preview list lives at /preview/
    location / {
        proxy_pass http://127.0.0.1:${root_port}/;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$http_x_forwarded_proto;
        proxy_buffering off;
    }"
    else
      printf '%s\n' '
    location / {
        root /usr/share/nginx/html;
        try_files /index.html =404;
    }'
    fi
    while read -r n port; do
      [ -n "$n" ] || continue
      emit_location "$n" "$port"
    done <<< "$previews"
    printf '%s\n' '}'
  } > "$tmpdir/previews.conf"
}

generate_index() {
  {
    printf '%s\n' '<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Boolog PR previews</title>
<style>
  body {
    font-family: system-ui, sans-serif;
    line-height: 1.6;
    margin: 3rem auto;
    max-width: 40rem;
    padding: 0 1rem;
  }
  a { color: #3b82c4; }
</style>
</head>
<body>
<h1>Boolog PR previews</h1>'
    if [ -n "$previews" ]; then
      printf '%s\n' '<ul>'
      while read -r n _port; do
        [ -n "$n" ] || continue
        printf '%s\n' "<li><a href=\"/${n}/\">PR #${n}</a></li>"
      done <<< "$previews"
      printf '%s\n' '</ul>'
    else
      printf '%s\n' '<p>No active previews. Comment /deploy on a PR to build one.</p>'
    fi
    if [ -n "$ORIGIN" ]; then
      printf '%s\n' "<p>Origin: ${ORIGIN}</p>"
    fi
    printf '%s\n' '</body>
</html>'
  } > "$tmpdir/index.html"
}

router_state() {
  if docker ps --format '{{.Names}}' | grep -qx "$ROUTER"; then
    echo running
  elif docker ps -a --format '{{.Names}}' | grep -qx "$ROUTER"; then
    echo exists
  else
    echo missing
  fi
}

# /preview/ is served by the router's own static root under every conf version
# (an older conf falls through to location /), so it checks the router itself
# rather than a backend preview client that may be down
router_healthy() {
  local i
  for i in {1..10}; do
    if curl -fsS -o /dev/null http://127.0.0.1:8103/preview/; then
      return 0
    fi
    sleep 1
  done
  return 1
}

rollback_legacy() {
  [ -n "$1" ] || return 0
  printf '%s\n' "$1" | xargs -r docker start > /dev/null || true
}

ensure_router() {
  local state
  state="$(router_state)"

  # A healthy running router is the only fast path. A crash-looping nginx (e.g.
  # it lost the :8103 bind to the legacy client) shows as running between
  # restarts, and a stopped container started without freeing the port dies the
  # same way — either leaves an empty /run/nginx.pid that makes the reload below
  # fail, so every unhealthy state is rebuilt from scratch. The container is
  # stateless (conf and www are host mounts), so recreating it costs nothing.
  if [ "$state" = "running" ] && router_healthy; then
    return 0
  fi
  if [ "$state" != "missing" ]; then
    docker rm -f "$ROUTER" > /dev/null 2>&1 || true
  fi

  # the legacy preview client binds :8103 directly and must yield the port
  local legacy=""
  legacy=$(docker ps --filter label=com.docker.compose.project=boolog-preview --format '{{.Names}}' | grep client || true)
  if [ -n "$legacy" ]; then
    printf '%s\n' "$legacy" | xargs -r docker stop > /dev/null || true
  fi

  local occupant="" listener=""
  occupant=$(docker ps --filter publish=8103 --format '{{.Names}}' || true)
  listener=$(ss -tln | grep ':8103 ' || true)
  if [ -n "$occupant" ] || [ -n "$listener" ]; then
    echo "router-sync: port 8103 is still occupied (${listener:-no host listener}${occupant:+; docker: $occupant})" >&2
    rollback_legacy "$legacy"
    exit 1
  fi

  if ! docker run -d --name "$ROUTER" --network host --restart unless-stopped \
       -v "$DIR/www:/usr/share/nginx/html:ro" \
       -v "$DIR/conf:/etc/nginx/conf.d:ro" \
       nginx:alpine > /dev/null; then
    # same rollback as the health-check path below: without this, a failed start
    # would leave :8103 with neither router nor legacy client until the next sync
    if [ -f "$DIR/conf/previews.conf.bak" ]; then
      cp "$DIR/conf/previews.conf.bak" "$DIR/conf/previews.conf"
    fi
    rollback_legacy "$legacy"
    echo "router-sync: failed to start the router container on :8103" >&2
    exit 1
  fi

  if ! router_healthy; then
    docker logs --tail 50 "$ROUTER" || true
    docker rm -f "$ROUTER" > /dev/null 2>&1 || true
    # the new conf was already applied above; put the previous one back so the
    # conf directory is not left describing a router that does not exist
    if [ -f "$DIR/conf/previews.conf.bak" ]; then
      cp "$DIR/conf/previews.conf.bak" "$DIR/conf/previews.conf"
    fi
    rollback_legacy "$legacy"
    echo "router-sync: router failed its health check on :8103" >&2
    exit 1
  fi
}

generate_conf
generate_index

if ! docker pull -q nginx:alpine > /dev/null 2>&1 && ! docker image inspect nginx:alpine > /dev/null 2>&1; then
  echo "router-sync: nginx:alpine is neither pullable nor cached" >&2
  exit 1
fi
if ! docker run --rm -v "$tmpdir:/etc/nginx/conf.d:ro" nginx:alpine nginx -t; then
  echo "router-sync: generated config failed validation, nothing applied" >&2
  exit 1
fi

if [ -f "$DIR/conf/previews.conf" ]; then
  cp "$DIR/conf/previews.conf" "$DIR/conf/previews.conf.bak"
fi
mv "$tmpdir/previews.conf" "$DIR/conf/previews.conf"
mv "$tmpdir/index.html" "$DIR/www/index.html"

ensure_router

if ! docker exec "$ROUTER" nginx -t; then
  if [ -f "$DIR/conf/previews.conf.bak" ]; then
    cp "$DIR/conf/previews.conf.bak" "$DIR/conf/previews.conf"
    docker exec "$ROUTER" nginx -s reload > /dev/null 2>&1 || true
  fi
  echo "router-sync: in-router nginx validation failed; restored previous config" >&2
  exit 1
fi
docker exec "$ROUTER" nginx -s reload