# Testing a data exchange

This walks the participant profile from an empty `.env` to a completed
contract negotiation and data transfer.

The profile deploys **one** participant, and steps 0–3 need only that one
BPN: step 3 runs a complete exchange with the connector acting as both
provider and consumer. Step 4 adds a realistic two-sided exchange, and that
one needs a **second BPN in the same dataspace** — two BPNs from different
dataspaces cannot talk to each other.

Work through the steps in order. Each ends in a check, and a failed check is
worth fixing before moving on: most problems here are identity problems, and
they are far easier to read one layer at a time.

## Step 0 — fill in `.env`

```bash
./generate-env.sh
```

If you already run this dataspace somewhere else, copy the operator-issued
values straight across instead of retyping them:

```bash
./generate-env.sh --from /path/to/that/deployment/.env
```

Either way it generates the six local-only secrets (database passwords and API keys,
which only ever travel inside the compose network) and then lists the values
you must get from your dataspace operator:

```
BPN  SSI_HOST  TRUSTED_ISSUER  BDRS_URL  DISCOVERY_URL  CENTRAL_IDP_URL
EDC_OAUTH_CLIENT_SECRET  ICH_OAUTH_CLIENT_ID  ICH_OAUTH_CLIENT_SECRET
```

Fill those in by hand, then run `./generate-env.sh` again. The second run
derives `OAUTH_TOKEN_URL` and `CREDENTIALSERVICE_URL` from `SSI_HOST` and
`BPN`, so you never have to base64 your own BPN.

**Check:** it reports `(nothing — .env looks complete)` and exits 0. While
anything is still missing it exits 1 and names what, so
`./generate-env.sh && docker compose up -d` is safe to chain.

Nothing has a default and nothing ships a placeholder value: the keys in
`.env.example` are empty on purpose, so `docker compose up` stops and names
every unfilled one rather than starting against a host that does not exist.
Do not paste the example values out of the comments.

### Without a dataspace to join

`./generate-env.sh --demo` fills those nine values with hosts under `.invalid`,
a TLD that can never resolve. The stack then starts, and the user interface,
the Digital Twin Registry API and the databases work.

It cannot exchange data, and the way it fails is worth knowing before you try
it: **every service still reports healthy**. The health checks test local
readiness, not whether the dataspace is reachable, so `docker compose ps` looks
correct while the Industry Core Hub logs
`[START UP ERROR]-[Connector Module]`, `edc-seed` polls for policies and exits
1 after about six minutes, and any catalog request returns 502.

Use it to look at the stack, not to test it. Steps 2 to 4 below need real
credentials and cannot be done this way. For a dataspace that does work end to
end without an operator, use the configurator's self-contained Compose target,
which brings up its own issuer, BDRS and IdentityHub.

## Step 1 — start one participant

```bash
docker compose up -d
docker compose ps --format "table {{.Service}}\t{{.Status}}"
```

**Check:** seven services healthy (`postgres`, `vault`, `dtr`,
`edc-controlplane`, `edc-dataplane`, `ich-backend`, `ich-frontend`) and four
jobs that exit 0 when their work is done (`vault-init`, `ichub-config`,
`ichub-seed`, `edc-seed`).

`ichub-config` renders the Industry Core Hub's `configuration.yml` from
`config/ichub/configuration.template.yml` before the Hub starts; the Hub does
not expand `${VAR}` itself. `edc-seed` finishes last, because it waits for the
Hub to register its policies, so it may still be running when you first
look.

Then confirm the Industry Core Hub reached your connector:

```bash
docker compose logs ich-backend | grep -A5 'Connector Module'
```

**Check:** nothing printed.

If you see `=====[START UP ERROR]-[Connector Module]=====` followed by
*"Your connector module is not initialized"*, ICH could not reach the
connector, its database, or the dataspace. It will not register its policies,
and `edc-seed` will then poll 120 times at three-second intervals and exit 1.

The connector version is a single knob — try the previous release:

```bash
echo 'EDC_VERSION=0.12.3' >> .env
docker compose up -d --force-recreate edc-controlplane edc-dataplane
```

Finally, confirm the Digital Twin Registry offer was published:

Define two helpers first. Every management call in this guide goes through
the connector container, so none of it depends on published host ports —
some hosts cannot reach those at all:

```bash
KEY=$(grep -m1 ^EDC_MGMT_API_KEY= .env | cut -d= -f2-)
M=http://localhost:8081/management/v3        # inside the container

P() { docker compose exec -T edc-controlplane wget -qO- \
        --header="X-Api-Key: $KEY" --header='Content-Type: application/json' \
        --post-data="$2" "$M/$1"; }          # POST
G() { docker compose exec -T edc-controlplane wget -qO- \
        --header="X-Api-Key: $KEY" "$M/$1"; }  # GET
```

```bash
P contractdefinitions/request \
  '{"@context":{"@vocab":"https://w3id.org/edc/v0.0.1/ns/"},"offset":0,"limit":50}' \
  | jq -r '.[]["@id"]'
```

The management API rejects an empty `{}` body: these endpoints need a QuerySpec.

