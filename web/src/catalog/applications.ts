/**
 * The Eclipse Tractus-X products the developer toolbox can deploy next to the
 * dataspace, each from its Helm chart. The connector, the Digital Twin Registry,
 * the IdentityHub and the BDRS are not here: every toolbox already runs them.
 *
 * `chart` is the folder under charts/ in the product's repository. From a pull
 * request, the generated workflow builds `images` from the checkout, loads them
 * into kind and points the chart's values at them. What each chart names its
 * images was read from its values.yaml and templates; keep it in step with them.
 */

export const TRACTUSX_CHARTS = "https://eclipse-tractusx.github.io/charts/dev";

/** The tag of every image the workflow builds from the pull request. */
export const CI_TAG = "ci";

/** The chart values that name one image: Helm value paths for --set. */
export interface ImageValues {
  repository: string;
  tag: string;
  pullPolicy: string;
  /**
   * Where the chart writes "<registry>/<repository>": set to docker.io, so the
   * image resolves to the docker.io/library/<name> kind loaded.
   */
  registry?: string;
  /** What the chart appends to the repository value (traceability-foss's frontend: "-frontend"). */
  repositorySuffix?: string;
}

/** One image the workflow builds from the pull request. */
export interface ApplicationImage {
  /** The image's name in the job, tagged CI_TAG and loaded into kind. */
  name: string;
  /** The Dockerfile, from the root of the repository. */
  dockerfile: string;
  /** The build context, from the root of the repository. */
  context: string;
  values: ImageValues;
}

export interface Application {
  id: string;
  name: string;
  /** The repository under github.com/eclipse-tractusx. */
  repository: string;
  /** The chart's folder under charts/ in the repository. */
  chart: string;
  /** The chart's name in the Eclipse Tractus-X Helm repository, where it differs from the folder. */
  releaseChart?: string;
  /**
   * The images built from the pull request. Left out: one image from ./Dockerfile,
   * named by the chart's top-level image.repository, image.tag and image.pullPolicy.
   */
  images?: ApplicationImage[];
  /** A command run before the images are built, for a Dockerfile that copies what it builds. */
  preBuild?: string;
  /**
   * true: the repository holds only the chart, and its images are built in other
   * repositories. From the pull request the chart is deployed from the checkout
   * with the images it names, and nothing is built.
   */
  chartOnly?: true;
  /** A known limit of the chart's defaults, told in the generated README. */
  note?: string;
  /** false: the chart is not in the Eclipse Tractus-X Helm repository. */
  released?: false;
}

export type ApplicationSource = "pull-request" | "release";

/** image.repository, image.tag and image.pullPolicy under `prefix` (none: at the top level). */
function imageValues(prefix = ""): ImageValues {
  const at = prefix ? `${prefix}.image` : "image";
  return { repository: `${at}.repository`, tag: `${at}.tag`, pullPolicy: `${at}.pullPolicy` };
}

/** The sldt-* charts: <name>.image.{registry,repository,version}, and their own pull-policy key. */
function sldtValues(prefix: string, pullPolicy = `${prefix}.image.imagePullPolicy`): ImageValues {
  return {
    registry: `${prefix}.image.registry`,
    repository: `${prefix}.image.repository`,
    tag: `${prefix}.image.version`,
    pullPolicy,
  };
}

/** ssi-credential-issuer: <name>.image.name is the whole image name; the pull policy sits next to image. */
function issuerImage(name: string, dockerfile: string, prefix: string): ApplicationImage {
  return {
    name,
    dockerfile: `docker/${dockerfile}`,
    context: ".",
    values: { repository: `${prefix}.image.name`, tag: `${prefix}.image.tag`, pullPolicy: `${prefix}.imagePullPolicy` },
  };
}

/** A bpdm service: docker/<app>/Dockerfile from the root, values of its vendored subchart bpdm-<app>. */
function bpdmImage(app: string): ApplicationImage {
  return {
    name: `bpdm-${app}`,
    dockerfile: `docker/${app}/Dockerfile`,
    context: ".",
    values: { ...imageValues(`bpdm-${app}`), registry: `bpdm-${app}.image.registry` },
  };
}

