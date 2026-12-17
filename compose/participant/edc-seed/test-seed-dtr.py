#!/usr/bin/env python3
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
"""Regression test for the policy-discovery selector in seed-dtr.py.

The selector has to cope with permissions arriving as an object or an array
and actions as a bare string or an {"@id": ...} object.
testdata/policydefinitions.json is a real response recorded from a connector
running Industry Core Hub 0.6.0-rc1, plus one unrelated third-party policy
that must never be selected. policydefinitions-v4.json holds the same
policies as Management API v4 returns them: unprefixed terms, bare actions and
permissions always arrayed. Both must select the same pair.

Run: ./edc-seed/test-seed-dtr.py        (needs nothing but python3)
"""
import importlib.util
import json
import os
import sys

PREFIX = "ichub:policy:"
HERE = os.path.dirname(os.path.abspath(__file__))

# The module under test has a hyphen in its name, so load it by path.
_spec = importlib.util.spec_from_file_location("seed_dtr", os.path.join(HERE, "seed-dtr.py"))
_seed = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_seed)
classify, pick = _seed.classify, _seed.pick

fails = 0


def check(name, got, want):
    global fails
    if got == want:
        print("  ok    %s" % name)
    else:
        print("  FAIL  %s\n          got:  %r\n          want: %r" % (name, got, want))
        fails += 1


# The same policies in both shapes: the selector must read either one.
for fixture in ("policydefinitions.json", "policydefinitions-v4.json"):
    print("%s:" % fixture)
    with open(os.path.join(HERE, "testdata", fixture), encoding="utf-8") as fh:
        found = classify(json.load(fh), PREFIX)

    check("access policy is the dtr-qualified one",
          pick("access", found, PREFIX), "ichub:policy:dtr:Q07kAv_geIs8t3322pm2zQ")
    check("usage policy is the dtr-qualified one",
          pick("use", found, PREFIX), "ichub:policy:dtr:NAcSUVyZVUhs7XzdGObQHw")
    check("the unrelated policy is never selected",
          len([i for _, i in found if "someone-elses" in i]), 0)
    check("both ichub pairs are classified, none fall through to 'other'",
          len([k for k, _ in found if k == "other"]), 0)
    check("exactly four ichub policies are seen", len(found), 4)

    # Falling back to 0.5.x: drop the qualified pair and re-pick.
    unqualified = [(k, i) for k, i in found if "ichub:policy:dtr:" not in i]
    check("falls back to the unqualified access policy",
          pick("access", unqualified, PREFIX), "ichub:policy:OCb9D8FRNaBMqyOe8XjFdQ")
    check("falls back to the unqualified usage policy",
          pick("use", unqualified, PREFIX), "ichub:policy:MkPOP6vWNyueWbk5Nz_5iA")

if fails:
    sys.exit("%d check(s) failed" % fails)
print("all checks passed")