**Check:** `<your-BPN>-dtr-contract` is listed.

Do not continue until it is. Everything after this assumes a working connector.

## Step 2 — fetch a partner's catalog

The cheapest real test, and the one that proves the hard part: credential
presentation, BPN-to-DID resolution through BDRS, and membership
verification. DSP catalog requests are synchronous, so nothing has to call
your machine back — this works from a laptop with no inbound reachability.

Ask your dataspace operator for a partner's BPN and DSP endpoint, then:

```bash
P catalog/request '{"@context":{"@vocab":"https://w3id.org/edc/v0.0.1/ns/"},
  "@type":"CatalogRequest","counterPartyId":"<PARTNER_BPN>",
  "counterPartyAddress":"https://<partner-controlplane>/api/v1/dsp",
  "protocol":"dataspace-protocol-http"}' | jq '.["dcat:dataset"]'
```

The partner's BPN and DSP host must belong to the *same* partner: pairing one
partner's BPN with another's address fails in ways that look like a
credential problem.

**Check:** `dcat:dataset` contains at least one entry.

An empty catalog with HTTP 200 usually means your membership credential did
not verify. Look for `dcp` or `presentation` in the controlplane log:

```bash
docker compose logs edc-controlplane | grep -iE 'dcp|presentation|credential'
```

## Step 3 — a full exchange, on your own

Catalog, negotiation, agreement, transfer and data pull, with no second BPN
and no extra network. Your connector is both provider and consumer, so the
callbacks it makes land on itself:

```bash
./exchange-test.py
```

If your host cannot reach published container ports, run the same thing from
inside the network instead — it needs nothing else:

```bash
./exchange-test.py --in-cluster
```

**Check:** it ends with `Exchange complete`.

The pulled payload is the Digital Twin Registry's own response. On a fresh
stack that is `{"paging_metadata":{},"result":[]}` — an empty registry, but a
real authenticated answer fetched through a negotiated contract, which is what
this step proves.

This is the cheapest proof that the whole exchange chain works. What it does
*not* prove is that a partner can reach you: see the next step.

## Step 4 — a full exchange between two local participants

Contract negotiation and transfer are callback-based **in both directions**:
a partner must be able to reach the address in `EDC_DSP_CALLBACK_ADDRESS`. On
a laptop that address is not publicly reachable, so a remote partner cannot
complete a negotiation with you without a tunnel or a public deployment.

Running both sides locally avoids that entirely. The two connectors reach each
other over a shared Docker network, and only identity traffic leaves the
machine.

You need a **second BPN in the same dataspace, with its own IdentityHub client
secret**. Identity lives in the IdentityHub rather than in the connector, so
reusing a BPN that is already deployed elsewhere may work, but a dedicated
BPN is the predictable choice.

### 4a. Create the link network

```bash
docker network create dsp-link

cat > /tmp/link-a.yaml <<'EOF'
networks:
  dsp-link:
    external: true
services:
  edc-controlplane:
    networks: {participant-net: , dsp-link: {aliases: [cp-a]}}
  edc-dataplane:
    networks: {participant-net: , dsp-link: {aliases: [dp-a]}}
EOF
sed 's/-a\]/-b]/' /tmp/link-a.yaml > /tmp/link-b.yaml
```

Each connector keeps `participant-net` for its own database and Vault, and
gains `dsp-link` for protocol traffic. Always address `cp-a` / `cp-b`: both
compose projects also register the bare service name on the link network, so
`edc-controlplane` is ambiguous there.

### 4b. Point each side at its alias

In participant A's `.env`:

```
EDC_DSP_CALLBACK_ADDRESS=http://cp-a:8084/api/v1/dsp
EDC_DATAPLANE_PUBLIC_URL=http://dp-a:8081
```

`EDC_DATAPLANE_PUBLIC_URL` is the data plane's public **root**, without
`/api/public` — the suffix is appended where it is needed.

Then create participant B:

```bash
cp -r . ../participant-b
```

In `../participant-b/.env`, set the second BPN and its
`EDC_OAUTH_CLIENT_SECRET`, blank the six local secrets and re-run
`./generate-env.sh` there so the two participants do not share passwords, and
use `cp-b` / `dp-b` in the two URLs above.

### 4c. Start both

```bash
docker compose -f docker-compose.yaml -f /tmp/link-a.yaml up -d

cd ../participant-b
docker compose -p participant-b -f docker-compose.yaml -f /tmp/link-b.yaml \
  up -d postgres vault vault-init edc-controlplane edc-dataplane
```

B needs only the connector: consuming data requires no registry or Industry
Core Hub. B publishes the same host ports as A, so reach B through
`docker compose -p participant-b exec` rather than `localhost`.

### 4d. Provider side — publish an asset

