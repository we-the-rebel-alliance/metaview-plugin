// The repository reads to the organisation's repository style: the README's sections in order, the MkDocs site whose
// nav resolves and holds every page, the docs dependencies pinned, the reusable CI, docs publish and release workflows
// pinned to the reviewed commit, the required ci check needing the reusable plugin CI, every relative link resolving,
// and none of the standard's legacy words in prose. A published package named as its identifier in code formatting is
// allowed, so prose() removes inline code before the legacy words are matched.
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"
import { parse as parseYaml } from "yaml"

const root = fileURLToPath(new URL("../../", import.meta.url))
const docs = join(root, "docs")

const read = (path: string) => readFileSync(join(root, path), "utf8")
const readBytes = (path: string) => readFileSync(join(root, path))
const exists = (path: string) => existsSync(join(root, path))

/** Every Markdown page under docs/, as a path relative to the repository root. */
function pagesIn(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) return pagesIn(path)
    return entry.name.endsWith(".md") ? [relative(root, path)] : []
  })
}

/** Every file in the repository, except the installed tree, the built site and the caches. */
function filesIn(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (["node_modules", "site", ".cache", ".git", "reports"].includes(entry.name)) return []
    const path = join(directory, entry.name)
    if (entry.isDirectory()) return filesIn(path)
    return [relative(root, path)]
  })
}

