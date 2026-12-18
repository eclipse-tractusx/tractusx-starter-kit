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
# Seeds the ichub "own legal_entity" row with the correct BPN.
#
# Rationale:
#   The ich-backend inserts a legal_entity row with id=1 the first time it
#   handles a request that references the "own company". If PARTICIPANT_ID is
#   unset/empty at that moment, the row is created with bpnl='' and the
#   application never fixes it on later restarts. Any subsequent
#   twin-registration request then crashes inside dtr_provider_manager with:
#     pydantic ValidationError: ReferenceKey.value string_too_short
#
# This script runs after ich-backend has performed its schema migrations, then:
#   - waits for the `legal_entity` table to exist,
#   - upserts (id=1, bpnl=$BPN), but only overwriting bpnl if it is currently
#     empty/NULL, so a healthy DB is never modified.
#
# Idempotent — safe to run on every container start.
# =============================================================================
set -eu

: "${BPN:?BPN env var must be set (e.g. BPNL0000000000XX)}"
: "${ICH_DB_PASSWORD:?ICH_DB_PASSWORD env var must be set}"

export PGPASSWORD="$ICH_DB_PASSWORD"
PSQL="psql -v ON_ERROR_STOP=1 -h postgres -U ichub -d ichub"

echo "[seed-ichub] Waiting for legal_entity table to exist..."
for i in $(seq 1 60); do
  if $PSQL -tAc "SELECT to_regclass('public.legal_entity');" 2>/dev/null | grep -q legal_entity; then
    echo "[seed-ichub] legal_entity table found."
    break
  fi
  echo "[seed-ichub] not ready yet (attempt $i/60), sleeping 5s..."
  sleep 5
done

if ! $PSQL -tAc "SELECT to_regclass('public.legal_entity');" 2>/dev/null | grep -q legal_entity; then
  echo "[seed-ichub] ERROR: legal_entity table never appeared. Is ich-backend healthy?"
  exit 1
fi

echo "[seed-ichub] Upserting legal_entity (id=1, bpnl=$BPN)..."
$PSQL <<SQL
INSERT INTO legal_entity (id, bpnl) VALUES (1, '$BPN')
ON CONFLICT (id) DO UPDATE SET bpnl = EXCLUDED.bpnl
WHERE legal_entity.bpnl IS NULL OR legal_entity.bpnl = '';
SQL

echo "[seed-ichub] Current legal_entity row:"
$PSQL -c "SELECT id, bpnl FROM legal_entity WHERE id = 1;"
echo "[seed-ichub] Done."
