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

# Workshop module 0: checks that this machine can run the workshop's dataspace.
# It changes nothing. Run it from anywhere: ./workshop/scripts/check-prereqs.sh

set -uo pipefail

ok=0
warn=0
fail=0
pass() { printf '  \033[32mPASS\033[0m %s\n' "$1"; ok=$((ok + 1)); }
soft() { printf '  \033[33mWARN\033[0m %s\n' "$1"; warn=$((warn + 1)); }
hard() { printf '  \033[31mFAIL\033[0m %s\n' "$1"; fail=$((fail + 1)); }

echo "Checking the workshop prerequisites..."
echo

# Docker and Compose v2
if command -v docker >/dev/null 2>&1; then
  if docker info >/dev/null 2>&1; then
    pass "Docker is running ($(docker --version | sed 's/Docker version //; s/,.*//'))"
  else
    hard "Docker is installed but not running, or your user cannot reach it (try: docker info)"
  fi
  if docker compose version >/dev/null 2>&1; then
    pass "Docker Compose v2 ($(docker compose version --short 2>/dev/null))"
  else
    hard "Docker Compose v2 is missing: 'docker compose' must work (not only 'docker-compose')"
  fi
else
  hard "Docker is not installed: https://docs.docker.com/get-docker/"
fi

# Memory available to Docker
if docker info >/dev/null 2>&1; then
  mem_bytes=$(docker info --format '{{.MemTotal}}' 2>/dev/null || echo 0)
  mem_gb=$((mem_bytes / 1024 / 1024 / 1024))
  if [ "$mem_gb" -ge 8 ]; then
    pass "Docker may use ${mem_gb} GB of memory (6 GB or more is comfortable)"
  elif [ "$mem_gb" -ge 5 ]; then
    soft "Docker may use ${mem_gb} GB: enough, but 6 GB or more is more comfortable"
  else
    hard "Docker may use only ${mem_gb} GB: give it at least 5 GB (see workshop/00-prerequisites.md, section 0.2)"
  fi
fi

# Python 3.10+
if command -v python3 >/dev/null 2>&1; then
  if python3 -c 'import sys; sys.exit(0 if sys.version_info >= (3, 8) else 1)'; then
    pass "Python $(python3 -c 'import platform; print(platform.python_version())')"
  else
    hard "Python 3.8 or later is needed (found $(python3 --version 2>&1))"
  fi
else
  hard "python3 is not installed"
fi

# openssl, curl
for tool in openssl curl; do
  if command -v "$tool" >/dev/null 2>&1; then pass "$tool"; else hard "$tool is not installed"; fi
done

# Optional tools
if command -v jq >/dev/null 2>&1; then pass "jq"; else hard "jq is not installed (modules 4 to 7 use it): https://jqlang.org/download/"; fi
if command -v node >/dev/null 2>&1; then
  pass "Node.js $(node --version) (only for the offline bundle generator)"
else
  soft "Node.js is not installed (only needed if you generate the bundle offline instead of using the website)"
fi

# Port 8080
port="${GATEWAY_PORT:-8080}"
if (command -v ss >/dev/null 2>&1 && ss -ltn 2>/dev/null | grep -q ":${port} ") ||
   (command -v lsof >/dev/null 2>&1 && lsof -iTCP:"${port}" -sTCP:LISTEN >/dev/null 2>&1); then
  soft "Port ${port} is in use: start the dataspace with GATEWAY_PORT=9090 ./up.sh and export GATEWAY_PORT=9090"
else
  pass "Port ${port} is free"
fi

# WSL: the checkout must live in the Linux file system
if grep -qi microsoft /proc/version 2>/dev/null; then
  case "$(pwd -P)" in
    /mnt/*) hard "You are on the Windows file system ($(pwd -P)): clone the repository under ~/ inside WSL" ;;
    *) pass "WSL 2, working in the Linux file system" ;;
  esac
fi

# Disk
free_gb=$(df -Pk "${HOME}" | awk 'NR==2 {print int($4/1024/1024)}')
if [ "${free_gb:-0}" -ge 10 ]; then pass "${free_gb} GB free disk space"; else soft "Only ${free_gb} GB free disk space: the images need about 5 GB"; fi

echo
if [ "$fail" -gt 0 ]; then
  echo "Result: ${fail} blocking problem(s). Fix them before module 1."
  exit 1
fi
echo "Result: ready for the workshop (${warn} warning(s))."
echo "Tip: pull the images now, before the Wi-Fi gets busy: see workshop/00-prerequisites.md"
