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
# =============================================================================
# Seeds the EDC controlplane with a DigitalTwinRegistry asset + contract
# definition, so that partners (and our own ichub UI's dataspace-discovery
# self-search) can find our DTR via the standard Catena-X flow.
#
# Rationale:
#   ich-backend creates, at startup, an access policy, a usage policy and a
#   DigitalTwinEventAPI asset + contract definition. It does NOT create the
#   DigitalTwinRegistry asset / contract definition, which is what the ichub
#   UI's dataspace-discovery filters on. Without those, no partner can
#   discover our DTR, and our own ichub UI returns "No DTR found for partner".
#
#   This script discovers the policies ich-backend registered, then upserts:
#     - A BPN-specific DTR asset with dct:type=DigitalTwinRegistry
#       and dataAddress baseUrl=$DTR_BASE_URL
#     - A BPN-specific contract definition binding both policies to that asset.
#
# Policy discovery:
#   ich-backend derives its policy ids as
#       ichub:policy:[<qualifier>:]<blake2b-128 of the ODRL policy content>
#   so the ids change whenever the policy content in its configuration.yml
#   changes, and Industry Core Hub 0.6.0 additionally inserts a "dtr"
#   qualifier for the registry policies. Hardcoding those ids silently breaks
#   on an ICH upgrade or a policy edit, so this script instead queries the
#   controlplane and selects by ODRL action: "access" for the access policy,
#   "use" for the usage policy. Registry-qualified policies (ichub:policy:dtr:*)
#   win over unqualified ones when both are present.
#
#   Set ACCESS_POLICY_ID / USAGE_POLICY_ID to skip discovery and pin exact ids.
#
# Idempotent — safe to run on every container start. Skips POST if the
# resource already exists (checked via GET /v3/{resource}/{id}).
# =============================================================================
set -eu

MGMT="${EDC_MGMT_URL:-http://edc-controlplane:8081/management}"
KEY="${EDC_MGMT_API_KEY:?EDC_MGMT_API_KEY must be set}"
BPN="${BPN:?BPN must be set}"
DTR_ASSET_ID="${DTR_ASSET_ID:-${BPN}-dtr-asset}"
DTR_CONTRACT_ID="${DTR_CONTRACT_ID:-${BPN}-dtr-contract}"
DTR_BASE_URL="${DTR_BASE_URL:-http://dtr:4243/api/v3}"
POLICY_PREFIX="${POLICY_PREFIX:-ichub:policy:}"
DISCOVERY_ATTEMPTS="${DISCOVERY_ATTEMPTS:-120}"
DISCOVERY_INTERVAL="${DISCOVERY_INTERVAL:-3}"

CURL="curl -sS -o /tmp/resp.json -w %{http_code}"
HDRS="-H X-Api-Key:$KEY -H Content-Type:application/json"

log() { echo "[seed-dtr] $*"; }

exists() {
  # $1 = endpoint path
  code=$($CURL $HDRS "$MGMT$1" || echo 000)
  [ "$code" = "200" ]
}

post() {
  # $1 = endpoint path, $2 = body file, $3 = human name
  code=$($CURL $HDRS -X POST --data-binary @"$2" "$MGMT$1" || echo 000)
  if [ "$code" = "200" ] || [ "$code" = "201" ] || [ "$code" = "204" ]; then
    log "Created $3 (HTTP $code)."
  else
    log "ERROR creating $3 (HTTP $code):"
    cat /tmp/resp.json 2>/dev/null || true
    exit 1
  fi
}

