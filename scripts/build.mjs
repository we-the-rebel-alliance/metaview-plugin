// Builds dist/index.js and the read-only dist/answer.js entry as self-contained ES modules.
//
//   npm run bundle
//
// @opencode/* stays external, because OpenCode provides it at run time. The contract modules are bundled, so a tag
// installs and runs with no build and no runtime dependency. dist/ is generated, never edited by hand.
import { readFileSync, rmSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { build } from "esbuild"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const dist = join(root, "dist")
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"))

rmSync(dist, { recursive: true, force: true })
await build({
  entryPoints: [
    { in: join(root, "src", "index.ts"), out: "index" },
    { in: join(root, "src", "answer.ts"), out: "answer" },
  ],
  outdir: dist,
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node24",
  external: ["@opencode/*"],
  legalComments: "none",
  // The contract's sign-in page carries a default brand this plugin never uses. Marking the initialiser pure lets the
  // bundle drop it, so the plugin ships no brand of its own or anyone else's.
  pure: ["Object.freeze"],
  logLevel: "warning",
  // The YAML parser is CommonJS and reads `process` with require(); the bundle is ESM, so give it a real require.
  banner: { js: `import { createRequire } from "node:module";\nconst require = createRequire(import.meta.url);\n// ${pkg.name} ${pkg.version}. Built by scripts/build.mjs; do not edit.` },
})

console.log(`built ${pkg.name} ${pkg.version} into dist/index.js and dist/answer.js`)
