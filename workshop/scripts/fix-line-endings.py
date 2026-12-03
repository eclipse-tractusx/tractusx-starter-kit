#!/usr/bin/env python3
#################################################################################
# Copyright (c) 2026 Contributors to the Eclipse Foundation
#
# See the NOTICE file(s) distributed with this work for additional
# information regarding copyright ownership.
#
# This program and the accompanying materials are made available under the
# terms of the Apache License, Version 2.0 which is available at
# https://www.apache.org/licenses/LICENSE-2.0.
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS, WITHOUT
# WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the
# License for the specific language governing permissions and limitations
# under the License.
#
# SPDX-License-Identifier: Apache-2.0
#################################################################################

## This code was partially generated using artificial intelligence (AI) (Tool: Claude Code, Model: Claude Opus 5.5).
## It was reviewed and tested by a human committer.

"""Gives Windows line endings (CRLF) back their Linux form (LF), and the scripts their
execute bit.

Symptoms it fixes, inside WSL or on Linux/macOS:
    $'\\r': command not found
    /usr/bin/env: 'bash\\r': No such file or directory      (bad interpreter)
    ./up.sh: Permission denied

They appear when files went through Windows: a repository cloned with GitHub Desktop or
Git for Windows, a bundle unzipped or copied on the Windows side, or a script opened and
saved with a Windows editor.

Usage, from the repository root (~/tractusx-starter-kit):
    python3 workshop/scripts/fix-line-endings.py                  # the repo's scripts and ./tractusx-dataspace
    python3 workshop/scripts/fix-line-endings.py <folder> ...     # only these folders

It is written in Python on purpose: python3 runs it even when this file itself has CRLF
line endings. PowerShell and batch files (*.ps1, *.bat, *.cmd) are left alone: CRLF is right
for them.
"""

import os
import stat
import sys
from pathlib import Path

SKIP_DIRS = {".git", "node_modules", "__pycache__", ".venv", "dist"}
SKIP_SUFFIXES = {".ps1", ".bat", ".cmd"}


def is_text(data):
    return b"\0" not in data[:8192]


def fix_folder(root):
    converted, made_executable = [], []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
        for name in filenames:
            path = Path(dirpath) / name
            if path.suffix.lower() in SKIP_SUFFIXES or path.is_symlink() or not path.is_file():
                continue
            data = path.read_bytes()
            if not is_text(data):
                continue
            if b"\r\n" in data:
                data = data.replace(b"\r\n", b"\n")
                path.write_bytes(data)
                converted.append(path)
            if data.startswith(b"#!"):
                mode = path.stat().st_mode
                if not mode & stat.S_IXUSR:
                    path.chmod(mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)
                    made_executable.append(path)
    return converted, made_executable


def main():
    repo = Path(__file__).resolve().parent.parent.parent
    if len(sys.argv) > 1:
        folders = [Path(arg) for arg in sys.argv[1:]]
    else:
        folders = [repo / "workshop" / "scripts"]
        for candidate in (Path.cwd() / "tractusx-dataspace", repo / "tractusx-dataspace", Path.cwd()):
            if (candidate / "docker-compose.yaml").is_file():
                folders.append(candidate)
                break
    status = 0
    for folder in dict.fromkeys(f.resolve() for f in folders):
        if not folder.is_dir():
            print(f"FAIL  {folder}: not a folder")
            status = 1
            continue
        converted, made_executable = fix_folder(folder)
        print(f"{folder}")
        print(f"  {len(converted)} file(s) converted from CRLF to LF")
        for path in converted:
            print(f"    {path.relative_to(folder)}")
        print(f"  {len(made_executable)} script(s) made executable")
    if str(repo).startswith("/mnt/"):
        print("\nWARN  The repository is on the Windows side (/mnt/...). Clone it again inside WSL,")
        print("      under ~/ (module 0.3): it is faster, and Windows tools cannot change the files.")
    return status


if __name__ == "__main__":
    sys.exit(main())
