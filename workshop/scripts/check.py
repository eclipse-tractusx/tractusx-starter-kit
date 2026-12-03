#!/usr/bin/env python3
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

"""The workshop's checkpoints, checked against your own running dataspace.

    python3 ../workshop/scripts/check.py        # progress over every module
    python3 ../workshop/scripts/check.py 4      # one module, with hints

It only reads (and, for module 5, asks the consumer for the provider's catalog):
it never changes your dataspace. Python standard library only.

Environment: GATEWAY_PORT (default 8080), DATASPACE_DIR (default: ./tractusx-dataspace,
or the current folder if it holds a generated bundle).
"""
import base64
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

PORT = os.environ.get("GATEWAY_PORT", "8080")
GW = f"http://localhost:{PORT}"
API_KEY = "password"
EDC = "https://w3id.org/edc/v0.0.1/ns/"
QUERY = {"@context": {"@vocab": EDC}, "@type": "QuerySpec", "limit": 1000}
CTX = ["https://w3id.org/catenax/2025/9/policy/context.jsonld", "https://w3id.org/edc/connector/management/v0.0.1"]
DSP_VERSION = "2025-1"

COLOR = sys.stdout.isatty() and os.environ.get("NO_COLOR") is None
GREEN, RED, YELLOW, DIM, BOLD, RESET = (
    ("\033[32m", "\033[31m", "\033[33m", "\033[2m", "\033[1m", "\033[0m") if COLOR else ("",) * 6
)


class Unreachable(Exception):
    pass


# --- the dataspace ---------------------------------------------------------------------

def find_bundle():
    candidates = [os.environ.get("DATASPACE_DIR"), ".", "tractusx-dataspace", "../tractusx-dataspace"]
    here = Path(__file__).resolve().parent
    candidates.append(str(here.parent.parent / "tractusx-dataspace"))
    for candidate in candidates:
        if candidate and (Path(candidate) / "seed" / "plan.json").is_file():
            return Path(candidate)
    return None


def load_participants():
    """name -> {bpn, did}, from the bundle's seed plan, or the defaults."""
    bundle = find_bundle()
    if bundle:
        plan = json.loads((bundle / "seed" / "plan.json").read_text())
        return {p["name"]: {"bpn": p["bpn"], "did": p["did"]} for p in plan.get("participants", [])}
    defaults = {"provider": "BPNL000000000001", "consumer": "BPNL000000000002"}
    return {n: {"bpn": b, "did": f"did:web:{n}.local:identityhub:{b}"} for n, b in defaults.items()}


PARTICIPANTS = load_participants()


def did(name):
    return PARTICIPANTS.get(name, {}).get("did", "")


def http(method, url, body=None, headers=None):
    data = json.dumps(body).encode() if body is not None else None
    request = urllib.request.Request(url, data=data, method=method,
                                     headers={"Content-Type": "application/json", **(headers or {})})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            text = response.read().decode()
            return response.status, (json.loads(text) if text.strip()[:1] in ("[", "{") else text)
    except urllib.error.HTTPError as error:
        return error.code, error.read().decode()[:300]
    except (urllib.error.URLError, ConnectionError, TimeoutError) as error:
        raise Unreachable(f"{url}: {error}") from error


def mgmt(name, method, path, body=None):
    return http(method, f"{GW}/{name}/management{path}", body, {"x-api-key": API_KEY})


def query(name, entity):
    status, body = mgmt(name, "POST", f"/v3/{entity}/request", QUERY)
    if status != 200 or not isinstance(body, list):
        return []
    return body


def asset_ids(name):
    return {a.get("@id") for a in query(name, "assets")}


def agreements(name):
    return query(name, "contractagreements")


def agreed_assets(name):
    return {a.get("assetId") for a in agreements(name)}


def negotiations(name):
    return query(name, "contractnegotiations")


def transfers(name):
    return query(name, "transferprocesses")


def covered(name, asset_id):
    """The contract definitions on `name` that offer `asset_id` (empty selector = all assets)."""
    found = []
    for definition in query(name, "contractdefinitions"):
        selector = definition.get("assetsSelector") or []
        selector = selector if isinstance(selector, list) else [selector]
        if not selector or any(asset_id in json.dumps(c) for c in selector):
            found.append(definition)
    return found


def catalog_ids(consumer, provider):
    body = {"@context": CTX, "@type": "CatalogRequest",
            "counterPartyAddress": f"http://{provider}-dsp.local/api/v1/dsp/{DSP_VERSION}",
            "counterPartyId": did(provider), "protocol": f"dataspace-protocol-http:{DSP_VERSION}",
            "edc:querySpec": {"limit": 1000}}
    status, catalog = mgmt(consumer, "POST", "/v3/catalog/request", body)
    if status != 200 or not isinstance(catalog, dict):
        return None
    datasets = catalog.get("dataset") or catalog.get("dcat:dataset") or []
    datasets = datasets if isinstance(datasets, list) else [datasets]
    return {d.get("@id") or d.get("id") for d in datasets}


