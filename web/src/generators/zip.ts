import { strToU8, zipSync, type Zippable } from "fflate";
import type { Bundle } from "./types";

const FILE = 0o100644;
const EXECUTABLE = 0o100755;

/** The bundle as a ZIP that unpacks to one folder, with the scripts executable. */
export function zipBundle(bundle: Bundle): Uint8Array {
  const entries: Zippable = {};
  for (const file of bundle.files) {
    // Unix external attributes: the mode in the high 16 bits, made by "Unix" (3).
    entries[`${bundle.name}/${file.path}`] = [
      strToU8(file.content),
      { os: 3, attrs: (file.executable ? EXECUTABLE : FILE) << 16 },
    ];
  }
  return zipSync(entries, { level: 6, mtime: new Date("2026-01-01T00:00:00Z") });
}

/** The name the download is saved as: the ZIP, or the one file itself. */
export function downloadName(bundle: Bundle): string {
  return bundle.download === "file" ? bundle.files[0].path.split("/").pop()! : `${bundle.name}.zip`;
}

export function downloadBundle(bundle: Bundle): void {
  const blob =
    bundle.download === "file"
      ? new Blob([bundle.files[0].content], { type: "text/yaml" })
      : new Blob([zipBundle(bundle) as BlobPart], { type: "application/zip" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = downloadName(bundle);
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
