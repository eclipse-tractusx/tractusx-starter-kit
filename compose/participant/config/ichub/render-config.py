#################################################################################
# Copyright (c) 2026 Capgemini Engineering Deutschland S.A.S. & Co. KG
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
"""Render the Industry Core Hub configuration from its template.

The Hub's ConfigManager reads configuration.yml literally: apart from the
database connection string, which goes through env_tools, it does not expand
${VAR}. A template mounted straight into the container therefore leaves values
as placeholder text and the connector module fails to initialise, with nothing
in the log pointing at configuration as the cause.

Substitution happens on the parsed document rather than on the text, so a value
containing a quote, a colon or a backslash cannot break the YAML. Substituting
in the text is what an obvious implementation does, and it corrupts the file as
soon as an operator issues a secret with a quote in it: ConfigManager then
cannot parse the file, falls back to defaults for every key, and the failure
surfaces as an empty database URL far from its cause.
"""
import os
import re
import shutil
import sys

import yaml

TEMPLATE = "/template/configuration.template.yml"
OUT_DIR = "/out"
PLACEHOLDER = re.compile(r"\$\{([A-Z_][A-Z0-9_]*)\}")

document = yaml.safe_load(open(TEMPLATE, encoding="utf-8"))

wanted = set()


def collect(node):
    if isinstance(node, dict):
        for value in node.values():
            collect(value)
    elif isinstance(node, list):
        for value in node:
            collect(value)
    elif isinstance(node, str):
        wanted.update(PLACEHOLDER.findall(node))


collect(document)

missing = sorted(name for name in wanted if not os.environ.get(name))
if missing:
    sys.exit(
        "render-config: these variables are unset or empty, so the Industry "
        "Core Hub would start misconfigured:\n  " + "\n  ".join(missing)
    )


def substitute(node):
    if isinstance(node, dict):
        return {key: substitute(value) for key, value in node.items()}
    if isinstance(node, list):
        return [substitute(value) for value in node]
    if isinstance(node, str):
        return PLACEHOLDER.sub(lambda m: os.environ[m.group(1)], node)
    return node


rendered = substitute(document)

out = os.path.join(OUT_DIR, "configuration.yml")
with open(out, "w", encoding="utf-8") as fh:
    yaml.safe_dump(rendered, fh, default_flow_style=False, sort_keys=False, allow_unicode=True)

# Fail here rather than let the Hub discover it: a file this script wrote must
# be readable back as YAML.
with open(out, encoding="utf-8") as fh:
    yaml.safe_load(fh)

# logging.yml carries no placeholders, but the Hub expects it alongside.
shutil.copyfile("/template/logging.yml", os.path.join(OUT_DIR, "logging.yml"))

print(f"render-config: wrote configuration.yml with {len(wanted)} value(s) substituted")
