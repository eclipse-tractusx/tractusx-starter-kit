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
  --demo          fill those values with unreachable dummies so the stack
                  starts without an operator. Good for looking at the user
                  interface; no data exchange is possible. See the warning
                  the flag prints.

Exits non-zero while any required value is still missing, so this is safe:

  ./generate-env.sh && docker compose up -d
USAGE
}

ENV_FILE=".env"
SOURCE_FILE=""
DEMO=0
while [ $# -gt 0 ]; do
  case "$1" in
    -h|--help) usage; exit 0 ;;
    --from)
      [ $# -ge 2 ] || { echo "ERROR: --from needs a file path." >&2; exit 2; }
      SOURCE_FILE="$2"; shift 2 ;;
    --from=*) SOURCE_FILE="${1#--from=}"; shift ;;
    --demo) DEMO=1; shift ;;
    -*) echo "ERROR: unknown option $1" >&2; usage >&2; exit 2 ;;
    *) ENV_FILE="$1"; shift ;;
  esac
done

if [ -n "$SOURCE_FILE" ] && [ ! -f "$SOURCE_FILE" ]; then
  echo "ERROR: no such file: $SOURCE_FILE" >&2
  exit 2
fi

if [ "$DEMO" = "1" ] && [ -n "$SOURCE_FILE" ]; then
  echo "ERROR: --demo and --from do the same job; pick one." >&2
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
  if ! grep -qE "^$1=" "$ENV_FILE"; then
    printf '%s=%s\n' "$1" "$(printf %s "$2" | sed 's/\$/$$/g')" >> "$ENV_FILE"
    chmod 600 "$ENV_FILE"
    return
  fi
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

generated=0
for name in $LOCAL_SECRETS; do
  current=$(grep -E "^${name}=" "$ENV_FILE" | head -n1 | cut -d= -f2- || true)
  if [ -n "$current" ]; then
    echo "  $name already set, leaving it alone"
    continue
  fi
  # No / or + so the value is safe inside a postgres URL without escaping.
  secret=$(openssl rand -base64 36 | tr -d '\r\n' | tr -d '/+=' | cut -c1-32)
  set_var "$name" "$secret"
  generated=$((generated + 1))
  echo "  $name generated"
done

# A database volume outlives .env. init-db.sh sets the role passwords only when
# the volume is first created, so new secrets against an existing volume mean
# every service is refused with "password authentication failed", three
# services deep in a stack trace that does not mention this file.
if [ "$generated" -gt 0 ] && command -v docker >/dev/null 2>&1; then
  if docker volume ls --format '{{.Name}}' 2>/dev/null | grep -q '^tractusx-participant_postgres-data$'; then
    cat <<'STALE'

  ----------------------------------------------------------------------
  A database volume from an earlier run still exists, and the secrets just
  generated do not match the passwords stored in it. Discard it first:

      docker compose down -v

  Otherwise every service fails with "password authentication failed".
  ----------------------------------------------------------------------
STALE
  fi
fi

if [ "$DEMO" = "1" ]; then
  echo
  echo "Filling the operator-issued values with dummies."
  # Hosts under .invalid, a TLD RFC 2606 reserves so it can never resolve. A
  # dummy that looked like a real host would be worse: the failure would read
  # as a network problem rather than as missing configuration.
  #
  # The BPN is deliberately not the .env.example placeholder, or the check at
  # the end of this script would treat it as unfilled and clear it again.
  demo_bpn="BPNL00000000DEMO"
  set_var BPN                     "$demo_bpn"
  set_var SSI_HOST                "ssi.invalid"
  set_var TRUSTED_ISSUER          "did:web:issuer.invalid:$demo_bpn"
  set_var BDRS_URL                "https://bdrs.invalid/api/directory"
  set_var DISCOVERY_URL           "https://discoveryfinder.invalid/api/v1.0/administration/connectors/discovery/search"
  set_var CENTRAL_IDP_URL         "https://centralidp.invalid/auth/"
  set_var EDC_OAUTH_CLIENT_SECRET "demo-not-a-real-secret"
  set_var ICH_OAUTH_CLIENT_ID     "demo-client"
  set_var ICH_OAUTH_CLIENT_SECRET "demo-not-a-real-secret"
  cat <<'WARNING'

  ----------------------------------------------------------------------
  This stack will start and every service will report healthy, but it is
  joined to no dataspace. The connector cannot obtain credentials, so:

    - the Industry Core Hub logs [START UP ERROR]-[Connector Module]
    - edc-seed polls for policies and exits 1 after about six minutes
    - any catalog request returns 502

  The user interface, the Digital Twin Registry API and the databases do
  work. For a dataspace that works end to end with no operator, use the
  configurator's self-contained Compose target, which brings up its own
  issuer, BDRS and IdentityHub.
  ----------------------------------------------------------------------
