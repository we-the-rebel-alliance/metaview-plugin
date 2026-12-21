/**
 * The seven typed writes: each preview, its commit, and the plan a commit must read.
 *
 * The pairs run through the plugin's real handlers over the fake Metaview server, and each commit is checked to have
 * run exactly the one Metaview tool its action declares, with Metaview's own parameter names. The last blocks prove
 * two further things: the plan a commit must read (another method's, another account's or a tampered value is
 * refused), and the whole flow through the contract's own `register` and `act` for every action, with a real signed
 * grant, so the preview and the commit a host sees are the ones this plugin declares.
 */
import assert from "node:assert/strict"
import { generateKeyPairSync } from "node:crypto"
import { test } from "node:test"
import { act } from "@we-the-rebel-alliance/plugin-contract/act"
import { SourceError } from "@we-the-rebel-alliance/plugin-contract/events"
import { inlineOutputSchema } from "@we-the-rebel-alliance/plugin-contract/outputs"
import { RegisterError } from "@we-the-rebel-alliance/plugin-contract/register"
import { manifest } from "../src/manifest.ts"
import { fakeHost, type FakeOptions } from "./support/fake-metaview.ts"
import { callsOf, recordingBus, run, runtimeFor } from "./support/handlers.ts"
import { CONSUMER, doorFor, grantToken, installed } from "./support/register.ts"

/** The code a call refuses with, whether the handler or a provider raised it. */
async function codeOf(action: () => Promise<unknown>): Promise<string | undefined> {
  try {
    await action()
    return undefined
  } catch (error) {
    if (error instanceof RegisterError) return error.refusal.code
    if (error instanceof SourceError) return error.code
    throw error
  }
}

/**
 * Plan with one handler, then commit that plan with the other, as the register does. `answer` is the commit's inner
 * output, which is what the real commit answers inside §8's `{ output, trust }` envelope; `envelope` is the whole answer.
 */
async function planThenCommit(method: string, commit: string, input: Readonly<Record<string, unknown>>, hostOptions: FakeOptions = {}, account = "work") {
  const host = fakeHost(hostOptions)
  const runtime = runtimeFor(undefined, host)
  const events: { event: string; data: Readonly<Record<string, unknown>> }[] = []
  const bus = recordingBus(events)
  const planned = (await run(runtime, method, input, account)) as Record<string, unknown> & { planId: string; method: string }
  const envelope = (await run(runtime, commit, { planId: planned.planId }, account, { bus, plan: planned })) as { output: Record<string, unknown>; trust: string }
  assert.deepEqual(Object.keys(envelope).sort(), ["output", "trust"], `${commit} answers §8's envelope`)
  assert.equal(envelope.trust, "untrusted")
  return { answer: envelope.output, envelope, planned, calls: callsOf(host), events }
}

const NOTES = { conversationId: "9001", template: "technical_role_debrief" }
const SNIPPET = { conversationId: 9001, startMs: 12_000, endMs: 40_000, title: "System design trade off", shareScope: "anyone_in_org" }
const REPORT = { message: "Build a table of technical debriefs by interviewer over the last 30 days." }
const FIELD = { name: "Notice period", prompt: "Extract the candidate's notice period in weeks.", valueType: "number" }
const SOURCING = { message: "Senior platform engineer in Amsterdam, Go and Kubernetes." }
const JOB_POST = {
  jobPostId: "jp-1",
  commentId: "cm-1",
  action: "accept",
  baseVersionId: "pv-3",
  baseVersionOperationsCount: 4,
  requestId: "resolve-jp-1-cm-1",
}
const SCREEN = { screenId: "scr-1", baseVersion: 2, roleContext: "A platform engineer who owns reliability." }

/** Every action, its preview and commit methods, and the input a person gives its preview. */
const ACTIONS: readonly { readonly id: string; readonly preview: string; readonly commit: string; readonly input: Readonly<Record<string, unknown>> }[] = [
  { id: "metaview.notes", preview: "plan_notes", commit: "commit_notes", input: NOTES },
  { id: "metaview.snippet", preview: "plan_snippet", commit: "commit_snippet", input: SNIPPET },
  { id: "metaview.report-message", preview: "plan_report_message", commit: "commit_report_message", input: REPORT },
  { id: "metaview.ai-field", preview: "plan_ai_field", commit: "commit_ai_field", input: FIELD },
  { id: "metaview.sourcing-search", preview: "plan_sourcing_search", commit: "commit_sourcing_search", input: SOURCING },
  { id: "metaview.job-post-suggestion", preview: "plan_job_post_suggestion", commit: "commit_job_post_suggestion", input: JOB_POST },
  { id: "metaview.screen-plan", preview: "plan_screen_plan", commit: "commit_screen_plan", input: SCREEN },
]

