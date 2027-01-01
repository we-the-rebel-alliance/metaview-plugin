import assert from "node:assert/strict"
import { readFileSync, readdirSync } from "node:fs"
import { test } from "node:test"
import { manifest, version } from "../../src/manifest.ts"

const root = new URL("../../", import.meta.url)

const tested = manifest.plugin.host.tested

function read(path: string): string {
  return readFileSync(new URL(path, root), "utf8")
}

/** Every file below `directory` whose name ends in one of `suffixes`, as a path from the repository root. */
function walk(directory: string, suffixes: readonly string[]): string[] {
  const found: string[] = []
  for (const entry of readdirSync(new URL(directory, root), { withFileTypes: true })) {
    const path = `${directory}/${entry.name}`
    if (entry.isDirectory()) found.push(...walk(path, suffixes))
    else if (suffixes.some((suffix) => entry.name.endsWith(suffix))) found.push(path)
  }
  return found
}

const markdown = (directory: string): string[] => walk(directory, [".md"])

const guides = ["README.md", "CONTRIBUTING.md", ...markdown("docs")]

/** Every install spec a guide names, with its ref (or `undefined` when it is untagged). */
function installSpecs(text: string): (string | undefined)[] {
  return [...text.matchAll(/github:we-the-rebel-alliance\/metaview-plugin(#[A-Za-z0-9.<>_-]+)?/g)].map((match) => match[1])
}

test("every install line names exactly the v0.0.11 tag", () => {
  let installs = 0
  for (const file of guides) {
    for (const ref of installSpecs(read(file))) {
      installs++
      assert.ok(ref !== undefined, `${file}: an install spec is untagged`)
      assert.equal(ref, "#v0.0.11", `${file}: ${ref} is not #v0.0.11`)
    }
  }
  assert.ok(installs > 0, "no guide names an install spec")
  assert.ok(installSpecs(read("README.md")).length > 0, "README.md names no install spec")
})

test("the README states the tested OpenCode range and the tested release", () => {
  const readme = read("README.md")
  assert.ok(readme.includes(manifest.plugin.host.opencode))
  for (const release of tested) assert.ok(readme.includes(`tested on ${release}`), release)
  assert.ok(!/tested on 2\./.test(readme), "the beta lists no tested binary yet")
})

test("no file names an untested OpenCode release as the host this repository tests", () => {
  // A host label goes stale when the tested release moves, as it did from 2.4.5 to 2.5.1: the range keeps 2.4.5 as its
  // floor, so a plain search for 2.4.5 finds the range too. Only a release that claims to be tested or started fails.
  const files = [
    "README.md",
    "AGENTS.md",
    "CONTRIBUTING.md",
    "test/fixtures/README.md",
    ...markdown("docs"),
    ...walk("test", [".ts"]),
  ]
  const stale: string[] = []
  for (const file of files) {
    const text = read(file)
    for (const match of text.matchAll(/OpenCode (\d+\.\d+\.\d+) host|tested on (\d+\.\d+\.\d+)|version: "(\d+\.\d+\.\d+)"|@opencode\/plugin@(\d+\.\d+\.\d+)|(\d+\.\d+\.\d+) host/g)) {
      const release = match[1] ?? match[2] ?? match[3] ?? match[4] ?? match[5] ?? ""
      if (release !== manifest.plugin.host.opencode && !(tested as readonly string[]).includes(release)) stale.push(`${file}: ${release}`)
    }
  }
  assert.deepEqual(stale, [])
})

test("the changelog carries the release history, and the package version is 0.0.11", () => {
  const changelog = read("CHANGELOG.md")
  assert.match(changelog, /^## \[0\.0\.11\] - 2026-12-30$/m)
  assert.match(changelog, /^## \[0\.0\.10\] - 2026-12-30$/m)
  assert.match(changelog, /^## 0\.0\.9 \(2026-12-28\)$/m)
  assert.match(changelog, /v0\.0\.0-beta\.7/)
  assert.equal(version, "0.0.11")
})

test("the contract pin is one tag and one commit wherever the repository names it", () => {
  const pkg = JSON.parse(read("package.json")) as { readonly devDependencies: Readonly<Record<string, string>> }
  const spec = pkg.devDependencies["@we-the-rebel-alliance/plugin-contract"] ?? ""
  const tag = /#([^#]+)$/.exec(spec)?.[1]
  assert.equal(tag, "v0.8.3")

  const lock = JSON.parse(read("package-lock.json")) as {
    readonly packages: Readonly<Record<string, { readonly version?: string; readonly resolved?: string }>>
  }
  const entry = lock.packages["node_modules/@we-the-rebel-alliance/plugin-contract"]
  assert.equal(entry?.version, "0.8.3")
  const resolved = entry?.resolved ?? ""
  assert.match(resolved, /^git\+https:\/\/github\.com\/we-the-rebel-alliance\/plugin-contract\.git#[0-9a-f]{40}$/)
  const commit = /#([0-9a-f]{40})$/.exec(resolved)?.[1]
  assert.equal(commit, "cccf84a31421717b335bde9f7d06bf86e5a863ec")

  for (const path of ["README.md", "docs/reference/contract.md", "docs/development/testing.md", "CHANGELOG.md"]) {
    assert.ok(read(path).includes(`${tag}`), `${path} names the tag`)
    assert.ok(read(path).includes(`${commit}`), `${path} names the commit`)
  }
  assert.match(read("NOTICE"), /^## @we-the-rebel-alliance\/plugin-contract 0\.8\.3 \(MIT\)$/m)
})

test("a guide does not link a repository path on the main branch", () => {
  for (const file of guides) {
    const text = read(file)
    assert.ok(!/blob\/main|tree\/main|raw\/main/.test(text), `${file}: a link names the main branch`)
  }
})

test("docs/ exists with every file the standard names", () => {
  for (const file of ["capabilities", "configuration", "accounts", "automations", "security"]) {
    assert.ok(
      readdirSync(new URL("docs/", root)).includes(`${file}.md`),
      `docs/${file}.md is missing`,
    )
  }
  for (const file of ["architecture", "testing", "ci", "release"]) {
    assert.ok(
      readdirSync(new URL("docs/development/", root)).includes(`${file}.md`),
      `docs/development/${file}.md is missing`,
    )
  }
})

test("the skill directory names only the plugin's own skills", () => {
  const skills = readdirSync(new URL("skills/", root))
  assert.deepEqual(skills.sort(), ["metaview", "metaview-candidate-brief", "metaview-write"])
})

test("docs keep metering claims grounded: free metadata, asked paid-effect reads and unknown-price paid writes", () => {
  const capabilities = read("docs/capabilities.md")
  assert.match(capabilities, /fields` pinned to `default:start_time`,\s+`default:candidate`\s+and\s+`default:interviewer`/)
  assert.match(capabilities, /Overrides|overrides that default on every\s+report-scoped read too/)
  assert.match(capabilities, /search_conversations`, `group_conversations` and `get_chart_data` can generate summaries/)
  assert.match(capabilities, /3 credits per net-new email or 10 per net-new phone/)
  assert.match(capabilities, /\{ "kind": "unknown", "unit": "credits", "note": "Metaview publishes no per-call price" \}/)
  assert.match(read("docs/security.md"), /credits are never converted to dollars/)
  assert.match(read("docs/guides/changes.md"), /ask freshly with `metadata: \{ required: true, input \}`/)
  assert.doesNotMatch(capabilities, /\$0(?:\.00)?\b|"usd":\s*0\b/)
})

test("docs and skills keep scope verification, raw mutation and provenance claims truthful", () => {
  const files = ["README.md", "presentation.v1.json", ...markdown("docs"), ...walk("skills", [".md"]), "test/fixtures/README.md"]
  for (const file of files) {
    const text = read(file)
    assert.doesNotMatch(text, /access the account actually granted after a fresh\s+check/i, `${file}: claims verified scopes`)
    assert.doesNotMatch(text, /verified granted access/i, `${file}: claims verified scopes`)
    assert.doesNotMatch(text, /the one (?:method|row) narrowed/i, `${file}: old raw narrowing claim`)
    assert.doesNotMatch(text, /stage \(the event title\)/i, `${file}: conflates title and stage`)
  }
  assert.match(read("docs/capabilities.md"), /Every raw mutation row has no write journal here/)
  assert.match(read("docs/capabilities.md"), /Every other\s+raw mutation\s+row works by class/)
  assert.match(read("README.md"), /Every other\s+raw\s+mutation works by class/)
  assert.match(read("docs/security.md"), /Raw Metaview mutation tools still have no plan journal/)
  assert.match(read("docs/security.md"), /Credit-spending raw mutation routes carry their class and effect declarations/)
  assert.match(read("test/fixtures/README.md"), /67 carry input schemas and annotations/)
  assert.match(read("test/fixtures/README.md"), /six referral and Reports tools.*no input schema or annotations/s)
  for (const file of files) {
    const text = read(file)
    assert.doesNotMatch(text, /shared executing host owns/i, `${file}: claims a durable host this plugin does not wire`)
    assert.doesNotMatch(text, /a deny is final/i, `${file}: claims stock permission deny cannot be overridden`)
    assert.doesNotMatch(text, /a host that embeds the contract verifier may supply/i, `${file}: claims absent grant wiring`)
  }
  assert.match(read("docs/security.md"), /no host can supply a\s+verifier through this plugin/)
  assert.match(read("docs/security.md"), /contact-like/)
  assert.match(read("docs/security.md"), /CURSOR_INVALID/)
  assert.match(read("docs/guides/changes.md"), /host permission rule or ask is the\s+commit path/)
  assert.match(read("docs/guides/troubleshooting.md"), /GRANT_INVALID/)
  assert.match(read("docs/development/architecture.md"), /no action-grant verifier/)
  assert.doesNotMatch(read("README.md"), /Still not yet working on stock OpenCode elsewhere in the family/)
})

test("the guides keep quote provenance and missing evidence explicit", () => {
  const interviews = read("docs/guides/interviews.md")
  assert.match(interviews, /match every displayed quote\s+character for character to the cited conversation and speaker/)
  assert.match(interviews, /Never rebuild a quote from a summary or present an AI note or summary as transcript or verbatim text/)
  assert.match(interviews, /When evidence is missing or a transcript is unavailable, say so explicitly/)
  assert.match(interviews, /@we-the-rebel-alliance\/metaview-plugin\/answer/)
  const security = read("docs/security.md")
  assert.match(security, /match every displayed quote character for\s+character to the cited conversation and speaker/)
  assert.match(security, /A summary or AI note is never presented as verbatim transcript text/)
  assert.match(security, /missing evidence stays explicitly unavailable/)
  assert.match(security, /`\.\/answer` entry `renderTranscriptAnswer`/)
  assert.match(read("README.md"), /@we-the-rebel-alliance\/metaview-plugin\/answer/)
})
