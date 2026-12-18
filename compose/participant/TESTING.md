# Testing a data exchange

This walks the participant profile from an empty `.env` to a completed
contract negotiation and data transfer.

Every step runs on **one** BPN. Step 3 exchanges data with the connector
acting as both provider and consumer; step 4 runs two separate connectors
that share the same BPN. A second BPN is needed only to test a policy that
discriminates by business partner number, which step 4 notes where it
applies.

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
M=http://localhost:8081/management/v4        # inside the container

P() { docker compose exec -T edc-controlplane wget -qO- \
        --header="X-Api-Key: $KEY" --header='Content-Type: application/json' \
        --post-data="$2" "$M/$1"; }          # POST
G() { docker compose exec -T edc-controlplane wget -qO- \
        --header="X-Api-Key: $KEY" "$M/$1"; }  # GET
```

```bash
P contractdefinitions/request \
  '{"@context":{"@vocab":"https://w3id.org/edc/v0.0.1/ns/"},
    "@type":"QuerySpec","offset":0,"limit":50}' \
  | jq -r '.[]["@id"]'
```

Management API v4 rejects an empty `{}` body and also requires the explicit
`"@type"`: these endpoints need a complete QuerySpec.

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

Step 3 proves the chain, but one connector plays both parts. This runs two
separate connectors — their own databases, Vaults and ports — exchanging data
over real bidirectional DSP.

It needs **no second BPN**. Both connectors use the one you already have: the
BPN authenticates to the IdentityHub and satisfies the membership policy, and
nothing in a negotiation requires the two sides to differ.

What this cannot test is a policy that discriminates by BPN. A
`BusinessPartnerNumber` constraint passes trivially when both sides are the
same participant, so that case does need a second BPN.

Only identity traffic leaves the machine; the connectors reach each other over
a local Docker network.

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
    environment:
      EDC_CONTROL_ENDPOINT: http://dp-a:8084/api/control
      EDC_DPF_SELECTOR_URL: http://cp-a:8083/control/v1/dataplanes
EOF
sed 's/-a\]/-b]/; s/dp-a:/dp-b:/; s/cp-a:/cp-b:/' /tmp/link-a.yaml > /tmp/link-b.yaml
```

Each connector keeps `participant-net` for its database and Vault, and gains
`dsp-link` for protocol traffic.

**The two environment variables are not optional.** Both compose projects
register the bare names `edc-controlplane` and `edc-dataplane` on `dsp-link`,
so those names become ambiguous there. Left at their defaults, B's data plane
registers itself with **A's** control plane, A then has two data planes to
choose from, and transfers intermittently hand out the wrong endpoint — the
consumer is told to fetch from a data plane that cannot see the provider's
backend. Pointing both variables at the aliases removes the ambiguity.

For the same reason, always address `cp-a` / `cp-b` and `dp-a` / `dp-b` by
alias from here on, never the bare service name.

### 4b. Point A at its alias

In participant A's `.env`:

```bash
cd ../participant
sed -i -E 's|^#? ?EDC_DSP_CALLBACK_ADDRESS=.*|EDC_DSP_CALLBACK_ADDRESS=http://cp-a:8084/api/v1/dsp|' .env
sed -i -E 's|^#? ?EDC_DATAPLANE_PUBLIC_URL=.*|EDC_DATAPLANE_PUBLIC_URL=http://dp-a:8081|' .env
```

Both keys ship commented out, so the `#? ?` matters: a plain `^KEY=` pattern
matches nothing and silently leaves the defaults in place.

`EDC_DATAPLANE_PUBLIC_URL` is the data plane's public **root**, without
`/api/public` — the suffix is appended where it is needed.

### 4c. Create participant B

```bash
cd ..
cp -r participant participant-b
cd participant-b
```

Every operator-issued value stays exactly as it is — same BPN, same
`EDC_OAUTH_CLIENT_SECRET`. Only the local secrets, the host ports and the two
URLs change:

```bash
sed -i -E 's/^(POSTGRES_PASSWORD|EDC_DB_PASSWORD|DTR_DB_PASSWORD|ICH_DB_PASSWORD|EDC_MGMT_API_KEY|ICH_API_KEY)=.*/\1=/' .env
sed -i -E 's/^([A-Z_]*HOST_PORT|ICH_FRONTEND_PORT)=.*/\1=/' .env
sed -i -E 's|^#? ?EDC_DSP_CALLBACK_ADDRESS=.*|EDC_DSP_CALLBACK_ADDRESS=http://cp-b:8084/api/v1/dsp|' .env
sed -i -E 's|^#? ?EDC_DATAPLANE_PUBLIC_URL=.*|EDC_DATAPLANE_PUBLIC_URL=http://dp-b:8081|' .env

./generate-env.sh
```

It gives B its own secrets and moves every host port clear of A's, so the two
stacks never collide.

**Check:** it ends with `(nothing — .env looks complete)`.

### 4d. Start both

```bash
cd ../participant
docker compose down -v        # clears the data plane A registered in step 1
docker compose -f docker-compose.yaml -f /tmp/link-a.yaml up -d

cd ../participant-b
docker compose -p participant-b -f docker-compose.yaml -f /tmp/link-b.yaml \
  up -d postgres vault vault-init edc-controlplane edc-dataplane
```

B needs only the connector: consuming data requires no registry or Industry
Core Hub.

**Check:** each control plane has exactly one data plane, under its own alias.

```bash
cd ../participant
docker compose exec -T edc-controlplane wget -qO- \
  --header="X-Api-Key: $KEY" http://localhost:8081/management/v4/dataplanes \
  | jq -r '.[].url'
```

One `dp-a` URL, and only one.

An entry naming `edc-dataplane` is a registration left over from a run without
the override — step 1 makes one, which is why 4d recreates A with `down -v`.
Registrations persist in the database, so they outlive a plain restart. A
leftover is not always fatal, but it leaves the control plane free to pick a
data plane by a name that now resolves to the *other* participant.

### 4e. Run the exchange

`exchange-test.py` drives it. It runs inside the network, so give A's helper
container access to the link network once:

```bash
docker network connect dsp-link "$(docker compose ps -q ich-backend)"
```

Then, from `participant`, consume A's offer as B:

```bash
KB=$(grep -m1 ^EDC_MGMT_API_KEY= ../participant-b/.env | cut -d= -f2-)

MGMT_URL=http://cp-b:8081/management \
DSP_URL=http://cp-a:8084/api/v1/dsp \
EDC_MGMT_API_KEY="$KB" ./exchange-test.py --in-cluster
```

**Check:** it ends with `Exchange complete`, and the pull line names `dp-a` —
the provider's data plane, not `dp-b`.

That is a completed exchange between two connectors: catalog, negotiation,
agreement, transfer and data pull, with identity verified against the live
dataspace at every step.

### Cleaning up participant B

```bash
cd ../participant-b
docker compose -p participant-b down -v
cd ../participant
docker network rm dsp-link
```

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
docker compose -p participant-b down -v   # only if you did step 4
docker network rm dsp-link                # only if you did step 4
```

`-v` discards the databases. Vault runs in dev mode and keeps nothing on
disk, so it is reseeded by `vault-init` on every start.

## NOTICE

This work is licensed under [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/legalcode).

- SPDX-License-Identifier: CC-BY-4.0
- SPDX-FileCopyrightText: 2026 Capgemini Engineering Deutschland S.A.S. & Co. KG
- SPDX-FileCopyrightText: 2026 Contributors to the Eclipse Foundation
- Source URL: https://github.com/eclipse-tractusx/tractusx-starter-kit/blob/main/compose/participant/TESTING.md
