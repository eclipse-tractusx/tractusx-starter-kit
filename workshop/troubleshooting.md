# Troubleshooting

First ask: **which component is answering?** Most errors tell you, if you read the JSON body.

[Workshop home](README.md) · [Cheat sheet](cheatsheet.md)

---

## The 60-second health check

From inside `~/tractusx-starter-kit/tractusx-dataspace`:

```bash
docker compose ps -a
```

| You see | Meaning | Do |
|---|---|---|
| Every service `healthy`, `bdrs-seed`/`credentials` absent | All good | |
| A service `exited (137)` | Killed for lack of memory | Raise Docker's memory, then `./down.sh && ./up.sh` |
| A service `unhealthy` or `starting` for > 5 min | It cannot reach something it needs | `docker compose logs <service> --tail 100` (ignore the `localhost:4318` export errors: harmless telemetry noise) |
| Nothing listed | The dataspace is not running | `./up.sh` |

Then:

```bash
python3 ../workshop/scripts/check.py 2
```

## Start-up problems

**`./up.sh: Permission denied`**: the ZIP lost the executable bits. `chmod +x *.sh *.py`.

**`$'\r': command not found`**, **`/usr/bin/env: 'bash\r': No such file or directory`** or
**`bad interpreter`**: the files have Windows line endings (CRLF). That happens when they went
through Windows: the repository cloned with GitHub Desktop or Git for Windows, the bundle unzipped
in the Explorer, or a script saved with a Windows editor. One command fixes the repository's
scripts and the bundle, and makes the scripts executable again:

```bash
cd ~/tractusx-starter-kit && python3 workshop/scripts/fix-line-endings.py
```

It is a Python script, so it runs even when its own line endings are broken. Checkpoint 2
(`check.py 2`) also tells you when the bundle has CRLF files.

**`dependency failed to start: container tractusx-dataspace-<service>-1 is unhealthy`**: a
known start-up race of the EDC-based runtimes (connectors, IdentityHub, IssuerService): now and
then one boots "wedged", answering its liveness check but `404` on readiness, forever. Restart
just that service and finish the start:

```bash
docker compose restart provider-controlplane   # the service named in the error
./up.sh
```

(The developer toolbox does this automatically, see `developer-toolbox/scripts/restart_wedged_runtimes.py`.)

**`bind: address already in use` on 8080**: another program uses the port.
`export GATEWAY_PORT=9090` and `./up.sh` again. Keep the variable exported in every terminal: the
guide and the checker read it.

**`The IssuerService did not print its API key`**: the IssuerService prints a one-time key at its
first start; `up.sh` reads it from the logs. If the container restarted, the key is gone.
`./down.sh && ./up.sh`.

**`No matching distribution found for httpx==0.28.1`** (or `Network unreachable` from `pip`):
the last step of `up.sh` installs a Python package from PyPI *inside a container*. Proxies, captive
portals and some firewalls let Docker pull images but block container traffic. The dataspace
itself is up; only the credentials are missing. Finish it from the host:

```bash
../workshop/scripts/issue-credentials-offline.sh
```

**`openssl is needed once`**: install `openssl` (it creates the token-signing key in `.env`).

## Windows (WSL 2)

- **Run everything in the Ubuntu terminal**, never in PowerShell or CMD.
- **No `up.sh` in the folder, only `up.ps1`**: the configurator chose *Windows* in its **System**
  step, which it does by itself on a Windows browser. Download the bundle again with **Linux or
  macOS** selected (module 2.1, step 2): inside WSL you need the bash scripts.
