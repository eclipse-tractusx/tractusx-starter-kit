# Module 4 · Do it by hand

> **Goal:** offer your own asset as the provider and fetch it as the consumer, one Management API
> call at a time. This is the base for any application you will build on Tractus-X.
> · **Time:** 35 min · **You need:** module 3, `jq`, `GW` and `KEY` exported (module 2.4).
> · **Where:** every command runs in `~/tractusx-starter-kit/tractusx-dataspace`.

[← Module 3](03-first-exchange.md) · [Workshop home](README.md) · [Module 5 →](05-policies.md)

---

## 4.1 The plan

```text
 PROVIDER side (you as the provider's admin)        CONSUMER side (you as the consumer's app)
 4.2  asset            my-first-asset                4.5  catalog request   → pick the offer
 4.3  policies         my-access-policy              4.6  negotiation       → agreement
                       my-usage-policy               4.7  transfer          → EDR
 4.4  contract def.    my-contract                   4.8  pull the data with the EDR
```

Every request body is **JSON-LD**: the `@context` says which vocabulary the keys come from. We use
the same two contexts `exchange.py` uses (Catena-X policy vocabulary + EDC management API). Save
typing:

```bash
export CTX='["https://w3id.org/catenax/2025/9/policy/context.jsonld","https://w3id.org/edc/connector/management/v0.0.1"]'
```

## 4.2 Create the asset (provider)

```bash
curl -s -X POST "$GW/provider/management/v3/assets" \
  -H "x-api-key: $KEY" -H "Content-Type: application/json" \
  -d '{
    "@context": ["https://w3id.org/catenax/2025/9/policy/context.jsonld", "https://w3id.org/edc/connector/management/v0.0.1"],
    "@id": "my-first-asset",
    "properties": { "name": "My first asset", "description": "Workshop data" },
    "dataAddress": {
      "@type": "DataAddress",
      "type": "HttpData",
      "baseUrl": "http://echo/my-first-asset",
      "proxyPath": "true"
    }
  }' | jq
```

- `baseUrl` is where the data **really** is, as seen from the provider's data plane (a Docker
  service name, not `localhost`). The consumer never sees it.
- `proxyPath: "true"` lets the consumer append a path: `.../my-first-asset/anything`.

## 4.3 Create the two policies (provider)

The **access policy**: who may *see* the offer. Here: anyone who signed the Catena-X framework
agreement (holds a `DataExchangeGovernanceCredential`).

```bash
curl -s -X POST "$GW/provider/management/v3/policydefinitions" \
  -H "x-api-key: $KEY" -H "Content-Type: application/json" \
  -d '{
    "@context": ["https://w3id.org/catenax/2025/9/policy/context.jsonld", "https://w3id.org/edc/connector/management/v0.0.1"],
    "@type": "PolicyDefinition",
    "@id": "my-access-policy",
    "policy": {
      "@type": "Set",
      "permission": [ { "action": "access",
        "constraint": { "leftOperand": "FrameworkAgreement", "operator": "eq", "rightOperand": "DataExchangeGovernance:1.0" } } ]
    }
  }' | jq
```

The **usage policy** (contract policy): what the consumer must *agree to*. Framework agreement plus a
usage purpose.

```bash
curl -s -X POST "$GW/provider/management/v3/policydefinitions" \
  -H "x-api-key: $KEY" -H "Content-Type: application/json" \
  -d '{
    "@context": ["https://w3id.org/catenax/2025/9/policy/context.jsonld", "https://w3id.org/edc/connector/management/v0.0.1"],
    "@type": "PolicyDefinition",
    "@id": "my-usage-policy",
    "policy": {
      "@type": "Set",
      "permission": [ { "action": "use",
        "constraint": { "and": [
          { "leftOperand": "FrameworkAgreement", "operator": "eq", "rightOperand": "DataExchangeGovernance:1.0" },
          { "leftOperand": "UsagePurpose", "operator": "isAnyOf", "rightOperand": "cx.core.industrycore:1" }
        ] } } ]
    }
  }' | jq
```

## 4.4 Create the contract definition (provider)

It binds **which assets** (`assetsSelector`) to **which policies**:

```bash
curl -s -X POST "$GW/provider/management/v3/contractdefinitions" \
  -H "x-api-key: $KEY" -H "Content-Type: application/json" \
  -d '{
    "@context": ["https://w3id.org/catenax/2025/9/policy/context.jsonld", "https://w3id.org/edc/connector/management/v0.0.1"],
    "@type": "ContractDefinition",
    "@id": "my-contract",
    "accessPolicyId": "my-access-policy",
    "contractPolicyId": "my-usage-policy",
    "assetsSelector": [ {
      "@type": "Criterion",
      "operandLeft": "https://w3id.org/edc/v0.0.1/ns/id",
      "operator": "=",
      "operandRight": "my-first-asset"
    } ]
  }' | jq
```

