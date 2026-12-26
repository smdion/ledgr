#!/usr/bin/env bash
# The branches a scheduled workflow tests, written to $GITHUB_OUTPUT as
# `list=<JSON array>`: main and the newest version branch (v*-dev). A
# manual run tests only the ref it was started on.
# Reads `git ls-remote --heads` output on stdin, and GITHUB_EVENT_NAME and
# GITHUB_REF_NAME from the Actions environment.
set -euo pipefail

if [ "${GITHUB_EVENT_NAME:-}" = workflow_dispatch ]; then
  list="[\"$GITHUB_REF_NAME\"]"
else
  newest=$(sed -n 's#^[0-9a-f]*\trefs/heads/\(v[0-9][0-9.]*-dev\)$#\1#p' | sort -V | tail -1)
  list='["main"'${newest:+",\"$newest\""}']'
fi
echo "list=$list"
echo "list=$list" >>"${GITHUB_OUTPUT:-/dev/null}"