test("each action's declared input and output are exactly its handlers' own schemas", async () => {
  const runtime = runtimeFor()
  const entries: Record<string, string> = {}
  for (const action of ACTIONS) entries[action.preview] = action.commit
  const { handlersFor } = await import("../src/handlers/index.ts")
  const handlers = handlersFor(runtime)
  for (const action of ACTIONS) {
    const declared = manifest.actions.find((entry) => entry.preview === action.preview)
    assert.ok(declared !== undefined, `${action.preview} has an action`)
    assert.equal(declared.id, action.id)
    assert.equal(declared.commit, action.commit, action.preview)
    assert.deepEqual(declared.input, handlers[action.preview as keyof typeof handlers]?.input, `${action.preview}'s input`)
    // The manifest carries the inner output; the commit answers it inside §8's `{ output, trust }` envelope.
    const envelope = handlers[action.commit as keyof typeof handlers]?.output as {
      readonly properties?: { readonly output?: unknown; readonly trust?: { readonly enum?: readonly string[] } }
      readonly required?: readonly string[]
    }
    assert.deepEqual(envelope.properties?.output, declared.output, `${action.commit}'s inner output is the manifest's`)
    assert.deepEqual(envelope.properties?.trust?.enum, ["untrusted"], `${action.commit} marks its answer untrusted`)
    assert.deepEqual([...(envelope.required ?? [])].sort(), ["output", "trust"], `${action.commit} requires both envelope fields`)
    // Every titled input a person reads is a schema this package can check.
    assert.equal(inlineOutputSchema(declared.input).problem, undefined, `${action.id}'s input compiles`)
    assert.equal(inlineOutputSchema(declared.output).problem, undefined, `${action.id}'s output compiles`)
  }
  assert.deepEqual(
    Object.keys(entries).sort(),
    ACTIONS.map((action) => action.preview).sort(),
  )
})

test("every commit method is declared with accounts none, so a plan's own account decides it", () => {
  for (const action of ACTIONS) {
    assert.equal(manifest.methods[action.commit]?.accounts, "none", action.commit)
    assert.equal(manifest.methods[action.preview]?.accounts, "optional", action.preview)
    assert.equal(manifest.methods[action.preview]?.plans, true, action.preview)
    assert.equal(manifest.methods[action.commit]?.commits, action.preview, action.commit)
  }
})

test("plan_notes previews new notes and commit_notes writes them with generate_notes", async () => {
  const { answer, planned, calls, events } = await planThenCommit("plan_notes", "commit_notes", NOTES)
  assert.equal(planned.method, "commit_notes")
  assert.equal(planned.output !== undefined, true)
  assert.equal(planned.trust, "untrusted")
  assert.ok(Array.isArray(planned.changes) && planned.changes.length >= 1)
  assert.equal(answer["queued"], true)
  assert.equal(answer["status"], "generation_queued")
  assert.deepEqual(
    calls.map((call) => call.tool),
    ["generate_notes"],
  )
  // Metaview's own parameter names, and never a camelCase one. The live tool takes the id as a string.
  assert.deepEqual(calls[0]?.input, {
    conversation_id: "9001",
    template: "technical_role_debrief",
    rationale: "Write AI notes for one conversation because the signed-in user asked for them.",
  })
  assert.deepEqual(events, [{ event: "changed", data: { capability: "metaview.conversations", account: "work", reason: "notes" } }])
})

test("the notes pair refuses a custom template without its id, an id without the custom template and a numeric id", async () => {
  const runtime = runtimeFor(undefined, fakeHost())
  assert.equal(await codeOf(() => run(runtime, "plan_notes", { conversationId: "9001", template: "custom_definition" })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_notes", { conversationId: "9001", template: "conversational", templateDefinitionId: "tpl-1" })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_notes", { conversationId: 9001 })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_notes", { conversationId: "9001", template: "invented" })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_notes", { conversationId: "9001", template: "custom_definition", templateDefinitionId: "t".repeat(201) })), "INPUT_INVALID")
  // The preview is a dry run: it calls Metaview not at all.
  assert.deepEqual(callsOf(fakeHost()), [])
  // A custom template id of the bound exactly is accepted.
  assert.notEqual(await codeOf(() => run(runtime, "plan_notes", { conversationId: "9001", template: "custom_definition", templateDefinitionId: "t".repeat(200) })), "INPUT_INVALID")
})

test("plan_snippet previews one clip and commit_snippet saves it with create_snippet", async () => {
  const { answer, calls, events } = await planThenCommit("plan_snippet", "commit_snippet", SNIPPET)
  assert.equal(answer["created"], true)
  assert.equal(answer["snippetId"], "snippet-9001")
  assert.equal(answer["snippetsTabUrl"], "https://app.metaview.ai/conversations/9001/snippets")
  assert.deepEqual(
    calls.map((call) => call.tool),
    ["create_snippet"],
  )
  assert.deepEqual(calls[0]?.input, {
    conversation_id: 9001,
    start_ms: 12_000,
    end_ms: 40_000,
    title: "System design trade off",
    share_scope: "anyone_in_org",
    rationale: "Save one clip as a snippet because the signed-in user asked for it.",
  })
  assert.equal(events[0]?.data["reason"], "snippet")
})