List the provider's contract definitions:

```bash
curl -s -X POST "$GW/provider/management/v3/contractdefinitions/request" \
  -H "x-api-key: $KEY" -H "Content-Type: application/json" \
  -d '{"@context":{"@vocab":"https://w3id.org/edc/v0.0.1/ns/"},"@type":"QuerySpec"}' \
  | jq '.[] | {id: .["@id"], accessPolicyId, contractPolicyId, assetsSelector}'
```

> **Notice** `e2e-contract` from module 3: its `assetsSelector` is **empty**, which means
> *every asset* of the provider. Keep that in mind, it matters in module 5.

## 4.5 Read the catalog (consumer)

Now switch hats: you are the consumer's application. Two facts about the provider come from
outside the dataspace (in real life: from a partner, or from a discovery service):

```bash
export PROVIDER_DID="did:web:provider.local:identityhub:BPNL000000000001"
```

```bash
export PROVIDER_DSP="http://provider-dsp.local/api/v1/dsp/2025-1"
```

`PROVIDER_DSP` is the address **the consumer's connector** uses, inside Docker. That is why it is
not `localhost`.

```bash
jq -n --arg did "$PROVIDER_DID" --arg dsp "$PROVIDER_DSP" --argjson ctx "$CTX" '{
  "@context": $ctx, "@type": "CatalogRequest",
  counterPartyAddress: $dsp, counterPartyId: $did,
  protocol: "dataspace-protocol-http:2025-1",
  "edc:querySpec": { filterExpression: [ { operandLeft: "https://w3id.org/edc/v0.0.1/ns/id", operator: "=", operandRight: "my-first-asset" } ] }
}' | curl -s -X POST "$GW/consumer/management/v3/catalog/request" \
  -H "x-api-key: $KEY" -H "Content-Type: application/json" -d @- > catalog.json
```

The filter asks the provider for `my-first-asset` only.

> **Why `"edc:querySpec"` and not just `querySpec`?** The body is JSON-LD: every key must be
> defined in the `@context`. `$CTX` defines `filterExpression`, `operandLeft` and the others, but
> not `querySpec`, and a JSON-LD processor **silently drops** keys it does not know. With plain
> `querySpec` the connector never sees the filter and returns the whole catalog, with no error.
> The `edc:` prefix, which the context does define, gives the key its full name. When a filter
> "does nothing", check this first.

```bash
jq '[.dataset] | flatten | .[0] | {id: .["@id"], offers: [.hasPolicy] | flatten | map(.["@id"])}' catalog.json
```

**Two offers** for one asset? Each offer ID is `base64(contract definition):base64(asset):random`.
Decode the first part:

```bash
jq -r '[.dataset] | flatten | .[0].hasPolicy | [.] | flatten | .[] | .["@id"] | split(":")[0] | @base64d' catalog.json
```

One comes from your `my-contract`, the other from `e2e-contract` (which offers everything). Pick yours:

```bash
export OFFER=$(jq -c --arg cd "$(printf %s my-contract | base64)" \
  '[.dataset] | flatten | .[0].hasPolicy | [.] | flatten | map(select(.["@id"] | startswith($cd))) | .[0]' catalog.json)
```

```bash
echo "$OFFER" | jq
```

## 4.6 Negotiate (consumer)

You send the offer back **unchanged**, adding who offered it (`assigner`) and for what (`target`):

```bash
export NEGOTIATION_ID=$(jq -n --arg did "$PROVIDER_DID" --arg dsp "$PROVIDER_DSP" --argjson ctx "$CTX" --argjson offer "$OFFER" '{
  "@context": $ctx, "@type": "ContractRequest",
  counterPartyAddress: $dsp, protocol: "dataspace-protocol-http:2025-1",
  policy: ($offer + { assigner: $did, target: "my-first-asset" })
}' | curl -s -X POST "$GW/consumer/management/v3/contractnegotiations" \
  -H "x-api-key: $KEY" -H "Content-Type: application/json" -d @- | jq -r '.["@id"]')
```

The negotiation runs **asynchronously** between the two connectors. Watch its state until it is
`FINALIZED` (a few seconds; `TERMINATED` means it failed, read `errorDetail`):

```bash
for i in $(seq 30); do
  STATE=$(curl -s "$GW/consumer/management/v3/contractnegotiations/$NEGOTIATION_ID" -H "x-api-key: $KEY" | jq -r .state)
  echo "$STATE"; case "$STATE" in FINALIZED|TERMINATED) break;; esac; sleep 1
done
```

