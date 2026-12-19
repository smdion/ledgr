# test-migration.sh's row-count check. Files: the pending tags' allowed `table|way` lines (grows,
# shrinks, dropped), then `table|count` before and after the migrator; -v refs=" <tables> " names the
# reference tables, which may gain rows. Prints each change that no pending tag allows.
FILENAME == ARGV[1] { allow[$1 "|" $2] = 1; next }
FILENAME == ARGV[2] { before[$1] = $2; next }
{ after[$1] = $2 }
END {
  for (t in before) {
    if (!(t in after)) {
      if (!allow[t "|dropped"]) print t ": " before[t] " → table gone"
      continue
    }
    if (allow[t "|dropped"]) {
      print t ": " before[t] ", declared dropped by a pending tag, still there"
      continue
    }
    b = before[t] + 0; a = after[t] + 0
    if (a == b) continue
    if (a > b && (allow[t "|grows"] || index(refs, " " t " "))) continue
    if (a < b && allow[t "|shrinks"]) continue
    print t ": " b " → " a
  }
}
