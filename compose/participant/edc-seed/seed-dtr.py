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
"""Publish this participant's Digital Twin Registry as a contract offer.

ich-backend registers an access policy, a usage policy and a
DigitalTwinEventAPI asset at start-up, but not the DigitalTwinRegistry asset
that partner discovery filters on. Without it no partner finds this DTR, and
the Hub's own UI reports "No DTR found for partner".

Policy ids are content hashes -- ichub:policy:[<qualifier>:]<blake2b-128 of
the ODRL policy> -- so they change whenever the policy text changes, and
Industry Core Hub 0.6.0 adds a "dtr" qualifier for the registry policies.
Hardcoding them breaks silently on an upgrade, so this discovers them by ODRL
action instead: "access" for the access policy, "use" for the usage policy,
with registry-qualified policies preferred. Pin ACCESS_POLICY_ID and
USAGE_POLICY_ID to skip discovery.

Idempotent: it checks for each resource before creating it.

Runs on the Industry Core Hub image, which already has python3, so the
container installs nothing at start-up.
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request

MGMT = os.environ.get("EDC_MGMT_URL", "http://edc-controlplane:8081/management").rstrip("/")
POLICY_PREFIX = os.environ.get("POLICY_PREFIX", "ichub:policy:")
ATTEMPTS = int(os.environ.get("DISCOVERY_ATTEMPTS", "120"))
INTERVAL = float(os.environ.get("DISCOVERY_INTERVAL", "3"))


def log(message):
    print("[seed-dtr] %s" % message, flush=True)


def need(name):
    value = os.environ.get(name)
    if not value:
        sys.exit("[seed-dtr] ERROR: %s must be set" % name)
    return value


def call(path, body=None):
    """Return (status, parsed-json-or-None). Never raises on an HTTP error."""
    request = urllib.request.Request(
        MGMT + path,
        data=json.dumps(body).encode() if body is not None else None,
        headers={"X-Api-Key": KEY, "Content-Type": "application/json"},
        method="POST" if body is not None else "GET",
    )
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            raw = response.read()
            try:
                return response.status, json.loads(raw)
            except ValueError:
                return response.status, None
    except urllib.error.HTTPError as error:
        try:
            return error.code, json.loads(error.read())
        except Exception:
            return error.code, None
    except urllib.error.URLError:
        return 0, None


def action_of(permission):
    """The permission's ODRL action, whatever shape the connector used."""
    action = permission.get("odrl:action", permission.get("action"))
    if isinstance(action, dict):
        return action.get("@id") or action.get("odrl:type") or action.get("@type") or ""
    return action or ""


def permissions_of(definition):
    policy = definition.get("policy") or {}
    found = policy.get("odrl:permission", policy.get("permission", []))
    if isinstance(found, dict):
        return [found]
    return found or []


def classify(definitions, prefix):
    """Reduce policy definitions to (kind, id) pairs; kind is access/use/other."""
    pairs = []
    for definition in definitions:
        identifier = definition.get("@id") or ""
        if not identifier.startswith(prefix):
            continue
        # "odrl:use" stays prefixed; a CX-context action expands to a URL.
        verbs = [str(action_of(p)).rsplit(":", 1)[-1].rsplit("/", 1)[-1]
                 for p in permissions_of(definition)]
        if "access" in verbs:
            kind = "access"
        elif "use" in verbs:
            kind = "use"
        else:
            kind = "other"
        pairs.append((kind, identifier))
    return pairs


def pick(kind, pairs, prefix):
    """One id of this kind, preferring a registry-qualified policy."""
    matching = [identifier for found, identifier in pairs if found == kind]
    if not matching:
        return None
    qualified = [m for m in matching if (prefix + "dtr:") in m]
    return (qualified or matching)[0]


