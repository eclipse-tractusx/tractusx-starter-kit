# Module 0 · Prepare your machine

> **Goal:** a machine ready to run the dataspace.
> **You need:** admin rights on your laptop.

> **Heads-up:** if Docker is already installed, this module takes about 15 minutes. If not,
> installing it takes 10–20 minutes more, and on Windows the WSL installation needs a restart.
> Start with your system's section (0.2a, 0.2b or 0.2c) right away, and ask a coach if anything
> blocks you.

[Workshop home](README.md) · [Module 1 →](01-concepts.md)

---

## 0.1 What you need

| | |
|---|---|
| Docker | Docker Desktop (Windows, macOS) or Docker Engine (Linux), with **Compose v2** (`docker compose`) |
| Memory for Docker | **5 GB** minimum, 6 GB recommended |
| Disk | 10 GB free |
| Tools | `git`, `python3` (3.8+), `curl`, `openssl`, `jq` |
| Optional | Node.js 20+, only if you generate the dataspace offline (module 2, "No browser or no network?") |
| Free port | `8080` (any other works too, see 0.5) |

Follow **one** of the three sections below, then go to 0.3.

## 0.2a Windows: everything inside WSL 2

On Windows the workshop runs in **Linux inside WSL 2**. Every command of this guide is typed in
the **Ubuntu** terminal, never in PowerShell or CMD.

1. In PowerShell **as administrator**, install WSL with Ubuntu, then restart:

   ```powershell
   wsl --install -d Ubuntu
   ```

2. Install [Docker Desktop](https://docs.docker.com/desktop/setup/install/windows-install/). In
   *Settings → General* keep **Use the WSL 2 based engine**; in *Settings → Resources → WSL
   integration* enable **Ubuntu**.
3. Give WSL enough memory. Create or edit `%UserProfile%\.wslconfig` (for example
   `C:\Users\you\.wslconfig`):

   ```ini
   [wsl2]
   memory=8GB
   ```

   then run `wsl --shutdown` in PowerShell and restart Docker Desktop.
4. Open **Ubuntu** and install the tools:

   ```bash
   sudo apt update && sudo apt install -y git python3 curl openssl jq unzip
   ```

5. Keep line endings as they are:

   ```bash
   git config --global core.autocrlf input
   ```

> **Important:** clone and work **inside the Linux file system** (`~/...`), not under `/mnt/c/...`: it is
> much faster, and the scripts keep their permissions and line endings. Clone with `git` in the
> Ubuntu terminal (0.3), **not with GitHub Desktop** or Git for Windows: they turn the line endings
> into Windows ones, and the scripts stop working.

## 0.2b macOS

1. Install [Docker Desktop](https://docs.docker.com/desktop/setup/install/mac-install/).
   *Settings → Resources → Memory*: at least **6 GB**.
2. **Apple Silicon (M1–M4):** *Settings → General* → enable **Use Rosetta for x86_64/amd64
   emulation**. Some Tractus-X images exist only for amd64; they run emulated, which works but
   starts slower.
3. Tools (with [Homebrew](https://brew.sh)): `git`, `curl`, `openssl` and `python3` are usually
   already there; add `jq`:

   ```bash
   brew install jq
   ```

## 0.2c Linux

1. Install [Docker Engine](https://docs.docker.com/engine/install/) and the Compose plugin
   (`docker-compose-plugin`), and let your user use Docker without `sudo`:

   ```bash
   sudo usermod -aG docker $USER
   ```

   Log out and in again.
2. Tools (Debian/Ubuntu):

   ```bash
   sudo apt install -y git python3 curl openssl jq unzip
   ```

## 0.3 Get the repository

Clone it in your home folder, so that everyone has it in the same place, `~/tractusx-starter-kit`.
The whole guide uses that path.

```bash
cd ~
```

```bash
git clone -b Seventh-Community-Days https://github.com/eclipse-tractusx/tractusx-starter-kit.git
```

```bash
cd ~/tractusx-starter-kit
```

You are now in the **repository root**. The next command, and the download in module 2, run from
here.

> Already cloned it somewhere else? That works too: wherever the guide says `~/tractusx-starter-kit`,
> use your path instead.

## 0.4 Run the check

```bash
./workshop/scripts/check-prereqs.sh
```

It changes nothing, and ends with `Result: ready for the workshop` or lists what blocks you.

| Problem | Fix |
|---|---|
| `Docker is installed but not running` | Start Docker Desktop. Linux: `sudo systemctl start docker`. |
| `Docker may use only N GB` | Raise the memory: 0.2a step 3 (Windows) or Docker Desktop's settings (macOS). |
| `Port 8080 is in use` | See 0.5. |
| `Permission denied` running the script | `chmod +x workshop/scripts/*.sh` |
| `$'\r': command not found` or `bad interpreter` | Windows line endings: `python3 workshop/scripts/fix-line-endings.py`, then run the check again. |

## 0.5 If port 8080 is taken

Choose another port for the whole workshop and set it in **every terminal** you open:

```bash
export GATEWAY_PORT=9090
```

---

## Checkpoint 0

- [ ] `./workshop/scripts/check-prereqs.sh` ends with **ready for the workshop**

## Summary

In this module:

- Docker, Python, `jq` and the other tools are installed, and `check-prereqs.sh` confirms it.
- You have the workshop branch of the repository.
- You know what to do if port 8080 is taken on your machine.

**Next, module 1:** what each container of the dataspace does, and how a data exchange flows through them.

[Workshop home](README.md) · [Module 1 →](01-concepts.md)

---

## NOTICE

This work is licensed under [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/legalcode).

- SPDX-License-Identifier: CC-BY-4.0
- SPDX-FileCopyrightText: 2026 Contributors to the Eclipse Foundation
- Source URL: https://github.com/eclipse-tractusx/tractusx-starter-kit
