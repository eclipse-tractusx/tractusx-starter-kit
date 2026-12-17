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

# Fills the local-only secrets in .env with random values. Everything your
# dataspace operator issued is left untouched — this script never invents a
# credential that has to match something outside this machine.
set -euo pipefail

cd "$(dirname "$0")"

ENV_FILE="${1:-.env}"

if [ ! -f "$ENV_FILE" ]; then
  cp .env.example "$ENV_FILE"
  echo "Created $ENV_FILE from .env.example."
fi

command -v openssl >/dev/null 2>&1 || {
  echo "ERROR: openssl is required to generate secrets." >&2
  exit 1
}

# Only these. They are internal to the compose network, so they can be
# anything, which is exactly why they should be random rather than a default
# someone forgets to change.
LOCAL_SECRETS="POSTGRES_PASSWORD EDC_DB_PASSWORD DTR_DB_PASSWORD ICH_DB_PASSWORD EDC_MGMT_API_KEY ICH_API_KEY"

for name in $LOCAL_SECRETS; do
  current=$(grep -E "^${name}=" "$ENV_FILE" | head -n1 | cut -d= -f2- || true)
  if [ -n "$current" ]; then
    echo "  $name already set, leaving it alone"
    continue
  fi
  # No / or + so the value is safe inside a postgres URL without escaping.
  secret=$(openssl rand -base64 36 | tr -d '\r\n' | tr -d '/+=' | cut -c1-32)
  tmp=$(mktemp)
  awk -v n="$name" -v v="$secret" \
    '{ if ($0 ~ "^" n "=") print n "=" v; else print }' "$ENV_FILE" > "$tmp"
  mv "$tmp" "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  echo "  $name generated"
done

echo
echo "Done. Still to fill in by hand, from your dataspace operator:"
missing=0
for name in BPN SSI_HOST OAUTH_TOKEN_URL CREDENTIALSERVICE_URL TRUSTED_ISSUER \
            BDRS_URL DISCOVERY_URL CENTRAL_IDP_URL EDC_OAUTH_CLIENT_SECRET \
            ICH_OAUTH_CLIENT_ID ICH_OAUTH_CLIENT_SECRET; do
  value=$(grep -E "^${name}=" "$ENV_FILE" | head -n1 | cut -d= -f2- || true)
  case "$value" in
    ""|*example.org*|BPNL0000000000XX|*"<base64-of-your-bpn>"*)
      echo "  $name"
      missing=$((missing + 1)) ;;
  esac
done
[ "$missing" -eq 0 ] && echo "  (nothing — $ENV_FILE looks complete)"