Then keep the agreement:

```bash
curl -s "$GW/consumer/management/v3/contractnegotiations/$NEGOTIATION_ID" -H "x-api-key: $KEY" \
  | jq '{state, contractAgreementId, errorDetail}'
```

```bash
export AGREEMENT_ID=$(curl -s "$GW/consumer/management/v3/contractnegotiations/$NEGOTIATION_ID" -H "x-api-key: $KEY" | jq -r .contractAgreementId)
```

> `AGREEMENT_ID` is `null`? The negotiation was not `FINALIZED` yet: run the loop again.

## 4.7 Start the transfer and get the EDR (consumer)

```bash
export TRANSFER_ID=$(jq -n --arg dsp "$PROVIDER_DSP" --arg agreement "$AGREEMENT_ID" --argjson ctx "$CTX" '{
  "@context": $ctx, "@type": "TransferRequest",
  counterPartyAddress: $dsp, protocol: "dataspace-protocol-http:2025-1",
  contractId: $agreement, transferType: "HttpData-PULL"
}' | curl -s -X POST "$GW/consumer/management/v3/transferprocesses" \
  -H "x-api-key: $KEY" -H "Content-Type: application/json" -d @- | jq -r '.["@id"]')
```

Wait until it is `STARTED`:

```bash
for i in $(seq 30); do
  STATE=$(curl -s "$GW/consumer/management/v3/transferprocesses/$TRANSFER_ID" -H "x-api-key: $KEY" | jq -r .state)
  echo "$STATE"; case "$STATE" in STARTED|TERMINATED) break;; esac; sleep 1
done
```

Then ask for the **EDR** (Endpoint Data Reference):

```bash
curl -s "$GW/consumer/management/v3/edrs/$TRANSFER_ID/dataaddress" -H "x-api-key: $KEY" > edr.json
```

```bash
jq '{endpoint, authorization: (.authorization[0:40] + "...")}' edr.json
```

## 4.8 Pull the data

The EDR says: call `http://provider.local/api/public` with this token. `provider.local` is a name
inside Docker, so ask the gateway and pass the name as `Host`:

```bash
export TOKEN=$(jq -r .authorization edr.json)
```

```bash
curl -s -H "Host: provider.local" -H "Authorization: $TOKEN" "$GW/api/public"
```

You get the `echo` backend's answer. Read it carefully:

- `GET /my-first-asset`: the provider's data plane added your asset's `baseUrl` path.
- `Edc-Bpn: BPNL000000000002`: the provider's backend learns **who** is asking, without any
  extra work. A real backend can use it to filter data per partner.
- `Edc-Contract-Agreement-Id`: and **under which contract**.

Append a path (allowed by `proxyPath`):

```bash
curl -s -H "Host: provider.local" -H "Authorization: $TOKEN" "$GW/api/public/parts/42" | head -1
```

Check yourself:

```bash
python3 ../workshop/scripts/check.py 4
```

---

## Challenge 4: a parts list

Offer a second asset, `parts-list`, whose data lives at `http://echo/parts`, and fetch it as the
consumer. No new commands to learn: reuse what you did, changing IDs.

Rules: give it **its own** contract definition (`parts-contract`) that reuses your two policies,
and negotiate the offer of `parts-contract`, not the one from `e2e-contract`. In the catalog
request, change the filter's `operandRight` to `parts-list`.

```bash
python3 ../workshop/scripts/check.py 4
```

**Optional extra:** `curl ... "$GW/api/public/parts?color=red"` drops `?color=red` on the way to the
backend. Find the `dataAddress` property that forwards query parameters, create `parts-list-v2`
with it, and prove it works.


<details>
<summary>Hint for the extra</summary>

`proxyPath` has siblings: `proxyQueryParams`, `proxyMethod`, `proxyBody`. All are strings, `"true"`.

</details>

## Summary

In this module:

- As the provider, you created your own asset, an access policy, a usage policy and a contract
  definition.
- As the consumer, you read the catalog, picked your offer, negotiated, started a transfer, got the
  EDR and pulled the data with it.
- You saw what the provider's backend receives: the consumer's BPN and the contract agreement.

**Next, module 5:** decide who may see your offers, and prove it.

[← Module 3](03-first-exchange.md) · [Workshop home](README.md) · [Module 5 →](05-policies.md)

---

## NOTICE

This work is licensed under [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/legalcode).

- SPDX-License-Identifier: CC-BY-4.0
- SPDX-FileCopyrightText: 2026 Contributors to the Eclipse Foundation
- Source URL: https://github.com/eclipse-tractusx/tractusx-starter-kit
