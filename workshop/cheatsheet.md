# Cheat sheet

[Workshop home](README.md) · [Troubleshooting](troubleshooting.md)

## Every terminal

```bash
cd ~/tractusx-starter-kit/tractusx-dataspace
export GW="http://localhost:${GATEWAY_PORT:-8080}"
export KEY=password
export CTX='["https://w3id.org/catenax/2025/9/policy/context.jsonld","https://w3id.org/edc/connector/management/v0.0.1"]'
export PROVIDER_DID="did:web:provider.local:identityhub:BPNL000000000001"
export PROVIDER_DSP="http://provider-dsp.local/api/v1/dsp/2025-1"
```

## The dataspace (inside `~/tractusx-starter-kit/tractusx-dataspace`)

| Command | Does |
|---|---|
| `./up.sh` | Start, register BPNs, issue credentials |
| `./info.sh` | Participants, DIDs, URLs, keys |
| `./down.sh` | Stop and delete everything (state is in memory) |
| `docker compose ps -a` | Health of every service |
| `docker compose logs -f <service>` | Follow a service's logs |
| `python3 exchange.py` | A complete exchange provider → consumer |
| `python3 ../workshop/scripts/check.py [module]` | Your progress / one checkpoint |
| `python3 ../workshop/scripts/fix-line-endings.py` | Fix `$'\r': command not found` (Windows line endings) |

## Who is who

| Participant | BPN | DID |
|---|---|---|
| provider | `BPNL000000000001` | `did:web:provider.local:identityhub:BPNL000000000001` |
| consumer | `BPNL000000000002` | `did:web:consumer.local:identityhub:BPNL000000000002` |
| issuer | `BPNL000000000003` | `did:web:issuerservice.local:BPNL000000000003` |

## URLs through the gateway

| What | URL | Auth header |
|---|---|---|
| Management API of `<name>` | `$GW/<name>/management/v3/...` | `x-api-key: password` |
| Data plane (pull data) | `$GW/api/public/...` with `Host: provider.local` | `Authorization: <EDR token>` |
| Wallet identity API | `$GW/<name>/identity/v1alpha/participants/<DID>/...` | `x-api-key: base64(DID).randomChars` |
| DID document | `$GW/identityhub/<BPN>/did.json` with `Host: <name>.local` | none |
| Provider's DTR (bonus) | `$GW/provider/dtr/api/v3/...` | `Edc-Bpn: default-tenant` for the owner view |
| Echo backend | `$GW/echo/...` | none |

## Management API, v3

| Entity | Create | List | Get / Delete |
|---|---|---|---|
| Assets | `POST /v3/assets` | `POST /v3/assets/request` | `/v3/assets/{id}` |
| Policies | `POST /v3/policydefinitions` | `POST /v3/policydefinitions/request` | `/v3/policydefinitions/{id}` |
| Contract definitions | `POST /v3/contractdefinitions` | `POST /v3/contractdefinitions/request` | `/v3/contractdefinitions/{id}` |
| Catalog | | `POST /v3/catalog/request` | |
| Negotiations | `POST /v3/contractnegotiations` | `POST /v3/contractnegotiations/request` | `GET /v3/contractnegotiations/{id}` |
| Agreements | | `POST /v3/contractagreements/request` | `GET /v3/contractagreements/{id}` |
| Transfers | `POST /v3/transferprocesses` | `POST /v3/transferprocesses/request` | `GET /v3/transferprocesses/{id}` |
| EDRs | | `POST /v3/edrs/request` | `GET /v3/edrs/{transferId}/dataaddress` |

List body: `{"@context":{"@vocab":"https://w3id.org/edc/v0.0.1/ns/"},"@type":"QuerySpec"}`

## Handy jq

```bash
# which contract definition an offer comes from
jq -r '... | .["@id"] | split(":")[0] | @base64d'
# datasets as a list, whether the catalog has one or many
jq '[.dataset] | flatten'
```

## States

```text
Negotiation:  REQUESTED → ... → AGREED → VERIFIED → FINALIZED      (or TERMINATED)
Transfer:     REQUESTED → STARTED  (PULL: the EDR is ready)        (or TERMINATED)
```

---

## NOTICE

This work is licensed under [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/legalcode).

- SPDX-License-Identifier: CC-BY-4.0
- SPDX-FileCopyrightText: 2026 Contributors to the Eclipse Foundation
- Source URL: https://github.com/eclipse-tractusx/tractusx-starter-kit
