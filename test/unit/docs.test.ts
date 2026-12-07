import assert from "node:assert/strict"
import { readFileSync, readdirSync } from "node:fs"
import { test } from "node:test"
import { version } from "../../src/manifest.ts"

const root = new URL("../../", import.meta.url)

function read(path: string): string {
  return readFileSync(new URL(path, root), "utf8")
}

function markdown(directory: string): string[] {
  const found: string[] = []
  for (const entry of readdirSync(new URL(directory, root), { withFileTypes: true })) {
    const path = `${directory}/${entry.name}`
    if (entry.isDirectory()) found.push(...markdown(path))
    else if (entry.name.endsWith(".md")) found.push(path)
  }
  return found
}

const guides = ["README.md", "CONTRIBUTING.md", ...markdown("docs")]

/** Every install spec a guide names, with its ref (or `undefined` when it is untagged). */
function installSpecs(text: string): (string | undefined)[] {
  return [...text.matchAll(/github:we-the-rebel-alliance\/metaview-plugin(#[A-Za-z0-9.<>_-]+)?/g)].map((match) => match[1])
}

test("every install line names exactly the v0.0.3 tag", () => {
  let installs = 0
  for (const file of guides) {
    for (const ref of installSpecs(read(file))) {
      installs++
      assert.ok(ref !== undefined, `${file}: an install spec is untagged`)
      assert.equal(ref, "#v0.0.3", `${file}: ${ref} is not #v0.0.3`)
    }
  }
  assert.ok(installs > 0, "no guide names an install spec")
  assert.ok(installSpecs(read("README.md")).length > 0, "README.md names no install spec")
})

test("the README states the tested OpenCode range and the tested release", () => {
  const readme = read("README.md")
  assert.ok(readme.includes(">=2.4.1 <2.5.0"))
  assert.ok(readme.includes("tested on 2.4.1"))
})

test("the changelog carries the 0.0.3 section, and the package version is 0.0.3", () => {
  const changelog = read("CHANGELOG.md")
  assert.match(changelog, /^## \[0\.0\.3\] \(2026-12-07\)$/m)
  assert.equal(version, "0.0.3")
})

test("the contract pin is one tag and one commit wherever the repository names it", () => {
  const pkg = JSON.parse(read("package.json")) as { readonly devDependencies: Readonly<Record<string, string>> }
  const spec = pkg.devDependencies["@we-the-rebel-alliance/plugin-contract"] ?? ""
  const tag = /#([^#]+)$/.exec(spec)?.[1]
  assert.equal(tag, "v0.4.1")

  const lock = JSON.parse(read("package-lock.json")) as {
    readonly packages: Readonly<Record<string, { readonly version?: string; readonly resolved?: string }>>
  }
  const entry = lock.packages["node_modules/@we-the-rebel-alliance/plugin-contract"]
  assert.equal(entry?.version, "0.4.1")
  const resolved = entry?.resolved ?? ""
  assert.match(resolved, /^git\+https:\/\/github\.com\/we-the-rebel-alliance\/plugin-contract\.git#[0-9a-f]{40}$/)
  const commit = /#([0-9a-f]{40})$/.exec(resolved)?.[1]
  assert.ok(commit !== undefined)

  for (const path of ["README.md", "docs/reference/contract.md", "docs/development/testing.md", "CHANGELOG.md"]) {
    assert.ok(read(path).includes("v0.4.1"), `${path} names the tag`)
  }
  for (const path of ["README.md", "docs/reference/contract.md", "CHANGELOG.md"]) {
    assert.ok(read(path).includes(commit), `${path} names the commit`)
  }
  assert.match(read("NOTICE"), /^## @we-the-rebel-alliance\/plugin-contract 0\.4\.1 \(MIT\)$/m)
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
