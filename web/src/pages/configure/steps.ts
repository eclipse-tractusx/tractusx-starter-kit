import type { Config, Problems } from "../../model/dataspace";

export type StepId =
  | "target"
  | "runIn"
  | "system"
  | "release"
  | "components"
  | "participants"
  | "application"
  | "testing"
  | "review";

export interface StepDef {
  id: StepId;
  label: string;
}

export function stepsFor(config: Config): StepDef[] {
  switch (config.target) {
    case "umbrella":
      return [
        { id: "target", label: "Output" },
        { id: "system", label: "System" },
        { id: "release", label: "Release" },
        { id: "components", label: "Components" },
        { id: "review", label: "Download" },
      ];
    case "toolbox":
      // The system only matters on your machine: a GitHub runner is always Linux.
      return [
        { id: "target", label: "Output" },
        { id: "runIn", label: "Run in" },
        ...(config.runIn === "local" ? [{ id: "system" as const, label: "System" }] : []),
        { id: "participants", label: "Participants" },
        { id: "application", label: "Application" },
        { id: "testing", label: "Testing" },
        { id: "review", label: "Download" },
      ];
    case "compose":
      return [
        { id: "target", label: "Output" },
        { id: "system", label: "System" },
        { id: "participants", label: "Participants" },
        { id: "review", label: "Download" },
      ];
  }
}

/** Whether a step's own choices are valid, so that the next one can be opened. */
export function stepIsValid(step: StepId, problems: Problems): boolean {
  switch (step) {
    case "participants":
      return Object.keys(problems.participants).length === 0 && problems.dataspace.length === 0;
    case "testing":
      return problems.testing.length === 0;
    case "components":
      return problems.umbrella.length === 0;
    default:
      return true;
  }
}
