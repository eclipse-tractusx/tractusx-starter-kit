import { parse } from "yaml";
import { unzipSync, strFromU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { APPLICATIONS } from "../catalog/applications";
import { defaultConfig, reduce, registryOf, validate } from "../model/dataspace";
import { composeFile, gatewayRoutes, seedPlan } from "./compose";
import { bundleFor, zipBundle } from "./index";
import { stepsFor } from "../pages/configure/steps";

describe("the Umbrella output", () => {
  it("writes only the difference to the profile", () => {
    const config = reduce(defaultConfig("umbrella"), { type: "component", key: "pgadmin4", on: true });
    const values = parse(bundleFor(config).files.find((file) => file.path === "values.yaml")!.content);
    expect(values).toEqual({ pgadmin4: { enabled: true } });
  });

  it("installs the release's chart with the profile from the release's tag", () => {
    const bundle = bundleFor(defaultConfig("umbrella"));
    const pull = bundle.files.find((file) => file.path === "pull-charts.sh")!.content;
    expect(pull).toContain("helm pull tractusx-dev/umbrella --version 26.06.01");
    expect(pull).toContain("tractus-x-umbrella/umbrella-26.06.01/charts/umbrella/values-adopter-decentralized-identityhub.yaml");
  });
});

describe("the developer toolbox output", () => {
  it("writes every key the toolbox would otherwise default", () => {
    const bundle = bundleFor(defaultConfig("toolbox"));
    const toolbox = parse(bundle.files.find((file) => file.path === "toolbox.yaml")!.content);
    expect(toolbox).toEqual({
      participants: [
        { name: "provider", bpn: "BPNL000000000001", connector: true, dtr: true },
        { name: "consumer", bpn: "BPNL000000000002", connector: true, dtr: false },
      ],
      "stand-ins": { echo: true, "stub-caller": true, "submodel-server": true },
      testlab: { version: "1.0.0a25", sut: "provider", engine: "consumer" },
    });
  });

  it("is one GitHub Actions workflow in CI, with the configuration inside it", () => {
    const local = bundleFor(defaultConfig("toolbox", "windows"));
    const bundle = bundleFor(reduce(defaultConfig("toolbox", "windows"), { type: "runIn", runIn: "ci" }));
    expect(bundle.download).toBe("file");
    expect(bundle.files.map((file) => file.path)).toEqual([".github/workflows/tractusx-e2e.yml"]);
    const workflow = parse(bundle.files[0].content);
    const steps = workflow.jobs.e2e.steps as { id?: string; run?: string; uses?: string; with?: Record<string, string> }[];
    expect(workflow.jobs.e2e["runs-on"]).toBe("ubuntu-latest");
    const run = steps.find((step) => step.id === "config")!.run!;
    const embedded = run.slice(run.indexOf("\n") + 1, run.indexOf("\nTOOLBOX"));
    const expected = local.files.find((file) => file.path === "toolbox.yaml")!.content;
    expect(parse(embedded)).toEqual(parse(expected));
    expect(steps.find((step) => step.id === "toolbox")!.with!.config).toBe("${{ steps.config.outputs.file }}");
  });

  it("leaves the workflow out of the local download", () => {
    const paths = bundleFor(defaultConfig("toolbox", "unix")).files.map((file) => file.path);
    expect(paths).not.toContain("e2e.yaml");
    expect(paths).toEqual(expect.arrayContaining(["toolbox.yaml", "up.sh"]));
  });

  it("asks for the system only when it runs locally", () => {
    const local = defaultConfig("toolbox");
    expect(stepsFor(local).map((step) => step.id)).toEqual(["target", "runIn", "system", "participants", "application", "testing", "review"]);
    const ci = reduce(local, { type: "runIn", runIn: "ci" });
    expect(stepsFor(ci).map((step) => step.id)).toEqual(["target", "runIn", "participants", "application", "testing", "review"]);
    expect(reduce(ci, { type: "reset", target: "toolbox" }).runIn).toBe("ci");
  });
});

describe("the Docker Compose output", () => {
  const config = defaultConfig("compose");

  it("runs a connector per participant and a registry where asked", () => {
    const services = Object.keys(composeFile(config).services as object);
    expect(services).toEqual(
      expect.arrayContaining([
        "gateway",
        "issuerservice",
        "bdrs",
        "provider-identityhub",
        "provider-controlplane",
        "provider-dataplane",
        "provider-dtr",
        "consumer-controlplane",
      ]),
    );
    expect(services).not.toContain("consumer-dtr");
  });

  it("makes every host a DID or callback names an alias of the gateway", () => {
    const compose = composeFile(config) as { services: Record<string, { networks: unknown; environment?: Record<string, string> }> };
    const aliases = (compose.services.gateway.networks as { dataspace: { aliases: string[] } }).dataspace.aliases;
    const env = compose.services["provider-controlplane"].environment!;
    for (const url of [env.EDC_DSP_CALLBACK_ADDRESS, env.EDC_IAM_STS_OAUTH_TOKEN_URL, env.TX_EDC_IAM_IATP_BDRS_SERVER_URL]) {
      expect(aliases).toContain(new URL(url).hostname);
    }
    expect([...gatewayRoutes(config).keys()].sort()).toEqual([...aliases].sort());
  });

  it("issues credentials to every participant", () => {
    const plan = seedPlan(config) as { participants: { did: string; credentials: string[] }[] };
    expect(plan.participants.map((participant) => participant.did)).toEqual([
      "did:web:provider.local:identityhub:BPNL000000000001",
      "did:web:consumer.local:identityhub:BPNL000000000002",
    ]);
    expect(plan.participants[0].credentials).toContain("MembershipCredential");
  });
});

describe("the ZIP", () => {
  it("unpacks to one folder with the scripts executable", () => {
    const bundle = bundleFor(defaultConfig("compose"));
    const entries = unzipSync(zipBundle(bundle));
    expect(Object.keys(entries).every((path) => path.startsWith(`${bundle.name}/`))).toBe(true);
    expect(strFromU8(entries[`${bundle.name}/README.md`])).toContain("Docker Compose");
  });
});

describe("the Eclipse BaSyx Go registry", () => {
  it("runs in Docker Compose behind the same /api/v3 path", () => {
    const base = defaultConfig("compose");
    const config = reduce(base, { type: "participant", uid: base.participants[0].uid, patch: { registry: "basyx" } });
    const files = Object.fromEntries(bundleFor(config).files.map((file) => [file.path, file.content]));
    const compose = parse(files["docker-compose.yaml"]);
    expect(compose.services["provider-dtr"].image).toMatch(/^eclipsebasyx\/digitaltwinregistry-go:/);
    expect(compose.services["provider-dtr"].environment.SERVER_CONTEXTPATH).toBe("/api/v3");
    expect(compose.services["provider-dtr-schema"].image).toMatch(/basyxconfigurationservice-go/);
    expect(files["gateway/nginx.conf"]).toContain("provider-dtr:5004");
    expect(files["gateway/nginx.conf"]).not.toContain("provider-dtr:4243");
  });

  it("is only offered by Docker Compose; the toolbox keeps the Eclipse Tractus-X registry", () => {
    const base = defaultConfig("toolbox");
    const config = reduce(base, { type: "participant", uid: base.participants[0].uid, patch: { registry: "basyx" } });
    expect(registryOf(config, config.participants[0])).toBe("tractusx");
  });

  it("adds the Umbrella overlay and a post-renderer for Helm 3 and 4", () => {
    const config = reduce(reduce(defaultConfig("umbrella"), { type: "profile", profileId: "data-exchange" }), {
      type: "umbrellaRegistry",
      registry: "basyx",
    });
    const files = Object.fromEntries(bundleFor(config).files.map((file) => [file.path, file.content]));
    expect(files["pull-charts.sh"]).toContain("values-adopter-data-exchange-basyx.yaml");
    expect(files["install.sh"]).toContain("-f basyx.yaml");
    expect(files["install.sh"]).toContain("HELM_PLUGINS");
    expect(files["helm-plugins/basyx-post-render/plugin.yaml"]).toContain("type: postrenderer/v1");
    expect(validate(config).umbrella).toEqual([]);
  });

  it("needs the data provider in the Umbrella", () => {
    const config = reduce(defaultConfig("umbrella"), { type: "umbrellaRegistry", registry: "basyx" });
    expect(validate(config).umbrella.join(" ")).toContain("tx-data-provider");
    expect(bundleFor(config).files.map((file) => file.path)).not.toContain("check-registry.sh");
  });
});


describe("the application under test", () => {
  // "e2e.yaml": the workflow, which the CI download carries.
  const file = (config: ReturnType<typeof defaultConfig>, path: string) =>
    path === "e2e.yaml"
      ? bundleFor(reduce(config, { type: "runIn", runIn: "ci" })).files[0].content
      : bundleFor(config).files.find((candidate) => candidate.path === path)!.content;

  it("deploys the chart of the pull request by default, with its images built from it", () => {
    const config = reduce(defaultConfig("toolbox"), { type: "application", patch: { id: "industry-core-hub" } });
    expect(parse(file(config, "toolbox.yaml")).applications).toEqual([
      {
        name: "industry-core-hub",
        chart: "./charts/industry-core-hub",
        images: ["ichub-backend:ci", "ichub-frontend:ci"],
        set: {
          "backend.image.repository": "ichub-backend",
          "backend.image.tag": "ci",
          "backend.image.pullPolicy": "Never",
          "frontend.image.repository": "ichub-frontend",
          "frontend.image.tag": "ci",
          "frontend.image.pullPolicy": "Never",
        },
      },
    ]);
    const steps = parse(file(config, "e2e.yaml")).jobs.e2e.steps.map((step: { run?: string }) => step.run);
    expect(steps).toContain("docker build -f ichub-backend/runtimes/Dockerfile -t ichub-backend:ci ichub-backend");
    expect(steps).toContain("docker build -f ichub-frontend/Dockerfile -t ichub-frontend:ci ichub-frontend");
    expect(file(config, "e2e.yaml")).not.toContain("docker build -t industry-core-hub:ci .");
    const readme = file(config, "README.md");
    expect(readme).toContain("docker build -f ichub-frontend/Dockerfile -t ichub-frontend:ci ichub-frontend");
    expect(readme).toContain("tx-toolbox up --config ci/toolbox.yaml");
  });

  it("builds one image per service of a multi-image chart, before the toolbox starts", () => {
    const config = reduce(defaultConfig("toolbox"), { type: "application", patch: { id: "bpdm" } });
    const [application] = parse(file(config, "toolbox.yaml")).applications;
    expect(application.images).toEqual(["bpdm-gate:ci", "bpdm-pool:ci", "bpdm-orchestrator:ci", "bpdm-cleaning-service-dummy:ci"]);
    expect(application.set).toMatchObject({
      "bpdm-gate.image.registry": "docker.io",
      "bpdm-gate.image.repository": "bpdm-gate",
      "bpdm-gate.image.tag": "ci",
      "bpdm-gate.image.pullPolicy": "Never",
      "bpdm-cleaning-service-dummy.image.repository": "bpdm-cleaning-service-dummy",
    });
    expect(application.set).not.toHaveProperty("image.repository");
    const steps: { run?: string; uses?: string }[] = parse(file(config, "e2e.yaml")).jobs.e2e.steps;
    const builds = steps.filter((step) => step.run?.startsWith("docker build"));
    expect(builds.map((step) => step.run)).toEqual([
      "docker build -f docker/gate/Dockerfile -t bpdm-gate:ci .",
      "docker build -f docker/pool/Dockerfile -t bpdm-pool:ci .",
      "docker build -f docker/orchestrator/Dockerfile -t bpdm-orchestrator:ci .",
      "docker build -f docker/cleaning-service-dummy/Dockerfile -t bpdm-cleaning-service-dummy:ci .",
    ]);
    const toolbox = steps.findIndex((step) => step.uses?.includes("developer-toolbox@"));
    expect(steps.indexOf(builds[3])).toBeLessThan(toolbox);
  });

  it("names a chart's images however its templates do", () => {
    const settings = (id: string) =>
      parse(file(reduce(defaultConfig("toolbox"), { type: "application", patch: { id } }), "toolbox.yaml")).applications[0].set;
    expect(settings("sldt-semantic-hub")).toEqual({
      "hub.image.registry": "docker.io",
      "hub.image.repository": "semantic-hub",
      "hub.image.version": "ci",
      "hub.imagePullPolicy": "Never",
    });
    expect(settings("ssi-credential-issuer")).toMatchObject({
      "service.image.name": "ssi-credential-issuer-service",
      "service.imagePullPolicy": "Never",
    });
    // The frontend subchart appends -frontend to the repository it is given.
    expect(settings("traceability-foss")).toMatchObject({
      "backend.image.repository": "traceability-foss",
      "frontend.image.repository": "traceability-foss",
    });
    expect(settings("sd-factory")).toEqual({ "image.repository": "sd-factory", "image.tag": "ci", "image.pullPolicy": "Never" });
  });

  it("runs Maven before building an image that copies its jar", () => {
    const config = reduce(defaultConfig("toolbox"), { type: "application", patch: { id: "knowledge-agents" } });
    const runs = parse(file(config, "e2e.yaml")).jobs.e2e.steps.map((step: { run?: string }) => step.run);
    const maven = runs.indexOf("./mvnw -B install -DskipTests -pl matchmaking -am");
    expect(maven).toBeGreaterThan(0);
    expect(runs.indexOf("docker build -f matchmaking/src/main/docker/Dockerfile -t matchmaking-agent:ci matchmaking")).toBe(maven + 1);
  });

  it("deploys the released chart from the Eclipse Tractus-X Helm repository", () => {
    const config = reduce(defaultConfig("toolbox"), {
      type: "application",
      patch: { id: "puris", source: "release" },
    });
    expect(parse(file(config, "toolbox.yaml")).applications).toEqual([
      { name: "puris", chart: "puris", repository: "https://eclipse-tractusx.github.io/charts/dev" },
    ]);
    expect(file(config, "e2e.yaml")).not.toContain("docker build");
    expect(file(config, "README.md")).not.toContain("docker build");
  });

  it("deploys a released chart under its name in the Helm repository", () => {
    const config = reduce(defaultConfig("toolbox"), {
      type: "application",
      patch: { id: "managed-service-orchestrator", source: "release" },
    });
    expect(parse(file(config, "toolbox.yaml")).applications[0].chart).toBe("managed-service-orchestrator");
    const sde = reduce(config, { type: "application", patch: { id: "managed-simple-data-exchanger" } });
    expect(parse(file(sde, "toolbox.yaml")).applications[0].chart).toBe("sde");
  });

  it("deploys a chart-only repository's chart from the checkout with the images it names, and an unreleased one from the pull request", () => {
    const portal = reduce(defaultConfig("toolbox"), { type: "application", patch: { id: "portal", source: "pull-request" } });
    expect(parse(file(portal, "toolbox.yaml")).applications).toEqual([{ name: "portal", chart: "./charts/portal" }]);
    expect(file(portal, "e2e.yaml")).not.toContain("docker build");
    const readme = file(portal, "README.md");
    expect(readme).not.toContain("docker build");
    expect(readme).not.toContain("```bash\n\n```");
    expect(readme).toContain("tx-toolbox up --config ci/toolbox.yaml");
    const sde = reduce(portal, { type: "application", patch: { id: "managed-simple-data-exchanger" } });
    expect(parse(file(sde, "toolbox.yaml")).applications).toEqual([
      { name: "managed-simple-data-exchanger", chart: "./charts/simpledataexchanger" },
    ]);
    const released = reduce(portal, { type: "application", patch: { source: "release" } });
    expect(parse(file(released, "toolbox.yaml")).applications[0]).toEqual({
      name: "portal",
      chart: "portal",
      repository: "https://eclipse-tractusx.github.io/charts/dev",
    });

    const mgm = reduce(defaultConfig("toolbox"), { type: "application", patch: { id: "dataspace-mgm", source: "release" } });
    expect(parse(file(mgm, "toolbox.yaml")).applications[0]).toMatchObject({
      chart: "./charts/dataspace-mgm",
      images: ["dataspace-mgm-service:ci"],
    });
  });

  it("gives every product images that its own values name", () => {
    for (const application of APPLICATIONS) {
      const config = reduce(defaultConfig("toolbox"), { type: "application", patch: { id: application.id } });
      const [entry] = parse(file(config, "toolbox.yaml")).applications;
      expect(entry.chart, application.id).toBe(`./charts/${application.chart}`);
      if (application.chartOnly) {
        expect(entry.images, application.id).toBeUndefined();
        continue;
      }
      expect(entry.images.length, application.id).toBeGreaterThan(0);
      expect(Object.values(entry.set).filter((value) => value === "Never").length, application.id).toBe(entry.images.length);
    }
  });

  it("writes no applications when none is selected", () => {
    expect(parse(file(defaultConfig("toolbox"), "toolbox.yaml")).applications).toBeUndefined();
  });

  it("runs the TCK at the path given instead, when there is one", () => {
    const config = reduce(defaultConfig("toolbox"), { type: "application", patch: { tckMode: "path", tck: "tests/tck" } });
    const workflow = file(config, "e2e.yaml");
    const step = parse(workflow).jobs.e2e.steps.find((candidate: { env?: { TCK?: string } }) => candidate.env?.TCK);
    expect(step.env.TCK).toBe("tests/tck");
    expect(step.run).toBe('testlab run "$TCK/index.yaml" --config "$VARIABLES" --yes');
    expect(workflow).not.toContain(".tractusx");
    expect(file(config, "README.md")).toContain("tx-toolbox testlab run tests/tck/index.yaml");
  });

  it("keeps a TCK path with spaces or quotes one word", () => {
    const config = reduce(defaultConfig("toolbox"), { type: "application", patch: { tckMode: "path", tck: "tests/my tck" } });
    const step = parse(file(config, "e2e.yaml")).jobs.e2e.steps.find((candidate: { env?: { TCK?: string } }) => candidate.env?.TCK);
    expect(step.env.TCK).toBe("tests/my tck");
    expect(step.name).toBe("Run the E2E test in tests/my tck");
    expect(file(config, "README.md")).toContain("tx-toolbox testlab run 'tests/my tck/index.yaml'");
    const bad = reduce(defaultConfig("toolbox"), { type: "application", patch: { tckMode: "path", tck: "${{ secrets.TOKEN }}" } });
    expect(validate(bad).testing.join(" ")).toContain("TCK folder");
    expect(validate(reduce(defaultConfig("toolbox"), { type: "application", patch: { tckMode: "path", tck: "../tck" } })).testing).not.toEqual([]);
  });

  it("keeps a typed TCK path as it is, and asks for one when it is empty", () => {
    const path = (tck: string) => reduce(defaultConfig("toolbox"), { type: "application", patch: { tckMode: "path", tck } });
    expect(path("tests/my ").application.tck).toBe("tests/my ");
    expect(parse(file(path("tests/my "), "e2e.yaml")).jobs.e2e.steps.find((step: { env?: { TCK?: string } }) => step.env?.TCK).env.TCK).toBe(
      "tests/my",
    );
    expect(path("").application.tckMode).toBe("path");
    expect(validate(path("  ")).testing.join(" ")).toContain("Name the TCK folder");
    // A path typed before switching back to .tractusx is kept, but not used.
    const back = reduce(path("tests/tck"), { type: "application", patch: { tckMode: "tractusx" } });
    expect(file(back, "e2e.yaml")).toContain(".tractusx");
    expect(validate(back).testing).toEqual([]);
  });

  it("keeps the TCK results and runs every TCK before failing", () => {
    const workflow = file(defaultConfig("toolbox"), "e2e.yaml");
    const steps: { name?: string; if?: string; uses?: string; with?: { path?: string } }[] = parse(workflow).jobs.e2e.steps;
    const keep = steps.find((step) => step.name === "Keep the TCK results")!;
    expect(keep.if).toBe("always()");
    expect(keep.uses).toContain("actions/upload-artifact@");
    expect(keep.with?.path).toContain("logs");
    expect(workflow).toContain('failed+=("$path")');
  });

  it("starts a chart from the checkout from the root of the checkout, after building its images", () => {
    const config = reduce(defaultConfig("toolbox", "unix"), { type: "application", patch: { id: "industry-core-hub" } });
    const bundle = bundleFor(config);
    expect(bundle.unpack).toBe(false);
    expect(bundle.shell).toBe("bash");
    expect(bundle.run).not.toContain("./up.sh");
    const build = bundle.run.indexOf("docker build -f ichub-backend/runtimes/Dockerfile -t ichub-backend:ci ichub-backend");
    expect(build).toBeGreaterThan(0);
    expect(bundle.run.indexOf("tx-toolbox up --config ci/toolbox.yaml")).toBeGreaterThan(build);
    expect(bundle.run.join("\n")).toContain("tractusx-developer-toolbox/toolbox.yaml -d ci");
    const windows = bundleFor(reduce(config, { type: "os", os: "windows" }));
    expect(windows.shell).toBe("bash");
    expect(windows.run[0]).toContain("WSL 2");
    const release = bundleFor(reduce(config, { type: "application", patch: { source: "release" } }));
    expect(release.unpack).toBe(true);
    expect(release.run).toEqual(["./up.sh"]);
  });

  it("tells the known limit of a chart's defaults", () => {
    const config = reduce(defaultConfig("toolbox"), { type: "application", patch: { id: "sldt-discovery-finder" } });
    expect(file(config, "README.md")).toContain("bitnamilegacy/postgresql");
    expect(file(reduce(config, { type: "application", patch: { id: "puris" } }), "README.md")).not.toContain("bitnamilegacy");
  });

  it("names no TestLab run without TestLab", () => {
    const config = reduce(defaultConfig("toolbox"), { type: "testlab", patch: { version: "" } });
    expect(file(config, "README.md")).not.toContain("testlab run");
    expect(file(config, "e2e.yaml")).not.toContain("testlab run");
  });

  it("runs the TCKs the repository names in .tractusx", () => {
    const workflow = file(defaultConfig("toolbox"), "e2e.yaml");
    expect(workflow).toContain("yq '.e2eTests[].path | select(. != null)' .tractusx");
    expect(workflow).toContain("::error::This repository has no .tractusx file");
    expect(workflow).toContain('for path in "${paths[@]}"; do');
    expect(workflow).toContain('testlab run "$path/index.yaml" --config "$VARIABLES" --yes');
    expect(workflow).not.toContain("my.tck");
    expect(parse(workflow).jobs.e2e.steps.length).toBeGreaterThan(2);
  });
});

describe("the system the scripts run on", () => {
  const paths = (config: Parameters<typeof bundleFor>[0]) => bundleFor(config).files.map((file) => file.path);
  const windows = <T extends Parameters<typeof bundleFor>[0]>(config: T): T => reduce(config, { type: "os", os: "windows" }) as T;

  it("gives Linux and macOS bash scripts", () => {
    const config = defaultConfig("umbrella", "unix");
    expect(paths(config)).toEqual(expect.arrayContaining(["pull-charts.sh", "install.sh", "network.sh", "uninstall.sh"]));
    expect(paths(config).some((path) => path.endsWith(".ps1"))).toBe(false);
    expect(bundleFor(config).shell).toBe("bash");
  });

  it("gives Windows PowerShell scripts for Docker Compose", () => {
    const bundle = bundleFor(windows(defaultConfig("compose", "unix")));
    expect(bundle.files.map((file) => file.path)).toEqual(expect.arrayContaining(["up.ps1", "info.ps1", "down.ps1"]));
    expect(bundle.files.some((file) => file.path.endsWith(".sh"))).toBe(false);
    expect(bundle.shell).toBe("powershell");
    expect(bundle.run).toEqual(["powershell -ExecutionPolicy Bypass -File .\\up.ps1"]);
    const up = bundle.files.find((file) => file.path === "up.ps1")!.content;
    expect(up).toContain("\r\n");
    expect(up).toContain("docker compose up -d --wait");
  });

  it("gives Windows PowerShell scripts for the Umbrella, network included", () => {
    const bundle = bundleFor(windows(defaultConfig("umbrella", "unix")));
    expect(bundle.files.map((file) => file.path)).toEqual(
      expect.arrayContaining(["pull-charts.ps1", "install.ps1", "network.ps1", "hosts.ps1", "uninstall.ps1"]),
    );
    expect(bundle.files.some((file) => file.path.endsWith(".sh"))).toBe(false);
    const network = bundle.files.find((file) => file.path === "network.ps1")!.content;
    expect(network).toContain("$Namespace = 'umbrella'");
    expect(network).not.toContain("@@");
  });

  it("runs the toolbox in WSL 2 on Windows", () => {
    const bundle = bundleFor(windows(defaultConfig("toolbox", "unix")));
    expect(bundle.files.map((file) => file.path)).toEqual(expect.arrayContaining(["up.sh", "up.ps1", "down.ps1", "tx-toolbox.sh", "hosts.ps1"]));
    expect(bundle.files.find((file) => file.path === "up.ps1")!.content).toContain("wsl.exe --cd");
  });

  it("starts a chart from the checkout in WSL 2 from the root of the checkout, not with up.ps1", () => {
    const config = reduce(windows(defaultConfig("toolbox", "unix")), { type: "application", patch: { id: "industry-core-hub" } });
    const readme = bundleFor(config).files.find((file) => file.path === "README.md")!.content;
    expect(readme).toContain("## On your machine, in WSL 2");
    expect(readme).toContain("tx-toolbox up --config ci/toolbox.yaml");
    expect(readme).not.toContain("## On Windows");
  });

  it("sets up the Umbrella's network around the install", () => {
    const bundle = bundleFor(reduce(defaultConfig("umbrella", "unix"), { type: "namespace", namespace: "tx" }));
    const install = bundle.files.find((file) => file.path === "install.sh")!.content;
    expect(install.indexOf("./network.sh ingress")).toBeLessThan(install.indexOf("helm upgrade --install"));
    expect(install.indexOf("./network.sh hosts")).toBeGreaterThan(install.indexOf("helm upgrade --install"));
    expect(bundle.files.find((file) => file.path === "network.sh")!.content).toContain('NAMESPACE="tx"');
    expect(bundle.files.find((file) => file.path === "uninstall.sh")!.content).toContain("./network.sh remove");
  });

  it("keeps the system on start over", () => {
    const config = reduce(windows(defaultConfig("compose", "unix")), { type: "reset", target: "umbrella" });
    expect(config.os).toBe("windows");
  });
});
