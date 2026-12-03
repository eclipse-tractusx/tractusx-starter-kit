# Module 3 · Your first data exchange

> **Goal:** run a complete exchange, then understand every step it took.
> · **Time:** 10 min · **You need:** module 2 done (dataspace running, `GW` and `KEY` exported).
> · **Where:** every command runs in `~/tractusx-starter-kit/tractusx-dataspace`.

[← Module 2](02-launch.md) · [Workshop home](README.md) · [Module 4 →](04-by-hand.md)

---

## 3.1 Run it

Every command runs **inside `~/tractusx-starter-kit/tractusx-dataspace`**, where module 2 left
you. If you opened a new terminal, go there first:

```bash
cd ~/tractusx-starter-kit/tractusx-dataspace
```

The checker is one level up, in the repository: `../workshop/scripts/check.py`.

```bash
python3 exchange.py
```

Expected output (IDs and addresses differ):

```text
provider: asset, policies and contract definition in place
consumer: catalog offers e2e-asset (ZTJlLWNvbnRyYWN0:ZTJlLWFzc2V0:NzYzYmI3OW...)
consumer: negotiation FINALIZED
consumer: transfer STARTED
consumer: pulled through http://provider.local/api/public:
  Hostname: b87ca078cc0f
IP: 127.0.0.1
IP: ::1
IP: 172.20.0.5
RemoteAddr: 172.20.0.11:33122
GET / HTTP/1.1
Host: echo
User-Agent: okhttp/5.3.2
Accept-Encoding: gzip
Connection: Keep-Alive
Edc-Bpn:
```

The last lines are the `echo` backend answering: **data travelled from the provider's backend,
through the provider's data plane, to you, under a contract.**

> **`Edc-Bpn:` looks empty?** It is not: `exchange.py` prints only the first 200 characters of
> the answer, and the cut falls right there. The full header says `Edc-Bpn: BPNL000000000002`:
> the provider's data plane tells its backend **who** is asking. You will see it whole in module 4.8.

## 3.2 Read what just happened

Open `exchange.py` in an editor. It is ~85 lines of plain Python with no dependencies, and every
step is a single Management API call. Match each output line to the code and to the sequence
diagram of [module 1.3](01-concepts.md#13-how-a-data-exchange-flows):

| Output line | Calls made | Who talks to whom |
|---|---|---|
| `provider: asset, policies...` | `POST /v3/assets`, 2× `POST /v3/policydefinitions`, `POST /v3/contractdefinitions` on the **provider** | You → provider control plane |
| `consumer: catalog offers...` | `POST /v3/catalog/request` on the **consumer** | Consumer → provider over **DSP**, with credentials checked |
| `consumer: negotiation FINALIZED` | `POST /v3/contractnegotiations`, then polling `GET /v3/contractnegotiations/{id}` | Consumer ⇄ provider over DSP |
| `consumer: transfer STARTED` | `POST /v3/transferprocesses`, then polling | Consumer ⇄ provider over DSP |
| `consumer: pulled through ...` | `GET /v3/edrs/{id}/dataaddress`, then `GET` on the endpoint it returns | Consumer gets the EDR, then calls the **provider's data plane** |

Questions to answer while you read (answers in [3.5](#35-answers)):

1. What is the asset's real backend URL, and does the consumer ever see it?
2. Which two policies does the provider create, and which one is the *access* policy?
3. Why does the script poll (loop with `sleep`) after starting a negotiation?

## 3.3 Look at the state the connectors keep

Both connectors remember everything. Ask them:

```bash
curl -s -X POST "$GW/consumer/management/v3/contractnegotiations/request" \
  -H "x-api-key: $KEY" -H "Content-Type: application/json" \
  -d '{"@context":{"@vocab":"https://w3id.org/edc/v0.0.1/ns/"},"@type":"QuerySpec"}' | jq '.[] | {id: .["@id"], type, state, contractAgreementId}'
```

```bash
curl -s -X POST "$GW/consumer/management/v3/transferprocesses/request" \
  -H "x-api-key: $KEY" -H "Content-Type: application/json" \
  -d '{"@context":{"@vocab":"https://w3id.org/edc/v0.0.1/ns/"},"@type":"QuerySpec"}' | jq '.[] | {id: .["@id"], state, assetId, transferType}'
```

Now run the same two calls on the **provider** (`$GW/provider/management/...`). Notice the
negotiation exists on **both** sides, with `type: CONSUMER` on one and `type: PROVIDER` on the other.

## 3.4 Watch it live

Open a second terminal and go to the dataspace (`cd ~/tractusx-starter-kit/tractusx-dataspace`):

```bash
docker compose logs -f provider-controlplane consumer-controlplane
```

> **Note:** the connector logs show, every few seconds, `ERROR ... Failed to export ... localhost:4318`
> with a stack trace. It is harmless: the images try to send telemetry to a collector this dataspace
> does not have. Ignore those lines.

Run `python3 exchange.py` again in the first terminal and watch the connectors react. (It is safe to
run twice: existing objects return `409 Conflict`, which the script ignores.)

---

## Challenge 3: turn the tables

The `consumer` also has a full connector. Make it the **provider** for once: the consumer offers
the asset and the provider pulls it. Do not edit `exchange.py`: read its first lines, it takes
its roles from environment variables.

<details>
<summary>Hint 1</summary>

Look for `os.environ.get(...)` near the top of `exchange.py`. Three variables decide the roles.

</details>

<details>
<summary>Hint 2</summary>

`PROVIDER_DID` must be the DID of the participant that **offers**. `./info.sh` prints every DID.
The script's output still says `provider:` and `consumer:`: those labels are fixed, the roles are not.

</details>

Check yourself:

```bash
python3 ../workshop/scripts/check.py 3
```


## 3.5 Answers

1. `http://echo/` (the `BACKEND` variable, in the asset's `dataAddress`). No: the consumer only gets
   the provider's data-plane URL and a token.
2. `e2e-policy` (**access**: `FrameworkAgreement`) and `e2e-usage` (**contract/usage**: framework
   agreement + `UsagePurpose`). The contract definition links them: `accessPolicyId`, `contractPolicyId`.
3. DSP is **asynchronous**: the API answers immediately with an ID, and the two connectors exchange
   messages in the background until the state reaches `FINALIZED` (or `TERMINATED`).

## Summary

In this module:

- You ran a complete exchange: the provider published an offer, the consumer read the catalog,
  negotiated a contract, started a transfer and pulled the data through the provider's data plane.
- You matched each step of `exchange.py` to one Management API call.
- You saw that negotiations and transfers exist on both connectors, and how to query them.

**Next, module 4:** do every one of those steps yourself, with `curl`.

[← Module 2](02-launch.md) · [Workshop home](README.md) · [Module 4 →](04-by-hand.md)

---

## NOTICE

This work is licensed under [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/legalcode).

- SPDX-License-Identifier: CC-BY-4.0
- SPDX-FileCopyrightText: 2026 Contributors to the Eclipse Foundation
- Source URL: https://github.com/eclipse-tractusx/tractusx-starter-kit
