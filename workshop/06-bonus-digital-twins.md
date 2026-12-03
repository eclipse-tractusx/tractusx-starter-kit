# Bonus · Digital twins

> **Goal:** register a digital twin of a part, publish the registry through the connector, and
> find the twin as the consumer, seeing only what you are entitled to.
> · **Time:** 30 min · **Only if you finished module 5 early, or at home.** · **You need:** module 4 (`CTX`, `PROVIDER_DID`, `PROVIDER_DSP`, the
> policies `my-access-policy` and `my-usage-policy`).
> · **Where:** every command runs in `~/tractusx-starter-kit/tractusx-dataspace`.

[← Module 5](05-policies.md) · [Workshop home](README.md)

---

## 6.1 Why a registry?

In Catena-X, data about a physical thing (a part, a battery, a vehicle) is organised as a
**digital twin** following the Asset Administration Shell (AAS) standard:

- A **shell descriptor** names the twin and lists its identifiers (`specificAssetIds`, e.g. a part
  number), each visible only to the partners the provider chooses (`externalSubjectId`).
- **Submodel descriptors** point to the actual data (a part type, a carbon footprint, …), each one
  an asset behind the provider's connector.

The provider keeps these descriptors in its **Digital Twin Registry** (DTR), and offers the registry
itself as an asset. A consumer first negotiates access to the registry, looks up the twin, then
negotiates each submodel it needs.

## 6.2 Register a twin (provider, internal)

The provider's own systems write to its registry directly (not through the connector). The
twin has two identifiers: a part number visible to the consumer, and a serial number reserved for
another partner (`BPNL0000000000XX`):

```bash
curl -s -X POST "$GW/provider/dtr/api/v3/shell-descriptors" \
  -H "Content-Type: application/json" \
  -d '{
    "id": "urn:uuid:3f0e6a3c-0000-4000-8000-000000000001",
    "idShort": "workshop-twin",
    "globalAssetId": "urn:uuid:9c1b0000-0000-4000-8000-0000000000aa",
    "specificAssetIds": [
      { "name": "manufacturerPartId", "value": "WS-PART-001",
        "externalSubjectId": { "type": "ExternalReference", "keys": [ { "type": "GlobalReference", "value": "BPNL000000000002" } ] } },
      { "name": "partInstanceId", "value": "SECRET-SERIAL-42",
        "externalSubjectId": { "type": "ExternalReference", "keys": [ { "type": "GlobalReference", "value": "BPNL0000000000XX" } ] } }
    ],
    "submodelDescriptors": [ {
      "id": "urn:uuid:5a7e0000-0000-4000-8000-0000000000bb",
      "idShort": "PartTypeInformation",
      "semanticId": { "type": "ExternalReference", "keys": [ { "type": "GlobalReference", "value": "urn:samm:io.catenax.part_type_information:1.0.0#PartTypeInformation" } ] },
      "endpoints": [ { "interface": "SUBMODEL-3.0", "protocolInformation": {
        "href": "http://provider.local/api/public/my-first-asset",
        "endpointProtocol": "HTTP", "endpointProtocolVersion": ["1.1"],
        "subprotocol": "DSP",
        "subprotocolBody": "id=my-first-asset;dspEndpoint=http://provider-dsp.local/api/v1/dsp/2025-1",
        "subprotocolBodyEncoding": "plain",
        "securityAttributes": [ { "type": "NONE", "key": "NONE", "value": "NONE" } ] } } ]
    } ]
  }' | jq '{id, idShort}'
```

Note the submodel's `subprotocolBody`: *"this data is asset `my-first-asset`, negotiate it at this
DSP address"*. The consumer will follow that pointer.

Now read the registry three ways. The `Edc-Bpn` header says who is asking (the connector sets it,
as you saw in module 4.8):

```bash
for who in default-tenant BPNL000000000002 BPNL000000000099; do
  echo "== as $who"
  curl -s -H "Edc-Bpn: $who" "$GW/provider/dtr/api/v3/shell-descriptors" \
    | jq -c '.result[] | {idShort, ids: [.specificAssetIds[].value]}'
done
```