- **`$'\r': command not found`** or **`bad interpreter`**: the files have Windows line endings
  (see [Start-up problems](#start-up-problems) for the one-command fix). If the repository was
  cloned with GitHub Desktop or under `/mnt/c/`, it is better to clone it again inside Ubuntu:

  ```bash
  git config --global core.autocrlf input
  ```

  ```bash
  cd ~ && git clone -b Seventh-Community-Days https://github.com/eclipse-tractusx/tractusx-starter-kit.git
  ```

  Then unzip the bundle into the new `~/tractusx-starter-kit` again (module 2.1).
- **`docker: command not found` inside Ubuntu**: Docker Desktop → *Settings → Resources → WSL
  integration* → enable your distribution, then open a new Ubuntu terminal.
- **Memory too low although Docker Desktop shows more**: WSL 2 caps the VM. Set `memory=8GB` in
  `%UserProfile%\.wslconfig`, run `wsl --shutdown`, restart Docker Desktop.
- **`curl: (7) Failed to connect to localhost port 8080`** although the containers are healthy:
  restart Docker Desktop; if it persists, use `127.0.0.1` instead of `localhost`
  (`export GW=http://127.0.0.1:${GATEWAY_PORT:-8080}`).

## macOS

- **Apple Silicon: very slow first start, or `platform (linux/amd64) does not match`**: some
  Tractus-X images exist only for amd64. Enable *Docker Desktop → Settings → General → Use Rosetta
  for x86_64/amd64 emulation*, and allow up to 10 minutes for the first start. The warning is harmless.
- **`./up.sh: Permission denied`** after unzipping with Finder: `chmod +x *.sh *.py`, or unzip in
  the terminal with `unzip`.
- **Port 8080 or 5000 taken**: some macOS services and other dev servers use them; see
  *bind: address already in use* above.

## Management API errors

| HTTP code | Usual cause |
|---|---|
| `401` | Missing or wrong `x-api-key` header. It is `password` for every connector. |
| `404` on `/provider/management/...` | Typo in the path; the version prefix is `v3`. Or the participant has no connector. |
| `400` with `"message": "... mandatory ..."` | JSON-LD problem: missing `@context`, or a property name not in the context. Copy a working body and change one thing at a time. |
| `409 Conflict` | An object with this `@id` already exists. Use another ID, or `DELETE` it first. |

## Exchange problems

**The catalog is empty (`"dataset": []`)**, in this order:

1. Is `counterPartyId` the provider's **DID** (not its BPN)? `./info.sh` prints it.
2. Does a **contract definition** cover the asset? An asset without one is never offered.
3. Does the consumer satisfy the **access policy**? (Module 5 is all about this.)
4. Is `counterPartyAddress` the provider's **DSP** address seen from *inside* the network:
   `http://provider-dsp.local/api/v1/dsp/2025-1`, not `localhost`?

**The catalog ignores your filter** (you filter on one asset ID and get every asset): the key is
`querySpec` instead of `"edc:querySpec"`. The `$CTX` context does not define `querySpec`, so it is
dropped without an error (see [module 4.5](04-by-hand.md#45-read-the-catalog-consumer)). The same
goes for any other key the context does not know.

**Negotiation `TERMINATED`**: read `errorDetail`. Usually the policy sent is not exactly the offered
one. Send the `hasPolicy` object from the catalog unchanged, adding only `assigner` (provider DID)
and `target` (asset ID).

**Transfer `TERMINATED`**: the provider's data plane could not be selected or the backend is not
reachable *from the provider's data plane*. The `baseUrl` must be a name inside the Docker network
(`http://echo/`), not `localhost`.

**Pulling the data returns `401`/`403`**: the EDR token expired (they are short-lived), or the
`Authorization` header is missing. Fetch the EDR again with `GET /v3/edrs/{transferId}/dataaddress`.

**Pulling the data hangs or `Could not resolve host`**: the EDR endpoint names `provider.local`,
which only exists inside Docker. Send the request to the gateway with that name as `Host` header
(see [module 4](04-by-hand.md#48-pull-the-data)).

## Reset

Everything lives in memory. A clean dataspace in 2–3 minutes:

```bash
./down.sh && ./up.sh
```

The checker's progress resets with it (it reads the live state), so re-run the modules you need.

---

## NOTICE

This work is licensed under [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/legalcode).

- SPDX-License-Identifier: CC-BY-4.0
- SPDX-FileCopyrightText: 2026 Contributors to the Eclipse Foundation
- Source URL: https://github.com/eclipse-tractusx/tractusx-starter-kit