WARNING
fi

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

# Values an older template or --demo left behind are non-empty, so compose
# would accept them and start against a host that cannot resolve. Clear them
# before deriving, so the derived URLs are built from real input.
if [ "$DEMO" != "1" ]; then
  cleared=0
  for name in $OPERATOR_VALUES; do
    case "$(get_var "$name")" in
      *example.org*|BPNL0000000000XX|*"<base64-of-your-bpn>"*|*.invalid*|BPNL00000000DEMO)
        set_var "$name" ""
        cleared=$((cleared + 1)) ;;
    esac
  done
  [ "$cleared" -gt 0 ] && { echo; echo "Cleared $cleared placeholder value(s)."; }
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

# Host ports. Every service reaches the others by container name, so the host
# side is only for reaching the stack from this machine, and moving it breaks
# nothing. A port that is already taken would otherwise fail `docker compose
# up` with "failed to bind host port", one port at a time.
port_in_use() {
  (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null && { exec 3<&- 3>&-; return 0; }
  return 1
}

# Ports already handed out in this run. Nothing is listening on them yet, so
# port_in_use cannot see them and two services would otherwise get the same one.
PORTS_TAKEN=" "

# A container of this compose project publishing the port. Such a port is not
# a conflict: compose stops the old container before binding the new one.
port_held_by_this_stack() {
  command -v docker >/dev/null 2>&1 || return 1
  docker ps --filter label=com.docker.compose.project=tractusx-participant \
    --format '{{.Ports}}' 2>/dev/null | grep -q ":$1->"
}

free_port_from() {
  candidate=$(( $1 + 10000 ))
  while [ "$candidate" -lt 65535 ]; do
    case "$PORTS_TAKEN" in *" $candidate "*) candidate=$(( candidate + 1 )); continue ;; esac
    port_in_use "$candidate" || { echo "$candidate"; return 0; }
    candidate=$(( candidate + 1 ))
  done
  echo "$1"
}

echo
echo "Host ports:"
moved=0
for pair in \
  "POSTGRES_HOST_PORT=5432" \
  "VAULT_HOST_PORT=8200" \
  "EDC_CP_HOST_PORT=8080" \
  "EDC_MGMT_HOST_PORT=8081" \
  "EDC_CP_CONTROL_HOST_PORT=8083" \
  "EDC_DSP_HOST_PORT=8084" \
  "EDC_DP_PUBLIC_HOST_PORT=8185" \
  "EDC_DP_CONTROL_HOST_PORT=8186" \
  "DTR_HOST_PORT=4243" \
  "ICH_BACKEND_HOST_PORT=8000" \
  "ICH_FRONTEND_PORT=8090"; do
  key=${pair%%=*}
  default=${pair#*=}
  chosen=$(get_var "$key")
  if [ -n "$chosen" ]; then
    # Set by hand: left alone, even if it is in use, because overriding
    # someone's explicit choice is worse than letting compose complain.
    PORTS_TAKEN="$PORTS_TAKEN$chosen "
    if ! port_in_use "$chosen"; then
      echo "  $key=$chosen (set by you)"
    elif port_held_by_this_stack "$chosen"; then
      echo "  $key=$chosen (set by you; this stack holds it, freed on recreate)"
    else
      echo "  $key=$chosen (set by you, but another process holds it)"
    fi
    continue
  fi
  if port_in_use "$default"; then
    chosen=$(free_port_from "$default")
    PORTS_TAKEN="$PORTS_TAKEN$chosen "
    set_var "$key" "$chosen"
    moved=$((moved + 1))
    echo "  $key=$chosen ($default was in use)"
  else
    echo "  $key=$default"
  fi
done
[ "$moved" -gt 0 ] && echo "  ($moved port(s) moved; the stack itself is unaffected)"

echo
if [ "$DEMO" = "1" ]; then
  echo
  echo "Done. Dummy values are in place; see the warning above."
  exit 0
fi

echo "Done. Still to fill in by hand, from your dataspace operator:"
missing=0
for name in $OPERATOR_VALUES; do
  value=$(get_var "$name")
  case "$value" in
    "")
      echo "  $name"
      missing=$((missing + 1)) ;;
    *) : ;;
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
