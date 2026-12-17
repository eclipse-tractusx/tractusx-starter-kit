#!/usr/bin/env bash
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

# Fills the local-only secrets in .env with random values. Everything your
# dataspace operator issued is left untouched — this script never invents a
# credential that has to match something outside this machine.
set -euo pipefail

cd "$(dirname "$0")"

usage() {
  cat <<'USAGE'
Usage: ./generate-env.sh [ENV_FILE] [--from SOURCE]

  ENV_FILE        the file to fill in; defaults to .env
  --from SOURCE   copy the operator-issued values from another env file,
                  for example a deployment you already run. Only the keys
                  listed under "Issued to you by your dataspace operator" are
                  read; local secrets are always generated fresh.

Exits non-zero while any required value is still missing, so this is safe:

  ./generate-env.sh && docker compose up -d
USAGE
}

ENV_FILE=".env"
SOURCE_FILE=""
while [ $# -gt 0 ]; do
  case "$1" in
    -h|--help) usage; exit 0 ;;
    --from)
      [ $# -ge 2 ] || { echo "ERROR: --from needs a file path." >&2; exit 2; }
      SOURCE_FILE="$2"; shift 2 ;;
    --from=*) SOURCE_FILE="${1#--from=}"; shift ;;
    -*) echo "ERROR: unknown option $1" >&2; usage >&2; exit 2 ;;
    *) ENV_FILE="$1"; shift ;;
  esac
done

if [ -n "$SOURCE_FILE" ] && [ ! -f "$SOURCE_FILE" ]; then
  echo "ERROR: no such file: $SOURCE_FILE" >&2
  exit 2
fi

if [ ! -f "$ENV_FILE" ]; then
  cp .env.example "$ENV_FILE"
  echo "Created $ENV_FILE from .env.example."
fi

command -v openssl >/dev/null 2>&1 || {
  echo "ERROR: openssl is required to generate secrets." >&2
  exit 1
}

# Rewrite one KEY=value line. The value goes through the environment rather
# than awk -v, so a backslash or quote in a secret survives unchanged.
#
# Docker Compose interpolates env files, so a literal $ must be written $$ or
# compose silently expands it: a secret of "ab$cd" would reach the container as
# "ab" with $cd resolved to nothing. Escaping here means the file always holds
# what compose will deliver.
set_var() {
  tmp=$(mktemp)
  _v="$2" awk -v n="$1" 'BEGIN { val = ENVIRON["_v"]; gsub(/\$/, "$$", val) }
    { if ($0 ~ "^" n "=") print n "=" val; else print }' "$ENV_FILE" > "$tmp"
  mv "$tmp" "$ENV_FILE"
  chmod 600 "$ENV_FILE"
}

get_var() {
  grep -E "^$1=" "$ENV_FILE" | head -n1 | cut -d= -f2- || true
}

# Only these. They are internal to the compose network, so they can be
# anything, which is exactly why they should be random rather than a default
# someone forgets to change.
LOCAL_SECRETS="POSTGRES_PASSWORD EDC_DB_PASSWORD DTR_DB_PASSWORD ICH_DB_PASSWORD EDC_MGMT_API_KEY ICH_API_KEY"

# What an operator issues. Also the list --from copies and the list checked at
# the end, so the three can never drift apart.
OPERATOR_VALUES="BPN SSI_HOST OAUTH_TOKEN_URL CREDENTIALSERVICE_URL TRUSTED_ISSUER \
BDRS_URL DISCOVERY_URL CENTRAL_IDP_URL EDC_OAUTH_CLIENT_SECRET \
ICH_OAUTH_CLIENT_ID ICH_OAUTH_CLIENT_SECRET"

for name in $LOCAL_SECRETS; do
  current=$(grep -E "^${name}=" "$ENV_FILE" | head -n1 | cut -d= -f2- || true)
  if [ -n "$current" ]; then
    echo "  $name already set, leaving it alone"
    continue
  fi
  # No / or + so the value is safe inside a postgres URL without escaping.
  secret=$(openssl rand -base64 36 | tr -d '\r\n' | tr -d '/+=' | cut -c1-32)
  set_var "$name" "$secret"
  echo "  $name generated"
done

if [ -n "$SOURCE_FILE" ]; then
  echo
  echo "Copying operator-issued values from $SOURCE_FILE:"
  copied=0
  for name in $OPERATOR_VALUES; do
    # Read from the source, not from $ENV_FILE, so get_var is not reusable here.
    value=$(grep -E "^${name}=" "$SOURCE_FILE" | head -n1 | cut -d= -f2- || true)
    case "$value" in
      ""|*example.org*|BPNL0000000000XX|*"<base64-of-your-bpn>"*)
        echo "  $name not in the source" ;;
      *)
        set_var "$name" "$value"
        copied=$((copied + 1))
        echo "  $name copied" ;;
    esac
  done
  echo "  ($copied value(s) copied; no values are printed)"
fi

# These two are not separate facts: the IdentityHub derives both from the host
# and your BPN. Deriving them removes the base64 step, which is the one people
# get wrong. A value you set yourself is never overwritten.
bpn=$(get_var BPN)
ssi_host=$(get_var SSI_HOST)
# Both halves, or neither: a derived URL built from one of them would be a
# plausible-looking address pointing nowhere.
if [ -z "$bpn" ] || [ -z "$ssi_host" ]; then
  : # nothing to derive from yet
else
  case "$bpn$ssi_host" in
  *example.org*|*BPNL0000000000XX*) ;;
  *)
    echo
    echo "Deriving from SSI_HOST and BPN:"
    token_url="https://${ssi_host}/api/sts/token"
    presentation_url="https://${ssi_host}/api/presentation/v1/participants/$(printf %s "$bpn" | base64 | tr -d '\r\n')"
    for pair in "OAUTH_TOKEN_URL=$token_url" "CREDENTIALSERVICE_URL=$presentation_url"; do
      key=${pair%%=*}
      want=${pair#*=}
      have=$(get_var "$key")
      case "$have" in
        ""|*example.org*|*"<base64-of-your-bpn>"*)
          set_var "$key" "$want"
          echo "  $key set" ;;
        *)
          if [ "$have" = "$want" ]; then
            echo "  $key already correct"
          else
            echo "  $key kept as set (differs from the derived value)"
          fi ;;
      esac
    done ;;
  esac
fi

echo
echo "Done. Still to fill in by hand, from your dataspace operator:"
missing=0
for name in $OPERATOR_VALUES; do
  value=$(get_var "$name")
  case "$value" in
    "")
      echo "  $name"
      missing=$((missing + 1)) ;;
    *example.org*|BPNL0000000000XX|*"<base64-of-your-bpn>"*)
      # An .env made from an older template carries example values. They are
      # non-empty, so compose would accept them and start against a host that
      # does not exist. Blank them so the required-variable check catches them.
      set_var "$name" ""
      echo "  $name (cleared an example value)"
      missing=$((missing + 1)) ;;
  esac
done
if [ "$missing" -eq 0 ]; then
  echo "  (nothing — $ENV_FILE looks complete)"
else
  echo
  echo "$missing value(s) still needed. Fill them in and run this again."
  echo "Until then \`docker compose up\` will stop and name them."
  # Non-zero on purpose, so `./generate-env.sh && docker compose up -d` is safe.
  exit 1
fi
