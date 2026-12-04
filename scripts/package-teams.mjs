#!/usr/bin/env node
/**
 * Builds the Teams app package (manifest.json + icons → zip).
 *
 *   npm run package:teams -- --host your-app.azurestaticapps.net [--id <guid>] [--developer "Contoso"]
 *
 * Output: teams/build/guess-the-sketch.zip (upload it in Teams → Apps → Manage your apps → Upload an app).
 * The app id is saved to teams/.app-id so updates keep the same identity.
 */
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { ZipArchive } from "archiver";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const teamsDir = join(root, "teams");
const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith("--") ? [...acc, [a.slice(2), all[i + 1]]] : acc), []),
);

let host = (args.host || process.env.APP_HOSTNAME || "").replace(/^https?:\/\//, "").replace(/\/.*$/, "");
if (!host) {
  console.error("✖ Missing --host. Example: npm run package:teams -- --host gentle-sea-123.azurestaticapps.net");
  process.exit(1);
}
const idFile = join(teamsDir, ".app-id");
const appId = args.id || process.env.TEAMS_APP_ID || (existsSync(idFile) ? readFileSync(idFile, "utf8").trim() : randomUUID());
writeFileSync(idFile, appId + "\n");

const manifest = readFileSync(join(teamsDir, "manifest.template.json"), "utf8")
  .replaceAll("{{HOSTNAME}}", host)
  .replaceAll("{{APP_ID}}", appId)
  .replaceAll("{{DEVELOPER_NAME}}", args.developer || process.env.DEVELOPER_NAME || "Guess the Sketch");
JSON.parse(manifest); // validate JSON

const outDir = join(teamsDir, "build");
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "manifest.json"), manifest);
const outZip = join(outDir, "guess-the-sketch.zip");
const zip = new ZipArchive({ zlib: { level: 9 } });
const stream = createWriteStream(outZip);
zip.pipe(stream);
zip.append(manifest, { name: "manifest.json" });
zip.file(join(teamsDir, "color.png"), { name: "color.png" });
zip.file(join(teamsDir, "outline.png"), { name: "outline.png" });
await zip.finalize();
await new Promise((r) => stream.on("close", r));
console.log(`✔ Teams app package created: ${outZip}`);
console.log(`  host:   https://${host}`);
console.log(`  app id: ${appId}`);
