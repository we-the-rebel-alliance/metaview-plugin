import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { SourceError } from "@we-the-rebel-alliance/plugin-contract/events"
import { findSource } from "@we-the-rebel-alliance/plugin-contract/manifest"
import { acceptAnswer } from "@we-the-rebel-alliance/plugin-contract/read"
import { manifest, packageName } from "../src/manifest.ts"
import { recordingBus, run, runtimeFor } from "./support/handlers.ts"

interface RecordedCase {
  readonly case: string
  readonly input: Readonly<Record<string, unknown>>
  readonly expect?: unknown
  readonly answer?: unknown
  readonly refuses?: string
}

interface Fixture {
  readonly plugin: string
  readonly namespace: string
  readonly accounts: { readonly real: boolean; readonly aliases: readonly string[] }
  readonly sources: Record<
    string,
    { readonly cases: readonly RecordedCase[]; readonly probe: { readonly input: Readonly<Record<string, unknown>>; readonly answer: unknown }; readonly snapshot?: { readonly input: Readonly<Record<string, unknown>>; readonly answer: unknown } }
  >
  readonly actions: readonly {
    readonly id: string
    readonly preview: { readonly answer: unknown }
    readonly commit: { readonly answer: unknown; readonly refused?: string }
  }[]
  readonly events: { readonly emitted: readonly string[]; readonly status: unknown }
}

const fixture = JSON.parse(readFileSync(new URL("../fixtures/conformance.json", import.meta.url), "utf8")) as Fixture
const runtime = runtimeFor()
const source = findSource(manifest, "metaview.conversations")
const recorded = fixture.sources["metaview.conversations"]
const listSource = findSource(manifest, "metaview.conversations.list")
const recordedList = fixture.sources["metaview.conversations.list"]
if (recorded === undefined) throw new Error("fixtures/conformance.json records no metaview.conversations source")
if (recordedList === undefined) throw new Error("fixtures/conformance.json records no metaview.conversations.list source")

/** The input a handler sees: register removes the account selector. */
function withoutAccount(input: Readonly<Record<string, unknown>>): { readonly account: string; readonly input: Record<string, unknown> } {
  const { account, ...rest } = input
  return { account: typeof account === "string" ? account : "work", input: rest }
}

test("the fixture is a generated synthetic double for this package and claims no real account run", () => {
  assert.equal(fixture.plugin, packageName)
  assert.equal(fixture.namespace, manifest.plugin.summary)
  assert.equal(fixture.accounts.real, false)
  assert.deepEqual(fixture.accounts.aliases, ["work", "personal"])
  assert.ok(source !== undefined)
  assert.ok(listSource !== undefined)
})

test("every recorded page is what the handlers answer today", async () => {
  for (const item of recorded.cases) {
    const { account, input } = withoutAccount(item.input)
    if (item.refuses !== undefined) {
      await assert.rejects(
        () => run(runtime, "events_list", input, account),
        (error: unknown) => error instanceof SourceError && error.message === item.refuses,
        item.case,
      )
      continue
    }
    const answer = await run(runtime, "events_list", input, account)
    assert.deepEqual(answer, item.answer, item.case)
    if (source === undefined) throw new Error("the manifest declares no metaview.conversations source")
    const accepted = acceptAnswer(source, account, answer)
    if (!accepted.ok) throw new Error(`${item.case}: ${accepted.failure.message}`)
  }
})

test("the recorded snapshot is what the handler answers today, and the table it declares accepts", async () => {
  const snapshot = recordedList.snapshot
  assert.ok(snapshot !== undefined)
  const { account, input } = withoutAccount(snapshot.input)
  const answer = await run(runtime, "conversations_list", input, account)
  assert.deepEqual(answer, snapshot.answer)
  if (listSource === undefined) throw new Error("the manifest declares no metaview.conversations.list source")
  const accepted = acceptAnswer(listSource, account, answer)
  if (!accepted.ok) throw new Error(accepted.failure.message)
  assert.equal(accepted.kind, "snapshot")
})

