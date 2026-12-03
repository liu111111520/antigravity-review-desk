import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = fileURLToPath(new URL("../", import.meta.url));
const dist = new URL("../plugin/dist/", import.meta.url);
const nodeBanner = {
  js: 'import { createRequire as createNodeRequire } from "node:module"; const require = createNodeRequire(import.meta.url);',
};
await mkdir(dist, { recursive: true });

const [view, template, styles, ...bundles] = await Promise.all([
  build({
    absWorkingDir: root,
    entryPoints: ["src/panel.mjs"],
    bundle: true,
    platform: "browser",
    format: "iife",
    target: "chrome128",
    minify: true,
    legalComments: "inline",
    metafile: true,
    write: false,
  }),
  readFile(new URL("../src/panel.html", import.meta.url), "utf8"),
  readFile(new URL("../src/panel.css", import.meta.url), "utf8"),
  build({
    absWorkingDir: root,
    entryPoints: ["src/entry.mjs"],
    outfile: "plugin/dist/server.mjs",
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node22",
    banner: nodeBanner,
    legalComments: "inline",
    metafile: true,
  }),
  build({
    absWorkingDir: root,
    entryPoints: ["src/footer/sidecar.mjs"],
    outfile: "plugin/dist/footer.mjs",
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node22",
    banner: nodeBanner,
    metafile: true,
  }),
  build({
    absWorkingDir: root,
    entryPoints: ["src/footer/hook.mjs"],
    outfile: "plugin/dist/hook.mjs",
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node22",
    banner: nodeBanner,
    metafile: true,
  }),
  build({
    absWorkingDir: root,
    entryPoints: ["src/footer/widget.mjs"],
    outfile: "plugin/dist/footer-widget.js",
    loader: { ".css": "text" },
    bundle: true,
    platform: "browser",
    format: "iife",
    target: "chrome128",
    metafile: true,
  }),
]);

const dependencyDirectories = new Set();
for (const result of [view, ...bundles]) {
  for (const file of Object.keys(result.metafile.inputs)) {
    const directory = /^(.*\bnode_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(file)?.[1];
    if (directory) dependencyDirectories.add(directory);
  }
}
const notices = [];
for (const directory of [...dependencyDirectories].sort()) {
  const path = resolve(root, directory);
  const manifest = JSON.parse(await readFile(resolve(path, "package.json"), "utf8"));
  const files = (await readdir(path)).filter((name) => /^(license|licence|copying|notice)(\.|$)/i.test(name)).sort();
  if (!files.length) throw new Error(`No license text found for bundled package ${manifest.name}`);
  for (const name of files) {
    const license = await readFile(resolve(path, name), "utf8");
    notices.push(`${manifest.name}@${manifest.version} · ${name}\n\n${license.trim()}`);
  }
}
await writeFile(new URL("THIRD-PARTY-NOTICES.txt", dist), notices.join("\n\n----------------------------------------\n\n") + "\n");

const script = view.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
await writeFile(
  new URL("panel.html", dist),
  template.replace("/* STYLES */", () => styles).replace("/* SCRIPT */", () => script),
);
