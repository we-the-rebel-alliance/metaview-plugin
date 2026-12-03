// The repository reads to the organisation's repository style: the README's sections in order, the MkDocs site whose
// nav resolves and holds every page, the docs dependencies pinned, the reusable CI, docs publish and release workflows
// pinned to the reviewed commit, the required ci check needing the reusable plugin CI, every relative link resolving,
// and none of the standard's legacy words in prose. A published package named as its identifier in code formatting is
// allowed, so prose() removes inline code before the legacy words are matched.
import assert from "node:assert/strict"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"
import { parse as parseYaml } from "yaml"

const root = fileURLToPath(new URL("../../", import.meta.url))
const docs = join(root, "docs")

const read = (path: string) => readFileSync(join(root, path), "utf8")
const exists = (path: string) => existsSync(join(root, path))

/** Every Markdown page under docs/, as a path relative to the repository root. */
function pagesIn(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) return pagesIn(path)
    return entry.name.endsWith(".md") ? [relative(root, path)] : []
  })
}

/** The text outside fenced code blocks, HTML comments and inline code. */
function prose(text: string): string {
  return text
    .replace(/(```|~~~).*?\1/gs, "")
    .replace(/<!--.*?-->/gs, "")
    .replace(/`[^`\n]*`/g, "")
}

const SECTIONS = ["What it does", "Contract", "Highlights", "30-second start", "Documentation", "Development", "Release", "Licence"]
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
const LEGACY: readonly (readonly [RegExp, string])[] = [
  [/(?<!@)\bjoe-broadhead\/(?:opencode-[a-z0-9-]+|messaging|heyjelly-deploy|[a-z0-9-]+-plugin)\b/, "an old repository path"],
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

/** The organisation's reusable workflows, and the commit the organisation reviewed. */
const REUSABLE = "we-the-rebel-alliance/.github/.github/workflows"
const PIN = "494b0603415be54b4028b4c33e4f64b1a3d98266"

interface Job {
  readonly name?: string
  readonly "runs-on"?: string
  readonly needs?: string | readonly string[]
  readonly if?: string
  readonly permissions?: Record<string, string>
  readonly uses?: string
  readonly with?: Record<string, unknown>
  readonly steps?: readonly { readonly run?: string }[]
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
    const inDocs = relative(docs, join(root, page))
    assert.ok(nav.includes(`: ${inDocs}`), `${page} is not in the nav`)
  }
  for (const directory of ["getting-started", "guides", "reference", "development"]) {
    assert.ok(pagesIn(docs).some((page) => page.startsWith(join("docs", directory))), directory)
  }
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
  assert.equal(plugin.uses, `${REUSABLE}/reusable-plugin-ci.yml@${PIN}`)
  assert.deepEqual(plugin.with, { runner: "boxd-public", install: true })

  const aggregate = job(ci, "ci")
  assert.deepEqual(needsOf(aggregate), ["plugin"])
  // Without this condition a failed needed job skips ci, and a skipped required check passes.
  assert.equal(aggregate.if, "always()")
  assert.equal(aggregate["runs-on"], "boxd-public")
  const text = read(".github/workflows/ci.yml")
  assert.match(text, /needs\.\*\.result/)
  assert.match(text, /"\$result" != "success"/)
  assert.match(text, /exit 1/)
})

test("the docs workflow calls the reusable pages publish, from master only", () => {
  const pages = workflow(".github/workflows/docs.yml")
  assert.ok("workflow_dispatch" in (pages.on ?? {}))
  assert.deepEqual(pages.on?.push?.branches, ["master"])
  assert.deepEqual(pages.permissions, { contents: "read" })

  const published = job(pages, "pages")
  assert.equal(published.uses, `${REUSABLE}/reusable-docs-publish.yml@${PIN}`)
  assert.deepEqual(published.permissions, { pages: "write", "id-token": "write" })
  assert.deepEqual(published.with, { runner: "boxd-public" })
})

test("the Release is the reusable plugin release, pinned, with contents: write", () => {
  const release = workflow(".github/workflows/release.yml")
  assert.deepEqual(release.on?.push?.tags, ["v*"])
  assert.deepEqual(release.permissions, { contents: "read" })

  const published = job(release, "release")
  assert.equal(published.uses, `${REUSABLE}/reusable-plugin-release.yml@${PIN}`)
  assert.deepEqual(published.permissions, { contents: "write" })
  assert.deepEqual(published.with, { runner: "boxd-public" })
  // The reusable release writes bare-filename SHA256SUMS; the caller stages no files of its own.
  assert.doesNotMatch(read(".github/workflows/release.yml"), /sha256sum|npm pack|gh release create/)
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
