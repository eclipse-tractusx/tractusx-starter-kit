import { useId, useState } from "react";
import {
  APPLICATIONS,
  applicationById,
  CI_TAG,
  imagesOf,
  releaseChartOf,
  sourceFor,
  sourcesOf,
  type Application,
} from "../../catalog/applications";
import type { Action, Config } from "../../model/dataspace";
import { Button, Icon, OptionCard, OptionGroup, Segmented } from "../../ui";
import styles from "./Configure.module.css";

interface Props {
  config: Config;
  dispatch: (action: Action) => void;
}

/** BPDM, IRS, SDE from the acronym in the name; otherwise the first letters of its first two words. */
function monogram(application: Application): string {
  const acronym = /\(([A-Z]{2,4})\)/.exec(application.name)?.[1];
  if (acronym) return acronym;
  return application.name
    .split(/[\s-]+/)
    .filter((word) => /^[A-Z]/.test(word))
    .slice(0, 2)
    .map((word) => word[0])
    .join("");
}

function matches(application: Application, words: string[]): boolean {
  const haystack = [application.name, application.id, application.repository, application.chart].join(" ").toLowerCase();
  return words.every((word) => haystack.includes(word));
}

export function ApplicationStep({ config, dispatch }: Props) {
  const [query, setQuery] = useState("");
  const searchId = useId();
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const results = APPLICATIONS.filter((application) => matches(application, words));
  const showNone = words.length === 0 || words.every((word) => "none only the dataspace".includes(word));
  const selected = applicationById(config.application.id);
  const source = selected ? sourceFor(selected, config.application.source) : config.application.source;
  const sources = selected ? sourcesOf(selected) : [];
  const images = selected ? imagesOf(selected) : [];
  const tests = !config.testlab.version
    ? "TestLab is off: the workflow starts the dataspace and leaves the tests to you."
    : config.application.tck
      ? `The workflow runs the TCK in ${config.application.tck}.`
      : null;
  const select = (id: string) => dispatch({ type: "application", patch: { id } });

  return (
    <div className={styles.stack}>
      <div className={styles.searchBar}>
        <label className="visually-hidden" htmlFor={searchId}>
          Search the applications
        </label>
        <span className={styles.searchBox}>
          <Icon name="search" size={18} />
          <input
            id={searchId}
            type="search"
            value={query}
            placeholder="Search by name, repository or chart"
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              // Enter picks the one result left.
              if (event.key === "Enter" && results.length === 1) select(results[0].id);
              if (event.key === "Escape") setQuery("");
            }}
          />
        </span>
        <span className={styles.searchCount} aria-live="polite">
          {words.length ? `${results.length} of ${APPLICATIONS.length}` : `${APPLICATIONS.length} applications`}
        </span>
      </div>

      {showNone && (
        <OptionGroup legend="Without an application" minColumnWidth="16rem">
          <OptionCard
            icon="network"
            title="None"
            description="Only the dataspace: connector, Digital Twin Registry, IdentityHub and BDRS."
            selected={!selected}
            onSelect={() => select("")}
          />
        </OptionGroup>
      )}

      {results.length > 0 ? (
        <OptionGroup legend="Eclipse Tractus-X applications" minColumnWidth="16rem">
          {results.map((application) => (
            <OptionCard
              key={application.id}
              media={<span className={styles.monogram}>{monogram(application)}</span>}
              title={application.name}
              meta={`eclipse-tractusx/${application.repository}`}
              selected={application.id === config.application.id}
              onSelect={() => select(application.id)}
            />
          ))}
        </OptionGroup>
      ) : (
        <div className={styles.emptySearch}>
          <p>
            No application matches <strong>{query.trim()}</strong>.
          </p>
          <Button variant="ghost" icon="x" onClick={() => setQuery("")}>
            Clear the search
          </Button>
        </div>
      )}

      {selected && (
        <div className={styles.panel}>
          <h3>
            <Icon name="helm" size={18} /> {selected.name}
          </h3>
          <Segmented
            label="Chart"
            value={source}
            options={[
              {
                value: "pull-request",
                label: "From the pull request",
                disabled: !sources.includes("pull-request"),
                title: sources.includes("pull-request")
                  ? undefined
                  : `${selected.repository} holds only the chart: its images are built in other repositories.`,
              },
              {
                value: "release",
                label: "Released",
                disabled: !sources.includes("release"),
                title: sources.includes("release") ? undefined : "Not in the Eclipse Tractus-X Helm repository.",
              },
            ]}
            hint={
              source === "release"
                ? `${releaseChartOf(selected)} from the Eclipse Tractus-X Helm repository.${
                    sources.includes("pull-request") ? "" : ` ${selected.repository} holds only the chart: its images are built in other repositories.`
                  }`
                : `./charts/${selected.chart} in your checkout of ${selected.repository}, with ${images
                    .map((image) => `${image.name}:${CI_TAG}`)
                    .join(", ")} built from it.${sources.includes("release") ? "" : " It has no released chart."}`
            }
            onChange={(source) => dispatch({ type: "application", patch: { source } })}
          />
          <p className={styles.switchHint}>
            {tests ?? (
              <>
                The workflow runs every TCK your repository names under <code>e2eTests</code> in its <code>.tractusx</code>{" "}
                file.
              </>
            )}
          </p>
        </div>
      )}
    </div>
  );
}
