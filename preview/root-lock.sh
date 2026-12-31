# Shared lock and marker protocol for the preview router and the root-preview slot.
# Source this file from the calling shell; never execute it. Callers:
# preview/router-sync.sh, .github/workflows/pr-preview.yml (root deploy),
# .github/workflows/pr-preview-cleanup.yml (root teardown).
#
# Protocol, all paths relative to $HOME:
#
#   actions-runner/boolog-previews/.sync.lock
#       The router flock. Serializes router-config regeneration, root-deploy
#       marker writes, and root teardown. Held on the calling shell's fd 9.
#
#   actions-runner/boolog-preview/root-deploy-in-progress
#       In-flight marker. Line 1 is the source PR number; line 2 is
#       expires_at=<epoch>, the lease expiry written at creation
#       (now + ROOT_MARKER_LEASE_SECS). A marker whose lease is still in the
#       future means a root deploy is in flight; a marker with an expired or
#       missing lease is an orphan of a killed step and is reclaimed. Issue #102
#       replaced the old mtime-age convention with this explicit lease; this
#       file is the only place the marker shape and the lifetime live.
#
#   actions-runner/boolog-preview/root-source-pr
#       PR number owning the root slot. Written by root deploys; teardown
#       re-reads and re-compares it under the lock before removing the root.
#
# Lock state per function — the transient functions assume the caller does NOT
# already hold the lock (re-opening fd 9 would drop a held lock):
#
#   root_lock_acquire     takes the lock on fd 9; held until root_lock_release
#                         or shell exit (router-sync.sh, root teardown)
#   root_lock_release     closes fd 9
#   root_marker_write     transient: acquire, write the marker with a fresh
#                         lease (now + ROOT_MARKER_LEASE_SECS), release
#   root_marker_clear     transient: acquire, remove the marker, release;
#                         best-effort, safe in EXIT traps under set -e
#   root_marker_reclaim   REQUIRES the lock held: returns 1 when the marker's
#                         lease is still in the future (prints the warning),
#                         0 when teardown may proceed (reclaiming a marker
#                         whose lease expired or is missing)
#   root_source_write     transient: acquire, write the source PR, release
#   root_source_read      lock-agnostic: echoes the recorded source PR, empty if none
#   root_source_clear     REQUIRES the lock held: removes the source file

ROOT_LOCK_DIR="$HOME/actions-runner/boolog-previews"
ROOT_PREVIEW_DIR="$HOME/actions-runner/boolog-preview"
ROOT_LOCK_FILE="$ROOT_LOCK_DIR/.sync.lock"
ROOT_MARKER_FILE="$ROOT_PREVIEW_DIR/root-deploy-in-progress"
ROOT_SOURCE_FILE="$ROOT_PREVIEW_DIR/root-source-pr"

# The deploy job times out at 30m (pr-preview.yml); the lease is that plus a 5m grace.
ROOT_MARKER_LEASE_SECS=2700

root_lock_acquire() {
  mkdir -p "$ROOT_LOCK_DIR"
  exec 9>"$ROOT_LOCK_FILE"
  flock 9
}

root_lock_release() {
  exec 9>&-
}

root_marker_write() {
  mkdir -p "$ROOT_PREVIEW_DIR"
  root_lock_acquire
  printf '%s\nexpires_at=%s\n' "$1" "$(( $(date +%s) + ROOT_MARKER_LEASE_SECS ))" > "$ROOT_MARKER_FILE"
  root_lock_release
}

root_marker_clear() {
  root_lock_acquire 2>/dev/null || return 0
  rm -f "$ROOT_MARKER_FILE" 2>/dev/null || true
  root_lock_release
}

root_marker_reclaim() {
  local expires_at now
  if [ ! -f "$ROOT_MARKER_FILE" ]; then
    return 0
  fi
  expires_at=$(awk -F'=' '/^expires_at=[0-9]+$/ { print $2; exit }' "$ROOT_MARKER_FILE")
  now=$(date +%s)
  if [ -n "$expires_at" ] && [ "$now" -lt "$expires_at" ]; then
    echo "::warning::root deploy in progress (marker lease expires in $(( expires_at - now ))s); leaving the root preview in place — re-run this teardown after the deploy finishes"
    return 1
  fi
  echo "root-deploy marker lease expired or is missing; treating it as stale and removing it"
  rm -f "$ROOT_MARKER_FILE"
  return 0
}

root_source_write() {
  mkdir -p "$ROOT_PREVIEW_DIR"
  root_lock_acquire
  printf '%s\n' "$1" > "$ROOT_SOURCE_FILE"
  root_lock_release
}

root_source_read() {
  cat "$ROOT_SOURCE_FILE" 2>/dev/null || true
}

root_source_clear() {
  rm -f "$ROOT_SOURCE_FILE"
}