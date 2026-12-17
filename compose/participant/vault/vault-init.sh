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
set -e

VAULT_ADDR="${VAULT_ADDR:-http://vault:8200}"
VAULT_TOKEN="${VAULT_TOKEN:-root}"
: "${BPN:?BPN env var must be set}"

# Helper: PUT a JSON body to Vault KV v2
vault_put() {
  SECRET_PATH="$1"    # <-- NOT "PATH" (that breaks the shell)
  DATA="$2"
  HTTP_STATUS=$(curl -s -o /dev/null -w "%{http_code}" \
    -X POST \
    -H "X-Vault-Token: ${VAULT_TOKEN}" \
    -H "Content-Type: application/json" \
    -d "${DATA}" \
    "${VAULT_ADDR}/v1/secret/data/${SECRET_PATH}")
  if [ "$HTTP_STATUS" -ne 200 ] && [ "$HTTP_STATUS" -ne 204 ]; then
    echo "ERROR: vault_put ${SECRET_PATH} returned HTTP ${HTTP_STATUS}"
    exit 1
  fi
}

echo ">>> Waiting for Vault to be ready at ${VAULT_ADDR}..."
ATTEMPTS=0
MAX_ATTEMPTS=30
until curl -sf "${VAULT_ADDR}/v1/sys/health" > /dev/null 2>&1; do
  ATTEMPTS=$((ATTEMPTS + 1))
  if [ "$ATTEMPTS" -ge "$MAX_ATTEMPTS" ]; then
    echo "ERROR: Vault did not become ready after ${MAX_ATTEMPTS} attempts."
    exit 1
  fi
  echo "    Vault not ready (attempt ${ATTEMPTS}/${MAX_ATTEMPTS}), retrying in 3s..."
  sleep 3
done
echo ">>> Vault is ready."

echo ">>> Generating EC secp256k1 keypair..."
TMPDIR=$(mktemp -d)
openssl ecparam -name secp256k1 -genkey -noout -out "${TMPDIR}/private_key.pem"
openssl ec -in "${TMPDIR}/private_key.pem" -pubout -out "${TMPDIR}/public_key.pem" 2>/dev/null
echo ">>> Keypair generated."

PRIVATE_KEY=$(cat "${TMPDIR}/private_key.pem" | awk '{printf "%s\\n", $0}')
PUBLIC_KEY=$(cat "${TMPDIR}/public_key.pem" | awk '{printf "%s\\n", $0}')

echo ">>> Seeding edc/private_key_${BPN} ..."
vault_put "edc/private_key_${BPN}" "{\"data\":{\"content\":\"${PRIVATE_KEY}\"}}"

echo ">>> Seeding edc/public_key_${BPN} ..."
vault_put "edc/public_key_${BPN}" "{\"data\":{\"content\":\"${PUBLIC_KEY}\"}}"

echo ">>> Seeding edc/oauth-client-secret ..."
# IdentityHub STS uses a random client secret, not the BPN. Set
# EDC_OAUTH_CLIENT_SECRET in .env to the value the dataspace operator issued
# for this participant.
#
# NOTE: the value may contain characters that are unsafe in inline JSON
# (e.g. ", \, $, backticks). Use jq to build the JSON body so any value is
# escaped correctly; otherwise Vault returns HTTP 400 on malformed JSON.
OAUTH_SECRET_VALUE="${EDC_OAUTH_CLIENT_SECRET:?EDC_OAUTH_CLIENT_SECRET env var must be set}"
OAUTH_SECRET_JSON=$(jq -n --arg v "$OAUTH_SECRET_VALUE" '{data:{content:$v}}')
vault_put "edc/oauth-client-secret" "$OAUTH_SECRET_JSON"

echo ">>> Seeding edc/database ..."
vault_put "edc/database" "{\"data\":{\"EDC_DATASOURCE_DEFAULT_URL\":\"jdbc:postgresql://postgres:5432/edc\",\"EDC_DATASOURCE_DEFAULT_USER\":\"edc\",\"EDC_DATASOURCE_DEFAULT_PASSWORD\":\"${EDC_DB_PASSWORD:?EDC_DB_PASSWORD env var must be set}\"}}"

echo ">>> Seeding edc/controlplane ..."
vault_put "edc/controlplane" "{\"data\":{\"WEB_HTTP_MANAGEMENT_AUTH_KEY\":\"${EDC_MGMT_API_KEY:?EDC_MGMT_API_KEY env var must be set}\"}}"

echo ">>> Seeding dtr/database ..."
vault_put "dtr/database" "{\"data\":{\"SPRING_DATASOURCE_URL\":\"jdbc:postgresql://postgres:5432/dtr\",\"SPRING_DATASOURCE_USERNAME\":\"dtr\",\"SPRING_DATASOURCE_PASSWORD\":\"${DTR_DB_PASSWORD:?DTR_DB_PASSWORD env var must be set}\"}}"

echo ">>> Seeding ichub/database ..."
vault_put "ichub/database" "{\"data\":{\"ichub-password\":\"${ICH_DB_PASSWORD:?ICH_DB_PASSWORD env var must be set}\"}}"

rm -rf "${TMPDIR}"
echo ">>> Vault seeding complete."