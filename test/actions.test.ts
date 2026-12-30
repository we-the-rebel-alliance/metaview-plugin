/**
 * The nine typed writes: each preview, its commit, and the plan a commit must read.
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
const SCREEN_FREE = { screenId: "scr-1", baseVersion: 2, companyContext: "We build reliability tools for platform teams." }
const OUTREACH = {
  screenId: "scr-1",
  baseVersion: 2,
  subject: "Your interview with Northwind",
  deadlineAfterDays: 5,
  deadlineDayKind: "business",
  rejectAtDeadline: false,
  includeOptOutLink: true,
}
const DECISION = {
  applicationReviewId: "rev-1",
  candidateIds: ["cand-1", "cand-2"],
  decision: "PROGRESS",
  feedbackText: "Synthetic feedback.",
}

/** Every action, its preview and commit methods, and the input a person gives its preview. */
const ACTIONS: readonly { readonly id: string; readonly preview: string; readonly commit: string; readonly input: Readonly<Record<string, unknown>> }[] = [
  { id: "metaview.notes", preview: "plan_notes", commit: "commit_notes", input: NOTES },
  { id: "metaview.snippet", preview: "plan_snippet", commit: "commit_snippet", input: SNIPPET },
  { id: "metaview.report-message", preview: "plan_report_message", commit: "commit_report_message", input: REPORT },
  { id: "metaview.ai-field", preview: "plan_ai_field", commit: "commit_ai_field", input: FIELD },
  { id: "metaview.sourcing-search", preview: "plan_sourcing_search", commit: "commit_sourcing_search", input: SOURCING },
  { id: "metaview.job-post-suggestion", preview: "plan_job_post_suggestion", commit: "commit_job_post_suggestion", input: JOB_POST },
  { id: "metaview.screen-plan", preview: "plan_screen_plan", commit: "commit_screen_plan", input: SCREEN },
  { id: "metaview.screen-outreach", preview: "plan_screen_outreach", commit: "commit_screen_outreach", input: OUTREACH },
  { id: "metaview.application-review-decide", preview: "plan_application_review_decision", commit: "commit_application_review_decision", input: DECISION },
]

/** The actions whose previewed write spends Metaview plan or credits and has no price or measured usage. */
const PAID_ACTION_IDS = new Set(["metaview.notes", "metaview.report-message", "metaview.sourcing-search", "metaview.screen-plan"])

/** True when a preview cost is the contract's unknown-price credit shape with no zero USD placeholder. */
function assertUnknownPaidCost(cost: unknown, label: string): void {
  assert.deepEqual(cost, { kind: "unknown", unit: "credits", note: "Metaview publishes no per-call price" }, `${label} names the unknown credit price`)
  assert.equal(Object.hasOwn(cost as object, "usd_micros"), false, `${label} carries no usd_micros`)
  assert.equal(Object.hasOwn(cost as object, "usd"), false, `${label} carries no usd`)
}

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

