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

# The offline alternative to the configurator website: generates a dataspace
# bundle from this checkout's own generators (web/src/generators), exactly the
# files the website would put in the ZIP.
#
#   ./workshop/scripts/generate-bundle.sh                    # compose-default -> ./tractusx-dataspace
#   ./workshop/scripts/generate-bundle.sh compose-three      # three participants
#   ./workshop/scripts/generate-bundle.sh compose-basyx ./basyx-dataspace
#   ./workshop/scripts/generate-bundle.sh --list
#
# Needs Node.js 20 or later and npm.

set -euo pipefail

repo="$(cd "$(dirname "$0")/../.." && pwd)"
sample="${1:-compose-default}"
dest="${2:-${repo}/tractusx-dataspace}"
# Resolve a relative destination against where the script was called from.
case "${dest}" in /*) ;; *) dest="${PWD}/${dest#./}" ;; esac

command -v npm >/dev/null || { echo "npm is needed: install Node.js 20+ or use the website instead." >&2; exit 1; }

work="$(mktemp -d)"
trap 'rm -rf "${work}"' EXIT

cd "${repo}/web"
if [ ! -d node_modules ]; then
  echo "Installing the configurator's dependencies (once)..."
  npm ci --no-audit --no-fund >/dev/null
fi
SAMPLES_DIR="${work}" npm run --silent samples >/dev/null

if [ "${sample}" = "--list" ]; then
  echo "Bundles you can generate:"
  ls -1 "${work}" | sed 's/^/  /'
  exit 0
fi

[ -d "${work}/${sample}" ] || { echo "No bundle named ${sample}. Try --list." >&2; exit 1; }
if [ -e "${dest}" ]; then
  echo "${dest} already exists: remove it (after ./down.sh inside it) or pass another folder." >&2
  exit 1
fi

cp -R "${work}/${sample}" "${dest}"
find "${dest}" -type f \( -name '*.sh' -o -name '*.py' \) -exec chmod +x {} +
echo "Generated ${sample} in ${dest}"
echo "Next: cd ${dest} && ./up.sh"
