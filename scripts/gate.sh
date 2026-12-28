#!/usr/bin/env bash
# pnpm gate: the mechanical checks over the staged change, run before the
# fresh review (CLAUDE.md § The working loop). Lint, the type-aware lint and
# format on the staged files, the type-check, tests/lint, the tests related
# to the staged files and the tests scripts/gate-tests.json maps to them. It
# prints a report and exits non-zero on a failure; no hook runs it, and
# nothing here blocks a commit.
set -uo pipefail

mapfile -t staged < <(git diff --cached --name-only --diff-filter=ACMR)
mapfile -t touched < <(git diff --cached --name-only --no-renames)
if [[ ${#touched[@]} -eq 0 ]]; then
  echo "gate: nothing staged"
  exit 0
fi

failed=()
step() {
  local name="$1"
  shift
  echo "== $name"
  if "$@"; then
    echo "   ok"
  else
    failed+=("$name")
  fi
}

mapfile -t lintable < <(printf '%s\n' "${staged[@]}" | grep -E '\.(ts|tsx|js|mjs|cjs)$')
mapfile -t testable < <(printf '%s\n' "${staged[@]}" | grep -E '^(src|tests|scripts)/.*\.(ts|tsx)$')

echo "== staged change"
git diff --cached --shortstat
src_lines=$(git diff --cached --numstat -- src/ ':(exclude)src/lib/db/sqlite/' ':(exclude)src/lib/db/schema-sqlite.ts' |
  awk '$1 != "-" { n += $1 + $2 } END { print n + 0 }')
echo "   src/ lines changed (generated SQLite excluded): $src_lines"
mapfile -t srcfiles < <(printf '%s\n' "${staged[@]}" | grep -E '^src/.*\.tsx?$')
if [[ ${#srcfiles[@]} -gt 0 ]]; then
  # Prints long files and functions; never fails.
  pnpm -s check:file-size "${srcfiles[@]}" | sed 's/^/   /'
fi

if [[ ${#lintable[@]} -gt 0 ]]; then
  step "eslint (staged files)" npx eslint --max-warnings 0 "${lintable[@]}"
fi
# The type-aware ratchet CI runs (package.json lint:typed), on staged src files.
mapfile -t typedlint < <(printf '%s\n' "${lintable[@]}" | grep -E '^src/')
if [[ ${#typedlint[@]} -gt 0 ]]; then
  step "lint:typed (staged src files)" npx eslint -c eslint.typed.config.mjs --no-inline-config --no-warn-ignored \
    --suppressions-location eslint-suppressions-typed.json --max-warnings 0 "${typedlint[@]}"
fi
if [[ ${#staged[@]} -gt 0 ]]; then
  step "prettier (staged files)" npx prettier --check --ignore-unknown "${staged[@]}"
fi
step "type-check" npx tsc --noEmit -p tsconfig.json
step "type-check tests" pnpm -s check:types-tests
# scripts/ type-checks apart from src and tests: a src signature change breaks a script only here.
step "type-check scripts" pnpm -s check:types-scripts
step "tests/lint" npx vitest run tests/lint
if [[ ${#testable[@]} -gt 0 ]]; then
  step "tests related to the staged files" npx vitest related --run --project='!benchmarks' --passWithNoTests "${testable[@]}"
fi
# Docs, tax data, migrations, JSON and workflows pick their tests from scripts/gate-tests.json
# (vitest related gets only .ts/.tsx files); a deleted or renamed-away path picks them too.
if mapped_out=$(pnpm -s tsx scripts/gate-tests.ts "${touched[@]}"); then
  mapfile -t mapped < <(printf '%s\n' "$mapped_out" | grep . | grep -v '^tests/lint/')
  if [[ ${#mapped[@]} -gt 0 ]]; then
    step "tests mapped to the staged files" npx vitest run --project='!benchmarks' --passWithNoTests "${mapped[@]}"
  fi
else
  failed+=("gate-tests map")
fi

if [[ ${#failed[@]} -gt 0 ]]; then
  echo "gate: FAILED: ${failed[*]}"
  exit 1
fi
echo "gate: passed"
