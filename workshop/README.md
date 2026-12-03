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
- **Where things are.** You clone the repository in your home folder (module 0) and unzip the
  dataspace inside it (module 2):

  ```text
  ~/tractusx-starter-kit/            the repository
  ├── workshop/                      this guide, and the checker in workshop/scripts/
  └── tractusx-dataspace/            your dataspace: from module 2 on, you work here
  ```

  Each module says at the top where its commands run. A new terminal starts in your home folder:
  `cd ~/tractusx-starter-kit/tractusx-dataspace` first.
- **Checkpoints.** At the end of a module, run the checker from inside your dataspace folder:

  ```bash
  python3 ../workshop/scripts/check.py 4      # checks module 4
  python3 ../workshop/scripts/check.py        # your progress over all modules
  ```

  Green: move on. Red: it tells you what is missing and where to look.
- **Challenges.** Each module ends with a challenge: a small task *without* copy-paste
  instructions, verified by the checker. Optional extras are marked as such.
- **Stuck for more than 5 minutes?** Look at [Troubleshooting](troubleshooting.md), then raise
  your hand.

## The path (≈ 2 hours)

> **Heads-up: two steps can take longer than the table says**, depending on your laptop and on the
> network we all share:
>
> - **Module 0**, if Docker is not installed yet: installing it takes 10–20 minutes, and on Windows
>   WSL needs a restart.
> - **Module 2**, the first start of the dataspace downloads about 3 GB of images.
>
> That is expected. Start those steps as soon as you reach them, and ask a coach if something
> blocks you. Modules 0–4 are the core; if time runs short, module 5 is easy to finish at home.

| # | Module | You will | Time |
|---|---|---|---|
| | Kick-off | Meet the coaches, see what you will build and learn | 5 min |
| 0 | [Prepare your machine](00-prerequisites.md) | Install the tools and check your machine | 15 min, more if you install Docker |
| 1 | [The dataspace in 10 minutes](01-concepts.md) | Learn what every container does | 10 min |
| 2 | [Launch your dataspace](02-launch.md) | Download it, start it, look around | 25 min, more on a slow network |
| 3 | [Your first data exchange](03-first-exchange.md) | Run an exchange and read every step | 10 min |
| 4 | [Do it by hand](04-by-hand.md) | Offer your own asset and fetch it with `curl` | 35 min |
| 5 | [Policies: who may see what](05-policies.md) | Restrict an offer to one partner, and prove it | 15 min |
| | Wrap-up | [What's next](#whats-next), and your feedback | 5 min |
| Bonus | [Digital twins](06-bonus-digital-twins.md) | Only if you finish early, or at home | 30 min |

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

---

## NOTICE

This work is licensed under [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/legalcode).

- SPDX-License-Identifier: CC-BY-4.0
- SPDX-FileCopyrightText: 2026 Contributors to the Eclipse Foundation
- Source URL: https://github.com/eclipse-tractusx/tractusx-starter-kit
