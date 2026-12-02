/**
 * The Eclipse Tractus-X products the developer toolbox can deploy next to the
 * dataspace, each from its Helm chart. The connector, the Digital Twin Registry,
 * the IdentityHub and the BDRS are not here: every toolbox already runs them.
 *
 * `chart` is both the folder under charts/ in the product's repository and the
 * chart's name in the Eclipse Tractus-X Helm repository.
 */

export const TRACTUSX_CHARTS = "https://eclipse-tractusx.github.io/charts/dev";

export interface Application {
  id: string;
  name: string;
  /** The repository under github.com/eclipse-tractusx. */
  repository: string;
  chart: string;
}

export type ApplicationSource = "pull-request" | "release";

export const APPLICATIONS: Application[] = [
  { id: "bpdm", name: "Business Partner Data Management (BPDM)", repository: "bpdm", chart: "bpdm" },
  { id: "sldt-discovery-finder", name: "Discovery Finder", repository: "sldt-discovery-finder", chart: "discoveryfinder" },
  { id: "sldt-bpn-discovery", name: "BPN Discovery", repository: "sldt-bpn-discovery", chart: "bpndiscovery" },
  { id: "sldt-semantic-hub", name: "Semantic Hub", repository: "sldt-semantic-hub", chart: "semantic-hub" },
  { id: "portal", name: "Portal", repository: "portal", chart: "portal" },
  { id: "sd-factory", name: "Self-Description Factory", repository: "sd-factory", chart: "sdfactory" },
  { id: "ssi-credential-issuer", name: "SSI Credential Issuer", repository: "ssi-credential-issuer", chart: "ssi-credential-issuer" },
  { id: "ssi-dim-wallet-stub", name: "SSI DIM Wallet Stub", repository: "ssi-dim-wallet-stub", chart: "ssi-dim-wallet-stub" },
  { id: "item-relationship-service", name: "Item Relationship Service (IRS)", repository: "item-relationship-service", chart: "item-relationship-service" },
  { id: "traceability-foss", name: "Traceability FOSS", repository: "traceability-foss", chart: "traceability-foss" },
  { id: "puris", name: "PURIS", repository: "puris", chart: "puris" },
  { id: "industry-core-hub", name: "Industry Core Hub", repository: "industry-core-hub", chart: "industry-core-hub" },
  { id: "knowledge-agents", name: "Knowledge Agents (matchmaking agent)", repository: "knowledge-agents", chart: "matchmaking-agent" },
  { id: "managed-simple-data-exchanger", name: "Simple Data Exchanger (SDE)", repository: "managed-simple-data-exchanger", chart: "simpledataexchanger" },
  { id: "managed-service-orchestrator", name: "Managed Service Orchestrator", repository: "managed-service-orchestrator", chart: "orchestrator" },
  { id: "data-exchange-test-service", name: "Data Exchange Test Service", repository: "data-exchange-test-service", chart: "data-exchange" },
  { id: "dataspace-mgm", name: "Dataspace Management Services", repository: "dataspace-mgm-services", chart: "dataspace-mgm" },
];

export function applicationById(id: string): Application | undefined {
  return APPLICATIONS.find((application) => application.id === id);
}
