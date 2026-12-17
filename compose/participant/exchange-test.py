#!/usr/bin/env python3
# SPDX-FileCopyrightText: 2026 Capgemini Engineering Deutschland S.A.S. & Co. KG
# SPDX-FileCopyrightText: 2026 Contributors to the Eclipse Foundation
#
# SPDX-License-Identifier: Apache-2.0
"""Run one complete data exchange against this participant's own connector.

Catalog, negotiation, agreement, transfer, EDR and data pull -- the whole
chain, with no second BPN and no extra network. The connector is both
provider and consumer, so the DSP callbacks it makes to itself resolve;
that is what lets this work from a laptop with no inbound reachability.

A remote partner cannot complete a negotiation with you unless
EDC_DSP_CALLBACK_ADDRESS is an address that partner can reach. Fetching a
partner's catalog needs no callback and works regardless.

Reads ports from .env. Pass --in-cluster on a host that cannot reach
published container ports; MGMT_URL and DSP_URL override the endpoints.
"""
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

def env_file():
    """Read .env next to this script. Empty when it is piped in on stdin."""
    values = {}
    try:
        here = os.path.dirname(os.path.abspath(__file__))
    except NameError:                       # piped in: python3 - < exchange-test.py
        return values
    try:
        with open(os.path.join(here, ".env"), encoding="utf-8") as handle:
            for line in handle:
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    key, _, value = line.partition("=")
                    values[key] = value          # last wins, as compose does
    except FileNotFoundError:
        pass
    return values


# The environment wins over .env, so this also runs inside a container where
# only the three values it needs are passed in.
ENV = env_file()


def setting(name, default=""):
    return os.environ.get(name) or ENV.get(name, default)


if "--in-cluster" in sys.argv:
    # Some hosts cannot reach published container ports. Re-run this script
    # inside the compose network, where the ports are irrelevant.
    here = os.path.dirname(os.path.abspath(__file__))
    # Anything set in the environment is forwarded, so the same flag drives a
    # second participant: MGMT_URL=http://cp-b:8081/management DSP_URL=...
    forward = {
        "BPN": setting("BPN"),
        "EDC_MGMT_API_KEY": setting("EDC_MGMT_API_KEY"),
        "MGMT_URL": setting("MGMT_URL", "http://edc-controlplane:8081/management"),
    }
    if os.environ.get("DSP_URL"):
        forward["DSP_URL"] = os.environ["DSP_URL"]
    passthrough = []
    for name, value in forward.items():
        passthrough += ["-e", "%s=%s" % (name, value)]
    with open(__file__, "rb") as source:
        sys.exit(subprocess.run(
            ["docker", "compose", "exec", "-T"] + passthrough
            + ["ich-backend", "python3", "-"],
            stdin=source, cwd=here, check=False).returncode)


BPN = setting("BPN")
KEY = setting("EDC_MGMT_API_KEY")
if not BPN or not KEY:
    sys.exit("BPN and EDC_MGMT_API_KEY must be set (in .env, or passed in)\n"
             "run ./generate-env.sh first")

MGMT = setting("MGMT_URL",
               "http://localhost:%s/management" % setting("EDC_MGMT_HOST_PORT", "8081"))
DSP = setting("DSP_URL", "http://edc-controlplane:8084/api/v1/dsp")
CTX = {"@vocab": "https://w3id.org/edc/v0.0.1/ns/",
       "odrl": "http://www.w3.org/ns/odrl/2/"}
HEADERS = {"X-Api-Key": KEY, "Content-Type": "application/json"}


def call(path, body=None):
    request = urllib.request.Request(
        MGMT + path,
        data=json.dumps(body).encode() if body is not None else None,
        headers=HEADERS,
        method="POST" if body is not None else "GET",
    )
    try:
        return json.loads(urllib.request.urlopen(request, timeout=60).read().decode())
    except urllib.error.HTTPError as error:
        sys.exit("HTTP %s on %s\n%s" % (error.code, path, error.read().decode()[:500]))
    except urllib.error.URLError as error:
        sys.exit("cannot reach %s (%s) -- is the stack up?" % (MGMT, error.reason))


