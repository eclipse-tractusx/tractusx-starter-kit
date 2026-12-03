import type { Action, Config, HostOs, Target } from "../../model/dataspace";
import { OptionCard, OptionGroup, OsMark } from "../../ui";
import styles from "./Configure.module.css";

const SYSTEMS: { os: HostOs; title: string; scripts: string }[] = [
  { os: "unix", title: "Linux or macOS", scripts: "bash scripts (.sh), run in a terminal." },
  { os: "windows", title: "Windows", scripts: "PowerShell scripts (.ps1), run in Windows PowerShell or PowerShell 7." },
];

/** What the chosen system means for the scripts in the download. */
export function osHint(target: Target, os: HostOs): string {
  if (os === "unix") return "Works in any Linux or macOS terminal.";
  switch (target) {
    case "compose":
      return "For Docker Desktop on Windows.";
    case "umbrella":
      return "The network script edits the Windows hosts file as administrator.";
    case "toolbox":
      return "The toolbox runs kind with bash, so it runs inside WSL 2 with Docker Desktop's WSL integration.";
  }
}

export function SystemStep({ config, dispatch }: { config: Config; dispatch: (action: Action) => void }) {
  return (
    <div className={styles.stack}>
      <OptionGroup legend="Which system do you run it on?" minColumnWidth="15rem">
        {SYSTEMS.map((system) => (
          <OptionCard
            key={system.os}
            media={<OsMark os={system.os} />}
            title={system.title}
            description={system.scripts}
            meta={osHint(config.target, system.os)}
            layout="stacked"
            selected={config.os === system.os}
            onSelect={() => dispatch({ type: "os", os: system.os })}
          />
        ))}
      </OptionGroup>
    </div>
  );
}
