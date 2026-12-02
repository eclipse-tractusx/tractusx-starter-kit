# Tractus-X Starter Kit Workshop

> **Your own Eclipse Tractus-X dataspace on your laptop, and your first sovereign data exchange,
> in about two hours.** Built for the Tractus-X **Seventh Community Days**, usable by anyone on
> their own afterwards.

You start a small but real dataspace with Docker Compose, run a data exchange, then take it apart
and rebuild it by hand: your own asset, your own contract, your own access rules. Every module ends
with a **checkpoint** that tells you, from your own machine, whether you got it right.

Works on **Linux, macOS and Windows (WSL 2)**.

## How it works

- **At your own pace.** Read, run, check. Facilitators help when you are stuck; they do not set the pace.
- **Checkpoints.** At the end of a module, run the checker from inside your dataspace folder:

  ```bash
  python3 ../workshop/scripts/check.py 4      # checks module 4
  python3 ../workshop/scripts/check.py        # your progress over all modules
  ```

  Green: move on. Red: it tells you what is missing and where to look.
- **Challenges.** Each module ends with a 🧩 challenge: a small task *without* copy-paste
  instructions, verified by the checker. ⭐ marks an optional extra.
- **Stuck for more than 5 minutes?** Look at [Troubleshooting](troubleshooting.md), then raise
  your hand (or put the red sticky note on your laptop lid).

## The path (≈ 2 hours)

| # | Module | You will | Time |
|---|---|---|---|
| 0 | [Prepare your machine](00-prerequisites.md) | Install the tools, download the images. **Do it before the workshop.** | 15 min, at home |
| 1 | [The dataspace in 10 minutes](01-concepts.md) | Learn what every container does | 10 min |
| 2 | [Launch your dataspace](02-launch.md) | Generate the bundle, start it, look around | 20 min |
| 3 | [Your first data exchange](03-first-exchange.md) | Run an exchange and read every step | 15 min |
| 4 | [Do it by hand](04-by-hand.md) | Offer your own asset and fetch it with `curl` | 40 min |
| 5 | [Policies: who may see what](05-policies.md) | Restrict an offer to one partner, and prove it | 25 min |
| | Wrap-up | [What's next](#whats-next) | 10 min |
| ⭐ | [Bonus: digital twins](06-bonus-digital-twins.md) | Only if you finish early, or at home | 30 min |

Keep the [cheat sheet](cheatsheet.md) open in a tab.

## What's next

- Keep your dataspace: `./up.sh` starts it again any time (all its state is in memory, so it
  starts clean).
- **More participants, another registry:** the configurator's *Participants* step adds companies;
  `../workshop/scripts/generate-bundle.sh --list` shows ready-made bundles such as `compose-three`.
- **Building a product?** The [developer toolbox](../developer-toolbox/README.md) runs the same
  dataspace on Kubernetes (kind), on your laptop and in your CI, with the TestLab test engine.
- **Closer to production:** the [Tractus-X Umbrella](https://github.com/eclipse-tractusx/tractus-x-umbrella) Helm chart.
- **Help improve the Starter Kit:** [`good first issue`](https://github.com/eclipse-tractusx/tractusx-starter-kit/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22)
  and the bi-weekly [open meeting](https://eclipse-tractusx.github.io/community/open-meetings/).

## For facilitators

See the [facilitator guide](FACILITATOR.md): schedule, room setup, preparation and the most common
problems.

---

## NOTICE

This work is licensed under [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/legalcode).

- SPDX-License-Identifier: CC-BY-4.0
- SPDX-FileCopyrightText: 2026 Contributors to the Eclipse Foundation
- Source URL: https://github.com/eclipse-tractusx/tractusx-starter-kit