def identity_credentials(name):
    """The credentials in a participant's wallet, from its IdentityHub identity API.

    The participant context id is the DID, verbatim; the API key is base64(DID).randomChars.
    """
    api_key = base64.b64encode(did(name).encode()).decode() + ".randomChars"
    status, body = http("GET", f"{GW}/{name}/identity/v1alpha/participants/{did(name)}/credentials",
                        headers={"x-api-key": api_key})
    return body if status == 200 and isinstance(body, list) else []


# --- the checkpoints -------------------------------------------------------------------
# Each check returns (passed, message, hint). A module passes when its required checks do;
# checks marked stretch are bonus.

def crlf_files(folder):
    """Scripts and configuration with Windows line endings, which break bash and the containers."""
    found = []
    for pattern in ("*.sh", "*.py", "*.yaml", "*.conf", "seed/*", "gateway/*"):
        for path in folder.glob(pattern):
            if path.is_file() and b"\r\n" in path.read_bytes()[:65536]:
                found.append(path.name)
    return sorted(set(found))


def bundle_checks():
    """Checks of the files themselves, shown even when the dataspace is not running."""
    bundle = find_bundle()
    if bundle is None:
        return []
    bad = crlf_files(bundle)
    return [(not bad, "The bundle's files have Linux line endings",
             f"Windows line endings (CRLF) in {', '.join(bad[:4])}. Run: "
             "python3 ../workshop/scripts/fix-line-endings.py", False)]


def module2():
    checks = []
    status, _ = http("GET", f"{GW}/echo/")
    checks.append((status == 200, "The gateway answers on " + GW, "Run ./up.sh in tractusx-dataspace/, or export GATEWAY_PORT.", False))
    for name in ("provider", "consumer"):
        status, _ = mgmt(name, "POST", "/v3/assets/request", QUERY)
        checks.append((status == 200, f"The {name}'s management API answers with the API key",
                       f"docker compose ps: is {name}-controlplane healthy?", False))
    for name in ("provider", "consumer"):
        types = {t for c in identity_credentials(name) for t in (c.get("verifiableCredential", {}).get("credential", {}).get("type") or [])}
        needed = {"MembershipCredential", "BpnCredential", "DataExchangeGovernanceCredential"}
        checks.append((needed <= types, f"The {name}'s wallet holds its credentials",
                       "up.sh issues them at the end: did it finish? Re-run ./up.sh.", False))
    return checks


def module3():
    consumer_ok = any(n.get("state") == "FINALIZED" and n.get("type") == "CONSUMER" for n in negotiations("consumer"))
    pulled = any(t.get("state") in ("STARTED", "COMPLETED") and t.get("type") == "CONSUMER" for t in transfers("consumer"))
    swapped = any(n.get("state") == "FINALIZED" and n.get("type") == "CONSUMER" for n in negotiations("provider"))
    return [
        (consumer_ok, "The consumer negotiated a contract with the provider", "Run python3 exchange.py (module 3.1).", False),
        (pulled, "The consumer started a transfer", "Run python3 exchange.py (module 3.1).", False),
        (swapped, "Challenge: the provider negotiated as a consumer (roles turned)",
         "Set PROVIDER, CONSUMER and PROVIDER_DID when running exchange.py.", False),
    ]


def module4():
    provider_assets = asset_ids("provider")
    has_asset = "my-first-asset" in provider_assets
    offered = has_asset and bool(covered("provider", "my-first-asset"))
    agreed = agreed_assets("consumer")
    transferred = {t.get("assetId") for t in transfers("consumer") if t.get("state") in ("STARTED", "COMPLETED")}
    parts = "parts-list" in provider_assets and "parts-list" in agreed
    return [
        (has_asset, "The provider has an asset with @id my-first-asset", "Module 4.2.", False),
        (offered, "A contract definition offers my-first-asset", "Module 4.4: without a contract definition, nothing is offered.", False),
        ("my-first-asset" in agreed, "The consumer holds an agreement for my-first-asset", "Module 4.5–4.6.", False),
        ("my-first-asset" in transferred, "The consumer started a transfer for my-first-asset", "Module 4.6.", False),
        (parts, "Challenge: parts-list offered and agreed", "Module 4, challenge.", False),
    ]


