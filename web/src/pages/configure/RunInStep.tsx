import type { Action, Config, RunIn } from "../../model/dataspace";
import { OptionCard, OptionGroup, type IconName } from "../../ui";
import styles from "./Configure.module.css";

const PLACES: { runIn: RunIn; icon: IconName; title: string; description: string; meta: string }[] = [
  {
    runIn: "local",
    icon: "terminal",
    title: "On your machine (CLI)",
    description: "A ZIP with toolbox.yaml and the scripts that start it with the tx-toolbox command.",
    meta: "kind on your Docker; you choose your system next.",
  },
  {
    runIn: "ci",
    icon: "github",
    title: "In GitHub Actions (CI)",
    description: "One workflow file for .github/workflows/. It starts the dataspace in the runner on every pull request.",
    meta: "Runs on ubuntu-latest: nothing to install, no scripts.",
  },
];

export function RunInStep({ config, dispatch }: { config: Config; dispatch: (action: Action) => void }) {
  return (
    <div className={styles.stack}>
      <OptionGroup legend="Where does the toolbox run?" minColumnWidth="15rem">
        {PLACES.map((place) => (
          <OptionCard
            key={place.runIn}
            icon={place.icon}
            title={place.title}
            description={place.description}
            meta={place.meta}
            selected={config.runIn === place.runIn}
            onSelect={() => dispatch({ type: "runIn", runIn: place.runIn })}
          />
        ))}
      </OptionGroup>
    </div>
  );
}
