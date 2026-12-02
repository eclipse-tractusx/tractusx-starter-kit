#!/usr/bin/env bash
#################################################################################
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

## This code was partially generated using artificial intelligence (AI) (Tool: Claude Code, Model: Claude Opus 5.5).
## It was reviewed and tested by a human committer.

# Finishes ./up.sh when its last step fails with
#   ERROR: No matching distribution found for httpx==0.28.1
# The bundle's `credentials` job installs httpx from PyPI *inside a container*;
# behind a proxy, a captive portal or a firewall that blocks container traffic,
# that fails although the images were pulled fine. This script gets the
# packages on the host (or uses ./seed/wheels if a facilitator handed them out)
# and runs the same job without network access.
#
# Run it from inside the bundle folder, after ./up.sh failed at that step:
#   ../workshop/scripts/issue-credentials-offline.sh

set -euo pipefail

[ -f seed/plan.json ] && [ -f docker-compose.yaml ] || {
  echo "Run this from inside your dataspace folder (the one with up.sh)." >&2
  exit 1
}

# Nothing to do if the first participant's wallet already holds credentials.
held="$(python3 - "${GATEWAY_PORT:-8080}" <<'EOF' 2>/dev/null || echo 0
import base64, json, sys, urllib.request
p = json.load(open("seed/plan.json"))["participants"][0]
key = base64.b64encode(p["did"].encode()).decode() + ".randomChars"
url = f"http://localhost:{sys.argv[1]}/{p['name']}/identity/v1alpha/participants/{p['did']}/credentials"
req = urllib.request.Request(url, headers={"x-api-key": key})
print(len(json.load(urllib.request.urlopen(req, timeout=10))))
EOF
)"
if [ "${held:-0}" -gt 0 ]; then
  echo "The credentials are already issued: nothing to do. (./down.sh && ./up.sh starts from scratch.)"
  exit 0
fi

if ! ls seed/wheels/httpx-*.whl >/dev/null 2>&1; then
  echo "Downloading httpx and its dependencies on this machine..."
  python3 -m pip download --quiet --disable-pip-version-check "httpx==0.28.1" \
    -d seed/wheels --only-binary=:all: --python-version 3.12 --platform any
fi

key="$(docker compose logs --no-log-prefix issuerservice 2>/dev/null |
  sed -n 's/.*Please take note of the API Key: *\([A-Za-z0-9+\/=.]*\).*/\1/p' | tail -n 1)"
[ -n "${key}" ] || {
  echo "The IssuerService's key is not in its logs: ./down.sh && ./up.sh, then run this again." >&2
  exit 1
}

echo "Issuing the participants' credentials (offline)..."
docker compose --profile seed run --rm \
  -e PIP_NO_INDEX=1 -e PIP_FIND_LINKS=/seed/wheels -e SUPER_USER_KEY="${key}" credentials

./info.sh