```bash
cd ../participant     # the P helper from step 1 targets this participant

P assets '{"@context":{"@vocab":"https://w3id.org/edc/v0.0.1/ns/"},
  "@id":"test-asset-1","properties":{"description":"exchange smoke test"},
  "dataAddress":{"@type":"DataAddress","type":"HttpData",
    "baseUrl":"http://edc-controlplane:8080/api/check/health",
    "proxyPath":"false"}}'

P policydefinitions '{"@context":{"@vocab":"https://w3id.org/edc/v0.0.1/ns/"},
  "@id":"test-policy-1","policy":{"@type":"odrl:Set","odrl:permission":[],
    "odrl:prohibition":[],"odrl:obligation":[]}}'

P contractdefinitions '{"@context":{"@vocab":"https://w3id.org/edc/v0.0.1/ns/"},
  "@id":"test-cd-1","accessPolicyId":"test-policy-1",
  "contractPolicyId":"test-policy-1","assetsSelector":[]}'
```

The asset points at the provider's own health endpoint, so the transfer
returns real data without anything extra to run.

Start with the permissive policy above, and add a Membership constraint only
once a plain exchange works — otherwise a failure could be either the
plumbing or the policy.

### 4e. Consumer side — negotiate and transfer

```bash
cd ../participant-b
KB=$(grep -m1 ^EDC_MGMT_API_KEY= .env | cut -d= -f2-)
PB() { docker compose -p participant-b exec -T edc-controlplane \
  wget -qO- --header="X-Api-Key: $KB" --header='Content-Type: application/json' \
  --post-data="$2" "http://localhost:8081/management/v3/$1"; }

PB catalog/request '{"@context":{"@vocab":"https://w3id.org/edc/v0.0.1/ns/"},
  "@type":"CatalogRequest","counterPartyId":"<A_BPN>",
  "counterPartyAddress":"http://cp-a:8084/api/v1/dsp",
  "protocol":"dataspace-protocol-http"}'
```

Take the offer `@id` from `dcat:dataset[].odrl:hasPolicy`, then:

```bash
PB contractnegotiations '{"@context":{"@vocab":"https://w3id.org/edc/v0.0.1/ns/"},
  "@type":"ContractRequest","counterPartyAddress":"http://cp-a:8084/api/v1/dsp",
  "protocol":"dataspace-protocol-http",
  "policy":{"@id":"<OFFER_ID>","@type":"odrl:Offer",
    "odrl:assigner":{"@id":"<A_BPN>"},"odrl:target":{"@id":"test-asset-1"},
    "odrl:permission":[],"odrl:prohibition":[],"odrl:obligation":[]}}'
```

Poll until the state is `FINALIZED` and note `contractAgreementId`:

```bash
GB() { docker compose -p participant-b exec -T edc-controlplane \
  wget -qO- --header="X-Api-Key: $KB" "http://localhost:8081/management/v3/$1"; }

GB contractnegotiations/<NEGOTIATION_ID>
```

`PB` and `GB` are participant B's pair, kept distinct from the `P` and `G`
you defined in step 1 — those still point at participant A, and you need both
at once here.

Poll with `GB`, not `PB`: these are GET endpoints, and wget still sends a POST
when handed an empty `--post-data`.

Then transfer, and collect the Endpoint Data Reference:

```bash
PB transferprocesses '{"@context":{"@vocab":"https://w3id.org/edc/v0.0.1/ns/"},
  "@type":"TransferRequest","counterPartyAddress":"http://cp-a:8084/api/v1/dsp",
  "protocol":"dataspace-protocol-http","contractId":"<AGREEMENT_ID>",
  "assetId":"test-asset-1","transferType":"HttpData-PULL"}'

GB edrs/<TRANSFER_ID>/dataaddress
```

The EDR carries an `endpoint` and an `authorization` token. Request that
endpoint with the token:

```bash
docker compose -p participant-b exec -T edc-dataplane wget -qO- \
  --header="Authorization: <TOKEN>" "<ENDPOINT>"
```

The EDR advertises the host-side address. From inside the data plane that is
`http://localhost:8081/api/public`, whatever port the host published.

**Check:** the provider's health JSON comes back.

That is a completed data exchange: catalog, negotiation, agreement, transfer
and data pull, with both identities verified against the dataspace.

## Step 5 — through the Industry Core Hub

With step 4 passing, the same exchange can be driven from the UI at
`http://localhost:8090` (or whatever `ICH_FRONTEND_PORT` is set to): share a
part twin from the provider and consume it from the consumer. This is the one
step that does need a published port, since a browser cannot reach into the
compose network. This adds Digital Twin Registry registration and submodel
dispatch on top of the connector plumbing, which is why it is worth leaving
until the raw exchange works.

## Cleaning up

```bash
docker compose down -v
docker compose -p participant-b down -v
docker network rm dsp-link
```

`-v` discards the databases. Vault runs in dev mode and keeps nothing on
disk, so it is reseeded by `vault-init` on every start.

## NOTICE

This work is licensed under [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/legalcode).

- SPDX-License-Identifier: CC-BY-4.0
- SPDX-FileCopyrightText: 2026 Capgemini Engineering Deutschland S.A.S. & Co. KG
- SPDX-FileCopyrightText: 2026 Contributors to the Eclipse Foundation
- Source URL: https://github.com/eclipse-tractusx/tractusx-starter-kit/blob/main/compose/participant/TESTING.md