def discover_policies():
    log("Discovering ich-backend policies at %s (prefix '%s') ..." % (MGMT, POLICY_PREFIX))
    found = []
    status = 0
    for attempt in range(1, ATTEMPTS + 1):
        status, payload = call("/v3/policydefinitions/request", {
            "@context": {"@vocab": "https://w3id.org/edc/v0.0.1/ns/"},
            "@type": "QuerySpec", "limit": 1000})
        if status == 200 and isinstance(payload, list):
            found = classify(payload, POLICY_PREFIX)
            access = pick("access", found, POLICY_PREFIX)
            usage = pick("use", found, POLICY_PREFIX)
            if access and usage:
                log("Found access policy: %s" % access)
                log("Found usage  policy: %s" % usage)
                return access, usage
        if attempt % 10 == 0:
            log("  still waiting for ich-backend policies (attempt %d/%d, last HTTP %s)"
                % (attempt, ATTEMPTS, status))
        time.sleep(INTERVAL)

    log("ERROR: no '%s*' access+usage policy pair appeared after %gs (last HTTP %s)."
        % (POLICY_PREFIX, ATTEMPTS * INTERVAL, status))
    log("       ich-backend registers these at startup -- check its logs.")
    if found:
        log("       Policies matching the prefix that WERE found:")
        for kind, identifier in found:
            log("         %s %s" % (kind, identifier))
    else:
        log("       No policy with that prefix exists in the controlplane.")
        log("       If this ICH version uses a different prefix, set POLICY_PREFIX,")
        log("       or pin ACCESS_POLICY_ID and USAGE_POLICY_ID explicitly.")
    sys.exit(1)


def create(path, body, name):
    status, payload = call(path, body)
    if status in (200, 201, 204):
        log("Created %s (HTTP %s)." % (name, status))
    else:
        log("ERROR creating %s (HTTP %s):" % (name, status))
        if payload is not None:
            log(json.dumps(payload)[:500])
        sys.exit(1)


if __name__ == "__main__":
    KEY = need("EDC_MGMT_API_KEY")
    BPN = need("BPN")
    ASSET_ID = os.environ.get("DTR_ASSET_ID") or "%s-dtr-asset" % BPN
    CONTRACT_ID = os.environ.get("DTR_CONTRACT_ID") or "%s-dtr-contract" % BPN
    DTR_BASE_URL = os.environ.get("DTR_BASE_URL", "http://dtr:4243/api/v3")

    access_id = os.environ.get("ACCESS_POLICY_ID")
    usage_id = os.environ.get("USAGE_POLICY_ID")
    if access_id and usage_id:
        log("Using pinned policy ids: access=%s usage=%s" % (access_id, usage_id))
    else:
        access_id, usage_id = discover_policies()

    if call("/v3/assets/%s" % ASSET_ID)[0] == 200:
        log("Asset %s already exists -- skipping." % ASSET_ID)
    else:
        create("/v3/assets", {
            "@context": {"@vocab": "https://w3id.org/edc/v0.0.1/ns/",
                         "edc": "https://w3id.org/edc/v0.0.1/ns/",
                         "dct": "http://purl.org/dc/terms/",
                         "cx-common": "https://w3id.org/catenax/ontology/common#",
                         "cx-taxo": "https://w3id.org/catenax/taxonomy#"},
            "@id": ASSET_ID,
            "@type": "Asset",
            "properties": {"dct:type": {"@id": "cx-taxo:DigitalTwinRegistry"},
                           "cx-common:version": "3.0",
                           "id": ASSET_ID},
            "dataAddress": {"@type": "DataAddress", "type": "HttpData",
                            "baseUrl": DTR_BASE_URL, "proxyPath": "true",
                            "proxyMethod": "true", "proxyQueryParams": "true",
                            "proxyBody": "true"},
        }, "DTR asset")

    if call("/v3/contractdefinitions/%s" % CONTRACT_ID)[0] == 200:
        log("Contract def %s already exists -- skipping." % CONTRACT_ID)
    else:
        create("/v3/contractdefinitions", {
            "@context": {"@vocab": "https://w3id.org/edc/v0.0.1/ns/",
                         "edc": "https://w3id.org/edc/v0.0.1/ns/"},
            "@id": CONTRACT_ID,
            "@type": "ContractDefinition",
            "accessPolicyId": access_id,
            "contractPolicyId": usage_id,
            "assetsSelector": {"@type": "Criterion",
                               "operandLeft": "https://w3id.org/edc/v0.0.1/ns/id",
                               "operator": "=",
                               "operandRight": ASSET_ID},
        }, "DTR contract definition")

    log("Done.")
