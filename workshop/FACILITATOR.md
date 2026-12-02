# Facilitator guide

How to run the [Tractus-X Starter Kit workshop](README.md): **2 hours, developers, Linux / macOS /
Windows laptops.**

## The idea in three lines

- Everyone runs the **Docker Compose bundle** of the Starter Kit: one command, no Kubernetes.
- Learners work **at their own pace** through modules 1–5; you do not lecture, you unblock.
- `workshop/scripts/check.py` tells each learner (and you) where they are.

## Schedule

| Time | Block | You do |
|---|---|---|
| −0:15 | **Setup clinic** (optional, before the start) | Help whoever did not finish module 0. |
| 0:00 | Welcome, one slide on Tractus-X / Catena-X | Ask: "Who has `check-prereqs.sh` green?" Pair up those who don't. |
| 0:05 | **Module 1**, presented by you (diagram of section 1.3 on screen) | Keep it to 10 minutes. |
| 0:15 | Module 2 · Launch | Walk the room. Look for red sticky notes. Most setup problems surface here. |
| 0:35 | Module 3 · First exchange | |
| 0:50 | Module 4 · Do it by hand | The core of the workshop. Expect most questions here; protect its time. |
| 1:30 | Module 5 · Policies | |
| 1:50 | **Wrap-up** | Ask for a quick `python3 ../workshop/scripts/check.py`, point to [What's next](README.md#whats-next), collect feedback. |

**If the room is behind** at 1:30, show module 5's key moment (section 5.4, "the leak") as a live
demo instead of letting everyone do it. **If someone is ahead**, point them to the
[bonus module](06-bonus-digital-twins.md).

## How to run the room

1. **Pairs.** One laptop runs the dataspace, both type in turns. It halves the memory and download
   problems, and a pair explains things to each other. Pair a learner whose machine fails with
   one whose machine works, instead of debugging Docker for 20 minutes.
2. **Sticky notes on the laptop lid.** Green: "checkpoint passed". Red: "I am stuck". You see the
   room at a glance.
3. **The checker is the source of truth.** When someone asks for help, ask for the output of
   `check.py <module>` first.
4. **Explain, don't fix.** Ask "which component answered?" and let them find it in
   [troubleshooting](troubleshooting.md).
5. **Reset is cheap.** `./down.sh && ./up.sh` gives a clean dataspace in 1–3 minutes. Say it early,
   so people are not afraid to break things.

## Before the day

- [ ] **Two weeks before:** send the pre-work e-mail below.
- [ ] **One week before:** run modules 0–5 yourself on a clean machine, ideally on a Mac and on
      Windows too. Tell learners which branch or commit to check out.
- [ ] **Two days before:** check that the images still pull (`SNAPSHOT` tags can move).
- [ ] **On the day:** the diagram of module 1.3 on a slide, sticky notes in two colors, a USB stick
      with the images and wheels (see [Bad network](#bad-network)). One facilitator per 8–10 learners.

### Pre-work e-mail (template)

> Subject: Tractus-X workshop: 15 minutes of preparation
>
> Hi! To make the most of the hands-on time, please do **Module 0** before the workshop:
> <https://github.com/eclipse-tractusx/tractusx-starter-kit/blob/Seventh-Community-Days/workshop/00-prerequisites.md>
>
> It installs what you need (Docker with at least 5 GB of memory, 6 GB recommended, Python 3, `jq`), checks your
> laptop and downloads about 3 GB of images. **Windows:** everything runs inside WSL 2 (Ubuntu),
> the guide explains how. **Mac with Apple Silicon:** enable Rosetta in Docker Desktop.
> If the check does not end with "ready for the workshop", reply to this e-mail and we will help
> you before the day.

## Bad network

Conference Wi-Fi with many people pulling 3 GB is the most common reason a workshop stalls.
Prepare a USB stick once:

```bash
./workshop/scripts/generate-bundle.sh compose-default /tmp/ws-bundle
cd /tmp/ws-bundle && docker compose --profile seed pull
docker save $(docker compose --profile seed config --images | sort -u) | gzip > tractusx-workshop-images.tar.gz
python3 -m pip download "httpx==0.28.1" -d wheels --only-binary=:all: --python-version 3.12 --platform any
```

Learners load the images with `gunzip -c tractusx-workshop-images.tar.gz | docker load`.

The wheels are there because the last step of `up.sh` installs `httpx` from PyPI **inside a
container**; behind a proxy or a strict firewall that fails even when the images are present.
Learners then copy `wheels/` to `tractusx-dataspace/seed/wheels/` and run
`../workshop/scripts/issue-credentials-offline.sh`.

> **Note for the Starter Kit:** if the bundle shipped those wheels, or used an image that already
> includes them, this step would not need the internet. Worth an issue.

## Common problems

| Symptom | Cause | Fix |
|---|---|---|
| `dependency failed to start: ... is unhealthy` | A Java runtime started "stuck" (readiness `404`); a known race, roughly 1 start in 20 | `docker compose restart <that service>`, then `./up.sh` |
| Containers `exited (137)`, `up.sh` times out | Not enough memory for Docker | Raise it ([module 0](00-prerequisites.md)), `./down.sh && ./up.sh` |
| `bind: address already in use` | Port 8080 taken | `export GATEWAY_PORT=9090` in every terminal, then `./up.sh` |
| `No matching distribution found for httpx` | Containers have no internet | `../workshop/scripts/issue-credentials-offline.sh` |
| Catalog empty | `counterPartyId` is not the provider's **DID**, or the access policy excludes the consumer | `./info.sh` for the DID; module 5 |
| `AGREEMENT_ID` is `null` | The negotiation was not `FINALIZED` yet | Run the wait loop of 4.6 again |
| Windows: `$'\r': command not found` | Repository cloned on the Windows side, or with CRLF | Clone **inside WSL** (`~/`), with `core.autocrlf input` |
| Windows: Docker memory too low | WSL 2 limits the VM, not Docker Desktop | `%UserProfile%\.wslconfig`, see module 0 |
| Mac (Apple Silicon): slow start, `platform` warnings | Some images are amd64 only and run emulated | Enable Rosetta in Docker Desktop; allow up to 10 minutes for the first start |

## After the workshop

Turn the feedback into issues on this repository: every "I got stuck at…" is a documentation bug.

---

## NOTICE

This work is licensed under [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/legalcode).

- SPDX-License-Identifier: CC-BY-4.0
- SPDX-FileCopyrightText: 2026 Contributors to the Eclipse Foundation
- Source URL: https://github.com/eclipse-tractusx/tractusx-starter-kit
