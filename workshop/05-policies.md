# Module 5 · Policies: who may see what

> **Goal:** offer data to one partner only, and prove that nobody else can even see it.
> · **Time:** 15 min · **You need:** module 4 (`CTX`, `PROVIDER_DID`, `PROVIDER_DSP` exported).
> · **Where:** every command runs in `~/tractusx-starter-kit/tractusx-dataspace`.

[← Module 4](04-by-hand.md) · [Workshop home](README.md) · [Bonus →](06-bonus-digital-twins.md)

---

## 5.1 How a connector decides

| When | Policy evaluated | If it fails |
|---|---|---|
| Consumer asks for the **catalog** | **Access** policy of each contract definition | That offer is simply **not in the catalog**. The consumer cannot tell it exists. |
| Consumer **negotiates** | **Contract** (usage) policy | Negotiation `TERMINATED` |
| Consumer **pulls** data | The agreement's policy, again | Transfer refused |

The facts a policy checks come from the consumer's **credentials** (module 1.4), verified through
its wallet. `BusinessPartnerNumber` is checked against the consumer's `BpnCredential`.

## 5.2 An asset for the consumer only

Create the asset:

```bash
curl -s -X POST "$GW/provider/management/v3/assets" \
  -H "x-api-key: $KEY" -H "Content-Type: application/json" \
  -d '{
    "@context": ["https://w3id.org/catenax/2025/9/policy/context.jsonld", "https://w3id.org/edc/connector/management/v0.0.1"],
    "@id": "consumer-only",
    "properties": { "name": "Only for BPNL000000000002" },
    "dataAddress": { "@type": "DataAddress", "type": "HttpData", "baseUrl": "http://echo/consumer-only", "proxyPath": "true" }
  }' | jq
```

An access policy that requires the framework agreement **and** a specific BPN:

```bash
curl -s -X POST "$GW/provider/management/v3/policydefinitions" \
  -H "x-api-key: $KEY" -H "Content-Type: application/json" \
  -d '{
    "@context": ["https://w3id.org/catenax/2025/9/policy/context.jsonld", "https://w3id.org/edc/connector/management/v0.0.1"],
    "@type": "PolicyDefinition",
    "@id": "consumer-bpn-policy",
    "policy": {
      "@type": "Set",
      "permission": [ { "action": "access",
        "constraint": { "and": [
          { "leftOperand": "FrameworkAgreement", "operator": "eq", "rightOperand": "DataExchangeGovernance:1.0" },
          { "leftOperand": "BusinessPartnerNumber", "operator": "isAnyOf", "rightOperand": ["BPNL000000000002"] }
        ] } } ]
    }
  }' | jq
```

And the contract definition that ties them (reusing `my-usage-policy` from module 4):

```bash
curl -s -X POST "$GW/provider/management/v3/contractdefinitions" \
  -H "x-api-key: $KEY" -H "Content-Type: application/json" \
  -d '{
    "@context": ["https://w3id.org/catenax/2025/9/policy/context.jsonld", "https://w3id.org/edc/connector/management/v0.0.1"],
    "@type": "ContractDefinition",
    "@id": "consumer-only-contract",
    "accessPolicyId": "consumer-bpn-policy",
    "contractPolicyId": "my-usage-policy",
    "assetsSelector": [ { "@type": "Criterion", "operandLeft": "https://w3id.org/edc/v0.0.1/ns/id", "operator": "=", "operandRight": "consumer-only" } ]
  }' | jq
```

## 5.3 Look at the catalog through the consumer's eyes

This command prints every asset the consumer can see, and **which contract definition** each
offer comes from:

```bash
jq -n --arg did "$PROVIDER_DID" --arg dsp "$PROVIDER_DSP" --argjson ctx "$CTX" '{
  "@context": $ctx, "@type": "CatalogRequest",
  counterPartyAddress: $dsp, counterPartyId: $did, protocol: "dataspace-protocol-http:2025-1"
}' | curl -s -X POST "$GW/consumer/management/v3/catalog/request" \
  -H "x-api-key: $KEY" -H "Content-Type: application/json" -d @- \
  | jq -c '[.dataset] | flatten | .[] | {asset: .["@id"], offeredBy: ([.hasPolicy] | flatten | map(.["@id"] | split(":")[0] | @base64d))}'
```