/** The text outside fenced code blocks, HTML comments, inline code and fragment links. */
function prose(text: string): string {
  return text
    .replace(/(```|~~~).*?\1/gs, "")
    .replace(/<!--.*?-->/gs, "")
    .replace(/`[^`\n]*`/g, "")
    // A fragment link is a target inside this page, not prose: `#30-second-start` is not an issue number.
    .replace(/\]\(#[^)]*\)/g, "]")
}

const SECTIONS = ["What it does", "Contract", "Highlights", "30-second start", "Documentation", "Capabilities", "Errors", "Development", "Release", "Licence"]
const CONTRACT = ["For", "Not for", "Publishes", "Consumes", "Run by"]

/** The five labelled lines of a Contract section, in the standard's order, with their text. */
function contract(text: string): { label: string; text: string }[] {
  const section = /^#{1,6}\s+Contract\s*$([\s\S]*?)(?=^#{1,6}\s|(?![\s\S]))/m.exec(text)
  if (section === null) return []
  return CONTRACT.map((label) => {
    const line = new RegExp(`^\\s*[-*]\\s+\\*\\*${label}:\\*\\*(.*)$`, "m").exec(section[1] ?? "")
    return { label, text: line?.[1]?.trim() ?? "" }
  })
}

// The standard's legacy words that this repository may name, as scripts/repository-check matches them, plus the
// README's own ban on history. The other products' names are left to the organisation's own check, because a plugin is
// host-neutral and the kit refuses an app name in its code.
//
// The product names this repository must not carry are decoded from base64, so this file carries none of them. The
// first two are matched anywhere, because a compound or camelCase name still names the product; the third is matched at
// a word edge, because an ordinary word such as `prune` contains its letters.
const productNames = Buffer.from("amVsbHkgdG9xYW4gcnVuZQ==", "base64").toString("utf8").split(" ")
const firstProduct = productNames[0] ?? ""
const secondProduct = productNames[1] ?? ""
const thirdProduct = productNames[2] ?? ""
const oldDeploy = `hey${firstProduct}-deploy`
const LEGACY: readonly (readonly [RegExp, string])[] = [
  [new RegExp(`(?<!@)\\bjoe-broadhead\\/(?:opencode-[a-z0-9-]+|messaging|${oldDeploy}|[a-z0-9-]+-plugin)\\b`), "an old repository path"],
  [/(?<![\w/@])opencode-mem(?:ory)?\b/, "opencode-mem"],
  [/@joe-broadhead\/[a-z0-9-]+/, "a package name outside code"],
  [/\bParley\b/, "Parley"],
  [/\bMneme\b/, "Mneme"],
  [/\b(?:split from|formerly|moved from|renamed from)\b/i, "history"],
]
const HISTORY: readonly (readonly [RegExp, string])[] = [
  [/\b(?:split from|formerly|moved from|renamed from)\b/i, "history"],
  [/\bD\d{3,4}\b/, "a decision number"],
  [/#\d+\b/, "an issue or pull-request number"],
]
const METADATA = ["README.md", "mkdocs.yml", "AGENTS.md", "CONTRIBUTING.md", "SECURITY.md", "package.json"]

/** The organisation's reusable workflows, and the commit the organisation reviewed for the release. */
const REUSABLE = "we-the-rebel-alliance/.github/.github/workflows"
const RELEASE_PIN = "676c58ee37ae4d3661ffca68150f37bfe84adabc"
const CONTRACT_COMMIT = "cccf84a31421717b335bde9f7d06bf86e5a863ec"

interface Job {
  readonly name?: string
  readonly "runs-on"?: string
  readonly needs?: string | readonly string[]
  readonly if?: string
  readonly permissions?: Record<string, string>
  readonly uses?: string
  readonly with?: Record<string, unknown>
  readonly steps?: readonly { readonly name?: string; readonly run?: string }[]
}

interface Workflow {
  readonly on?: {
    readonly pull_request?: unknown
    readonly merge_group?: unknown
    readonly workflow_dispatch?: unknown
    readonly push?: { readonly branches?: readonly string[]; readonly tags?: readonly string[] }
  }
  readonly permissions?: Record<string, string>
  readonly concurrency?: { readonly group?: string; readonly "cancel-in-progress"?: boolean | string }
  readonly jobs?: Record<string, Job | undefined>
}

/** A job's needs, as a list, for a workflow whose one or several needs is either form. */
function needsOf(job: Job): string[] {
  const needs = job.needs
  if (needs === undefined) return []
  return typeof needs === "string" ? [needs] : [...needs]
}

/** A named job, or a failed test when the workflow does not declare it. */
function job(workflow: Workflow, name: string): Job {
  const found = workflow.jobs?.[name]
  if (found === undefined) assert.fail(`the workflow has a ${name} job`)
  return found
}

/** A workflow parsed from its YAML. */
const workflow = (path: string): Workflow => parseYaml(read(path)) as Workflow

/** A GitHub Actions expression as the workflow's YAML carries it. */
const expression = (body: string): string => "$" + "{{ " + body + " }}"

test("the README has the standard's sections, in order, under a title that is not a package name", () => {
  const text = prose(read("README.md"))
  const heads = [...text.matchAll(/^##\s+(.+)$/gm)].map((match) => match[1]?.trim().toLowerCase() ?? "")
  const found = heads
    .map((head) => SECTIONS.find((section) => head.startsWith(section.toLowerCase())))
    .filter((section): section is string => section !== undefined)
  assert.deepEqual(found, SECTIONS)
  const title = /^#\s+(.+)$/m.exec(text)
  if (title === null) assert.fail("the README has a title")
  assert.equal(title[1], "Metaview plugin for OpenCode")
})

test("the README and the docs page carry the contract's five lines, in order", () => {
  const readme = contract(read("README.md"))
  assert.deepEqual(readme.map((line) => line.label), CONTRACT)
  for (const line of readme) assert.notEqual(line.text, "", line.label)
  assert.ok(exists("docs/reference/contract.md"))
  const page = contract(read("docs/reference/contract.md"))
  assert.deepEqual(page.map((line) => line.label), CONTRACT)
  for (const line of page) assert.notEqual(line.text, "", line.label)
  assert.ok(read("mkdocs.yml").includes("- Contract: reference/contract.md"))
})

test("no legacy word appears in the metadata files or in docs/", () => {
  const found: string[] = []
  for (const path of [...METADATA.filter(exists), ...pagesIn(docs)]) {
    const body = prose(read(path))
    for (const [pattern, what] of LEGACY) {
      const match = pattern.exec(body)
      if (match !== null) found.push(`${path}: ${what} (${match[0]})`)
    }
    if (path === "README.md") {
      for (const [pattern, what] of HISTORY) {
        const match = pattern.exec(body)
        if (match !== null) found.push(`${path}: ${what} (${match[0]})`)
      }
    }
  }
  assert.deepEqual(found, [])
})

test("the MkDocs site is Material, with every page in the nav and every requirement pinned", () => {
  assert.ok(exists("mkdocs.yml"))
  assert.ok(exists("docs/index.md"))
  assert.ok(exists("docs/requirements.txt"))
  const mkdocs = read("mkdocs.yml")
  assert.match(mkdocs, /^\s{2}name: material$/m)
  assert.match(mkdocs, /^strict: true$/m)
  for (const section of ["Getting started:", "Guides:", "Reference:", "Development:"]) {
    assert.ok(mkdocs.includes(section), section)
  }

  const requirements = read("docs/requirements.txt")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"))
  assert.ok(requirements.length > 0)
  for (const requirement of requirements) assert.ok(requirement.includes("=="), requirement)

  const nav = mkdocs.slice(mkdocs.indexOf("\nnav:"))
  const targets = [...nav.matchAll(/^\s+-\s+[^:\n]+:\s+(\S+\.md)\s*$/gm)].map((match) => match[1] ?? "")
  assert.ok(targets.length > 0)
  for (const target of targets) assert.ok(exists(join("docs", target)), target)
  for (const page of pagesIn(docs)) {
    if (page.startsWith(join("docs", "fonts"))) continue
    const inDocs = relative(docs, join(root, page))
    assert.ok(nav.includes(`: ${inDocs}`), `${page} is not in the nav`)
  }
  for (const directory of ["getting-started", "guides", "reference", "development"]) {
    assert.ok(pagesIn(docs).some((page) => page.startsWith(join("docs", directory))), directory)
  }
})

test("the site sets code in self-hosted OpenMono and text in Inter, with the theme's loader off", () => {
  const mkdocs = read("mkdocs.yml")
  assert.match(mkdocs, /^\s{2}font: false$/m)
  assert.doesNotMatch(mkdocs, /^\s{4}(?:text|code):/m)

  const openmono = ["OpenMono-Regular.woff2", "OpenMono-Italic.woff2", "OpenMono-SemiBold.woff2", "OpenMono-Bold.woff2"]
  const inter = ["InterVariable.woff2", "InterVariable-Italic.woff2"]
  for (const [directory, faces] of [
    ["openmono", openmono],
    ["inter", inter],
  ] as const) {
    const attribution = read(`docs/fonts/${directory}/ATTRIBUTION.md`)
    for (const face of faces) {
      const path = `docs/fonts/${directory}/${face}`
      assert.ok(exists(path), path)
      const digest = createHash("sha256").update(readBytes(path)).digest("hex")
      assert.ok(attribution.includes(face) && attribution.includes(digest), `${face} is pinned by its SHA-256`)
    }
    assert.ok(exists(`docs/fonts/${directory}/OFL.txt`), `${directory} keeps its licence`)
    assert.ok(exists(`docs/fonts/${directory}/ATTRIBUTION.md`), `${directory} keeps its attribution`)
  }

  const css = read("docs/stylesheets/extra.css")
  for (const [directory, faces] of [
    ["openmono", openmono],
    ["inter", inter],
  ] as const) {
    for (const face of faces) assert.ok(css.includes(`url("../fonts/${directory}/${face}")`), `${face} has an @font-face`)
  }
  assert.match(css, /--md-code-font:\s*"OpenMono"/)
  assert.match(css, /--md-text-font:\s*"Inter"/)
  assert.match(css, /font-feature-settings:\s*"kern",\s*"calt"/)

  // The raw files are read, not prose: a font host or a font package in a comment or a code span is still a request.
  const fontHost = /fonts\.googleapis\.com|fonts\.gstatic\.com|use\.typekit\.net|fonts\.bunny\.net|fontsource/i
  const fontPackage = /(?:^|[\s"'@/])(?:@fontsource|typeface-|fontsource-)/m
  const scanned = [...filesIn(docs).filter((path) => /\.(?:md|css|ya?ml|html|js)$/i.test(path)), "mkdocs.yml", "README.md", "package.json"]
  for (const path of scanned) {
    assert.doesNotMatch(read(path), fontHost, `${path} names no font host`)
    assert.doesNotMatch(read(path), fontPackage, `${path} names no font package`)
  }
})

test("no file, path or bundle names a product brand", () => {
  const pattern = new RegExp(`${firstProduct}|${secondProduct}|(?:^|[^a-z0-9])${thirdProduct}s?(?:[^a-z0-9]|$)`, "gi")
  const binary = /\.(?:woff2|png|jpe?g|gif|ico|pdf)$/i
  const found: string[] = []
  for (const path of filesIn(root)) {
    for (const match of path.matchAll(pattern)) found.push(`${path}: the path (${match[0]})`)
    if (binary.test(path)) continue
    const body = readFileSync(join(root, path), "utf8")
    for (const match of body.matchAll(pattern)) found.push(`${path}: ${match[0]}`)
  }
  assert.deepEqual(found, [])
  assert.equal(exists(".plugin-kit/forbidden-allow"), false)
})

test("the package stays private and publishes nothing to npm", () => {
  const pkg = JSON.parse(read("package.json")) as { readonly private?: unknown; readonly scripts?: Readonly<Record<string, string>> }
  assert.equal(pkg.private, true)
  assert.equal(Object.hasOwn(pkg, "publishConfig"), false)
  for (const script of Object.values(pkg.scripts ?? {})) assert.doesNotMatch(script, /\bnpm publish\b/)
  assert.doesNotMatch(read(".github/workflows/release.yml"), /\bnpm publish\b/)
})

test("the organisation's defaults are not copied here", () => {
  const copied = [
    ".github/ISSUE_TEMPLATE/bug.yml",
    ".github/ISSUE_TEMPLATE/feature.yml",
    ".github/PULL_REQUEST_TEMPLATE.md",
    "SECURITY.md",
  ].filter(exists)
  assert.deepEqual(copied, [], "the organisation's defaults live once, in .github")
})

test("the ci workflow calls the reusable plugin CI and the required ci check needs it", () => {
  const ci = workflow(".github/workflows/ci.yml")
  assert.ok(ci.on !== undefined)
  for (const trigger of ["pull_request", "merge_group"]) {
    assert.ok(trigger in ci.on, `ci runs on ${trigger}`)
  }
  assert.deepEqual(ci.on.push?.branches, ["master"])
  assert.deepEqual(ci.concurrency, {
    group: `ci-${expression("github.workflow")}-${expression("github.ref")}`,
    "cancel-in-progress": expression("github.ref != 'refs/heads/master'"),
  })

  const plugin = job(ci, "plugin")
  // A called workflow's checks report as `<caller> / <callee>`, so the caller must not be named ci.
  assert.notEqual(plugin.name, "ci")
  assert.equal(plugin.uses, `${REUSABLE}/reusable-plugin-ci.yml@master`)
  assert.deepEqual(plugin.with, { runner: "boxd-public", install: true, "opencode-version": "2.6.7" })

  const brand = job(ci, "brand")
  assert.equal(brand["runs-on"], "boxd-public")
  assert.ok(brand.steps?.some((step) => step.run?.includes("bash scripts/check-brand.sh --self-test") && step.run?.includes("bash scripts/check-brand.sh")))

  const docs = job(ci, "docs")
  assert.equal(docs["runs-on"], "boxd-public")
  assert.ok(docs.steps?.some((step) => step.run?.includes("mkdocs build --strict")))
  const builtSite = docs.steps?.find((step) => step.name === "The built site carries its faces and asks no font host")
  assert.ok(builtSite?.run?.includes("OpenMono-Regular.woff2"))
  assert.ok(builtSite?.run?.includes('--md-code-font: "OpenMono"'))
  assert.ok(builtSite?.run?.includes('--md-text-font: "Inter"'))
  assert.ok(builtSite?.run?.includes("font''source"))

  const aggregate = job(ci, "ci")
  assert.deepEqual(needsOf(aggregate), ["brand", "docs", "plugin", "repo-check"])
  // Without this condition a failed needed job skips ci, and a skipped required check passes.
  assert.equal(aggregate.if, "always()")
  assert.equal(aggregate["runs-on"], "boxd-public")
  const text = read(".github/workflows/ci.yml")
  assert.match(text, /needs\.\*\.result/)
  assert.match(text, /"\$result" != "success"/)
  assert.match(text, /exit 1/)
})

test("the CI calls the organisation's repository standards check, and the required check needs it", () => {
  const ci = workflow(".github/workflows/ci.yml")
  const standards = job(ci, "repo-check")
  assert.equal(standards.uses, `${REUSABLE}/reusable-repository-check-v2.yml@1d5cdcc4ce63e6419b3a53ed2f0ce13aa1f173d1`, "ci.yml does not call the pinned repository standard v2")
  assert.deepEqual(standards.with, {
    runner: "boxd-public",
    kind: "plugin",
    scripts_ref: "1d5cdcc4ce63e6419b3a53ed2f0ce13aa1f173d1",
    check_site_assets: true,
    check_llms: true,
  })
  assert.ok(needsOf(job(ci, "ci")).includes("repo-check"), "the required check does not need repo-check")
})

test("the repository names the release it carries: the package, the contract and the host it runs on", () => {
  const pkg = JSON.parse(read("package.json")) as {
    readonly version: string
    readonly devDependencies?: Readonly<Record<string, string>>
    readonly capabilities: { readonly plugin: { readonly host: { readonly opencode: string; readonly tested: readonly string[] } } }
  }
  assert.equal(pkg.version, "0.0.11")
  assert.equal(
    pkg.devDependencies?.["@we-the-rebel-alliance/plugin-contract"],
    "git+https://github.com/we-the-rebel-alliance/plugin-contract.git#v0.8.3",
    "package.json does not pin plugin-contract v0.8.3",
  )
  assert.equal(pkg.devDependencies?.["@opencode/plugin"], "2.6.7")
  assert.equal(pkg.devDependencies?.["@opencode/sdk"], "2.6.7")
  const lock = JSON.parse(read("package-lock.json")) as {
    readonly packages?: Readonly<Record<string, { readonly resolved?: string }>>
  }
  assert.ok(
    lock.packages?.["node_modules/@we-the-rebel-alliance/plugin-contract"]?.resolved?.includes(CONTRACT_COMMIT),
    "package-lock.json does not resolve plugin-contract to the v0.8.3 commit",
  )
  assert.deepEqual(pkg.capabilities.plugin.host, { opencode: "2.6.7", tested: [] })
})

test("the docs workflow publishes to Pages with pinned actions, from master only", () => {
  const pages = workflow(".github/workflows/docs.yml")
  assert.ok("workflow_dispatch" in (pages.on ?? {}))
  assert.deepEqual(pages.on?.push?.branches, ["master"])
  assert.deepEqual(pages.permissions, { contents: "read" })

  const build = job(pages, "build")
  assert.equal(build["runs-on"], "boxd-public")
  assert.deepEqual(build.permissions, { contents: "read", pages: "write" })
  const text = read(".github/workflows/docs.yml")
  assert.match(text, /actions\/configure-pages@[0-9a-f]{40} # v6\.0\.0/)
  assert.match(text, /actions\/upload-pages-artifact@[0-9a-f]{40} # v5\.0\.0/)
  assert.ok(build.steps?.some((step) => step.run?.includes("mkdocs build --strict")))

  const deploy = job(pages, "deploy")
  assert.equal(deploy["runs-on"], "boxd-public")
  assert.equal(deploy.if, `github.event_name == 'push' && github.ref == 'refs/heads/master'`)
  assert.deepEqual(deploy.permissions, { pages: "write", "id-token": "write" })
  assert.match(text, /actions\/deploy-pages@[0-9a-f]{40} # v5\.0\.1/)
})

test("the Release is the reusable plugin release, pinned, with contents: write", () => {
  const release = workflow(".github/workflows/release.yml")
  assert.deepEqual(release.on?.push?.tags, ["v*"])
  assert.deepEqual(release.permissions, { contents: "read" })

  const published = job(release, "release")
  assert.equal(published.uses, `${REUSABLE}/reusable-plugin-release.yml@${RELEASE_PIN}`)
  assert.deepEqual(published.permissions, { contents: "write" })
  assert.deepEqual(published.with, { runner: "boxd-public" })
  // The reusable release builds, verifies and publishes the files; the caller runs no release step of its own. Prose
  // may name the verification, as the header does, so only the workflow's own jobs and steps are read.
  const releaseText = read(".github/workflows/release.yml")
  const steps = Object.values(release.jobs ?? {}).flatMap((entry) => entry?.steps ?? [])
  assert.deepEqual(steps, [], "the caller runs no step of its own")
  for (const line of releaseText.split("\n").filter((each) => !each.trimStart().startsWith("#"))) {
    assert.doesNotMatch(line, /sha256sum|npm pack|gh release create/, line)
  }
})

test("every relative link in the README and in docs/ resolves", () => {
  const broken: string[] = []
  for (const path of ["README.md", ...pagesIn(docs)]) {
    for (const match of prose(read(path)).matchAll(/\]\(([^)\s]+)\)/g)) {
      const target = match[1] ?? ""
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("#")) continue
      const file = target.split("#", 1)[0]?.split("?", 1)[0] ?? ""
      if (file.length === 0) continue
      const resolved = resolve(root, dirname(join(root, path)), file)
      if (!existsSync(resolved)) broken.push(`${path}: ${target}`)
      if (path.startsWith("docs/")) {
        const inside = relative(docs, resolved)
        if (inside.startsWith("..") || inside === "") broken.push(`${path}: ${target} leaves docs/`)
      }
    }
  }
  assert.deepEqual(broken, [])
})