/**
 * Docker Hub no longer serves the Bitnami PostgreSQL tag these charts default to;
 * the same tag is still under bitnamilegacy.
 */
const BITNAMI_POSTGRES =
  "The chart defaults to a Bitnami PostgreSQL image that Docker Hub no longer serves, so the database stays in " +
  "ImagePullBackOff. Set the PostgreSQL image repository to bitnamilegacy/postgresql under `set:` in ci/toolbox.yaml.";

export const APPLICATIONS: Application[] = [
  {
    id: "bpdm",
    name: "Business Partner Data Management (BPDM)",
    repository: "bpdm",
    chart: "bpdm",
    images: ["gate", "pool", "orchestrator", "cleaning-service-dummy"].map(bpdmImage),
  },
  {
    id: "sldt-discovery-finder",
    name: "Discovery Finder",
    repository: "sldt-discovery-finder",
    chart: "discoveryfinder",
    note: BITNAMI_POSTGRES,
    images: [
      { name: "discovery-finder", dockerfile: "backend/Dockerfile", context: ".", values: sldtValues("discoveryfinder") },
    ],
  },
  {
    id: "sldt-bpn-discovery",
    name: "BPN Discovery",
    repository: "sldt-bpn-discovery",
    chart: "bpndiscovery",
    note: BITNAMI_POSTGRES,
    images: [{ name: "bpn-discovery", dockerfile: "backend/Dockerfile", context: ".", values: sldtValues("bpndiscovery") }],
  },
  {
    id: "sldt-semantic-hub",
    name: "Semantic Hub",
    repository: "sldt-semantic-hub",
    chart: "semantic-hub",
    images: [
      { name: "semantic-hub", dockerfile: "backend/Dockerfile", context: ".", values: sldtValues("hub", "hub.imagePullPolicy") },
    ],
  },
  // The portal's images are built in portal-frontend, portal-backend and their sibling repositories;
  // its pull requests change the chart, so the chart from the checkout is what they test.
  { id: "portal", name: "Portal", repository: "portal", chart: "portal", chartOnly: true },
  { id: "sd-factory", name: "Self-Description Factory", repository: "sd-factory", chart: "sdfactory" },
  {
    id: "ssi-credential-issuer",
    name: "SSI Credential Issuer",
    repository: "ssi-credential-issuer",
    chart: "ssi-credential-issuer",
    note: BITNAMI_POSTGRES,
    images: [
      issuerImage("ssi-credential-issuer-service", "Dockerfile-credential-issuer-service", "service"),
      issuerImage("ssi-credential-issuer-migrations", "Dockerfile-credential-issuer-migrations", "migrations"),
      issuerImage("ssi-credential-issuer-processes-worker", "Dockerfile-credential-issuer-processes-worker", "processesworker"),
      issuerImage("ssi-credential-expiry-app", "Dockerfile-credential-expiry-app", "credentialExpiry"),
    ],
  },
  {
    id: "ssi-dim-wallet-stub",
    name: "SSI DIM Wallet Stub",
    repository: "ssi-dim-wallet-stub",
    chart: "ssi-dim-wallet-stub",
    images: [
      {
        name: "ssi-dim-wallet-stub",
        dockerfile: "runtimes/ssi-dim-wallet-stub/src/main/docker/Dockerfile",
        context: ".",
        values: imageValues("wallet"),
      },
    ],
  },
  { id: "item-relationship-service", name: "Item Relationship Service (IRS)", repository: "item-relationship-service", chart: "item-relationship-service" },
  {
    id: "traceability-foss",
    name: "Traceability FOSS",
    repository: "traceability-foss",
    chart: "traceability-foss",
    note: BITNAMI_POSTGRES,
    images: [
      { name: "traceability-foss", dockerfile: "Dockerfile", context: ".", values: imageValues("backend") },
      {
        name: "traceability-foss-frontend",
        dockerfile: "frontend/Dockerfile",
        context: ".",
        // The frontend subchart runs "<image.repository>-frontend".
        values: { ...imageValues("frontend"), repositorySuffix: "-frontend" },
      },
    ],
  },
  {
    id: "puris",
    name: "PURIS",
    repository: "puris",
    chart: "puris",
    images: [
      { name: "puris-backend", dockerfile: "backend/Dockerfile", context: "backend", values: imageValues("backend") },
      { name: "puris-frontend", dockerfile: "frontend/Dockerfile", context: "frontend", values: imageValues("frontend") },
    ],
  },
  {
    id: "industry-core-hub",
    name: "Industry Core Hub",
    repository: "industry-core-hub",
    chart: "industry-core-hub",
    images: [
      { name: "ichub-backend", dockerfile: "ichub-backend/runtimes/Dockerfile", context: "ichub-backend", values: imageValues("backend") },
      { name: "ichub-frontend", dockerfile: "ichub-frontend/Dockerfile", context: "ichub-frontend", values: imageValues("frontend") },
    ],
  },
  {
    id: "knowledge-agents",
    name: "Knowledge Agents (matchmaking agent)",
    repository: "knowledge-agents",
    chart: "matchmaking-agent",
    // The Dockerfile copies matchmaking/target/matchmaking-agent-*.jar. The chart writes
    // "<image.registry><image.repository>", and its registry "docker.io/" already finds the image kind loaded.
    preBuild: "./mvnw -B install -DskipTests -pl matchmaking -am",
    images: [
      {
        name: "matchmaking-agent",
        dockerfile: "matchmaking/src/main/docker/Dockerfile",
        context: "matchmaking",
        values: imageValues(),
      },
    ],
  },
  // SDE's backend and frontend images are built in sde-backend and sde-frontend;
  // its pull requests change the chart, so the chart from the checkout is what they test.
  {
    id: "managed-simple-data-exchanger",
    name: "Simple Data Exchanger (SDE)",
    repository: "managed-simple-data-exchanger",
    chart: "simpledataexchanger",
    releaseChart: "sde",
    chartOnly: true,
  },
  {
    id: "managed-service-orchestrator",
    name: "Managed Service Orchestrator",
    repository: "managed-service-orchestrator",
    chart: "orchestrator",
    releaseChart: "managed-service-orchestrator",
    note: BITNAMI_POSTGRES,
  },
  { id: "data-exchange-test-service", name: "Data Exchange Test Service", repository: "data-exchange-test-service", chart: "data-exchange" },
  {
    id: "dataspace-mgm",
    name: "Dataspace Management Services",
    repository: "dataspace-mgm-services",
    chart: "dataspace-mgm",
    released: false,
    // The repository builds the backend; the chart's frontend (dataspace-mgm-ui) comes from its default image.
    images: [{ name: "dataspace-mgm-service", dockerfile: "Dockerfile", context: ".", values: imageValues("backend") }],
  },
];

