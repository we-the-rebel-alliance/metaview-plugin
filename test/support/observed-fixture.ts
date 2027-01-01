/**
 * Originating-kit observation helpers for the programmatic Metaview fixture tests.
 *
 * Each test process copies the exact installed contract distribution twice: one clean separate graph for genuine
 * cross-graph fixture identity, and one instrumented copy whose private `serializeSyntheticFixture` is exported only
 * inside this disposable copy. The repository dependency and its published exports stay unchanged.
 */
import { appendFileSync, cpSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import {
  createFixture,
  type MetaviewObservedFixture,
} from "../conformance/synthetic-fixture.ts"

type KitFactory = (spec: unknown) => unknown
type KitVerifier = (value: unknown) => boolean
type KitObserver = (fixture: unknown) => MetaviewObservedFixture

export interface LoadedFixtureKit {
  readonly directory: string
  readonly syntheticProviderFixture: KitFactory
  readonly isTrustedSyntheticFixture: KitVerifier
  readonly observe?: KitObserver
}

export interface FixtureKits {
  readonly clean: LoadedFixtureKit
  readonly probe: LoadedFixtureKit
}

export interface ObservedMetaviewFixture {
  readonly fixture: ReturnType<typeof createFixture>
  readonly observation: MetaviewObservedFixture
  readonly kits: FixtureKits
}

const copiedDirectories: string[] = []
let kitsPromise: Promise<FixtureKits> | undefined
let observedPromise: Promise<ObservedMetaviewFixture> | undefined

function contractDistribution(): string {
  const entry = fileURLToPath(import.meta.resolve("@we-the-rebel-alliance/plugin-contract/conformance"))
  return dirname(entry)
}

async function loadKit(instrument: boolean, label: string): Promise<LoadedFixtureKit> {
  const work = mkdtempSync(join(tmpdir(), `metaview-fixture-kit-${label}-`))
  copiedDirectories.push(work)
  const directory = join(work, "dist")
  cpSync(contractDistribution(), directory, { recursive: true })
  let observe: KitObserver | undefined
  if (instrument) {
    const chunks = join(directory, "chunks")
    const files = readdirSync(chunks)
      .filter((name) => name.endsWith(".js"))
      .map((name) => join(chunks, name))
    const entries = files.filter((file) => readFileSync(file, "utf8").includes("function serializeSyntheticFixture("))
    if (entries.length !== 1) throw new Error(`expected one serializeSyntheticFixture chunk, found ${entries.length}`)
    const entry = entries[0]
    if (entry === undefined) throw new Error("the instrumented chunk path is missing")
    appendFileSync(entry, "\nexport { serializeSyntheticFixture as observeRealFixture }\n")
    const observed = (await import(pathToFileURL(entry).href)) as { readonly observeRealFixture?: KitObserver }
    if (typeof observed.observeRealFixture !== "function") throw new Error("the instrumented kit did not export its observer")
    observe = observed.observeRealFixture
  }
  const conformance = (await import(pathToFileURL(join(directory, "conformance.js")).href)) as {
    readonly syntheticProviderFixture: KitFactory
    readonly isTrustedSyntheticFixture: KitVerifier
  }
  return {
    directory,
    syntheticProviderFixture: conformance.syntheticProviderFixture,
    isTrustedSyntheticFixture: conformance.isTrustedSyntheticFixture,
    ...(observe === undefined ? {} : { observe }),
  }
}

export function loadFixtureKits(): Promise<FixtureKits> {
  kitsPromise ??= (async () => ({
    clean: await loadKit(false, "clean"),
    probe: await loadKit(true, "probe"),
  }))()
  return kitsPromise
}

export function loadObservedFixture(): Promise<ObservedMetaviewFixture> {
  observedPromise ??= (async () => {
    const kits = await loadFixtureKits()
    const fixture = createFixture(kits.probe.syntheticProviderFixture as never)
    const observe = kits.probe.observe
    if (observe === undefined) throw new Error("the probe kit has no observer")
    const observation = observe(fixture)
    return { fixture, observation, kits }
  })()
  return observedPromise
}

export function disposeFixtureKits(): void {
  while (copiedDirectories.length > 0) {
    const directory = copiedDirectories.pop()
    if (directory !== undefined) rmSync(directory, { recursive: true, force: true })
  }
  kitsPromise = undefined
  observedPromise = undefined
}