def await_state(path, done, label):
    for _ in range(90):
        record = call(path)
        state = record.get("state")
        if state in done:
            return state, record
        time.sleep(2)
    sys.exit("%s stuck in %s after 180s" % (label, state))


def one_of(value):
    return value[0] if isinstance(value, list) else value


print("catalog  ...", end=" ", flush=True)
catalog = call("/v4/catalog/request", {
    "@context": CTX, "@type": "CatalogRequest", "counterPartyId": BPN,
    "counterPartyAddress": DSP, "protocol": "dataspace-protocol-http"})
datasets = catalog.get("dcat:dataset") or []
datasets = [datasets] if isinstance(datasets, dict) else datasets
if not datasets:
    sys.exit("no datasets offered -- did edc-seed run? docker compose logs edc-seed")
chosen = next((d for d in datasets if d["@id"].endswith("-dtr-asset")), datasets[0])
print("%d offer(s), using %s" % (len(datasets), chosen["@id"]))

policy = dict(one_of(chosen["odrl:hasPolicy"]))
# assigner and target are objects: a bare string fails validation.
policy["odrl:target"] = {"@id": chosen["@id"]}
policy["odrl:assigner"] = {"@id": BPN}

print("negotiate...", end=" ", flush=True)
negotiation = call("/v4/contractnegotiations", {
    "@context": CTX, "@type": "ContractRequest", "counterPartyAddress": DSP,
    "protocol": "dataspace-protocol-http", "policy": policy})
state, record = await_state("/v4/contractnegotiations/" + negotiation["@id"],
                            ("FINALIZED", "TERMINATED"), "negotiation")
if state != "FINALIZED":
    sys.exit("negotiation %s: %s" % (state, record.get("errorDetail")))
agreement = record["contractAgreementId"]
print("FINALIZED, agreement %s" % agreement)

print("transfer ...", end=" ", flush=True)
transfer = call("/v4/transferprocesses", {
    "@context": CTX, "@type": "TransferRequest", "connectorId": BPN,
    "counterPartyAddress": DSP, "contractId": agreement,
    "protocol": "dataspace-protocol-http", "transferType": "HttpData-PULL"})
state, record = await_state("/v4/transferprocesses/" + transfer["@id"],
                            ("STARTED", "COMPLETED", "TERMINATED"), "transfer")
if state == "TERMINATED":
    sys.exit("transfer TERMINATED: %s" % record.get("errorDetail"))
print(state)

# Only the consumer side of a transfer has an EDR, so ask the EDR store
# rather than filtering transfer processes.
# The EDR endpoints are a Tractus-X addition and exist only at v3 -- /v4/edrs
# is a 404 on 0.13.0 -- so these two calls stay on v3 while the rest moved to v4.
entries = call("/v3/edrs/request", {"@context": CTX, "@type": "QuerySpec",
                                   "offset": 0, "limit": 50})
match = [e for e in entries
         if (e.get("transferProcessId") or e.get("@id")) == transfer["@id"]]
if not match:
    sys.exit("no EDR issued for %s" % transfer["@id"])
edr = call("/v3/edrs/%s/dataaddress"
           % (match[0].get("transferProcessId") or match[0]["@id"]))

endpoint = edr["endpoint"].rstrip("/")
# Only rewrite a host-side address. When the provider advertises a real
# hostname -- a second participant on a shared network -- that name is the
# one to use, and redirecting it here would pull from the wrong data plane.
if "localhost" not in MGMT and urllib.parse.urlsplit(endpoint).hostname == "localhost":
    endpoint = urllib.parse.urlunsplit(
        urllib.parse.urlsplit(endpoint)._replace(netloc="edc-dataplane:8081"))
# proxyPath appends to a baseUrl that already ends in /api/v3.
suffix = "/shell-descriptors" if chosen["@id"].endswith("-dtr-asset") else ""
print("pull     ... %s%s" % (endpoint, suffix))
pull = urllib.request.Request(endpoint + suffix,
                              headers={"Authorization": edr["authorization"]})
try:
    print("\nPULLED:", urllib.request.urlopen(pull, timeout=60).read().decode()[:400])
except urllib.error.HTTPError as error:
    sys.exit("pull HTTP %s: %s" % (error.code, error.read().decode()[:300]))
print("\nExchange complete: catalog, negotiation, agreement, transfer, pull.")