Save it as a small script, you will run it often:

```bash
cat > see-catalog.sh <<'EOF'
#!/usr/bin/env bash
jq -n --arg did "$PROVIDER_DID" --arg dsp "$PROVIDER_DSP" --argjson ctx "$CTX" '{
  "@context": $ctx, "@type": "CatalogRequest",
  counterPartyAddress: $dsp, counterPartyId: $did, protocol: "dataspace-protocol-http:2025-1"
}' | curl -s -X POST "$GW/${CONSUMER:-consumer}/management/v3/catalog/request" \
  -H "x-api-key: $KEY" -H "Content-Type: application/json" -d @- \
  | jq -c '[.dataset] | flatten | .[] | {asset: .["@id"], offeredBy: ([.hasPolicy] | flatten | map(.["@id"] | split(":")[0] | @base64d))}'
EOF
chmod +x see-catalog.sh
```

```bash
./see-catalog.sh
```

You should see `consumer-only` offered by `consumer-only-contract`... **and also** by `e2e-contract`.

## 5.4 The leak

`e2e-contract` (from `exchange.py`) has an empty `assetsSelector`: it offers **every asset**
of the provider with a policy any member satisfies. Your careful BPN restriction is bypassed by a
second door.

This is the most common policy mistake in real deployments. Close the door:

```bash
curl -s -o /dev/null -w "%{http_code}\n" -X DELETE \
  "$GW/provider/management/v3/contractdefinitions/e2e-contract" -H "x-api-key: $KEY"
```

`204` means deleted. Run `./see-catalog.sh` again: `consumer-only` now has a single offer.

> **Rule of thumb:** an asset is visible to a consumer if **any** contract definition that selects
> it has an access policy the consumer satisfies. Access is the *union* of all doors.

Negotiate `consumer-only` as in [module 4.5–4.6](04-by-hand.md#45-read-the-catalog-consumer)
(change the asset ID and the contract definition ID), then:

```bash
python3 ../workshop/scripts/check.py 5
```

---

## Challenge 5: the secret asset

Create an asset `secret-asset` that **is offered** (it has a contract definition) but that the
consumer **cannot see**. Prove it with `./see-catalog.sh`.

The checker verifies both halves: a contract definition selects `secret-asset`, and the consumer's
catalog does not contain it. (An asset without any contract definition would be trivially
invisible: that does not count.)

<details>
<summary>Hint</summary>

Your access policy needs a BPN that is not the consumer's. Any valid-looking BPN works, e.g.
`BPNL0000000000XX`. Or look at the operator `isNoneOf`.

</details>

```bash
python3 ../workshop/scripts/check.py 5
```

**Optional extra:** restrict the **usage** policy instead of the access policy (put the BPN constraint
in `contractPolicyId`'s policy). Is the asset visible now? What happens when the consumer
negotiates? Read the negotiation's `errorDetail`.


## Summary

In this module:

- You restricted an offer to one partner with a `BusinessPartnerNumber` access policy.
- You know the difference: the access policy decides what appears in the catalog, the contract
  policy what has to be agreed.
- You found and closed the most common policy mistake: a contract definition with an empty
  `assetsSelector` offers every asset.

**Next:** you completed the workshop. See [What's next](README.md#whats-next) to keep going. Finished early? Try the [bonus module on digital twins](06-bonus-digital-twins.md).

[← Module 4](04-by-hand.md) · [Workshop home](README.md) · [Bonus →](06-bonus-digital-twins.md)

---

## NOTICE

This work is licensed under [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/legalcode).

- SPDX-License-Identifier: CC-BY-4.0
- SPDX-FileCopyrightText: 2026 Contributors to the Eclipse Foundation
- Source URL: https://github.com/eclipse-tractusx/tractusx-starter-kit