test("every recorded snapshot case is what the handler answers today, its refusal included", async () => {
  for (const item of recordedList.cases) {
    const { account, input } = withoutAccount(item.input)
    if (item.refuses !== undefined) {
      await assert.rejects(
        () => run(runtime, "conversations_list", input, account),
        (error: unknown) => error instanceof SourceError && error.message === item.refuses,
        item.case,
      )
      continue
    }
    assert.deepEqual(await run(runtime, "conversations_list", input, account), item.answer, item.case)
  }
})

test("the recorded probe is what the handler answers today, for either source", async () => {
  for (const entry of [recorded, recordedList]) {
    const probe = withoutAccount(entry.probe.input)
    assert.deepEqual(await run(runtime, "probe", probe.input, probe.account), entry.probe.answer)
  }
})

test("the recorded status is what the status handler answers today", async () => {
  assert.deepEqual(await run(runtime, "status", {}), fixture.events.status)
})

test("every recorded action replays: its preview answer, then its commit's answer", async () => {
  assert.deepEqual(
    fixture.actions.map((action) => action.id),
    manifest.actions.map((action) => action.id),
  )
  for (const action of fixture.actions) {
    const declared = manifest.actions.find((entry) => entry.id === action.id)
    assert.ok(declared !== undefined)
    const input = (fixture as unknown as { rpc: { inputs: Record<string, Record<string, unknown>> } }).rpc.inputs[declared.preview]
    assert.ok(input !== undefined, `${action.id} records its preview input`)
    const planned = (await run(runtime, declared.preview, input)) as Record<string, unknown>
    // The register mints the planId; a handler answers the plan itself and never one.
    assert.equal(planned["planId"], undefined)
    assert.equal(planned["method"], declared.commit)
    assert.equal(planned["trust"], "untrusted")
    // A recorded preview carries the contract's five preview fields, and never `method`.
    assert.deepEqual(
      { output: planned["output"], changes: planned["changes"], cost: planned["cost"], trust: planned["trust"] },
      action.preview.answer,
      `${action.id}'s preview`,
    )
    const bus = recordingBus()
    if (action.commit.refused !== undefined) {
      // A paid action's preview is non-executable: its commit refuses with the recorded refusal before any dispatch.
      await assert.rejects(
        () => run(runtime, declared.commit, { planId: "plan_replay" }, "work", { bus, plan: planned }),
        (error: unknown) => error instanceof Error && error.message === action.commit.refused,
        `${action.id}'s commit refuses as recorded`,
      )
      assert.equal(action.commit.answer, null, `${action.id} records no commit output when refused`)
      assert.deepEqual(bus.events, [], `${action.id}'s refused commit emits nothing`)
      continue
    }
    // A commit answers §8's `{ output, trust }` envelope, and the recorded commit is the inner output it carries.
    const committed = (await run(runtime, declared.commit, { planId: "plan_replay" }, "work", { bus, plan: planned })) as { output: unknown; trust: string }
    assert.deepEqual(Object.keys(committed).sort(), ["output", "trust"], action.id)
    assert.equal(committed.trust, "untrusted", action.id)
    assert.deepEqual(committed.output, action.commit.answer, `${action.id}'s commit`)
    assert.deepEqual(
      bus.events.map((event) => event.event),
      declared.appliesTo === undefined ? [] : ["changed"],
      `${action.id}'s commit emits changed only for a declared source`,
    )
  }
})

test("the fixture records the one bus event the plugin declares, and only the commits of a declared source emit it", () => {
  assert.deepEqual(fixture.events.emitted, ["changed"])
  assert.deepEqual(Object.keys(manifest.events), ["changed"])
  // A write that changes a declared source nudges it; one that changes neither source (a sourcing search, a job post,
  // a screening plan) nudges nothing, so a consumer is never told to re-read a source that did not change.
  assert.deepEqual(
    manifest.actions.filter((action) => action.appliesTo !== undefined).map((action) => action.id),
    ["metaview.notes", "metaview.snippet"],
  )
  for (const action of manifest.actions) {
    const recorded = fixture.actions.find((entry) => entry.id === action.id)
    assert.ok(recorded !== undefined)
    if (action.appliesTo === undefined) continue
    for (const prefix of action.appliesTo.sources) {
      assert.ok(
        manifest.sources.some((source) => source.id === prefix || source.id.startsWith(`${prefix}.`)),
        `${action.id} applies to ${prefix}, which is a declared source`,
      )
    }
  }
})
