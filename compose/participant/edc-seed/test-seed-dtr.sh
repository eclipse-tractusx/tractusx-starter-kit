#!/bin/sh
#################################################################################
# Copyright (c) 2026 Capgemini Engineering Deutschland S.A.S. & Co. KG
# Copyright (c) 2026 Contributors to the Eclipse Foundation
#
# See the NOTICE file(s) distributed with this work for additional
# information regarding copyright ownership.
#
# This program and the accompanying materials are made available under the
# terms of the Apache License, Version 2.0 which is available at
# https://www.apache.org/licenses/LICENSE-2.0.
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS, WITHOUT
# WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the
# License for the specific language governing permissions and limitations
# under the License.
#
# SPDX-License-Identifier: Apache-2.0
#################################################################################
# Regression test for the policy-discovery selector in seed-dtr.sh.
#
# The selector has to survive three things that have already changed once:
# the ichub:policy: id format (0.6.0 added a "dtr" qualifier), the JSON-LD key
# prefixes, and whether a single permission is serialised as an object or an
# array. testdata/policydefinitions.json is a real, recorded response from a
# tractusx edc-controlplane 0.11.1 management API holding, deliberately:
#   - an unqualified 0.5.x access+usage pair
#   - a 0.6.0 "ichub:policy:dtr:*" access+usage pair
#   - one unrelated third-party policy that must never be selected
#
# Run:  ./edc-seed/test-seed-dtr.sh     (needs jq)
set -eu
cd "$(dirname "$0")"

command -v jq >/dev/null || { echo "FAIL: jq is required to run this test"; exit 1; }

# Take the selector from the script itself, so the two cannot drift apart.
JQ_SELECT=$(sed -n "/^JQ_SELECT='/,/^'$/p" seed-dtr.sh | sed "1s/^JQ_SELECT='//; \$d")
[ -n "$JQ_SELECT" ] || { echo "FAIL: could not extract JQ_SELECT from seed-dtr.sh"; exit 1; }

FOUND=$(jq -r --arg prefix "ichub:policy:" "$JQ_SELECT" testdata/policydefinitions.json)

# Same preference rule as seed-dtr.sh: registry-qualified policies win.
pick() {
  _m=$(printf '%s\n' "$FOUND" | awk -v k="$1" '$1==k {print $2}')
  _q=$(printf '%s\n' "$_m" | grep -F "ichub:policy:dtr:" || true)
  if [ -n "$_q" ]; then printf '%s\n' "$_q" | head -n1
  else printf '%s\n' "$_m" | head -n1; fi
}

fails=0
check() { # name, got, want
  if [ "$2" = "$3" ]; then echo "  ok    $1"
  else echo "  FAIL  $1"; echo "          got:  $2"; echo "          want: $3"; fails=$((fails+1)); fi
}

check "access policy is the dtr-qualified one" \
  "$(pick access)" "ichub:policy:dtr:Q07kAv_geIs8t3322pm2zQ"
check "usage policy is the dtr-qualified one" \
  "$(pick use)" "ichub:policy:dtr:NAcSUVyZVUhs7XzdGObQHw"
check "the unrelated policy is never selected" \
  "$(printf '%s\n' "$FOUND" | grep -c 'someone-elses' || true)" "0"
check "both ichub pairs are classified, none fall through to 'other'" \
  "$(printf '%s\n' "$FOUND" | grep -c '^other ' || true)" "0"
check "exactly four ichub policies are seen" \
  "$(printf '%s\n' "$FOUND" | grep -c '^')" "4"

# Falling back to 0.5.x: drop the qualified pair and re-pick.
FOUND=$(printf '%s\n' "$FOUND" | grep -v 'ichub:policy:dtr:')
check "falls back to the unqualified access policy" \
  "$(pick access)" "ichub:policy:OCb9D8FRNaBMqyOe8XjFdQ"
check "falls back to the unqualified usage policy" \
  "$(pick use)" "ichub:policy:MkPOP6vWNyueWbk5Nz_5iA"

[ "$fails" -eq 0 ] && { echo "all checks passed"; exit 0; } || { echo "$fails check(s) failed"; exit 1; }
