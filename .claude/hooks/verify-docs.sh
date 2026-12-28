#!/bin/bash
# Regenerates docs/API_ROUTERS.md and docs/SCHEMA.md when Claude edits a
# router or a schema file, so the two never drift.
#
# Exit codes:
#   0 — file out of scope, or both regenerated
#   2 — regeneration failed (Claude Code surfaces stderr to the assistant on exit 2)

FILE_PATH=$(jq -r '.tool_input.file_path // empty' 2>/dev/null)
[ -z "$FILE_PATH" ] && exit 0

API_SCOPE='src/server/routers/|src/lib/db/schema|src/lib/db/pg/'
if [[ "$FILE_PATH" =~ $API_SCOPE ]]; then
  cd "$CLAUDE_PROJECT_DIR" || exit 0
  if ! GEN_OUT=$(pnpm docs:gen-api 2>&1); then
    {
      echo "docs:gen-api FAILED after editing $FILE_PATH — API_ROUTERS.md/SCHEMA.md may be stale"
      echo "---"
      echo "$GEN_OUT" | tail -20
    } >&2
    exit 2
  fi
fi

exit 0
