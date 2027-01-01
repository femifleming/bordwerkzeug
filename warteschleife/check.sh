#!/bin/bash
# syntax of every module, then the unit tests; seconds
cd "$(dirname "$0")"; bad=0; for f in $(find web/js -name '*.js' -not -path '*/vendor/*'); do e=$(node --input-type=module --check < "$f" 2>&1 | grep -E "Error" -m1) && { echo "$f $e"; bad=1; }; done; [ $bad = 0 ] && echo "syntax ok"; set -o pipefail; node --test tests/*.mjs 2>&1 | grep -E "^(#|ℹ) (pass|fail)|^not ok|^✖" || bad=1; exit $bad
