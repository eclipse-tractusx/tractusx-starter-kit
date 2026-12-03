import { useEffect, useReducer } from "react";
import { applicationById } from "../../catalog/applications";
import { defaultConfig, detectOs, reduce, type Config, type Target } from "../../model/dataspace";

const KEY = "tx-configurator";
const TARGETS: Target[] = ["compose", "toolbox", "umbrella"];

function isTarget(value: unknown): value is Target {
  return TARGETS.includes(value as Target);
}

/** A configuration saved by an earlier version of the site, with the fields it lacks. */
function withDefaults(saved: Config): Config {
  return {
    ...saved,
    os: saved.os === "windows" || saved.os === "unix" ? saved.os : detectOs(),
    runIn: saved.runIn === "ci" ? "ci" : "local",
    participants: saved.participants.map((participant) => ({ ...participant, registry: participant.registry ?? "tractusx" })),
    umbrella: { ...saved.umbrella, registry: saved.umbrella.registry ?? "tractusx" },
    // Before tckMode, a non-empty tck meant "a path".
    application: saved.application
      ? { ...saved.application, tckMode: saved.application.tckMode ?? (saved.application.tck ? "path" : "tractusx") }
      : { id: "", source: "pull-request", tckMode: "tractusx", tck: "" },
  };
}

/** The configuration, kept across reloads in this browser only. */
function load(target?: string): Config {
  let saved: Config | null = null;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) saved = JSON.parse(raw) as Config;
  } catch {
    saved = null;
  }
  const valid = saved && isTarget(saved.target) && Array.isArray(saved.participants) && saved.umbrella && saved.testlab;
  const base = valid ? withDefaults(saved as Config) : defaultConfig(isTarget(target) ? target : "compose");
  return isTarget(target) ? reduce(base, { type: "target", target }) : base;
}

export function useConfig(target?: string, app?: string) {
  const [config, dispatch] = useReducer(reduce, target, load);
  useEffect(() => {
    if (isTarget(target)) dispatch({ type: "target", target });
  }, [target]);
  // A link such as #/configure?target=toolbox&app=industry-core-hub selects the application.
  useEffect(() => {
    if (app && applicationById(app)) dispatch({ type: "application", patch: { id: app } });
  }, [app]);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(config));
    } catch {
      // Without storage the configuration lasts for the visit.
    }
  }, [config]);
  return [config, dispatch] as const;
}
