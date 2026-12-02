# Module 1 · The dataspace in 10 minutes

> **Goal:** know what every container you are about to start does, and how a data exchange
> flows through them. · **Time:** 10 min · **You need:** nothing running yet.

[← Module 0](00-prerequisites.md) · [Workshop home](README.md) · [Module 2 →](02-launch.md)

---

## 1.1 The one-sentence version

A **dataspace** lets companies share data **without giving it away**: each company keeps its data
at home, publishes *offers* with *rules* (policies), and another company can only fetch the data
after it has proven **who it is** (credentials) and **agreed to the rules** (a contract).

Eclipse Tractus-X is the open-source reference implementation of the Catena-X dataspace for the
automotive industry. The Starter Kit gives you a small but real one on your laptop.

## 1.2 The cast: what runs in your dataspace

| Container (Docker Compose service) | Tractus-X component | Role in one line |
|---|---|---|
| `provider-controlplane`, `consumer-controlplane` | **Connector** (Tractus-X EDC), control plane | Publishes offers, negotiates contracts, manages transfers. You talk to it through the **Management API**. Connectors talk to each other through the **Dataspace Protocol (DSP)**. |
| `provider-dataplane`, `consumer-dataplane` | **Connector**, data plane | Moves the actual data. The provider's data plane is a guarded proxy in front of the provider's backend. |
| `provider-identityhub`, `consumer-identityhub` | **IdentityHub** (wallet) | Holds the participant's **DID** and **verifiable credentials**, and signs the tokens the connector sends. |
| `issuerservice` | **IssuerService** | The trusted authority that *issues* the credentials (membership, BPN, ...). In Catena-X this is the operator of the dataspace. |
| `bdrs` | **BDRS** (BPN-DID Resolution Service) | A phone book: Business Partner Number (BPN) → DID. |
| `provider-dtr` + `provider-dtr-db` | **Digital Twin Registry** (DTR) | A catalog of digital twins (AAS shell descriptors) the provider owns. |
| `echo` | stand-in backend | Plays the provider's real data source (an ERP, a database, ...). It echoes the request back. |
| `gateway` | nginx | Plays the Kubernetes ingress: gives every component the hostname it would have in a real deployment (`provider.local`, `provider-dsp.local`, ...), and exposes everything to you on `localhost:8080`. |

Two identifiers name every participant:

- **BPN** (Business Partner Number), e.g. `BPNL000000000001`: the *business* identity, used in contracts and policies.
- **DID** (Decentralized Identifier), e.g. `did:web:provider.local:identityhub:BPNL000000000001`: the *cryptographic* identity. A `did:web` DID resolves to a JSON document served by the participant's own IdentityHub.

## 1.3 How a data exchange flows

```mermaid
sequenceDiagram
    autonumber
    actor You as You (consumer app)
    participant C as Consumer connector
    participant CW as Consumer wallet
    participant P as Provider connector
    participant PW as Provider wallet
    participant B as Provider backend

    Note over P: Provider created: Asset + Policies + Contract definition
    You->>C: Management API: "request the catalog of provider"
    C->>CW: get a token proving my credentials
    C->>P: DSP catalog request (+ token)
    P->>CW: fetch and verify the consumer's credentials
    P-->>C: catalog: the offers whose ACCESS policy you satisfy
    You->>C: "negotiate this offer"
    C->>P: DSP contract negotiation
    P-->>C: contract agreement (USAGE policy accepted)
    You->>C: "start a transfer (HttpData-PULL)"
    C->>P: DSP transfer request
    P-->>C: EDR: an endpoint + a short-lived token
    You->>P: GET data plane endpoint (Authorization: token)
    P->>B: proxied request
    B-->>You: the data
```

The three objects a provider creates, and why there are three:

| Object | Answers the question |
|---|---|
| **Asset** | *What* is offered, and where the data really lives (its `dataAddress`, never shown to the consumer). |
| **Policy definition** | *Under which rules.* Used twice: as **access policy** ("who may even *see* the offer in the catalog") and as **contract policy** ("what the consumer must agree to in order to *use* it"). |
| **Contract definition** | *Which assets* get *which* access and contract policy. |

The consumer never sees the backend's address: it only ever gets a data-plane endpoint and a token
that expires. That is what "sovereignty" means in practice.

## 1.4 Where the credentials come in

Every participant in your dataspace receives four credentials from the IssuerService when
`up.sh` runs:

| Credential | Proves |
|---|---|
| `MembershipCredential` | "I am a member of Catena-X" |
| `BpnCredential` | "My BPN is BPNL…" |
| `DataExchangeGovernanceCredential` | "I signed the Catena-X data exchange governance (framework agreement)" |
| `UsagePurposeCredential` | Usage purposes I may claim |

Policies are written against these: the provider's policy says
`FrameworkAgreement eq DataExchangeGovernance:1.0`, and the connector checks that the consumer
holds a matching credential **before** it shows the offer or signs the contract.

---

## Checkpoint 1: concept quiz

Answer for yourself, then open the answers. No machine needed.

1. Which component would you call to *create an offer*? Through which API?
2. Which two components does a connector consist of, and which one ever touches the actual data?
3. A consumer cannot see an offer in the catalog at all. Which of the provider's policies is the most likely reason?
4. Which component turns `BPNL000000000002` into a DID?
5. The consumer got an EDR. What two things are in it, and whom does the consumer call with them?
6. Why does the consumer never learn the URL of the `echo` backend?

<details>
<summary>Answers</summary>

1. The provider's **control plane**, through the **Management API** (`/provider/management/...`).
2. **Control plane** and **data plane**. Only the data plane moves data.
3. The **access policy** (it decides catalog visibility). The contract policy only matters at negotiation.
4. The **BDRS** (BPN-DID Resolution Service).
5. An **endpoint** (the provider's data plane public API) and an **authorization token**. The consumer calls the **provider's data plane** with them.
6. Because the asset's `dataAddress` stays inside the provider; the data plane proxies the request.

</details>

**6/6?** Go on. **Fewer?** Re-read 1.3, it is the map for the rest of the day.

## Summary

In this module:

- You know the parts of a dataspace: connector (control plane and data plane), wallet
  (IdentityHub), IssuerService, BPN directory (BDRS), Digital Twin Registry and the gateway.
- You know the two identities of a participant: the BPN and the DID.
- You know the three objects a provider creates (asset, policy definition, contract definition) and
  the path of an exchange: catalog, negotiation, transfer, pull.

**Next, module 2:** start this dataspace on your laptop and look inside it.

[← Module 0](00-prerequisites.md) · [Workshop home](README.md) · [Module 2 →](02-launch.md)

---

## NOTICE

This work is licensed under [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/legalcode).

- SPDX-License-Identifier: CC-BY-4.0
- SPDX-FileCopyrightText: 2026 Contributors to the Eclipse Foundation
- Source URL: https://github.com/eclipse-tractusx/tractusx-starter-kit
