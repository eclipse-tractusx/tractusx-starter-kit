import { targets } from "../../catalog/targets";
import type { Action, Config, HostOs, Target } from "../../model/dataspace";
import { Badge, OptionCard, OptionGroup, Segmented, ThemedImage } from "../../ui";
import styles from "./Configure.module.css";

const OS_OPTIONS: { value: HostOs; label: string }[] = [
  { value: "unix", label: "Linux or macOS" },
  { value: "windows", label: "Windows" },
];

/** What the chosen system means for the scripts in the download. */
export function osHint(target: Target, os: HostOs): string {
  if (os === "unix") return "bash scripts (.sh), for a Linux or macOS terminal.";
  switch (target) {
    case "compose":
      return "PowerShell scripts (.ps1) for Docker Desktop on Windows.";
    case "umbrella":
      return "PowerShell scripts (.ps1); the network script edits the Windows hosts file as administrator.";
    case "toolbox":
      return "The toolbox runs kind with bash: on Windows it runs inside WSL 2, with Docker Desktop's WSL integration.";
  }
}

export function TargetStep({ config, dispatch }: { config: Config; dispatch: (action: Action) => void }) {
  return (
    <div className={styles.stack}>
      <OptionGroup legend="How do you want to run your dataspace?" minColumnWidth="15rem">
        {targets.map((target) => (
          <OptionCard
            key={target.id}
            icon={target.icon}
            media={target.mark && <ThemedImage src={target.mark} alt="" />}
            title={target.title}
            badge={<Badge tone="accent">{target.badge}</Badge>}
            description={target.tagline}
            meta={`Runs on ${target.runsOn}`}
            selected={config.target === target.id}
            onSelect={() => dispatch({ type: "target", target: target.id })}
          />
        ))}
      </OptionGroup>
      <Segmented<HostOs>
        label="Which system do you run it on?"
        value={config.os}
        options={OS_OPTIONS}
        hint={osHint(config.target, config.os)}
        onChange={(os) => dispatch({ type: "os", os })}
      />
    </div>
  );
}