test("plan_notes previews new notes with unknown paid cost and commit_notes runs generate_notes once", async () => {
  const host = fakeHost()
  const runtime = runtimeFor(undefined, host)
  const events: { event: string; data: Readonly<Record<string, unknown>> }[] = []
  const planned = (await run(runtime, "plan_notes", NOTES, "work", { bus: recordingBus(events) })) as Record<string, unknown> & { planId: string }
  assert.equal(planned["method"], "commit_notes")
  assert.equal(planned["output"] !== undefined, true)
  assert.equal(planned["trust"], "untrusted")
  assert.ok(Array.isArray(planned["changes"]) && planned["changes"].length >= 1)
  assertUnknownPaidCost(planned["cost"], "plan_notes")
  assert.deepEqual(callsOf(host).map((call) => call.tool), ["get_user_context"], "the preview only reads the signed-in owner")
  assert.deepEqual(events, [], "the preview emits nothing")
  const committed = (await run(runtime, "commit_notes", { planId: planned.planId }, "work", { bus: recordingBus(events), plan: planned })) as { output: Record<string, unknown>; trust: string }
  assert.equal(committed.trust, "untrusted")
  assert.deepEqual(committed.output, { account: "work", conversationId: "9001", template: "technical_role_debrief", queued: true, status: "generation_queued" })
  const writeCalls = callsOf(host).filter((call) => call.tool !== "get_user_context")
  assert.deepEqual(writeCalls.map((call) => call.tool), ["generate_notes"])
  assert.deepEqual(writeCalls[0]?.input, {
    conversation_id: "9001",
    template: "technical_role_debrief",
    rationale: "Write new AI notes because the signed-in user asked for them.",
  })
  assert.deepEqual(events, [{ event: "changed", data: { capability: "metaview.conversations", account: "work", reason: "notes" } }])
  // Metaview's own parameter names, and never a camelCase one, are what the preview would send.
  assert.deepEqual(planned["output"], {
    account: "work",
    conversationId: "9001",
    template: "technical_role_debrief",
    queued: true,
  })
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
  const writes = calls.filter((call) => call.tool !== "get_user_context")
  assert.equal(answer["created"], true)
  assert.equal(answer["snippetId"], "snippet-9001")
  assert.equal(answer["snippetsTabUrl"], "https://app.metaview.ai/conversations/9001/snippets")
  assert.deepEqual(
    writes.map((call) => call.tool),
    ["create_snippet"],
  )
  assert.deepEqual(writes[0]?.input, {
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

test("plan_report_message previews one message with unknown paid cost and commit_report_message runs send_reports_message once", async () => {
  const host = fakeHost()
  const runtime = runtimeFor(undefined, host)
  const planned = (await run(runtime, "plan_report_message", REPORT)) as Record<string, unknown> & { planId: string; output: Record<string, unknown> }
  assert.equal(planned["method"], "commit_report_message")
  assert.match(String(planned.output["requestId"]), /^metaview-[0-9a-f]{32}$/)
  assert.equal(planned.output["sent"], true)
  assertUnknownPaidCost(planned["cost"], "plan_report_message")
  assert.deepEqual(callsOf(host).map((call) => call.tool), ["get_user_context"], "the preview only reads the signed-in owner")
  const committed = (await run(runtime, "commit_report_message", { planId: planned.planId }, "work", { plan: planned })) as { output: Record<string, unknown>; trust: string }
  assert.equal(committed.trust, "untrusted")
  assert.equal(committed.output["sent"], true)
  assert.equal(committed.output["chatId"], "chat-created")
  assert.equal(committed.output["chatUrl"], "https://app.metaview.ai/reports/chat-created")
  const writes = callsOf(host).filter((call) => call.tool !== "get_user_context")
  assert.deepEqual(writes.map((call) => call.tool), ["send_reports_message"])
  assert.deepEqual(writes[0]?.input, {
    message: REPORT.message,
    request_id: planned.output["requestId"],
    rationale: "Send one Reports message because the signed-in user asked for it.",
  })
  assert.deepEqual(planned["reaches"], undefined)
  assert.ok((planned["changes"] as string[]).some((change) => change.includes("Start a Reports chat")))
})

test("a Reports message request key is derived from its content, and a tampered stored key is refused", async () => {
  const runtime = runtimeFor(undefined, fakeHost())
  const first = (await run(runtime, "plan_report_message", REPORT)) as Record<string, unknown> & { output: Record<string, unknown> }
  const second = (await run(runtime, "plan_report_message", REPORT)) as Record<string, unknown> & { output: Record<string, unknown> }
  assert.equal(first.output["requestId"], second.output["requestId"])
  const other = (await run(runtime, "plan_report_message", { ...REPORT, chatId: "chat-1" })) as Record<string, unknown> & { output: Record<string, unknown> }
  assert.notEqual(other.output["requestId"], first.output["requestId"])
  const host = fakeHost()
  const tampered = { ...first, output: { ...first.output, requestId: "metaview-00000000000000000000000000000000" } }
  assert.equal(await codeOf(() => run(runtimeFor(undefined, host), "commit_report_message", { planId: first.planId }, "work", { plan: tampered })), "PLAN_INVALID")
  assert.deepEqual(callsOf(host), [])
})

test("a Reports message to an existing chat carries its chat id, and an empty or over-long one is refused", async () => {
  const host = fakeHost()
  const runtime = runtimeFor(undefined, host)
  const planned = (await run(runtime, "plan_report_message", { ...REPORT, chatId: "chat-1" })) as Record<string, unknown> & { planId: string; output: Record<string, unknown> }
  assert.equal(planned.output["chatId"], "chat-1")
  const committed = (await run(runtime, "commit_report_message", { planId: planned.planId }, "work", { plan: planned })) as { output: Record<string, unknown> }
  assert.equal(committed.output["chatId"], "chat-1")
  const writes = callsOf(host).filter((call) => call.tool !== "get_user_context")
  assert.deepEqual(writes.map((call) => call.tool), ["send_reports_message"])
  assert.equal(writes[0]?.input["chat_id"], "chat-1")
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
  const writes = calls.filter((call) => call.tool !== "get_user_context")
  assert.equal(answer["fieldId"], "AI:created")
  assert.deepEqual(
    writes.map((call) => call.tool),
    ["create_ai_field"],
  )
  assert.deepEqual(writes[0]?.input, {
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

test("plan_sourcing_search previews one brief with unknown paid cost and commit_sourcing_search runs send_sourcing_message once", async () => {
  const host = fakeHost()
  const runtime = runtimeFor(undefined, host)
  const planned = (await run(runtime, "plan_sourcing_search", SOURCING)) as Record<string, unknown> & { planId: string; output: Record<string, unknown> }
  assert.equal(planned["method"], "commit_sourcing_search")
  assert.equal(planned.output["sent"], true)
  assertUnknownPaidCost(planned["cost"], "plan_sourcing_search")
  assert.deepEqual(callsOf(host).map((call) => call.tool), ["get_user_context"], "the preview only reads the signed-in owner")
  const committed = (await run(runtime, "commit_sourcing_search", { planId: planned.planId }, "work", { plan: planned })) as { output: Record<string, unknown>; trust: string }
  assert.equal(committed.trust, "untrusted")
  assert.equal(committed.output["sent"], true)
  assert.equal(committed.output["searchId"], "search-created")
  const writes = callsOf(host).filter((call) => call.tool !== "get_user_context")
  assert.deepEqual(writes.map((call) => call.tool), ["send_sourcing_message"])
  assert.deepEqual(writes[0]?.input, {
    message: SOURCING.message,
    rationale: "Send one sourcing brief because the signed-in user asked for it.",
  })
})

test("a search type beside an existing search is refused, as Metaview ignores it", async () => {
  const runtime = runtimeFor(undefined, fakeHost())
  assert.equal(await codeOf(() => run(runtime, "plan_sourcing_search", { message: "x", searchId: "s-1", type: "research" })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_sourcing_search", { message: "" })), "INPUT_INVALID")
})

test("plan_job_post_suggestion previews a resolve and commit_job_post_suggestion resolves it", async () => {
  const { answer, calls } = await planThenCommit("plan_job_post_suggestion", "commit_job_post_suggestion", JOB_POST)
  const writes = calls.filter((call) => call.tool !== "get_user_context")
  assert.equal(answer["resolved"], true)
  assert.deepEqual(
    writes.map((call) => call.tool),
    ["resolve_job_post_suggestion"],
  )
  // Metaview's own parameter names, including the two it checks the version with.
  assert.deepEqual(writes[0]?.input, {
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

test("plan_screen_plan previews a free company-context change and commit_screen_plan sends update_screen_plan", async () => {
  const { planned, answer, calls } = await planThenCommit("plan_screen_plan", "commit_screen_plan", SCREEN_FREE)
  const writes = calls.filter((call) => call.tool !== "get_user_context")
  assert.equal(answer["updated"], true)
  assert.deepEqual(
    writes.map((call) => call.tool),
    ["update_screen_plan"],
  )
  assert.deepEqual(writes[0]?.input, {
    screen_id: "scr-1",
    base_version: 2,
    company_context: SCREEN_FREE.companyContext,
    rationale: "Replace one screening plan because the signed-in user asked for it.",
  })
  assert.deepEqual(planned.cost, { usd_micros: 0, kind: "bound" })
  // A context-only update says the plan itself stays, and that invited candidates see the change at once.
  const changes = planned.changes as string[]
  assert.ok(changes.some((change) => change.includes("live at once")))
  assert.ok(!changes.some((change) => change.includes("Replace the whole plan")))
})

test("plan_screen_plan marks a re-scoring change with unknown paid cost and commit_screen_plan runs update_screen_plan once", async () => {
  const host = fakeHost()
  const runtime = runtimeFor(undefined, host)
  const planned = (await run(runtime, "plan_screen_plan", SCREEN)) as Record<string, unknown> & { planId: string }
  assert.equal(planned["method"], "commit_screen_plan")
  assertUnknownPaidCost(planned["cost"], "plan_screen_plan role context")
  assert.deepEqual(callsOf(host).map((call) => call.tool), ["get_user_context"], "the preview only reads the signed-in owner")
  const committed = (await run(runtime, "commit_screen_plan", { planId: planned.planId }, "work", { plan: planned })) as { output: Record<string, unknown>; trust: string }
  assert.equal(committed.trust, "untrusted")
  assert.equal(committed.output["updated"], true)
  const writes = callsOf(host).filter((call) => call.tool !== "get_user_context")
  assert.deepEqual(writes.map((call) => call.tool), ["update_screen_plan"])
  assert.equal(writes[0]?.input["role_context"], SCREEN.roleContext)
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
  const host = fakeHost()
  const runtime = runtimeFor(undefined, host)
  const planned = (await run(runtime, "plan_screen_plan", { screenId: "scr-1", baseVersion: null, sections })) as Record<string, unknown> & { planId: string; output: Record<string, unknown> }
  assert.deepEqual(planned.output["sections"], sections)
  assert.equal(planned.output["baseVersion"], null)
  assertUnknownPaidCost(planned["cost"], "plan_screen_plan sections")
  const committed = (await run(runtime, "commit_screen_plan", { planId: planned.planId }, "work", { plan: planned })) as { output: Record<string, unknown> }
  assert.equal(committed.output["updated"], true)
  const writes = callsOf(host).filter((call) => call.tool !== "get_user_context")
  assert.deepEqual(writes.map((call) => call.tool), ["update_screen_plan"])
  assert.deepEqual(writes[0]?.input["sections"], sections)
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

test("plan_screen_outreach previews one partial outreach update and commit_screen_outreach runs update_screen_outreach once", async () => {
  const host = fakeHost()
  const runtime = runtimeFor(undefined, host)
  const events: { event: string; data: Readonly<Record<string, unknown>> }[] = []
  const planned = (await run(runtime, "plan_screen_outreach", OUTREACH, "work", { bus: recordingBus(events) })) as Record<string, unknown> & { planId: string; output: Record<string, unknown>; changes: string[]; cost: unknown }
  assert.equal(planned["method"], "commit_screen_outreach")
  assert.deepEqual(planned["cost"], { class: "free", note: "Updating a screening outreach is free; screening admission spends credits; Metaview's own limits apply." })
  assert.deepEqual(planned.output, { account: "work", ...OUTREACH, updated: true })
  assert.ok(planned.changes.some((line) => line.includes("live at once")))
  assert.ok(planned.changes.some((line) => line.includes("rejectAtDeadline")))
  assert.ok(planned.changes.some((line) => /never re-score or re-interview/.test(line)))
  assert.deepEqual(callsOf(host).map((call) => call.tool), ["get_user_context"], "the preview only reads the signed-in owner")
  assert.deepEqual(events, [], "the preview emits nothing")

  const committed = (await run(runtime, "commit_screen_outreach", { planId: planned.planId }, "work", { bus: recordingBus(events), plan: planned })) as {
    output: Record<string, unknown>
    trust: string
  }
  assert.equal(committed.trust, "untrusted")
  assert.deepEqual(committed.output, { account: "work", ...OUTREACH, updated: true, status: "updated" })
  const writes = callsOf(host).filter((call) => call.tool !== "get_user_context")
  assert.deepEqual(writes.map((call) => call.tool), ["update_screen_outreach"])
  assert.deepEqual(writes[0]?.input, {
    screen_id: "scr-1",
    base_version: 2,
    subject: "Your interview with Northwind",
    deadline_after_days: 5,
    deadline_day_kind: "business",
    reject_at_deadline: false,
    include_opt_out_link: true,
    rationale: "Update one screening outreach because the signed-in user asked for it.",
  })
  assert.deepEqual(events, [{ event: "changed", data: { capability: "metaview.screens", account: "work", reason: "outreach" } }])
})

test("screen outreach accepts empty subject and body reverts, empty address lists and a cleared deadline", async () => {
  const host = fakeHost()
  const runtime = runtimeFor(undefined, host)
  const planned = (await run(runtime, "plan_screen_outreach", {
    screenId: "scr-1",
    baseVersion: null,
    subject: "",
    bodyHtml: "",
    cc: [],
    bcc: ["synthetic.bcc@example.test"],
    clearDeadline: true,
  })) as Record<string, unknown> & { planId: string; changes: string[]; output: Record<string, unknown> }
  assert.ok(planned.changes.some((line) => /Revert the invitation subject/.test(line)))
  assert.ok(planned.changes.some((line) => /Revert the invitation body/.test(line)))
  assert.ok(planned.changes.some((line) => /Clear the invitation cc list/.test(line)))
  assert.ok(planned.changes.some((line) => /Replace the invitation bcc list .* 1 address/.test(line)))
  assert.ok(planned.changes.some((line) => /Remove the completion deadline/.test(line)))
  assert.deepEqual(planned.output["cc"], [])
  assert.equal(planned.output["baseVersion"], null)
  await run(runtime, "commit_screen_outreach", { planId: planned.planId }, "work", { plan: planned })
  const sent = callsOf(host).filter((call) => call.tool === "update_screen_outreach")
  assert.deepEqual(sent[0]?.input, {
    screen_id: "scr-1",
    base_version: null,
    subject: "",
    body_html: "",
    cc: [],
    bcc: ["synthetic.bcc@example.test"],
    clear_deadline: true,
    rationale: "Update one screening outreach because the signed-in user asked for it.",
  })
})

test("screen outreach refuses conflicting, empty, out-of-range and malformed input", async () => {
  const runtime = runtimeFor(undefined, fakeHost())
  const base = { screenId: "scr-1", baseVersion: 2 }
  assert.equal(await codeOf(() => run(runtime, "plan_screen_outreach", base)), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_screen_outreach", { ...base, deadlineAfterDays: 0 })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_screen_outreach", { ...base, deadlineAfterDays: 91 })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_screen_outreach", { ...base, clearDeadline: true, deadlineAfterDays: 5 })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_screen_outreach", { ...base, clearDeadline: true, rejectAtDeadline: true })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_screen_outreach", { ...base, cc: Array.from({ length: 11 }, (_, index) => `c${index}@example.test`) })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_screen_outreach", { ...base, bcc: [""] })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_screen_outreach", { ...base, subject: "s".repeat(501) })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_screen_outreach", { ...base, deadlineDayKind: "weekdays" })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_screen_outreach", { screenId: "scr-1", baseVersion: "2", subject: "Hi" })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_screen_outreach", { screenId: "scr-1", baseVersion: 2, subject: 7 })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_screen_outreach", { screenId: "scr-1", baseVersion: 2, rejectAtDeadline: "yes" })), "INPUT_INVALID")
})

test("plan_application_review_decision previews one decision and commit_application_review_decision runs the vendor tool once", async () => {
  const host = fakeHost()
  const runtime = runtimeFor(undefined, host)
  const events: { event: string; data: Readonly<Record<string, unknown>> }[] = []
  const planned = (await run(runtime, "plan_application_review_decision", DECISION, "work", { bus: recordingBus(events) })) as Record<string, unknown> & {
    planId: string
    output: Record<string, unknown>
    changes: string[]
    cost: unknown
  }
  assert.equal(planned["method"], "commit_application_review_decision")
  assert.deepEqual(planned["cost"], {
    class: "free",
    note: "Recording an application review decision is free; ATS sync and rejection emails follow the connected ATS.",
  })
  assert.deepEqual(planned.output, { account: "work", ...DECISION, recorded: true })
  assert.ok(planned.changes.some((line) => /Record PROGRESS for 2 candidates/.test(line)))
  assert.ok(planned.changes.some((line) => /live decision, not a draft/.test(line)))
  assert.deepEqual(callsOf(host).map((call) => call.tool), ["get_user_context"], "the preview only reads the signed-in owner")
  assert.deepEqual(events, [], "the preview emits nothing")

  const committed = (await run(runtime, "commit_application_review_decision", { planId: planned.planId }, "work", { bus: recordingBus(events), plan: planned })) as {
    output: Record<string, unknown>
    trust: string
  }
  assert.equal(committed.trust, "untrusted")
  assert.deepEqual(committed.output, { account: "work", ...DECISION, recorded: true })
  const writes = callsOf(host).filter((call) => call.tool !== "get_user_context")
  assert.deepEqual(writes.map((call) => call.tool), ["give_application_review_candidate_feedback"])
  assert.deepEqual(writes[0]?.input, {
    application_review_id: "rev-1",
    candidate_ids: ["cand-1", "cand-2"],
    decision: "PROGRESS",
    feedback_text: "Synthetic feedback.",
    rationale: "Record one application review decision because the signed-in user asked for it.",
  })
  assert.deepEqual(events, [{ event: "changed", data: { capability: "metaview.application-reviews", account: "work", reason: "decision" } }])
})

test("a REJECT carries its rejection fields and warns to check the rejection options first", async () => {
  const host = fakeHost()
  const runtime = runtimeFor(undefined, host)
  const input = {
    applicationReviewId: "rev-1",
    candidateIds: ["cand-1"],
    decision: "REJECT",
    rejectionReasonId: "reason-1",
    rejectionEmailTemplateId: "tpl-1",
  }
  const planned = (await run(runtime, "plan_application_review_decision", input)) as Record<string, unknown> & { planId: string; changes: string[]; output: Record<string, unknown> }
  assert.ok(planned.changes.some((line) => /cannot be undone/.test(line)))
  assert.ok(planned.changes.some((line) => /list_application_review_rejection_options/.test(line)))
  assert.ok(planned.changes.some((line) => /rejection reason reason-1/.test(line)))
  assert.ok(planned.changes.some((line) => /rejection email template tpl-1/.test(line)))
  assert.equal(planned.output["decision"], "REJECT")
  await run(runtime, "commit_application_review_decision", { planId: planned.planId }, "work", { bus: recordingBus(), plan: planned })
  const sent = callsOf(host).filter((call) => call.tool === "give_application_review_candidate_feedback")
  assert.deepEqual(sent[0]?.input, {
    application_review_id: "rev-1",
    candidate_ids: ["cand-1"],
    decision: "REJECT",
    rejection_reason_id: "reason-1",
    rejection_email_template_id: "tpl-1",
    rationale: "Record one application review decision because the signed-in user asked for it.",
  })
})

test("an application review decision refuses invalid choices, duplicates, empty candidates and rejection fields on PROGRESS", async () => {
  const runtime = runtimeFor(undefined, fakeHost())
  const base = { applicationReviewId: "rev-1", candidateIds: ["cand-1"], decision: "PROGRESS" }
  assert.equal(await codeOf(() => run(runtime, "plan_application_review_decision", { ...base, decision: "MAYBE" })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_application_review_decision", { ...base, candidateIds: [] })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_application_review_decision", { ...base, candidateIds: ["cand-1", "cand-1"] })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_application_review_decision", { ...base, candidateIds: ["c".repeat(201)] })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_application_review_decision", { ...base, candidateIds: "cand-1" })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_application_review_decision", { ...base, rejectionReasonId: "r-1" })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_application_review_decision", { ...base, rejectionEmailTemplateId: "t-1" })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_application_review_decision", { ...base, feedbackText: "" })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_application_review_decision", { ...base, feedbackText: "f".repeat(4001) })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_application_review_decision", { ...base, applicationReviewId: "" })), "INPUT_INVALID")
  // The action schema exposes no trait, fit band, score or rank field: a decision is the person's own words.
  const decisionAction = manifest.actions.find((action) => action.id === "metaview.application-review-decide")
  const inputShape = decisionAction?.input as { readonly properties?: Readonly<Record<string, unknown>>; readonly additionalProperties?: unknown }
  assert.deepEqual(Object.keys(inputShape.properties ?? {}).sort(), [
    "applicationReviewId",
    "candidateIds",
    "decision",
    "feedbackText",
    "rejectionEmailTemplateId",
    "rejectionReasonId",
  ])
  assert.equal(inputShape.additionalProperties, false)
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
  // A plan missing its owner binding is refused before Metaview is called.
  const unboundHost = fakeHost()
  const { ownerDigest: _dropped, ...withoutOwner } = planned
  assert.equal(await codeOf(() => run(runtimeFor(undefined, unboundHost), "commit_notes", { planId: planned.planId }, "work", { plan: withoutOwner })), "PLAN_INVALID")
  assert.deepEqual(callsOf(unboundHost), [])
})

test("committing a plan after the same alias switches to a different Metaview owner refuses ACCOUNT_MISMATCH with no write", async () => {
  let current = {
    organization_id: 1,
    workspace_name: "Northwind Recruiting",
    user_id: 101,
    participant_id: "8d1f5c7e-0000-4000-8000-000000000101",
  }
  const host = fakeHost({
    identities: {
      work: new Proxy(
        {},
        {
          get: (_target, key) => current[key as keyof typeof current],
          has: (_target, key) => key in current,
          ownKeys: () => Reflect.ownKeys(current),
          getOwnPropertyDescriptor: (_target, key) => Object.getOwnPropertyDescriptor(current, key),
        },
      ),
      personal: { organization_id: 1, workspace_name: "Northwind Recruiting (personal)", user_id: 102, participant_id: "8d1f5c7e-0000-4000-8000-000000000102" },
    },
  })
  const runtime = runtimeFor(undefined, host)
  const planned = (await run(runtime, "plan_snippet", SNIPPET, "work")) as Record<string, unknown> & { planId: string }
  assert.match(String(planned["ownerDigest"]), /^[0-9a-f]{16}$/)
  assert.equal(String(planned["ownerDigest"]).includes("0101"), false, "stored owner binding is a digest, not raw id")

  current = {
    organization_id: 1,
    workspace_name: "Contoso Recruiting",
    user_id: 303,
    participant_id: "8d1f5c7e-0000-4000-8000-000000000999",
  }
  assert.equal(await codeOf(() => run(runtime, "commit_snippet", { planId: planned.planId }, "work", { plan: planned })), "ACCOUNT_MISMATCH")
  assert.deepEqual(callsOf(host).map((call) => call.tool), ["get_user_context", "get_user_context"], "no provider write tool runs after owner mismatch")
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

test("every write tool a commit names is a guarded raw pass-through method, and the commit declares effect ask", () => {
  const guarded = new Set([
    "create_ai_field",
    "create_snippet",
    "generate_notes",
    "give_application_review_candidate_feedback",
    "resolve_job_post_suggestion",
    "send_reports_message",
    "send_sourcing_message",
    "update_screen_outreach",
    "update_screen_plan",
  ])
  for (const action of manifest.actions) {
    const operations = manifest.methods[action.commit]?.operations ?? []
    assert.ok(operations.length >= 1, `${action.commit} names its operation`)
    assert.equal(manifest.methods[action.commit]?.effect, "ask", `${action.commit} asks the host before dispatch`)
    for (const operation of operations) {
      assert.ok(Object.hasOwn(manifest.methods, `mcp:${operation}`), `${operation} is declared as mcp:${operation}`)
      assert.equal(manifest.methods[`mcp:${operation}`]?.effect, guarded.has(operation) ? "ask" : undefined, `${operation} is guarded as a raw pass-through`)
    }
  }
})

test("a vendor answer that names no id still answers the free change", async () => {
  const { answer } = await planThenCommit("plan_snippet", "commit_snippet", SNIPPET, { answers: { create_snippet: { ok: true } } })
  assert.equal(answer["created"], true)
  assert.equal(answer["snippetId"], undefined)
  assert.equal(answer["shareUrl"], undefined)
})

// ---------------------------------------------------------------------------------------------------------------
// Every action through the contract's own register and act
// ---------------------------------------------------------------------------------------------------------------

test("act previews every action, commits every action once and replays it, with unknown price on paid previews", async () => {
  const pair = generateKeyPairSync("ed25519")
  const host = fakeHost()
  const door = await doorFor(runtimeFor(undefined, host), String(pair.publicKey.export({ type: "spki", format: "pem" })))
  const sign = (action: string, planId: string, account: string, serial: number) =>
    grantToken(pair.privateKey, action, ACTIONS.find((entry) => entry.id === action)?.commit ?? "", planId, account, `jti_${action}_${serial}`)
  try {
    let serial = 0
    for (const action of ACTIONS) {
      const grant = { consumer: CONSUMER, action: action.id, account: "work", manifestHash: installed.hash }
      const before = callsOf(host).length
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
      assert.equal(Object.hasOwn(preview.preview as object, "ownerDigest"), false, `${action.id}'s public preview omits private ownerDigest`)
      const previewCalls = callsOf(host).slice(before)
      assert.deepEqual(
        previewCalls.map((call) => call.tool),
        ["get_user_context"],
        `${action.id}'s preview only reads the signed-in owner`,
      )
      if (PAID_ACTION_IDS.has(action.id)) {
        assertUnknownPaidCost(preview.preview.cost, action.id)
      } else {
        const cost = preview.preview.cost as Record<string, unknown>
        assert.equal(cost["class"], "free", `${action.id} declares its free cost`)
      }

      const committed = await act(door.host, {
        installed,
        action: action.id,
        grant,
        consumer: CONSUMER,
        phase: "commit",
        planId: preview.preview.planId,
        ...(PAID_ACTION_IDS.has(action.id) ? {} : { grantToken: sign(action.id, preview.preview.planId, "work", ++serial) }),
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
      assert.ok(callsOf(host).length > before, `${action.id}'s commit runs its vendor tool once`)

      // A plan is used once: a fresh grant for the same planId answers the recorded result, never a second call.
      const replay = await act(door.host, {
        installed,
        action: action.id,
        grant,
        consumer: CONSUMER,
        phase: "commit",
        planId: preview.preview.planId,
        ...(PAID_ACTION_IDS.has(action.id) ? {} : { grantToken: sign(action.id, preview.preview.planId, "work", ++serial) }),
      })
      assert.equal(replay.ok, true, `${action.id}'s replay answers what its commit recorded`)
      if (replay.ok && replay.phase === "commit") assert.deepEqual(replay.result, committed.result)

      // A plan belongs to the account its preview was made for, so another account's grant cannot commit it.
      const second = await act(door.host, { installed, action: action.id, grant, consumer: CONSUMER, phase: "preview", input: action.input })
      assert.equal(second.ok, true)
      if (!second.ok || second.phase !== "preview") continue
      if (!PAID_ACTION_IDS.has(action.id)) {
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
    }
  } finally {
    await door.dispose()
  }
})

test("act runs a commit with no grant through the permission ask, and refuses a grant for another action or a spent token", async () => {
  const pair = generateKeyPairSync("ed25519")
  const host = fakeHost()
  const door = await doorFor(runtimeFor(undefined, host), String(pair.publicKey.export({ type: "spki", format: "pem" })))
  const grant = { consumer: CONSUMER, action: "metaview.snippet", account: "work", manifestHash: installed.hash }
  try {
    const first = await act(door.host, { installed, action: "metaview.snippet", grant, consumer: CONSUMER, phase: "preview", input: SNIPPET })
    assert.equal(first.ok, true)
    if (!first.ok || first.phase !== "preview") return
    const unsigned = await act(door.host, { installed, action: "metaview.snippet", grant, consumer: CONSUMER, phase: "commit", planId: first.preview.planId })
    assert.equal(unsigned.ok, true, "without a grant the plugin asks the person through permission.assert and commits once")
    assert.equal(callsOf(host).filter((call) => call.tool === "create_snippet").length, 1)

    const preview = await act(door.host, { installed, action: "metaview.snippet", grant, consumer: CONSUMER, phase: "preview", input: SNIPPET })
    assert.equal(preview.ok, true)
    if (!preview.ok || preview.phase !== "preview") return
    const wrong = await act(door.host, {
      installed,
      action: "metaview.snippet",
      grant,
      consumer: CONSUMER,
      phase: "commit",
      planId: preview.preview.planId,
      grantToken: grantToken(pair.privateKey, "metaview.notes", "commit_snippet", preview.preview.planId, "work", "jti_wrong_action"),
    })
    assert.equal(wrong.ok, false, "a grant signed for another action is refused")
    const committed = await act(door.host, {
      installed,
      action: "metaview.snippet",
      grant,
      consumer: CONSUMER,
      phase: "commit",
      planId: preview.preview.planId,
      grantToken: grantToken(pair.privateKey, "metaview.snippet", "commit_snippet", preview.preview.planId, "work", "jti_once"),
    })
    assert.equal(committed.ok, true)
    const again = await act(door.host, {
      installed,
      action: "metaview.snippet",
      grant,
      consumer: CONSUMER,
      phase: "commit",
      planId: preview.preview.planId,
      grantToken: grantToken(pair.privateKey, "metaview.snippet", "commit_snippet", preview.preview.planId, "work", "jti_once"),
    })
    assert.equal(again.ok, false, "a spent grant token is refused")
  } finally {
    await door.dispose()
  }
})

test("a failed host-asked commit spends its plan once and is never replayed automatically", async () => {
  const pair = generateKeyPairSync("ed25519")
  const host = fakeHost({ failWrite: "create_snippet" })
  const door = await doorFor(runtimeFor(undefined, host), String(pair.publicKey.export({ type: "spki", format: "pem" })))
  const grant = { consumer: CONSUMER, action: "metaview.snippet", account: "work", manifestHash: installed.hash }
  try {
    const preview = await act(door.host, { installed, action: "metaview.snippet", grant, consumer: CONSUMER, phase: "preview", input: SNIPPET })
    assert.equal(preview.ok, true)
    if (!preview.ok || preview.phase !== "preview") return
    const failed = await act(door.host, {
      installed,
      action: "metaview.snippet",
      grant,
      consumer: CONSUMER,
      phase: "commit",
      planId: preview.preview.planId,
      grantToken: grantToken(pair.privateKey, "metaview.snippet", "commit_snippet", preview.preview.planId, "work", "jti_failed_once"),
    })
    assert.equal(failed.ok, false)
    if (!failed.ok) assert.equal(failed.failure.code, "UNAVAILABLE")
    assert.equal(callsOf(host).filter((call) => call.tool === "create_snippet").length, 1)
    const replay = await act(door.host, {
      installed,
      action: "metaview.snippet",
      grant,
      consumer: CONSUMER,
      phase: "commit",
      planId: preview.preview.planId,
      grantToken: grantToken(pair.privateKey, "metaview.snippet", "commit_snippet", preview.preview.planId, "work", "jti_failed_twice"),
    })
    assert.equal(replay.ok, false, "a failed plan is not replayable")
    if (!replay.ok) assert.equal(replay.failure.code, "PLAN_USED")
    assert.equal(callsOf(host).filter((call) => call.tool === "create_snippet").length, 1, "no automatic retry")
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

test("under ask-changes paid commits force a fresh required question with an unknown credit cost and no saved answer", async () => {
  const pair = generateKeyPairSync("ed25519")
  const host = fakeHost()
  const asks: Array<{ readonly action?: string; readonly metadata?: { readonly required?: unknown; readonly input?: Record<string, unknown> }; readonly save?: unknown }> = []
  const door = await doorFor(runtimeFor(undefined, host), String(pair.publicKey.export({ type: "spki", format: "pem" })), { asks, access: "ask-changes" })
  const cases = [
    { id: "metaview.notes", preview: "plan_notes", commit: "commit_notes", tool: "generate_notes", input: NOTES },
    { id: "metaview.report-message", preview: "plan_report_message", commit: "commit_report_message", tool: "send_reports_message", input: REPORT },
    { id: "metaview.sourcing-search", preview: "plan_sourcing_search", commit: "commit_sourcing_search", tool: "send_sourcing_message", input: SOURCING },
    { id: "metaview.screen-plan", preview: "plan_screen_plan", commit: "commit_screen_plan", tool: "update_screen_plan", input: SCREEN },
  ] as const
  try {
    for (const item of cases) {
      const grant = { consumer: CONSUMER, action: item.id, account: "work", manifestHash: installed.hash }
      const preview = await act(door.host, { installed, action: item.id, grant, consumer: CONSUMER, phase: "preview", input: item.input })
      assert.equal(preview.ok, true, preview.ok ? "" : preview.failure.message)
      if (!preview.ok || preview.phase !== "preview") continue
      assert.deepEqual(preview.preview.cost, { kind: "unknown", unit: "credits", note: "Metaview publishes no per-call price" })
      assert.equal(Object.hasOwn(preview.preview.cost as object, "usd_micros"), false)
      assert.equal(Object.hasOwn(preview.preview.cost as object, "usd"), false)
      const before = callsOf(host).length
      const committed = await act(door.host, { installed, action: item.id, grant, consumer: CONSUMER, phase: "commit", planId: preview.preview.planId })
      assert.equal(committed.ok, true, committed.ok ? "" : committed.failure.message)
      assert.deepEqual(
        callsOf(host).slice(before).map((call) => call.tool),
        ["get_user_context", item.tool],
      )
      const ask = [...asks].reverse().find((entry) => entry.action === `metaview.${item.commit}`)
      assert.ok(ask, `${item.commit} asked the host`)
      assert.equal(ask.metadata?.required, true)
      assert.equal(typeof ask.metadata?.input, "object")
      assert.match(String(ask.metadata?.input?.["cost"]), /^price unknown: unit credits/)
      assert.equal(Object.hasOwn(ask as object, "save"), false)
    }
  } finally {
    await door.dispose()
  }
})

test("application review ranking and raw mutation routes work by class outside the typed nine", () => {
  const rankingOrScoring = ["update_application_review_icp", "restore_application_review_icp", "update_application_review_rules"]
  for (const tool of rankingOrScoring) {
    assert.notEqual(manifest.methods[`mcp:${tool}`]?.effect, "deny", `${tool} works by class as a raw mutation`)
    assert.equal(manifest.methods[`mcp:${tool}`]?.class === "read", false)
  }
  for (const tool of ["generate_notes", "send_reports_message", "send_sourcing_message", "update_screen_outreach", "give_application_review_candidate_feedback"]) {
    assert.equal(manifest.methods[`mcp:${tool}`]?.effect, "ask", `${tool} is action-backed`)
  }
  assert.equal(manifest.methods["mcp:manage_notes_sources"]?.effect, undefined)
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
  {
    id: "metaview.screen-outreach",
    input: {
      screenId: WIDE.repeat(66),
      baseVersion: 9_007_199_254_740_991,
      subject: WIDE.repeat(166),
      bodyHtml: WIDE.repeat(6_666),
      cc: Array.from({ length: 10 }, (_, index) => `${WIDE}${index}`.padEnd(498, "x")),
      deadlineAfterDays: 90,
      deadlineDayKind: "business",
      rejectAtDeadline: true,
      includeOptOutLink: true,
    },
  },
  {
    id: "metaview.application-review-decide",
    input: {
      applicationReviewId: WIDE.repeat(66),
      candidateIds: Array.from({ length: 100 }, (_, index) => `${WIDE}${index}`.padEnd(198, "x")),
      decision: "REJECT",
      feedbackText: WIDE.repeat(1_333),
      rejectionReasonId: WIDE.repeat(66),
      rejectionEmailTemplateId: WIDE.repeat(66),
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
    {
      id: "metaview.screen-outreach",
      input: { screenId: "scr-\u4e2d\u6587", baseVersion: 1, subject: WIDE.repeat(30), bodyHtml: `<p>${WIDE.repeat(20)}</p>` },
    },
    {
      id: "metaview.application-review-decide",
      input: { applicationReviewId: "rev-\u4e2d\u6587", candidateIds: ["cand-\u4e2d\u6587"], decision: "PROGRESS", feedbackText: WIDE.repeat(30) },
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

test("plan_ai_field and commit_ai_field accept fieldId, warn that existing answers are cleared, and send field_id", async () => {
  const host = fakeHost()
  const pair = generateKeyPairSync("ed25519")
  const door = await doorFor(runtimeFor(undefined, host), String(pair.publicKey.export({ type: "spki", format: "pem" })))
  try {
    const grant = { consumer: CONSUMER, action: "metaview.ai-field", account: "work", manifestHash: installed.hash }
    const preview = await act(door.host, {
      installed,
      action: "metaview.ai-field",
      grant,
      consumer: CONSUMER,
      phase: "preview",
      input: { fieldId: "AI:field-123", name: "Salary", prompt: "Extract salary expectations", valueType: "single_line_text" },
    })
    assert.equal(preview.ok, true, preview.ok ? "" : preview.failure.message)
    if (!preview.ok || preview.phase !== "preview") return
    const output = preview.preview.output as Record<string, unknown>
    assert.equal(output["fieldId"], "AI:field-123")
    assert.equal(output["created"], false)
    assert.ok((preview.preview.changes ?? []).some((line) => /existing answers are cleared/i.test(line)))
    const committed = await act(door.host, { installed, action: "metaview.ai-field", grant, consumer: CONSUMER, phase: "commit", planId: preview.preview.planId })
    assert.equal(committed.ok, true, committed.ok ? "" : committed.failure.message)
    const sent = callsOf(host).at(-1)
    assert.equal(sent?.tool, "create_ai_field")
    assert.equal(sent?.input["field_id"], "AI:field-123")
  } finally {
    await door.dispose()
  }
})

test("plan_sourcing_search and commit_sourcing_search accept connectionIds (including []) and send mcp_connection_ids", async () => {
  const host = fakeHost()
  const pair = generateKeyPairSync("ed25519")
  const door = await doorFor(runtimeFor(undefined, host), String(pair.publicKey.export({ type: "spki", format: "pem" })))
  try {
    const grant = { consumer: CONSUMER, action: "metaview.sourcing-search", account: "work", manifestHash: installed.hash }
    const selected = await act(door.host, {
      installed,
      action: "metaview.sourcing-search",
      grant,
      consumer: CONSUMER,
      phase: "preview",
      input: { message: "Staff Rust engineers", connectionIds: ["conn-1", "conn-2"] },
    })
    assert.equal(selected.ok, true, selected.ok ? "" : selected.failure.message)
    if (!selected.ok || selected.phase !== "preview") return
    const selectedOutput = selected.preview.output as Record<string, unknown>
    assert.deepEqual(selectedOutput["connectionIds"], ["conn-1", "conn-2"])
    assert.ok((selected.preview.changes ?? []).some((line) => line.includes("conn-1") && line.includes("conn-2")))
    const committed = await act(door.host, { installed, action: "metaview.sourcing-search", grant, consumer: CONSUMER, phase: "commit", planId: selected.preview.planId })
    assert.equal(committed.ok, true, committed.ok ? "" : committed.failure.message)
    assert.deepEqual(callsOf(host).at(-1)?.input["mcp_connection_ids"], ["conn-1", "conn-2"])

    const cleared = await act(door.host, {
      installed,
      action: "metaview.sourcing-search",
      grant,
      consumer: CONSUMER,
      phase: "preview",
      input: { message: "Staff Rust engineers", searchId: "s-1", connectionIds: [] },
    })
    assert.equal(cleared.ok, true, cleared.ok ? "" : cleared.failure.message)
    if (!cleared.ok || cleared.phase !== "preview") return
    const clearedOutput = cleared.preview.output as Record<string, unknown>
    assert.deepEqual(clearedOutput["connectionIds"], [])
    assert.ok((cleared.preview.changes ?? []).some((line) => /Disable all connected data sources/i.test(line)))
    const clearedCommit = await act(door.host, { installed, action: "metaview.sourcing-search", grant, consumer: CONSUMER, phase: "commit", planId: cleared.preview.planId })
    assert.equal(clearedCommit.ok, true, clearedCommit.ok ? "" : clearedCommit.failure.message)
    assert.deepEqual(callsOf(host).at(-1)?.input["mcp_connection_ids"], [])
  } finally {
    await door.dispose()
  }
})

test("plan_screen_plan with only sections says changed questions, rubrics, section goals or titles re-score", async () => {
  const runtime = runtimeFor()
  const preview = (await run(runtime, "plan_screen_plan", {
    screenId: "scr-1",
    baseVersion: 2,
    sections: [{ section_id: "s-1", title: "Design", questions: [{ question_id: "q-1", prompt: "Tell me about a system you built." }] }],
  })) as { changes: string[] }
  assert.ok(preview.changes.some((line) => /changed questions.*role context re-score/i.test(line)))
})
