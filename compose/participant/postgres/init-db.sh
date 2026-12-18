#!/bin/sh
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
set -e

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
  -- EDC database + user
  CREATE USER edc WITH PASSWORD '${EDC_DB_PASSWORD:?}';
  CREATE DATABASE edc OWNER edc;
  GRANT ALL PRIVILEGES ON DATABASE edc TO edc;

  -- Digital Twin Registry database + user
  CREATE USER dtr WITH PASSWORD '${DTR_DB_PASSWORD:?}';
  CREATE DATABASE dtr OWNER dtr;
  GRANT ALL PRIVILEGES ON DATABASE dtr TO dtr;

  -- Industry Core Hub database + user
  CREATE USER ichub WITH PASSWORD '${ICH_DB_PASSWORD:?}';
  CREATE DATABASE ichub OWNER ichub;
  GRANT ALL PRIVILEGES ON DATABASE ichub TO ichub;
EOSQL

echo ">>> Databases edc, dtr, ichub created successfully."