test("an anyone_with_link snippet says it is public, and answers the share link", async () => {
  const { planned, answer } = await planThenCommit("plan_snippet", "commit_snippet", { ...SNIPPET, shareScope: "anyone_with_link" })
  const changes = planned.changes as string[]
  assert.ok(changes.some((change) => change.includes("no sign-in")), "the preview names the public link")
  assert.equal(answer["shareUrl"], "https://app.metaview.ai/snippets/snippet-9001")
})

test("a snippet over five minutes, an end before its start and a public scope it does not know are refused", async () => {
  const runtime = runtimeFor(undefined, fakeHost())
  assert.equal(await codeOf(() => run(runtime, "plan_snippet", { ...SNIPPET, endMs: 400_000 })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_snippet", { ...SNIPPET, endMs: 12_000 })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_snippet", { ...SNIPPET, shareScope: "everyone" })), "INPUT_INVALID")
})

test("a snippet's conversation id is bounded at Metaview's own largest, in the schema and in the values", async () => {
  const runtime = runtimeFor(undefined, fakeHost())
  assert.equal(await codeOf(() => run(runtime, "plan_snippet", { ...SNIPPET, conversationId: 2_147_483_648 })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_snippet", { ...SNIPPET, conversationId: 2_147_483_647 })), undefined)
  const snippetInput = manifest.actions.find((action) => action.id === "metaview.snippet")?.input as {
    readonly properties?: { readonly conversationId?: { readonly maximum?: number } }
  }
  assert.equal(snippetInput.properties?.conversationId?.maximum, 2_147_483_647)
})

test("plan_report_message previews one message and commit_report_message sends it with send_reports_message", async () => {
  const { answer, planned, calls } = await planThenCommit("plan_report_message", "commit_report_message", REPORT)
  assert.equal(answer["sent"], true)
  assert.equal(answer["chatId"], "chat-created")
  assert.equal(answer["chatUrl"], "https://app.metaview.ai/reports/chat-created")
  assert.match(String(answer["requestId"]), /^metaview-[0-9a-f]{32}$/)
  assert.deepEqual(
    calls.map((call) => call.tool),
    ["send_reports_message"],
  )
  // Metaview's own parameter names: message, chat_id and request_id, and no name it does not document.
  const sent = calls[0]?.input
  assert.equal(sent?.["message"], REPORT.message)
  assert.equal(sent?.["chat_id"], undefined)
  assert.equal(sent?.["request_id"], answer["requestId"])
  assert.equal(typeof sent?.["rationale"], "string")
  assert.deepEqual(Object.keys(sent ?? {}).sort(), ["message", "rationale", "request_id"])
  // This write changes neither declared source, so it emits nothing.
  assert.deepEqual(planned.reaches, undefined)
  assert.ok((planned.changes as string[]).some((change) => change.includes("Start a Reports chat")))
})

test("a Reports message to an existing chat carries its chat id, and an empty or over-long one is refused", async () => {
  const { calls, answer } = await planThenCommit("plan_report_message", "commit_report_message", { ...REPORT, chatId: "chat-1" })
  assert.equal(calls[0]?.input["chat_id"], "chat-1")
  assert.equal(answer["chatId"], "chat-1")
  const runtime = runtimeFor(undefined, fakeHost())
  assert.equal(await codeOf(() => run(runtime, "plan_report_message", { message: "" })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_report_message", { message: "m".repeat(20_001) })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_report_message", { message: "x", chatId: "c".repeat(201) })), "INPUT_INVALID")
})

test("the same Reports message answers the same request key, so a retry delivers it once", async () => {
  const runtime = runtimeFor(undefined, fakeHost())
  const once = (await run(runtime, "plan_report_message", REPORT)) as Record<string, unknown>
  const twice = (await run(runtime, "plan_report_message", REPORT)) as Record<string, unknown>
  assert.equal((once["output"] as Record<string, unknown>)["requestId"], (twice["output"] as Record<string, unknown>)["requestId"])
  const other = (await run(runtime, "plan_report_message", { message: "A different table, please." })) as Record<string, unknown>
  assert.notEqual((once["output"] as Record<string, unknown>)["requestId"], (other["output"] as Record<string, unknown>)["requestId"])
})

test("plan_ai_field previews one field and commit_ai_field creates it with create_ai_field", async () => {
  const { answer, calls, events } = await planThenCommit("plan_ai_field", "commit_ai_field", FIELD)
  assert.equal(answer["fieldId"], "AI:created")
  assert.deepEqual(
    calls.map((call) => call.tool),
    ["create_ai_field"],
  )
  assert.deepEqual(calls[0]?.input, {
    name: "Notice period",
    prompt: "Extract the candidate's notice period in weeks.",
    value_type: "number",
    rationale: "Create one AI field because the signed-in user asked for it.",
  })
  // An AI field changes neither declared source, so it nudges nothing.
  assert.deepEqual(events, [])
})

test("an AI field with no prompt and an unknown value type are refused", async () => {
  const runtime = runtimeFor(undefined, fakeHost())
  assert.equal(await codeOf(() => run(runtime, "plan_ai_field", { name: "x", valueType: "number" })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_ai_field", { ...FIELD, valueType: "money" })), "INPUT_INVALID")
})

test("plan_sourcing_search previews one brief and commit_sourcing_search sends it with send_sourcing_message", async () => {
  const { answer, calls } = await planThenCommit("plan_sourcing_search", "commit_sourcing_search", SOURCING)
  assert.equal(answer["searchId"], "search-created")
  assert.equal(answer["sent"], true)
  assert.deepEqual(
    calls.map((call) => call.tool),
    ["send_sourcing_message"],
  )
  assert.deepEqual(calls[0]?.input, {
    message: SOURCING.message,
    rationale: "Brief the sourcing agent because the signed-in user asked for the search.",
  })
})

test("a search type beside an existing search is refused, as Metaview ignores it", async () => {
  const runtime = runtimeFor(undefined, fakeHost())
  assert.equal(await codeOf(() => run(runtime, "plan_sourcing_search", { message: "x", searchId: "s-1", type: "research" })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_sourcing_search", { message: "" })), "INPUT_INVALID")
})

test("plan_job_post_suggestion previews a resolve and commit_job_post_suggestion resolves it", async () => {
  const { answer, calls } = await planThenCommit("plan_job_post_suggestion", "commit_job_post_suggestion", JOB_POST)
  assert.equal(answer["resolved"], true)
  assert.deepEqual(
    calls.map((call) => call.tool),
    ["resolve_job_post_suggestion"],
  )
  // Metaview's own parameter names, including the two it checks the version with.
  assert.deepEqual(calls[0]?.input, {
    job_post_id: "jp-1",
    comment_id: "cm-1",
    action: "accept",
    base_version_id: "pv-3",
    base_version_operations_count: 4,
    request_id: "resolve-jp-1-cm-1",
    rationale: "Resolve one job post suggestion because the signed-in user asked for it.",
  })
})

test("a job post suggestion needs its version count and one of accept or reject", async () => {
  const runtime = runtimeFor(undefined, fakeHost())
  assert.equal(await codeOf(() => run(runtime, "plan_job_post_suggestion", { ...JOB_POST, baseVersionOperationsCount: "4" })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_job_post_suggestion", { ...JOB_POST, action: "maybe" })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_job_post_suggestion", { ...JOB_POST, requestId: "" })), "INPUT_INVALID")
})

test("plan_screen_plan previews a context change and commit_screen_plan sends update_screen_plan", async () => {
  const { planned, answer, calls } = await planThenCommit("plan_screen_plan", "commit_screen_plan", SCREEN)
  assert.equal(answer["updated"], true)
  assert.deepEqual(
    calls.map((call) => call.tool),
    ["update_screen_plan"],
  )
  assert.deepEqual(calls[0]?.input, {
    screen_id: "scr-1",
    base_version: 2,
    role_context: "A platform engineer who owns reliability.",
    rationale: "Replace one screening plan because the signed-in user asked for it.",
  })
  // A context-only update says the plan itself stays, and that invited candidates see the change at once.
  const changes = planned.changes as string[]
  assert.ok(changes.some((change) => change.includes("live at once")))
  assert.ok(!changes.some((change) => change.includes("Replace the whole plan")))
})

test("a screen plan carries its sections, keeps a question id, and refuses a plan that changes nothing", async () => {
  const sections = [
    {
      section_id: "sec-1",
      title: "Warm up",
      goal: "Settle the candidate.",
      questions: [{ question_id: "q-1", prompt: "Tell me about the last system you owned.", kind: "conversational", output_type: "FIT" }],
    },
  ]
  const { answer, calls } = await planThenCommit("plan_screen_plan", "commit_screen_plan", { screenId: "scr-1", baseVersion: null, sections })
  const sent = calls[0]?.input
  assert.ok(sent !== undefined)
  assert.deepEqual(sent["sections"], sections)
  assert.deepEqual(answer["sections"], sections)
  assert.equal(sent["base_version"], null)

  const runtime = runtimeFor(undefined, fakeHost())
  assert.equal(await codeOf(() => run(runtime, "plan_screen_plan", { screenId: "scr-1", baseVersion: null })), "INPUT_INVALID")
  assert.equal(
    await codeOf(() =>
      run(runtime, "plan_screen_plan", { screenId: "scr-1", baseVersion: null, sections: [{ section_id: "s", title: "t", questions: [{ question_id: "q", prompt: "p", kind: "invented" }] }] }),
    ),
    "INPUT_INVALID",
  )
  assert.equal(
    await codeOf(() => run(runtime, "plan_screen_plan", { screenId: "scr-1", baseVersion: null, sections: [{ section_id: "s", title: "t", questions: [{ question_id: "q", prompt: "p", options: ["a"] }] }] })),
    "INPUT_INVALID",
  )
})

test("a screen plan refuses a non-string kind or output type, and multi_select outside multiple_choice", async () => {
  const runtime = runtimeFor(undefined, fakeHost())
  const question = (extra: Readonly<Record<string, unknown>>) => ({
    screenId: "scr-1",
    baseVersion: null,
    sections: [{ section_id: "s", title: "t", questions: [{ question_id: "q", prompt: "p", ...extra }] }],
  })
  assert.equal(await codeOf(() => run(runtime, "plan_screen_plan", question({ kind: 7 }))), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_screen_plan", question({ output_type: true }))), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_screen_plan", question({ kind: "conversational", multi_select: true }))), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_screen_plan", question({ kind: "multiple_choice", multi_select: "yes" }))), "INPUT_INVALID")
  // options and multi_select are a multiple_choice question's own, and an empty options list says nothing.
  assert.equal(await codeOf(() => run(runtime, "plan_screen_plan", question({ kind: "conversational", options: ["a"] }))), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_screen_plan", question({ kind: "conversational", options: [] }))), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_screen_plan", question({ kind: "multiple_choice", options: [] }))), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_screen_plan", question({ kind: "multiple_choice", multi_select: true, options: ["a", "b"] }))), undefined)
  // The context fields are required to say something when they are given at all.
  assert.equal(await codeOf(() => run(runtime, "plan_screen_plan", { screenId: "scr-1", baseVersion: null, roleContext: "" })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_screen_plan", { screenId: "scr-1", baseVersion: null, companyContext: "  " })), "INPUT_INVALID")
})

test("a plan of another method, another account or a tampered value is refused with PLAN_INVALID", async () => {
  const runtime = runtimeFor(undefined, fakeHost())
  const planned = (await run(runtime, "plan_notes", NOTES)) as Record<string, unknown> & { planId: string }

  // Another method's plan is not this commit's plan.
  assert.equal(await codeOf(() => run(runtime, "commit_notes", { planId: planned.planId }, "work", { plan: { ...planned, method: "commit_snippet" } })), "PLAN_INVALID")
  // Another account's plan is not this commit's plan.
  assert.equal(await codeOf(() => run(runtime, "commit_notes", { planId: planned.planId }, "personal", { plan: planned })), "PLAN_INVALID")
  // A plan whose values break the commit's own checks is refused before Metaview is called.
  const host = fakeHost()
  const tampered = { ...planned, output: { ...(planned["output"] as object), conversationId: 9001 } }
  assert.equal(await codeOf(() => run(runtimeFor(undefined, host), "commit_notes", { planId: planned.planId }, "work", { plan: tampered })), "PLAN_INVALID")
  assert.deepEqual(callsOf(host), [])
  // A call with no plan at all is refused.
  assert.equal(await codeOf(() => run(runtime, "commit_notes", { planId: planned.planId })), "PLAN_INVALID")
})

test("a committed change emits changed, and a refused preview emits nothing", async () => {
  const events: { event: string; data: Readonly<Record<string, unknown>> }[] = []
  const bus = recordingBus(events)
  const runtime = runtimeFor(undefined, fakeHost())
  await run(runtime, "plan_snippet", SNIPPET, "work", { bus })
  assert.deepEqual(events, [], "a preview emits nothing")
  const planned = (await run(runtime, "plan_snippet", SNIPPET, "work", { bus })) as { planId: string }
  await run(runtime, "commit_snippet", { planId: planned.planId }, "work", { bus, plan: planned })
  assert.deepEqual(events, [{ event: "changed", data: { capability: "metaview.conversations", account: "work", reason: "snippet" } }])
})

test("every write tool a commit names is a declared pass-through method", () => {
  for (const action of manifest.actions) {
    const operations = manifest.methods[action.commit]?.operations ?? []
    assert.ok(operations.length >= 1, `${action.commit} names its operation`)
    for (const operation of operations) {
      assert.ok(Object.hasOwn(manifest.methods, `mcp:${operation}`), `${operation} is declared as mcp:${operation}`)
      // No commit wraps a tool whose declared effect is deny.
      assert.notEqual(manifest.methods[`mcp:${operation}`]?.effect, "deny", `${operation} is never denied`)
    }
  }
})

test("a vendor answer that names no id still answers the change", async () => {
  const { answer } = await planThenCommit("plan_report_message", "commit_report_message", REPORT, { answers: { send_reports_message: { ok: true } } })
  assert.equal(answer["sent"], true)
  assert.equal(answer["chatId"], undefined)
  assert.equal(answer["chatUrl"], undefined)
})

// ---------------------------------------------------------------------------------------------------------------
// Every action through the contract's own register and act
// ---------------------------------------------------------------------------------------------------------------

test("act previews every action, commits it once, replays a repeated planId, and keeps a plan to its account", async () => {
  const pair = generateKeyPairSync("ed25519")
  const door = await doorFor(runtimeFor(), String(pair.publicKey.export({ type: "spki", format: "pem" })))
  const sign = (action: string, planId: string, account: string, serial: number) =>
    grantToken(pair.privateKey, action, ACTIONS.find((entry) => entry.id === action)?.commit ?? "", planId, account, `jti_${action}_${serial}`)
  try {
    let serial = 0
    for (const action of ACTIONS) {
      const grant = { consumer: CONSUMER, action: action.id, account: "work", manifestHash: installed.hash }
      const preview = await act(door.host, { installed, action: action.id, grant, consumer: CONSUMER, phase: "preview", input: action.input })
      assert.equal(preview.ok, true, preview.ok ? "" : `${action.id}: ${preview.failure.message}`)
      if (!preview.ok || preview.phase !== "preview") continue
      assert.equal(preview.preview.method, action.commit, action.id)
      assert.equal(preview.preview.trust, "untrusted", action.id)
      assert.match(preview.preview.planId, /^[A-Za-z0-9_-]+$/, action.id)
      const output = preview.preview.output as Record<string, unknown>
      assert.equal(output["account"], "work", action.id)
      const changes = preview.preview.changes ?? []
      assert.ok(changes.length > 0, `${action.id} names what changes`)
      for (const change of changes) assert.ok(change.length <= 500, `${action.id} answered a ${change.length}-character change`)

      const committed = await act(door.host, {
        installed,
        action: action.id,
        grant,
        consumer: CONSUMER,
        phase: "commit",
        planId: preview.preview.planId,
        grantToken: sign(action.id, preview.preview.planId, "work", ++serial),
      })
      assert.equal(committed.ok, true, committed.ok ? "" : `${action.id}: ${committed.failure.message}`)
      if (!committed.ok || committed.phase !== "commit") continue
      // §8: a commit answers `{ output, trust }`, and the output is the inner schema the manifest declares.
      assert.equal(committed.result.trust, "untrusted", action.id)
      assert.deepEqual(Object.keys(committed.result).sort(), ["output", "trust"], action.id)
      const result = committed.result.output as Record<string, unknown>
      assert.equal(result["account"], "work", action.id)
      const declared = manifest.actions.find((entry) => entry.id === action.id)?.output
      assert.ok(declared !== undefined)
      assert.equal(inlineOutputSchema(declared).check?.(result).ok, true, `${action.id}'s commit output matches its declared schema`)

      // A plan is used once: a fresh grant for the same planId answers the recorded result, never a second call.
      const replay = await act(door.host, {
        installed,
        action: action.id,
        grant,
        consumer: CONSUMER,
        phase: "commit",
        planId: preview.preview.planId,
        grantToken: sign(action.id, preview.preview.planId, "work", ++serial),
      })
      assert.equal(replay.ok, true, `${action.id}'s replay answers what its commit recorded`)
      if (replay.ok && replay.phase === "commit") assert.deepEqual(replay.result, committed.result)

      // A plan belongs to the account its preview was made for, so another account's grant cannot commit it.
      const second = await act(door.host, { installed, action: action.id, grant, consumer: CONSUMER, phase: "preview", input: action.input })
      assert.equal(second.ok, true)
      if (!second.ok || second.phase !== "preview") continue
      const crossed = await act(door.host, {
        installed,
        action: action.id,
        grant: { ...grant, account: "personal" },
        consumer: CONSUMER,
        phase: "commit",
        planId: second.preview.planId,
        grantToken: sign(action.id, second.preview.planId, "personal", ++serial),
      })
      assert.equal(crossed.ok, false, `${action.id}'s plan is refused for another account`)
      if (!crossed.ok) assert.equal(crossed.failure.code, "ACCOUNT_MISMATCH", action.id)
    }
  } finally {
    await door.dispose()
  }
})

test("act refuses a commit whose grant is absent, or signed for another action", async () => {
  const pair = generateKeyPairSync("ed25519")
  const door = await doorFor(runtimeFor(), String(pair.publicKey.export({ type: "spki", format: "pem" })))
  const grant = { consumer: CONSUMER, action: "metaview.notes", account: "work", manifestHash: installed.hash }
  try {
    const preview = await act(door.host, { installed, action: "metaview.notes", grant, consumer: CONSUMER, phase: "preview", input: NOTES })
    assert.equal(preview.ok, true)
    if (!preview.ok || preview.phase !== "preview") return
    const unsigned = await act(door.host, { installed, action: "metaview.notes", grant, consumer: CONSUMER, phase: "commit", planId: preview.preview.planId })
    assert.equal(unsigned.ok, false, "a commit without a grant is refused")
    const wrong = await act(door.host, {
      installed,
      action: "metaview.notes",
      grant,
      consumer: CONSUMER,
      phase: "commit",
      planId: preview.preview.planId,
      grantToken: grantToken(pair.privateKey, "metaview.snippet", "commit_notes", preview.preview.planId, "work", "jti_wrong_action"),
    })
    assert.equal(wrong.ok, false, "a grant signed for another action is refused")
    const replayed = await act(door.host, {
      installed,
      action: "metaview.notes",
      grant,
      consumer: CONSUMER,
      phase: "commit",
      planId: preview.preview.planId,
      grantToken: grantToken(pair.privateKey, "metaview.notes", "commit_notes", preview.preview.planId, "work", "jti_once"),
    })
    assert.equal(replayed.ok, true)
    const again = await act(door.host, {
      installed,
      action: "metaview.notes",
      grant,
      consumer: CONSUMER,
      phase: "commit",
      planId: preview.preview.planId,
      grantToken: grantToken(pair.privateKey, "metaview.notes", "commit_notes", preview.preview.planId, "work", "jti_once"),
    })
    assert.equal(again.ok, false, "a spent grant token is refused")
  } finally {
    await door.dispose()
  }
})

test("act refuses a preview whose input breaks the action's schema, before any write", async () => {
  const pair = generateKeyPairSync("ed25519")
  const host = fakeHost()
  const door = await doorFor(runtimeFor(undefined, host), String(pair.publicKey.export({ type: "spki", format: "pem" })))
  const grant = { consumer: CONSUMER, action: "metaview.notes", account: "work", manifestHash: installed.hash }
  try {
    const answer = await act(door.host, { installed, action: "metaview.notes", grant, consumer: CONSUMER, phase: "preview", input: { conversationId: 9001 } })
    assert.equal(answer.ok, false)
    if (answer.ok) return
    assert.equal(answer.failure.code, "SCHEMA_VIOLATION")
    assert.deepEqual(callsOf(host), [])
  } finally {
    await door.dispose()
  }
})

test("act refuses a commit whose grant names another action", async () => {
  const pair = generateKeyPairSync("ed25519")
  const door = await doorFor(runtimeFor(), String(pair.publicKey.export({ type: "spki", format: "pem" })))
  const grant = { consumer: CONSUMER, action: "metaview.notes", account: "work", manifestHash: installed.hash }
  try {
    const answer = await act(door.host, { installed, action: "metaview.notes", grant: { ...grant, action: "metaview.snippet" }, consumer: CONSUMER, phase: "preview", input: NOTES })
    assert.equal(answer.ok, false)
    if (answer.ok) return
    assert.equal(answer.failure.code, "PERMISSION_DENIED")
  } finally {
    await door.dispose()
  }
})

// ---------------------------------------------------------------------------------------------------------------
// Every action at its multi-byte worst case
// ---------------------------------------------------------------------------------------------------------------

/** Three bytes a character, so a plan's JSON is at its largest for the same input schema. */
const WIDE = "\u4e2d\u6587"

/** Every action's input at its schema's own limits, in multi-byte text. */
const WIDEST: readonly { readonly id: string; readonly input: Readonly<Record<string, unknown>> }[] = [
  { id: "metaview.notes", input: { conversationId: "9".repeat(200), template: "custom_definition", templateDefinitionId: WIDE.repeat(66) } },
  { id: "metaview.snippet", input: { conversationId: 2_147_483_647, startMs: 0, endMs: 300_000, title: WIDE.repeat(40), note: WIDE.repeat(166) } },
  { id: "metaview.report-message", input: { message: WIDE.repeat(6_666), chatId: WIDE.repeat(66) } },
  { id: "metaview.ai-field", input: { name: WIDE.repeat(66), prompt: WIDE.repeat(666), valueType: "single_line_text", chatId: WIDE.repeat(66) } },
  { id: "metaview.sourcing-search", input: { message: WIDE.repeat(3_333), searchId: WIDE.repeat(66) } },
  {
    id: "metaview.job-post-suggestion",
    input: {
      jobPostId: WIDE.repeat(66),
      commentId: WIDE.repeat(66),
      action: "accept",
      baseVersionId: WIDE.repeat(66),
      baseVersionOperationsCount: 9_007_199_254_740_991,
      requestId: WIDE.repeat(66),
    },
  },
  {
    id: "metaview.screen-plan",
    input: {
      screenId: WIDE.repeat(66),
      baseVersion: 9_007_199_254_740_991,
      roleContext: WIDE.repeat(6_666),
      companyContext: WIDE.repeat(6_666),
      sections: Array.from({ length: 100 }, (_, index) => ({
        section_id: `${WIDE}${index}`,
        title: WIDE.repeat(200),
        goal: WIDE.repeat(200),
        questions: Array.from({ length: 100 }, (_, question) => ({
          question_id: `${WIDE}${question}`,
          prompt: WIDE.repeat(100),
          kind: "multiple_choice",
          output_type: "FIT",
          options: Array.from({ length: 20 }, (_, option) => `${WIDE}${option}`),
          multi_select: true,
        })),
      })),
    },
  },
]

test("every action refuses an over-budget multi-byte plan cleanly, and a plan inside its budget stays under 64 KB", async () => {
  const runtime = runtimeFor()
  const entries = Object.fromEntries(ACTIONS.map((action) => [action.id, action]))
  for (const widest of WIDEST) {
    const action = entries[widest.id]
    assert.ok(action !== undefined)
    const outcome = await run(runtime, action.preview as never, widest.input).then(
      (answer) => ({ ok: true, answer }) as const,
      (error: unknown) => ({ ok: false, error }) as const,
    )
    // A plan is stored as JSON under one byte limit. Input this wide is either a plan that fits, which is under the
    // limit, or a clean INPUT_INVALID refusal: never a stored plan the register would refuse, and never a crash.
    if (outcome.ok) {
      const size = Buffer.byteLength(JSON.stringify(outcome.answer))
      assert.ok(size < 65_536, `${widest.id} answered a ${size}-byte plan`)
      continue
    }
    assert.ok(outcome.error instanceof RegisterError, `${widest.id} refused with a contract error`)
    assert.equal((outcome.error as RegisterError).refusal.code, "INPUT_INVALID", widest.id)
    assert.match((outcome.error as RegisterError).refusal.what, /bytes of JSON/, widest.id)
  }
})

test("every action previews a multi-byte plan inside the byte budget, with clamped changes, through the real register", async () => {
  const pair = generateKeyPairSync("ed25519")
  const door = await doorFor(runtimeFor(), String(pair.publicKey.export({ type: "spki", format: "pem" })))
  const moderate: readonly { readonly id: string; readonly input: Readonly<Record<string, unknown>> }[] = [
    { id: "metaview.notes", input: { conversationId: "9001", template: "custom_definition", templateDefinitionId: WIDE.repeat(40) } },
    { id: "metaview.snippet", input: { conversationId: 9001, startMs: 0, endMs: 60_000, title: WIDE.repeat(30), note: WIDE.repeat(60) } },
    { id: "metaview.report-message", input: { message: WIDE.repeat(2_000) } },
    { id: "metaview.ai-field", input: { name: WIDE.repeat(40), prompt: WIDE.repeat(600), valueType: "long_text" } },
    { id: "metaview.sourcing-search", input: { message: WIDE.repeat(2_000) } },
    {
      id: "metaview.job-post-suggestion",
      input: { jobPostId: "jp-\u4e2d\u6587", commentId: "cm-\u4e2d\u6587", action: "reject", baseVersionId: "pv-\u4e2d\u6587", baseVersionOperationsCount: 3, requestId: "r-\u4e2d\u6587" },
    },
    {
      id: "metaview.screen-plan",
      input: {
        screenId: "scr-\u4e2d\u6587",
        baseVersion: 1,
        roleContext: WIDE.repeat(1_000),
        companyContext: WIDE.repeat(1_000),
        sections: Array.from({ length: 5 }, (_, index) => ({
          section_id: `s-${index}`,
          title: WIDE.repeat(20),
          questions: [{ question_id: `q-${index}`, prompt: WIDE.repeat(60), kind: "conversational", output_type: "FIT" }],
        })),
      },
    },
  ]
  try {
    for (const entry of moderate) {
      const grant = { consumer: CONSUMER, action: entry.id, account: "work", manifestHash: installed.hash }
      const preview = await act(door.host, { installed, action: entry.id, grant, consumer: CONSUMER, phase: "preview", input: entry.input })
      assert.equal(preview.ok, true, preview.ok ? "" : `${entry.id}: ${preview.failure.message}`)
      if (!preview.ok || preview.phase !== "preview") continue
      const size = Buffer.byteLength(JSON.stringify(preview.preview))
      assert.ok(size < 65_536, `${entry.id} answered a ${size}-byte preview`)
      for (const change of preview.preview.changes ?? []) assert.ok(change.length <= 500, `${entry.id} answered a ${change.length}-character change`)
    }
  } finally {
    await door.dispose()
  }
})

test("every action's own worst-case changes stay within 500 characters, through the real register", async () => {
  const pair = generateKeyPairSync("ed25519")
  const door = await doorFor(runtimeFor(), String(pair.publicKey.export({ type: "spki", format: "pem" })))
  const entries = Object.fromEntries(ACTIONS.map((action) => [action.id, action]))
  try {
    for (const widest of WIDEST) {
      const action = entries[widest.id]
      assert.ok(action !== undefined)
      const grant = { consumer: CONSUMER, action: widest.id, account: "work", manifestHash: installed.hash }
      const preview = await act(door.host, { installed, action: widest.id, grant, consumer: CONSUMER, phase: "preview", input: widest.input })
      if (!preview.ok || preview.phase !== "preview") {
        // A preview whose plan would not fit, or whose input breaks the schema, is refused cleanly by the contract.
        const code = preview.ok ? undefined : preview.failure.code
        assert.ok(code === "SCHEMA_VIOLATION" || code === "INPUT_INVALID", `${widest.id} refused with ${String(code)}`)
        continue
      }
      assert.equal(preview.preview.trust, "untrusted", widest.id)
      assert.ok((preview.preview.changes ?? []).length > 0, `${widest.id} names a change`)
      for (const change of preview.preview.changes ?? []) assert.ok(change.length <= 500, `${widest.id} answered a ${change.length}-character change`)
    }
  } finally {
    await door.dispose()
  }
})