# -----------------------------------------------------------------------------
# jq program: reduce the policydefinitions response to "<action> <id>" lines.
#
# Shapes handled, because they differ by connector version and JSON-LD context:
#   - permission under "odrl:permission" or "permission"
#   - permission as a single object or an array
#   - action as {"@id": "..."} or a bare string
#   - action id as "odrl:use" (standard ODRL term, stays prefixed) or
#     "https://w3id.org/catenax/.../access" (expanded against the CX context)
# -----------------------------------------------------------------------------
JQ_SELECT='
  def actionof($p):
    ($p["odrl:action"] // $p["action"]) as $a
    | (if ($a | type) == "object"
       then ($a["@id"] // $a["odrl:type"] // $a["@type"] // "")
       else ($a // "") end);
  def perms($d):
    ($d.policy["odrl:permission"] // $d.policy.permission // [])
    | (if type == "array" then . else [.] end);
  .[]
  | select((.["@id"] // "") | startswith($prefix))
  | . as $d
  | [ perms($d)[] | actionof(.) ]
  | map(sub("^.*[:/]"; ""))
  | (if   index("access") then "access"
     elif index("use")    then "use"
     else "other" end) as $kind
  | "\($kind) \($d["@id"])"
'

# Pick one id for $1 (access|use) from the discovered "<kind> <id>" lines in
# $2, preferring a registry-qualified policy when several match.
pick() {
  _kind="$1"; _lines="$2"
  _matching=$(printf '%s\n' "$_lines" | awk -v k="$_kind" '$1==k {print $2}')
  [ -n "$_matching" ] || return 1
  _qualified=$(printf '%s\n' "$_matching" | grep -F "${POLICY_PREFIX}dtr:" || true)
  if [ -n "$_qualified" ]; then
    printf '%s\n' "$_qualified" | head -n1
  else
    printf '%s\n' "$_matching" | head -n1
  fi
}

discover_policies() {
  log "Discovering ich-backend policies at $MGMT (prefix '${POLICY_PREFIX}') ..."
  i=0
  while [ "$i" -lt "$DISCOVERY_ATTEMPTS" ]; do
    code=$($CURL $HDRS -X POST \
      --data '{"@context":{"@vocab":"https://w3id.org/edc/v0.0.1/ns/"},"@type":"QuerySpec","limit":1000}' \
      "$MGMT/v3/policydefinitions/request" || echo 000)
    if [ "$code" = "200" ]; then
      FOUND=$(jq -r --arg prefix "$POLICY_PREFIX" "$JQ_SELECT" /tmp/resp.json 2>/dev/null || true)
      ACCESS_POLICY_ID=$(pick access "$FOUND" || true)
      USAGE_POLICY_ID=$(pick use "$FOUND" || true)
      if [ -n "$ACCESS_POLICY_ID" ] && [ -n "$USAGE_POLICY_ID" ]; then
        log "Found access policy: $ACCESS_POLICY_ID"
        log "Found usage  policy: $USAGE_POLICY_ID"
        return 0
      fi
    fi
    i=$((i + 1))
    [ $((i % 10)) -eq 0 ] && log "  still waiting for ich-backend policies (attempt $i/$DISCOVERY_ATTEMPTS, last HTTP $code)"
    sleep "$DISCOVERY_INTERVAL"
  done

  log "ERROR: no '${POLICY_PREFIX}*' access+usage policy pair appeared after"
  log "       $((DISCOVERY_ATTEMPTS * DISCOVERY_INTERVAL))s (last HTTP $code)."
  log "       ich-backend registers these at startup — check its logs."
  if [ -n "${FOUND:-}" ]; then
    log "       Policies matching the prefix that WERE found:"
    printf '%s\n' "$FOUND" | sed 's/^/         /'
  else
    log "       No policy with that prefix exists in the controlplane."
    log "       If this ICH version uses a different prefix, set POLICY_PREFIX,"
    log "       or pin ACCESS_POLICY_ID and USAGE_POLICY_ID explicitly."
  fi
  exit 1
}

# 1) Resolve the policies to bind. Explicit ids win over discovery.
if [ -n "${ACCESS_POLICY_ID:-}" ] && [ -n "${USAGE_POLICY_ID:-}" ]; then
  log "Using pinned policy ids: access=$ACCESS_POLICY_ID usage=$USAGE_POLICY_ID"
else
  discover_policies
fi

# 2) DTR asset — create only if missing.
if exists "/v3/assets/$DTR_ASSET_ID"; then
  log "Asset $DTR_ASSET_ID already exists — skipping."
else
  cat >/tmp/asset.json <<JSON
{
  "@context": {"@vocab":"https://w3id.org/edc/v0.0.1/ns/","edc":"https://w3id.org/edc/v0.0.1/ns/","dct":"http://purl.org/dc/terms/","cx-common":"https://w3id.org/catenax/ontology/common#","cx-taxo":"https://w3id.org/catenax/taxonomy#"},
  "@id": "$DTR_ASSET_ID",
  "@type": "Asset",
  "properties": {
    "dct:type": {"@id": "cx-taxo:DigitalTwinRegistry"},
    "cx-common:version": "3.0",
    "id": "$DTR_ASSET_ID"
  },
  "dataAddress": {
    "@type": "DataAddress",
    "type": "HttpData",
    "baseUrl": "$DTR_BASE_URL",
    "proxyPath": "true",
    "proxyMethod": "true",
    "proxyQueryParams": "true",
    "proxyBody": "true"
  }
}
JSON
  post "/v3/assets" /tmp/asset.json "DTR asset"
fi

# 3) DTR contract definition — create only if missing.
if exists "/v3/contractdefinitions/$DTR_CONTRACT_ID"; then
  log "Contract def $DTR_CONTRACT_ID already exists — skipping."
else
  cat >/tmp/cd.json <<JSON
{
  "@context": {"@vocab":"https://w3id.org/edc/v0.0.1/ns/","edc":"https://w3id.org/edc/v0.0.1/ns/"},
  "@id": "$DTR_CONTRACT_ID",
  "@type": "ContractDefinition",
  "accessPolicyId": "$ACCESS_POLICY_ID",
  "contractPolicyId": "$USAGE_POLICY_ID",
  "assetsSelector": {
    "@type": "Criterion",
    "operandLeft": "https://w3id.org/edc/v0.0.1/ns/id",
    "operator": "=",
    "operandRight": "$DTR_ASSET_ID"
  }
}
JSON
  post "/v3/contractdefinitions" /tmp/cd.json "DTR contract definition"
fi

log "Done."
