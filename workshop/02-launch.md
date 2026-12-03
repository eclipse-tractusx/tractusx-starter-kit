# Module 2 · Launch your dataspace

> **Goal:** a running dataspace with two companies, and knowing how to look inside it.
> · **Time:** 25 min, more on a slow network (the first start downloads about 3 GB) · **You need:** module 0 done.
> · **Where:** starts in the repository root, `~/tractusx-starter-kit`; ends inside `tractusx-dataspace/`.

[← Module 1](01-concepts.md) · [Workshop home](README.md) · [Module 3 →](03-first-exchange.md)

---

## 2.1 Get the bundle

The Starter Kit's **configurator** asks a few questions and generates a folder (a *bundle*) with
everything needed to run a dataspace.

Open the configurator at <https://eclipse-tractusx.github.io/tractusx-starter-kit/#/configure>.
It has four steps:

1. **Output:** **Docker Compose** (selected by default). Not *Developer Toolbox* or *Umbrella
   Helm*: those need Kubernetes and are not used in this workshop.
2. **System:** **Linux or macOS**, on every laptop, **Windows too**. The site picks *Windows* by
   itself on a Windows browser, and that option gives PowerShell scripts (`up.ps1`). In this
   workshop Windows users work inside WSL (Ubuntu, module 0), where the commands are bash, so
   change it to *Linux or macOS*.
3. **Participants:** keep the defaults: `provider` (connector and Eclipse Tractus-X Digital Twin
   Registry), `consumer` (connector) and the **Sample backend**.
4. **Download:** click **Download ZIP** (`tractusx-dataspace.zip`). Check that the list of files
   shows `up.sh`; if it shows `up.ps1`, go back to step 2.

