import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";
import { DLP_PROFILE } from "../src/zt/device";
import { journeyPage } from "../src/journey/ui";
import { layout } from "../src/store/html";

// Gateway rule cfplat-demo-dlp scans responses as well as uploads for the test identity.
// Any served page that contains a literal match of the marker regex gets blocked on the VM
// (this happened to journey.md2labs.com on 2026-11-02 via a placeholder in a box note).
const MARKER = new RegExp(DLP_PROFILE.regex);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}

describe("DLP marker never appears literally in served content", () => {
  it("the rendered journey page has no marker match", () => {
    const html = layout(
      {
        title: "Live request journey",
        section: "Journey",
        wide: true,
        identityEmail: "test@example.com",
      },
      journeyPage(),
    );
    expect(MARKER.test(html)).toBe(false);
  });
  it("no source file contains a literal marker match", () => {
    const hits = files(
      fileURLToPath(new URL("../src", import.meta.url)),
    ).filter((f) => MARKER.test(readFileSync(f, "utf8")));
    expect(hits).toEqual([]);
  });
});
