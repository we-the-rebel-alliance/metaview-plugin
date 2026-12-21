/**
 * The seven typed writes: each preview, its commit, and the plan a commit must read.
 *
 * The pairs run through the plugin's real handlers over the fake Metaview server, and each commit is checked to have
 * run exactly the one Metaview tool its action declares, with Metaview's own parameter names. The last block proves
 * the plan a commit must read: a plan of another method, another account, or a tampered value is refused.
 */
import assert from "node:assert/strict"
import { test } from "node:test"
import { SourceError } from "@we-the-rebel-alliance/plugin-contract/events"
import { inlineOutputSchema } from "@we-the-rebel-alliance/plugin-contract/outputs"
import { RegisterError } from "@we-the-rebel-alliance/plugin-contract/register"
import { manifest } from "../src/manifest.ts"
import { fakeHost, type FakeOptions } from "./support/fake-metaview.ts"
import { callsOf, recordingBus, run, runtimeFor } from "./support/handlers.ts"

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

/** Plan with one handler, then commit that plan with the other, as the register does. */
async function planThenCommit(method: string, commit: string, input: Readonly<Record<string, unknown>>, hostOptions: FakeOptions = {}, account = "work") {
  const host = fakeHost(hostOptions)
  const runtime = runtimeFor(undefined, host)
  const events: { event: string; data: Readonly<Record<string, unknown>> }[] = []
  const bus = recordingBus(events)
  const planned = (await run(runtime, method, input, account)) as Record<string, unknown> & { planId: string; method: string }
  const answer = await run(runtime, commit, { planId: planned.planId }, account, { bus, plan: planned })
  return { answer: answer as Record<string, unknown>, planned, calls: callsOf(host), events }
}

const NOTES = { conversationId: 9001, template: "technical_role_debrief" }
const SNIPPET = { conversationId: 9001, startMs: 12_000, endMs: 40_000, title: "System design trade off", shareScope: "anyone_in_org" }
const REPORT = { name: "Technical debriefs", filters: [{ field_id: "default:start_time", operation: "after", value: { scope: "relative", value: -2_592_000 } }] }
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

test("each action's declared input and output are exactly its handlers' own schemas", async () => {
  const runtime = runtimeFor()
  const entries = {
    plan_notes: "commit_notes",
    plan_snippet: "commit_snippet",
    plan_report_create: "commit_report_create",
    plan_ai_field: "commit_ai_field",
    plan_sourcing_search: "commit_sourcing_search",
    plan_job_post_suggestion: "commit_job_post_suggestion",
    plan_screen_plan: "commit_screen_plan",
  } as const
  const { handlersFor } = await import("../src/handlers/index.ts")
  const handlers = handlersFor(runtime)
  for (const [preview, commit] of Object.entries(entries)) {
    const action = manifest.actions.find((entry) => entry.preview === preview)
    assert.ok(action !== undefined, `${preview} has an action`)
    assert.equal(action.commit, commit, preview)
    assert.deepEqual(action.input, handlers[preview as keyof typeof handlers]?.input, `${preview}'s input`)
    assert.deepEqual(action.output, handlers[commit as keyof typeof handlers]?.output, `${commit}'s output`)
    // Every titled input a person reads is a schema this package can check.
    assert.equal(inlineOutputSchema(action.input).problem, undefined, `${action.id}'s input compiles`)
    assert.equal(inlineOutputSchema(action.output).problem, undefined, `${action.id}'s output compiles`)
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
  // Metaview's own parameter names, and never a camelCase one.
  assert.deepEqual(calls[0]?.input, {
    conversation_id: 9001,
    template: "technical_role_debrief",
    rationale: "Write AI notes for one conversation because the signed-in user asked for them.",
  })
  assert.deepEqual(events, [{ event: "changed", data: { capability: "metaview.conversations", account: "work", reason: "notes" } }])
})

test("the notes pair refuses a custom template without its id, and an id without the custom template", async () => {
  const runtime = runtimeFor(undefined, fakeHost())
  assert.equal(await codeOf(() => run(runtime, "plan_notes", { conversationId: 9001, template: "custom_definition" })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_notes", { conversationId: 9001, template: "conversational", templateDefinitionId: "tpl-1" })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_notes", { conversationId: "9001" })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_notes", { conversationId: 9001, template: "invented" })), "INPUT_INVALID")
  // The preview is a dry run: it calls Metaview not at all.
  assert.deepEqual(callsOf(fakeHost()), [])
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

test("plan_report_create previews one report and commit_report_create saves it with create_report", async () => {
  const { answer, calls, events } = await planThenCommit("plan_report_create", "commit_report_create", REPORT)
  assert.equal(answer["reportId"], "rpt-created")
  assert.deepEqual(
    calls.map((call) => call.tool),
    ["create_report"],
  )
  assert.deepEqual(calls[0]?.input, {
    name: "Technical debriefs",
    filters: [{ field_id: "default:start_time", operation: "after", value: { scope: "relative", value: -2_592_000 } }],
    rationale: "Save one report for the workspace because the signed-in user asked for it.",
  })
  assert.equal(events[0]?.data["reason"], "report")
})

test("a report with no name, a filter with no value and a description over ten words are refused", async () => {
  const runtime = runtimeFor(undefined, fakeHost())
  assert.equal(await codeOf(() => run(runtime, "plan_report_create", { filters: [] })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_report_create", { name: "x", filters: [{ field_id: "a", operation: "b" }] })), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "plan_report_create", { name: "x", filters: [{ field_id: "", operation: "b", value: 1 }] })), "INPUT_INVALID")
  assert.equal(
    await codeOf(() => run(runtime, "plan_report_create", { name: "x", filters: [], description: "one two three four five six seven eight nine ten eleven" })),
    "INPUT_INVALID",
  )
  // An empty filter list is every conversation, and it is allowed.
  assert.notEqual(await codeOf(() => run(runtime, "plan_report_create", { name: "x", filters: [] })), "INPUT_INVALID")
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
  assert.equal(events[0]?.data["reason"], "field")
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

test("a plan of another method, another account or a tampered value is refused with PLAN_INVALID", async () => {
  const runtime = runtimeFor(undefined, fakeHost())
  const planned = (await run(runtime, "plan_notes", NOTES)) as Record<string, unknown> & { planId: string }

  // Another method's plan is not this commit's plan.
  assert.equal(await codeOf(() => run(runtime, "commit_notes", { planId: planned.planId }, "work", { plan: { ...planned, method: "commit_snippet" } })), "PLAN_INVALID")
  // Another account's plan is not this commit's plan.
  assert.equal(await codeOf(() => run(runtime, "commit_notes", { planId: planned.planId }, "personal", { plan: planned })), "PLAN_INVALID")
  // A plan whose values break the commit's own checks is refused before Metaview is called.
  const host = fakeHost()
  const tampered = { ...planned, output: { ...(planned["output"] as object), conversationId: "9001" } }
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
  const { answer } = await planThenCommit("plan_report_create", "commit_report_create", REPORT, { answers: { create_report: { ok: true } } })
  assert.equal(answer["created"], true)
  assert.equal(answer["reportId"], undefined)
})