export function applicationById(id: string): Application | undefined {
  return APPLICATIONS.find((application) => application.id === id);
}

/** The images built from the pull request, none for a chart-only repository. */
export function imagesOf(application: Application): ApplicationImage[] {
  if (application.chartOnly) return [];
  return application.images ?? [{ name: application.id, dockerfile: "Dockerfile", context: ".", values: imageValues() }];
}

/** The --set values that point the chart at the images built from the pull request. */
export function imageSettings(application: Application): Record<string, string> {
  const settings: Record<string, string> = {};
  for (const image of imagesOf(application)) {
    const { values } = image;
    const suffix = values.repositorySuffix ?? "";
    if (suffix && !image.name.endsWith(suffix)) throw new Error(`${image.name} does not end in ${suffix}`);
    if (values.registry) settings[values.registry] = "docker.io";
    settings[values.repository] = image.name.slice(0, image.name.length - suffix.length);
    settings[values.tag] = CI_TAG;
    settings[values.pullPolicy] = "Never";
  }
  return settings;
}

/** The chart's name in the Eclipse Tractus-X Helm repository. */
export function releaseChartOf(application: Application): string {
  return application.releaseChart ?? application.chart;
}

/** The sources an application can be deployed from. */
export function sourcesOf(application: Application): ApplicationSource[] {
  const sources: ApplicationSource[] = ["pull-request"];
  if (application.released !== false) sources.push("release");
  return sources;
}

/** The source the toolbox deploys from: the one asked for, if the application has it. */
export function sourceFor(application: Application, wanted: ApplicationSource): ApplicationSource {
  const sources = sourcesOf(application);
  return sources.includes(wanted) ? wanted : sources[0];
}