def module5():
    provider_assets = asset_ids("provider")
    visible = catalog_ids("consumer", "provider")
    if visible is None:
        return [(False, "The consumer can read the provider's catalog", "Run check.py 2 first.", False)]
    agreed = agreed_assets("consumer")
    secret_offered = "secret-asset" in provider_assets and bool(covered("provider", "secret-asset"))
    return [
        ("consumer-only" in provider_assets, "The provider has the asset consumer-only", "Module 5.2.", False),
        ("consumer-only" in visible, "The consumer sees consumer-only in the catalog", "Check the BPN in the access policy.", False),
        ("consumer-only" in agreed, "The consumer holds an agreement for consumer-only", "Negotiate it as in module 4.5.", False),
        (secret_offered, "Challenge: secret-asset exists and a contract definition offers it",
         "An asset nobody offers is trivially invisible: give it a contract definition.", False),
        (secret_offered and "secret-asset" not in visible, "Challenge: the consumer cannot see secret-asset",
         "Its access policy must exclude BPNL000000000002.", False),
    ]


def module6():
    # The registry's owning tenant sees every shell with every specificAssetId (module 7.2).
    status, shells = http("GET", f"{GW}/provider/dtr/api/v3/shell-descriptors", headers={"Edc-Bpn": "default-tenant"})
    items = shells.get("result", []) if status == 200 and isinstance(shells, dict) else []
    twin = any(s.get("idShort") == "workshop-twin" for s in items)
    dtr_assets = []
    for asset in query("provider", "assets"):
        if "DigitalTwinRegistry" in json.dumps(asset.get("properties", {})):
            dtr_assets.append(asset.get("@id"))
    agreed = agreed_assets("consumer")
    return [
        (twin, "The provider's registry holds a shell with idShort workshop-twin", "Bonus, section 6.2.", False),
        (bool(dtr_assets), "The provider offers its registry as an asset of type DigitalTwinRegistry", "Bonus, section 6.3.", False),
        (any(a in agreed for a in dtr_assets), "The consumer holds an agreement for the registry asset", "Bonus, the challenge.", False),
    ]


MODULES = {
    2: ("Launch your dataspace", module2),
    3: ("Your first data exchange", module3),
    4: ("Do it by hand", module4),
    5: ("Policies: who may see what", module5),
    6: ("Bonus: digital twins", module6),
}


def is_challenge(message):
    return message.startswith("Challenge")


def run(number, verbose):
    title, function = MODULES[number]
    checks = bundle_checks() if number == 2 else []
    try:
        checks += function()
    except Unreachable as error:
        checks += [(False, "The dataspace is reachable", f"{error}. Is it running? Is GATEWAY_PORT right?", False)]
    required = [c for c in checks if not is_challenge(c[1])]
    challenges = [c for c in checks if is_challenge(c[1])]
    passed = all(c[0] for c in required)
    if verbose:
        print(f"\n{BOLD}Module {number} · {title}{RESET}")
        for ok, message, hint, _ in checks:
            mark = f"{GREEN}PASS{RESET}" if ok else (f"{YELLOW}TODO{RESET}" if is_challenge(message) else f"{RED}FAIL{RESET}")
            print(f"  {mark} {message}")
            if not ok:
                print(f"         {DIM}{hint}{RESET}")
        print()
        if passed and challenges and all(c[0] for c in challenges):
            print(f"  {GREEN}{BOLD}Module {number} complete, challenge included.{RESET}\n")
        elif passed:
            print(f"  {GREEN}{BOLD}Checkpoint {number} passed.{RESET}" + (" Try the challenge next." if challenges else "") + "\n")
        else:
            print(f"  {RED}Not yet.{RESET} Fix the FAIL lines above, then run this again.\n")
    return passed, challenges and all(c[0] for c in challenges)


def overview():
    print(f"\n{BOLD}Your workshop progress{RESET}  {DIM}({GW}){RESET}\n")
    for number, (title, _) in MODULES.items():
        passed, challenge = run(number, verbose=False)
        mark = f"{GREEN}PASS{RESET}" if passed else f"{DIM}....{RESET}"
        extra = f" {DIM}(challenge done){RESET}" if challenge else ""
        print(f"  {mark} Module {number}  {title}{extra}")
    print(f"\n  {DIM}Details and hints: python3 ../workshop/scripts/check.py <module>{RESET}\n")


def main():
    if len(sys.argv) < 2:
        overview()
        return 0
    try:
        number = int(sys.argv[1])
    except ValueError:
        number = -1
    if number not in MODULES:
        print(f"Usage: check.py [{'|'.join(str(n) for n in MODULES)}]", file=sys.stderr)
        return 2
    passed, _ = run(number, verbose=True)
    return 0 if passed else 1


if __name__ == "__main__":
    sys.exit(main())