Unzip it **inside the repository you cloned in module 0**, next to the `workshop/` folder: the
guide and the checker look for it there. Do it **in the terminal** (not with Finder or Explorer,
which can drop the scripts' permissions).

Go to the repository root:

```bash
cd ~/tractusx-starter-kit
```

Unzip the bundle there:

```bash
unzip ~/Downloads/tractusx-dataspace.zip
```

> **Windows:** the browser saved the ZIP on the Windows side. From Ubuntu it is under
> `/mnt/c/Users/<your Windows user>/Downloads/tractusx-dataspace.zip`. Unzip it from Ubuntu with
> this command, not in the Explorer, and do not open the scripts with a Windows editor such as
> Notepad: saving them there gives them Windows line endings, and bash cannot run them.

`ls` now shows a new folder, `tractusx-dataspace/`, next to `workshop/`:

```text
~/tractusx-starter-kit/            the repository (module 0)
├── workshop/                      this guide, and the checker in workshop/scripts/
└── tractusx-dataspace/            your dataspace (the bundle you just unzipped)
```

The website runs the generators in `web/src/generators/` in your browser.

## 2.2 Start it now

> **Heads-up: this is the slowest step of the workshop.** The first start downloads about 3 GB of
> images. With the whole room on the same network it can take 10–20 minutes, and on a Mac with
> Apple Silicon the start-up is slower too. That is normal: start it now and keep reading while it
> runs.

Go into the bundle and start it:

```bash
cd ~/tractusx-starter-kit/tractusx-dataspace
```

```bash
./up.sh
```

**From here to the end of the workshop, you work inside `~/tractusx-starter-kit/tractusx-dataspace/`.**
That is why the checker is called as `../workshop/scripts/check.py`: one level up, in the
repository.

After the download, the Java services take 2–5 minutes to warm up. Later starts skip the download.
`up.sh` ends by printing the participants and the URLs, the output of `./info.sh`. Keep that output
visible: you will need the DIDs.

> **Port 8080 taken?** `export GATEWAY_PORT=9090` then `./up.sh`. Keep the variable in every
> terminal you open.

> **`$'\r': command not found` or `bad interpreter`?** The files have Windows line endings (CRLF).
> Fix them from the repository root, then start again:
>
> ```bash
> cd ~/tractusx-starter-kit && python3 workshop/scripts/fix-line-endings.py
> ```
>
> ```bash
> cd ~/tractusx-starter-kit/tractusx-dataspace && ./up.sh
> ```

## 2.3 Look around while it starts

Open a **second terminal** (on Windows, a second Ubuntu terminal). A new terminal starts in your
home folder, so go to the dataspace first:

```bash
cd ~/tractusx-starter-kit/tractusx-dataspace
```

See what you downloaded:

```bash
ls
```

| File | What it is |
|---|---|
| `README.md` | What runs and how to start it, generated for *your* configuration. |
| `docker-compose.yaml` | Every service of [module 1.2](01-concepts.md#12-the-cast-what-runs-in-your-dataspace), with the settings the Umbrella Helm charts would give it. |
| `gateway/nginx.conf` | The "ingress": which hostname and path go to which container. |
| `up.sh` / `down.sh` / `info.sh` | Start (and issue the credentials), stop, print URLs and keys. |
| `seed/plan.json`, `seed/issue_credentials.py` | Who gets which credentials, and the script that asks the IssuerService for them. |
| `exchange.py` | A complete data exchange, used in module 3. |

Open `up.sh`, the script that is running in your first terminal. It is short: it creates a signing
key, runs `docker compose up`, registers the participants in the BPN directory, then issues the
credentials. Nothing magic.

Still downloading? Read `docker-compose.yaml` and find the services of module 1.2 in it. Go on to
2.4 once `up.sh` has printed the URLs.

## 2.4 Set two shortcuts

Every API call in this workshop uses these two variables. Set them in **each terminal** you open:

```bash
export GW="http://localhost:${GATEWAY_PORT:-8080}"
```

```bash
export KEY=password
```

`KEY` is the Management API key of every connector in this dataspace. (Yes, `password`: this is a
development setup, never production.)

## 2.5 Find your way around

What is running?

```bash
docker compose ps
```

Ask the provider's connector for its assets (none yet, so `[]`):

```bash
curl -s -X POST "$GW/provider/management/v3/assets/request" \
  -H "x-api-key: $KEY" -H "Content-Type: application/json" \
  -d '{"@context":{"@vocab":"https://w3id.org/edc/v0.0.1/ns/"},"@type":"QuerySpec"}'
```

Call the backend that stands in for the provider's data source:

```bash
curl -s "$GW/echo/hello"
```

Read the logs of one service (Ctrl+C to stop):

```bash
docker compose logs -f provider-controlplane
```

> **Note:** the connector logs show, every few seconds, `ERROR ... Failed to export ... localhost:4318`
> with a stack trace. It is harmless: the images try to send telemetry to a collector this dataspace
> does not have. Ignore those lines.

---

## Challenge 2: explore

Answer these with `docker compose`, `curl` and the files in `tractusx-dataspace/` (answers below):

1. How many containers are running? Two services in `docker-compose.yaml` are *not* running.
   Which ones, and why? (Hint: look for `profiles:`.)
2. Through the gateway, the path `/provider/management/` reaches the provider's control plane. In
   `gateway/nginx.conf`, find which **container and port** it is forwarded to.
3. A DID `did:web:provider.local:identityhub:BPNL000000000001` resolves to the URL
   `http://provider.local/identityhub/BPNL000000000001/did.json`. `provider.local` only exists inside
   Docker, but you can ask the gateway while pretending to be that host:

   ```bash
   curl -s -H "Host: provider.local" "$GW/identityhub/BPNL000000000001/did.json" | jq
   ```

   Which `service` types does the provider's DID document advertise?


Then run the checkpoint:

```bash
python3 ../workshop/scripts/check.py 2
```

<details>
<summary>Answers</summary>

1. `bdrs-seed` and `credentials` are in the `seed` profile: they are one-shot jobs that `up.sh` runs
   with `docker compose --profile seed run --rm`, then they are removed.
2. `provider-controlplane:8081`, path `/management/` (see the `server` block for `localhost`).
3. `CredentialService` (where other connectors fetch the provider's credentials) and the
   connector's DSP endpoint. The `verificationMethod` holds the public key that signs its tokens.

</details>

## Summary

In this module:

- You generated the bundle with the configurator and started it with `./up.sh`, which also
  registered the participants in the BPN directory and issued their credentials.
- You set `GW` and `KEY`, called a Management API, the echo backend and a DID document.
- You know where to look: `./info.sh`, `docker compose ps`, `docker compose logs`.

**Next, module 3:** your first data exchange between the provider and the consumer.

[← Module 1](01-concepts.md) · [Workshop home](README.md) · [Module 3 →](03-first-exchange.md)

---

## NOTICE

This work is licensed under [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/legalcode).

- SPDX-License-Identifier: CC-BY-4.0
- SPDX-FileCopyrightText: 2026 Contributors to the Eclipse Foundation
- Source URL: https://github.com/eclipse-tractusx/tractusx-starter-kit
