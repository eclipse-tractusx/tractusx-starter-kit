import { mkdirSync, writeFileSync, chmodSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "vitest";
import { defaultConfig, reduce, type Config } from "../model/dataspace";
import { bundleFor } from "./index";

/**
 * Writes the bundles of a few configurations to $SAMPLES_DIR, so that CI can
 * check them with the real tools (helm template, render_toolbox.py,
 * docker compose config). Without SAMPLES_DIR it does nothing.
 */
const out = process.env.SAMPLES_DIR;

function samples(): Record<string, Config> {
  const compose = defaultConfig("compose", "unix");
  const bigger = reduce(compose, { type: "addParticipant" });
  const minimal = reduce(reduce(compose, { type: "standIn", key: "echo", value: false }), {
    type: "participant",
    uid: compose.participants[0].uid,
    patch: { dtr: false },
  });
  return {
    "compose-minimal": minimal,
    "compose-default": compose,
    "compose-three": bigger,
    "compose-basyx": reduce(compose, { type: "participant", uid: compose.participants[0].uid, patch: { registry: "basyx" } }),
    "toolbox-default": defaultConfig("toolbox", "unix"),
    "toolbox-three": reduce(defaultConfig("toolbox", "unix"), { type: "addParticipant" }),
    // An application from the pull request with images, one chart-only from the checkout, and a released chart:
    // CI runs render_toolbox.py on each, so toolboxYaml() is checked against its APPLICATION_KEYS.
    "toolbox-application": reduce(defaultConfig("toolbox", "unix"), { type: "application", patch: { id: "industry-core-hub" } }),
    "toolbox-application-chart-only": reduce(defaultConfig("toolbox", "unix"), { type: "application", patch: { id: "portal" } }),
    "toolbox-application-release": reduce(defaultConfig("toolbox", "unix"), {
      type: "application",
      patch: { id: "puris", source: "release" },
    }),
    // The CI workflow: the pages workflow renders the configuration inside it.
    "ci-toolbox": reduce(reduce(defaultConfig("toolbox", "unix"), { type: "addParticipant" }), { type: "runIn", runIn: "ci" }),
    "umbrella-default": defaultConfig("umbrella", "unix"),
    "umbrella-basyx": reduce(reduce(defaultConfig("umbrella", "unix"), { type: "profile", profileId: "data-exchange" }), {
      type: "umbrellaRegistry",
      registry: "basyx",
    }),
    "umbrella-portal-plus": reduce(reduce(defaultConfig("umbrella", "unix"), { type: "profile", profileId: "portal" }), {
      type: "component",
      key: "edc-provider",
      on: true,
    }),
    // The Windows bundles: CI parses their PowerShell and runs them on a Windows runner.
    "windows-compose": reduce(compose, { type: "os", os: "windows" }),
    "windows-toolbox": reduce(defaultConfig("toolbox", "unix"), { type: "os", os: "windows" }),
    "windows-umbrella-default": reduce(defaultConfig("umbrella", "unix"), { type: "os", os: "windows" }),
    "windows-umbrella-basyx": reduce(
      reduce(reduce(defaultConfig("umbrella", "unix"), { type: "profile", profileId: "data-exchange" }), { type: "umbrellaRegistry", registry: "basyx" }),
      { type: "os", os: "windows" },
    ),
  };
}

describe.runIf(Boolean(out))("samples", () => {
  it("writes them", () => {
    for (const [name, config] of Object.entries(samples())) {
      const bundle = bundleFor(config);
      for (const file of bundle.files) {
        const path = join(out!, name, file.path);
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, file.content);
        if (file.executable) chmodSync(path, 0o755);
      }
    }
  });
});
