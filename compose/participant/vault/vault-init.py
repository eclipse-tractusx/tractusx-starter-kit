#!/usr/bin/env python3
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
"""Seed Vault with the secrets the connector, registry and Hub read at boot.

Runs on the Industry Core Hub image, which already carries python3 and
cryptography, so the container installs nothing at start-up. An earlier
version ran on alpine and `apk add`-ed curl, jq and openssl on every boot,
which made a reliable start depend on a package mirror being up.

Every value is written through json.dumps, so a password containing a quote
or a backslash cannot produce a malformed request.
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec

VAULT_ADDR = os.environ.get("VAULT_ADDR", "http://vault:8200").rstrip("/")
VAULT_TOKEN = os.environ.get("VAULT_TOKEN", "root")
MAX_ATTEMPTS = int(os.environ.get("VAULT_MAX_ATTEMPTS", "30"))
INTERVAL = float(os.environ.get("VAULT_RETRY_INTERVAL", "3"))


def need(name):
    value = os.environ.get(name)
    if not value:
        sys.exit("ERROR: %s env var must be set" % name)
    return value


def vault_put(path, data):
    body = json.dumps({"data": data}).encode()
    request = urllib.request.Request(
        "%s/v1/secret/data/%s" % (VAULT_ADDR, path),
        data=body,
        headers={"X-Vault-Token": VAULT_TOKEN, "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            if response.status not in (200, 204):
                sys.exit("ERROR: vault_put %s returned HTTP %s" % (path, response.status))
    except urllib.error.HTTPError as error:
        sys.exit("ERROR: vault_put %s returned HTTP %s" % (path, error.code))
    except urllib.error.URLError as error:
        sys.exit("ERROR: vault_put %s could not reach Vault: %s" % (path, error.reason))


BPN = need("BPN")

print(">>> Waiting for Vault to be ready at %s..." % VAULT_ADDR)
for attempt in range(1, MAX_ATTEMPTS + 1):
    try:
        urllib.request.urlopen(VAULT_ADDR + "/v1/sys/health", timeout=5).read()
        break
    except Exception:
        if attempt == MAX_ATTEMPTS:
            sys.exit("ERROR: Vault did not become ready after %d attempts." % MAX_ATTEMPTS)
        print("    Vault not ready (attempt %d/%d), retrying in %gs..."
              % (attempt, MAX_ATTEMPTS, INTERVAL))
        time.sleep(INTERVAL)
print(">>> Vault is ready.")

print(">>> Generating EC secp256k1 keypair...")
key = ec.generate_private_key(ec.SECP256K1())
private_pem = key.private_bytes(
    serialization.Encoding.PEM,
    serialization.PrivateFormat.TraditionalOpenSSL,   # same as `openssl ecparam -genkey`
    serialization.NoEncryption(),
).decode()
public_pem = key.public_key().public_bytes(
    serialization.Encoding.PEM,
    serialization.PublicFormat.SubjectPublicKeyInfo,  # same as `openssl ec -pubout`
).decode()
print(">>> Keypair generated.")

print(">>> Seeding edc/private_key_%s ..." % BPN)
vault_put("edc/private_key_%s" % BPN, {"content": private_pem})

print(">>> Seeding edc/public_key_%s ..." % BPN)
vault_put("edc/public_key_%s" % BPN, {"content": public_pem})

# The IdentityHub STS uses a random client secret, not the BPN. Set
# EDC_OAUTH_CLIENT_SECRET to the value the dataspace operator issued.
print(">>> Seeding edc/oauth-client-secret ...")
vault_put("edc/oauth-client-secret", {"content": need("EDC_OAUTH_CLIENT_SECRET")})

print(">>> Seeding edc/database ...")
vault_put("edc/database", {
    "EDC_DATASOURCE_DEFAULT_URL": "jdbc:postgresql://postgres:5432/edc",
    "EDC_DATASOURCE_DEFAULT_USER": "edc",
    "EDC_DATASOURCE_DEFAULT_PASSWORD": need("EDC_DB_PASSWORD"),
})

print(">>> Seeding edc/controlplane ...")
vault_put("edc/controlplane", {"WEB_HTTP_MANAGEMENT_AUTH_KEY": need("EDC_MGMT_API_KEY")})

print(">>> Seeding dtr/database ...")
vault_put("dtr/database", {
    "SPRING_DATASOURCE_URL": "jdbc:postgresql://postgres:5432/dtr",
    "SPRING_DATASOURCE_USERNAME": "dtr",
    "SPRING_DATASOURCE_PASSWORD": need("DTR_DB_PASSWORD"),
})

print(">>> Seeding ichub/database ...")
vault_put("ichub/database", {"ichub-password": need("ICH_DB_PASSWORD")})

print(">>> Vault seeding complete.")