| Asking as | Sees |
|---|---|
| `default-tenant` (the registry's owner) | the twin with **both** identifiers |
| `BPNL000000000002` (the consumer) | the twin, **only** `WS-PART-001` |
| anyone else | nothing |

## 6.3 Offer the registry (provider)

In Catena-X a registry asset is recognised by its type, `dct:type` =
`https://w3id.org/catenax/taxonomy#DigitalTwinRegistry`. The `dataAddress` forwards path, query,
method and body, so the consumer can use the whole registry API through the data plane:

```bash
curl -s -X POST "$GW/provider/management/v3/assets" \
  -H "x-api-key: $KEY" -H "Content-Type: application/json" \
  -d '{
    "@context": ["https://w3id.org/catenax/2025/9/policy/context.jsonld", "https://w3id.org/edc/connector/management/v0.0.1"],
    "@id": "digital-twin-registry",
    "properties": {
      "http://purl.org/dc/terms/type": { "@id": "https://w3id.org/catenax/taxonomy#DigitalTwinRegistry" },
      "https://w3id.org/catenax/ontology/common#version": "3.0"
    },
    "dataAddress": {
      "@type": "DataAddress", "type": "HttpData",
      "baseUrl": "http://provider-dtr:4243/api/v3",
      "proxyPath": "true", "proxyQueryParams": "true", "proxyMethod": "true", "proxyBody": "true"
    }
  }' | jq
```

> Properties are JSON-LD: write the full IRI (`http://purl.org/dc/terms/type`). The short form
> `dct:type` is rejected here because `dct` is not defined in the request's `@context`.

Give it a contract definition, `dtr-contract`, with your module 4 policies:

```bash
curl -s -X POST "$GW/provider/management/v3/contractdefinitions" \
  -H "x-api-key: $KEY" -H "Content-Type: application/json" \
  -d '{
    "@context": ["https://w3id.org/catenax/2025/9/policy/context.jsonld", "https://w3id.org/edc/connector/management/v0.0.1"],
    "@type": "ContractDefinition",
    "@id": "dtr-contract",
    "accessPolicyId": "my-access-policy",
    "contractPolicyId": "my-usage-policy",
    "assetsSelector": [ { "@type": "Criterion", "operandLeft": "https://w3id.org/edc/v0.0.1/ns/id", "operator": "=", "operandRight": "digital-twin-registry" } ]
  }' | jq
```

## 6.4 Find the registry and get access (consumer)

The consumer does not know the asset ID: it looks in the catalog for the registry **type**:

```bash
jq -n --arg did "$PROVIDER_DID" --arg dsp "$PROVIDER_DSP" --argjson ctx "$CTX" '{
  "@context": $ctx, "@type": "CatalogRequest",
  counterPartyAddress: $dsp, counterPartyId: $did, protocol: "dataspace-protocol-http:2025-1"
}' | curl -s -X POST "$GW/consumer/management/v3/catalog/request" \
  -H "x-api-key: $KEY" -H "Content-Type: application/json" -d @- > catalog.json
```

```bash
jq -c '[.dataset] | flatten | map(select(.["dct:type"]["@id"]? == "https://w3id.org/catenax/taxonomy#DigitalTwinRegistry")) | map({id: .["@id"], type: .["dct:type"]["@id"]})' catalog.json
```

## Challenge: find the part

Using **only** the consumer's Management API and the provider's data plane (no direct
`/provider/dtr/` calls!):

1. Negotiate the `digital-twin-registry` offer and start a transfer (module 4.5–4.7: change the
   asset ID and the contract definition ID).
2. With the EDR, list the shell descriptors through the data plane. Which `specificAssetIds` does
   the consumer see?
3. Find the twin by its part number with the registry's lookup API:
   `GET <endpoint>/lookup/shells?assetIds=<base64 of {"name":"manufacturerPartId","value":"WS-PART-001"}>`.
4. Read the submodel descriptor: which asset and which DSP address would the consumer negotiate next
   to get the part type data?

```bash
python3 ../workshop/scripts/check.py 6
```

<details>
<summary>Hint for step 2</summary>

Same as module 4.8, with the registry path appended:
`curl -s -H "Host: provider.local" -H "Authorization: $TOKEN" "$GW/api/public/shell-descriptors" | jq`

</details>

<details>
<summary>Hint for step 3</summary>

```bash
Q=$(printf %s '{"name":"manufacturerPartId","value":"WS-PART-001"}' | base64 | tr -d '\n')
```

</details>


## Summary

In this module:

- You registered a digital twin whose identifiers are visible only to chosen partners.
- You published the Digital Twin Registry as an asset, found it in the catalog by its type, and
  looked the twin up through the connector, seeing only what the consumer is entitled to.

**Next:** see [What's next](README.md#whats-next) for where to go from here.

[← Module 5](05-policies.md) · [Workshop home](README.md)

---

## NOTICE

This work is licensed under [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/legalcode).

- SPDX-License-Identifier: CC-BY-4.0
- SPDX-FileCopyrightText: 2026 Contributors to the Eclipse Foundation
- Source URL: https://github.com/eclipse-tractusx/tractusx-starter-kit
