export type Language = "yaml" | "shell" | "powershell" | "markdown" | "text";

export interface GeneratedFile {
  /** Path inside the bundle, with "/" separators. */
  path: string;
  content: string;
  language: Language;
  /** One line shown next to the file in the review step. */
  summary: string;
  executable?: boolean;
}

export interface Bundle {
  /** The folder the ZIP unpacks to. */
  name: string;
  files: GeneratedFile[];
  /** The commands that start it, in order, shown in the review step. */
  run: string[];
  /**
   * false: the commands run somewhere else (the root of the user's checkout), so the
   * review step does not unpack the ZIP and change into its folder first.
   */
  unpack?: boolean;
  /** The shell those commands are typed in. */
  shell: "bash" | "powershell";
  /** "file": the bundle is one file, downloaded as itself rather than in a ZIP. */
  download?: "zip" | "file";
}
