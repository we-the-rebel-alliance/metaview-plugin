/**
 * Deterministic v2 beta scenarios: synthetic conversations, personal classification, aggregation versus individual
 * guidance, ATS scope, confirmed changes, declined sharing and source/account mismatches. Every person and workspace
 * here is invented.
 */
import assert from "node:assert/strict"
import { generateKeyPairSync } from "node:crypto"
import { test } from "node:test"
import { act } from "@we-the-rebel-alliance/plugin-contract/act"
import { aliasesFrom, evaluate, rulesFor, serverOf, toolAction } from "@we-the-rebel-alliance/plugin-contract/access"
import { SourceError } from "@we-the-rebel-alliance/plugin-contract/events"
import { findSource } from "@we-the-rebel-alliance/plugin-contract/manifest"
import { RegisterError } from "@we-the-rebel-alliance/plugin-contract/register"
import { manifest } from "../src/manifest.ts"
import { fakeHost } from "./support/fake-metaview.ts"
import { callsOf, recordingBus, run, runtimeFor } from "./support/handlers.ts"
import { CONSUMER, doorFor, grantToken, installed } from "./support/register.ts"

async function codeOf(action: () => Promise<unknown>): Promise<string | undefined> {
  try {
    await action()
    return undefined
  } catch (error) {
    if (error instanceof SourceError) return error.code
    if (error instanceof RegisterError) return error.refusal.code
    throw error
  }
}

const SYNTHETIC_ROW = {
  id: 501,
  url: "https://app.metaview.ai/conversations/501",
  has_transcript: true,
  transcript: [{ speaker: "Synthetic Candidate One", start: 730, end: 745, text: "I led the migration." }],
  summary: "Synthetic summary text that must not leave the provider tool.",
  notes: "Synthetic AI notes.",
  scorecard: { recommendation: "Synthetic scorecard." },
  email: "synthetic.candidate@example.test",
  phone: "+15550001001",
  ats: { stage: "Synthetic stage", job: "Synthetic job" },
  fields: {
    "default:start_time": [{ value: "2026-11-18T10:15:00.000Z", label: "2026-11-18" }],
    "default:candidate": [{ value: "candidate-501", label: "Synthetic Candidate One" }],
    "default:interviewer": [{ value: "user-501", label: "Synthetic Interviewer One" }],
    "default:email": [{ value: "synthetic.candidate@example.test", label: "synthetic.candidate@example.test" }],
  },
}

test("synthetic interview metadata stays personal: extra sensitive fields never reach a page or table", async () => {
  const host = fakeHost({
    answers: {
      search_conversations: {
        conversations: [
          SYNTHETIC_ROW,
          {
            ...SYNTHETIC_ROW,
            id: 502,
            has_transcript: false,
            url: null,
            fields: {
              ...SYNTHETIC_ROW.fields,
              "default:candidate": [{ value: "candidate-502", label: "Synthetic Candidate Two" }],
            },
          },
        ],
        total_count: 2,
        has_more: false,
      },
    },
  })
  const runtime = runtimeFor(undefined, host)
  const page = (await run(runtime, "events_list", { source: "conversations", since: "2026-11-01T00:00:00.000Z" })) as {
    events: { external_id: string; text: string }[]
  }
  const table = await run(runtime, "conversations_list", { source: "conversations-list" })
  const serialised = JSON.stringify({ page, table })
  for (const leaked of [
    "Synthetic summary text",
    "Synthetic AI notes",
    "Synthetic scorecard",
    "synthetic.candidate@example.test",
    "+15550001001",
    "Synthetic stage",
    "Synthetic job",
    '"transcript"',
    '"summary"',
    '"scorecard"',
    '"email"',
    '"phone"',
    '"notes"',
    '"ats"',
  ]) {
    assert.equal(serialised.includes(leaked), false, `${leaked} leaked from provider metadata`)
  }
  assert.deepEqual(page.events.map((event) => event.external_id), ["501", "502"])
  assert.ok(page.events.every((event) => event.text === ""))
  const rows = (table as { data: { rows: Record<string, unknown>[] } }).data.rows
  assert.equal(rows[0]?.["candidate"], "Synthetic Candidate One")
  assert.equal(rows.length, 2)
  for (const source of manifest.sources) {
    assert.equal(source.private, true, `${source.id} is personal`)
    assert.equal(source.category, source.id.startsWith("metaview.conversations") ? "meeting" : "work", `${source.id} category`)
    assert.ok(source.operations.length > 0)
  }
  const accepted = findSource(manifest, "metaview.conversations")
  assert.ok(accepted !== undefined)
})

test("individual and aggregate reads keep class read, while optional paid evaluation asks first", () => {
  assert.equal(manifest.methods["mcp:search_conversations"]?.class, "read")
  assert.equal(manifest.methods["mcp:search_snippets"]?.class, "read")
  assert.equal(manifest.methods["mcp:group_conversations"]?.class, "read")
  assert.equal(manifest.methods["mcp:get_chart_data"]?.class, "read")
  assert.equal(manifest.methods["mcp:fetch_candidates"]?.class, "read")
  for (const method of ["mcp:search_conversations", "mcp:group_conversations", "mcp:get_chart_data"]) {
    assert.equal(manifest.methods[method]?.effect, "ask", `${method} asks because it can generate summaries or evaluate AI fields`)
  }
  for (const method of ["mcp:search_snippets", "mcp:fetch_candidates", "mcp:get_platform_credits", "mcp:get_report", "mcp:list_fields"]) {
    assert.equal(manifest.methods[method]?.class, "read")
    assert.equal(manifest.methods[method]?.effect, undefined, `${method} is a passive read of stored data or metadata`)
  }
  for (const method of ["mcp:search_conversations", "mcp:search_snippets", "mcp:group_conversations", "mcp:get_chart_data", "mcp:fetch_candidates"]) {
    const item = manifest.methods[method]
    assert.equal(item?.commits, undefined, `${method} commits nothing`)
    assert.equal(item?.plans, undefined, `${method} plans nothing`)
  }
})

test("the feed keeps whole-source and report scope explicit, and source/account mismatches are refused", async () => {
  const runtime = runtimeFor()
  // The whole source is explicit when the scope is omitted, and a confirmed report narrows it without widening.
  const whole = (await run(runtime, "events_list", { source: "conversations", since: "2026-11-01T00:00:00.000Z" }, "work")) as {
    account: string
    scope?: unknown
    events: { account: string; external_id: string }[]
  }
  assert.equal(whole.account, "work")
  assert.equal(whole.scope, undefined)
  assert.ok(whole.events.every((event) => event.account === "work"))
  assert.deepEqual(whole.events.map((event) => event.external_id), ["9001", "9002", "9003", "9004"])

  const scoped = (await run(runtime, "events_list", { source: "conversations", since: "2026-11-01T00:00:00.000Z", scope: { reports: ["rpt-research"] } }, "work")) as {
    events: { external_id: string }[]
    scope: unknown
  }
  assert.deepEqual(scoped.events.map((event) => event.external_id), ["9001", "9002"])
  assert.deepEqual(scoped.scope, { reports: ["rpt-research"] })

  const personal = (await run(runtime, "events_list", { source: "conversations", since: "2026-11-01T00:00:00.000Z" }, "personal")) as {
    events: { external_id: string; account: string }[]
  }
  assert.deepEqual(personal.events.map((event) => event.external_id), ["9101", "9102"])
  assert.ok(personal.events.every((event) => event.account === "personal"))

  // A cursor from one account cannot be presented as another, and neither method accepts the other's source.
  const first = (await run(runtime, "events_list", { source: "conversations", since: "2026-11-01T00:00:00.000Z" }, "work")) as { cursor: string }
  assert.equal(await codeOf(() => run(runtime, "events_list", { cursor: first.cursor }, "personal")), "CURSOR_INVALID")
  assert.equal(await codeOf(() => run(runtime, "events_list", { source: "conversations-list" }, "work")), "SOURCE_UNKNOWN")
  assert.equal(await codeOf(() => run(runtime, "conversations_list", { source: "conversations" }, "work")), "SOURCE_UNKNOWN")
  assert.equal(await codeOf(() => run(runtime, "conversations_list", { source: 7 }, "work")), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "events_list", { source: "conversations", scope: {} }, "work")), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "events_list", { source: "conversations", scope: { reports: [] } }, "work")), "INPUT_INVALID")
  assert.equal(await codeOf(() => run(runtime, "probe", { source: "other" }, "work")), "SOURCE_UNKNOWN")

  const workOwner = (await run(runtime, "probe", {}, "work")) as { account: string; owner: { id: string; label: string } }
  const personalOwner = (await run(runtime, "probe", {}, "personal")) as { account: string; owner: { id: string; label: string } }
  assert.equal(workOwner.account, "work")
  assert.equal(personalOwner.account, "personal")
  assert.notEqual(workOwner.owner.id, personalOwner.owner.id)
  assert.notEqual(workOwner.owner.label, personalOwner.owner.label)
})

test("a plan for one account is refused under another, and no provider call is made", async () => {
  const host = fakeHost()
  const runtime = runtimeFor(undefined, host)
  const planned = (await run(runtime, "plan_snippet", { conversationId: 9001, startMs: 0, endMs: 12_000 }, "work")) as Record<string, unknown> & { planId: string }
  assert.deepEqual(callsOf(host).map((call) => call.tool), ["get_user_context"])
  assert.equal(await codeOf(() => run(runtime, "commit_snippet", { planId: planned.planId }, "personal", { plan: planned })), "PLAN_INVALID")
  assert.deepEqual(callsOf(host).map((call) => call.tool), ["get_user_context"])
})

test("preview costs nothing, a declined change does nothing, a confirmed free change runs once and a replay adds no call", async () => {
  const pair = generateKeyPairSync("ed25519")
  const host = fakeHost()
  const runtime = runtimeFor(undefined, host)
  const ask: { decline?: boolean } = {}
  const door = await doorFor(runtime, String(pair.publicKey.export({ type: "spki", format: "pem" })), ask)
  const grant = { consumer: CONSUMER, action: "metaview.snippet", account: "work", manifestHash: installed.hash }
  try {
    const preview = await act(door.host, {
      installed,
      action: "metaview.snippet",
      grant,
      consumer: CONSUMER,
      phase: "preview",
      input: { conversationId: 9001, startMs: 0, endMs: 12_000 },
    })
    assert.equal(preview.ok, true)
    if (!preview.ok || preview.phase !== "preview") return
    assert.deepEqual(callsOf(host).map((call) => call.tool), ["get_user_context"], "a preview writes nothing and only reads owner")
    assert.deepEqual(preview.preview.cost, { class: "free", note: "Saving a snippet is free; Metaview's own limits apply, and its clip renders about a minute after the call." })

    ask.decline = true
    const declined = await act(door.host, {
      installed,
      action: "metaview.snippet",
      grant,
      consumer: CONSUMER,
      phase: "commit",
      planId: preview.preview.planId,
    })
    assert.equal(declined.ok, false, "a declined permission ask refuses the commit")
    assert.deepEqual(callsOf(host).map((call) => call.tool), ["get_user_context"], "a declined commit calls no write or identity tool")
    ask.decline = false

    let serial = 0
    const token = () => grantToken(pair.privateKey, "metaview.snippet", "commit_snippet", preview.preview.planId, "work", `jti_snippet_${++serial}`)
    const committed = await act(door.host, {
      installed,
      action: "metaview.snippet",
      grant,
      consumer: CONSUMER,
      phase: "commit",
      planId: preview.preview.planId,
      grantToken: token(),
    })
    assert.equal(committed.ok, true)
    const writeCalls = callsOf(host).filter((call) => call.tool !== "get_user_context")
    assert.deepEqual(writeCalls.map((call) => call.tool), ["create_snippet"])
    assert.equal(writeCalls[0]?.account, "work")
    assert.equal(writeCalls[0]?.input["conversation_id"], 9001)

    const countBeforeReplay = callsOf(host).length
    const replay = await act(door.host, {
      installed,
      action: "metaview.snippet",
      grant,
      consumer: CONSUMER,
      phase: "commit",
      planId: preview.preview.planId,
      grantToken: token(),
    })
    assert.equal(replay.ok, true)
    assert.equal(callsOf(host).length, countBeforeReplay, "a completed plan replays its recorded answer without calling again")
  } finally {
    await door.dispose()
  }
})

test("a paid preview costs nothing and discloses an unknown credit price, and its commit sends the one vendor tool", async () => {
  const pair = generateKeyPairSync("ed25519")
  const host = fakeHost()
  const runtime = runtimeFor(undefined, host)
  const door = await doorFor(runtime, String(pair.publicKey.export({ type: "spki", format: "pem" })))
  const grant = { consumer: CONSUMER, action: "metaview.sourcing-search", account: "work", manifestHash: installed.hash }
  try {
    const preview = await act(door.host, {
      installed,
      action: "metaview.sourcing-search",
      grant,
      consumer: CONSUMER,
      phase: "preview",
      input: { message: "Synthetic role brief." },
    })
    assert.equal(preview.ok, true)
    if (!preview.ok || preview.phase !== "preview") return
    assert.deepEqual(callsOf(host).map((call) => call.tool), ["get_user_context"])
    assert.deepEqual(preview.preview.cost, { kind: "unknown", unit: "credits", note: "Metaview publishes no per-call price" })
    assert.equal(Object.hasOwn(preview.preview.cost as object, "usd_micros"), false)
    const committed = await act(door.host, {
      installed,
      action: "metaview.sourcing-search",
      grant,
      consumer: CONSUMER,
      phase: "commit",
      planId: preview.preview.planId,
    })
    assert.equal(committed.ok, true, committed.ok ? "" : committed.failure.message)
    assert.deepEqual(callsOf(host).filter((call) => call.tool !== "get_user_context").map((call) => call.tool), ["send_sourcing_message"])
  } finally {
    await door.dispose()
  }
})

test("a declined free plan changes nothing; an approved company-context plan runs the one declared tool with its account", async () => {
  const pair = generateKeyPairSync("ed25519")
  const host = fakeHost()
  const runtime = runtimeFor(undefined, host)
  const ask: { decline?: boolean } = {}
  const door = await doorFor(runtime, String(pair.publicKey.export({ type: "spki", format: "pem" })), ask)
  const grant = { consumer: CONSUMER, action: "metaview.screen-plan", account: "work", manifestHash: installed.hash }
  try {
    const preview = await act(door.host, {
      installed,
      action: "metaview.screen-plan",
      grant,
      consumer: CONSUMER,
      phase: "preview",
      input: { screenId: "scr-1", baseVersion: 1, companyContext: "Synthetic company context." },
    })
    assert.equal(preview.ok, true)
    if (!preview.ok || preview.phase !== "preview") return
    assert.deepEqual(callsOf(host).map((call) => call.tool), ["get_user_context"])
    assert.deepEqual(preview.preview.cost, { usd_micros: 0, kind: "bound" })
    ask.decline = true
    const declined = await act(door.host, {
      installed,
      action: "metaview.screen-plan",
      grant,
      consumer: CONSUMER,
      phase: "commit",
      planId: preview.preview.planId,
    })
    assert.equal(declined.ok, false, "a declined change is refused")
    assert.deepEqual(callsOf(host).map((call) => call.tool), ["get_user_context"], "the declined change reaches nobody")
    ask.decline = false
    const approved = await act(door.host, {
      installed,
      action: "metaview.screen-plan",
      grant,
      consumer: CONSUMER,
      phase: "commit",
      planId: preview.preview.planId,
      grantToken: grantToken(pair.privateKey, "metaview.screen-plan", "commit_screen_plan", preview.preview.planId, "work", "jti_screen_1"),
    })
    assert.equal(approved.ok, true)
    const writeCalls = callsOf(host).filter((call) => call.tool !== "get_user_context")
    assert.deepEqual(writeCalls.map((call) => call.tool), ["update_screen_plan"])
    assert.equal(writeCalls[0]?.account, "work")
    const countBeforeReplay = callsOf(host).length
    const replay = await act(door.host, {
      installed,
      action: "metaview.screen-plan",
      grant,
      consumer: CONSUMER,
      phase: "commit",
      planId: preview.preview.planId,
      grantToken: grantToken(pair.privateKey, "metaview.screen-plan", "commit_screen_plan", preview.preview.planId, "work", "jti_screen_2"),
    })
    assert.equal(replay.ok, true)
    assert.equal(callsOf(host).length, countBeforeReplay)
  } finally {
    await door.dispose()
  }
})

test("a failed free write is reported once and never retried automatically", async () => {
  const host = fakeHost({ failWrite: "create_snippet" })
  const runtime = runtimeFor(undefined, host)
  const events: { event: string; data: Readonly<Record<string, unknown>> }[] = []
  const planned = (await run(runtime, "plan_snippet", { conversationId: 9001, startMs: 0, endMs: 12_000 }, "work", { bus: recordingBus(events) })) as Record<string, unknown> & { planId: string }
  assert.deepEqual(events, [])
  const code = await codeOf(() => run(runtime, "commit_snippet", { planId: planned.planId }, "work", { plan: planned, bus: recordingBus(events) }))
  assert.equal(code, "UNAVAILABLE")
  assert.deepEqual(callsOf(host).filter((call) => call.tool !== "get_user_context").map((call) => call.tool), ["create_snippet"], "one dispatch, no automatic retry")
  assert.deepEqual(events, [], "a failed write emits no changed nudge")
})

test("a snippet defaults to workspace-only, and a public link is only what an explicit public request plans", async () => {
  const runtime = runtimeFor()
  const quiet = (await run(runtime, "plan_snippet", { conversationId: 9001, startMs: 0, endMs: 12_000 }, "work")) as {
    method: string
    output: Record<string, unknown>
    changes: string[]
    ownerDigest: string
  }
  assert.equal(quiet.output["shareScope"], "anyone_in_org")
  assert.ok(quiet.changes.some((line) => line.includes("signed-in members of the workspace only")))
  assert.ok(!quiet.changes.some((line) => line.includes("no sign-in")))
  const committed = (await run(runtime, "commit_snippet", { planId: "plan_default" }, "work", { plan: quiet })) as {
    output: Record<string, unknown>
  }
  assert.equal(committed.output["shareScope"], "anyone_in_org")
  assert.equal(committed.output["shareUrl"], undefined, "the workspace-only snippet carries no public link")

  const publicPlan = (await run(runtime, "plan_snippet", { conversationId: 9001, startMs: 0, endMs: 12_000, shareScope: "anyone_with_link" }, "work")) as {
    output: Record<string, unknown>
    changes: string[]
  }
  assert.equal(publicPlan.output["shareScope"], "anyone_with_link")
  assert.ok(publicPlan.changes.some((line) => line.includes("no sign-in")))
})

test("ATS reads stay reads, raw mutations work by class, and typed commits ask the host", () => {
  const options = { accounts: { work: {}, personal: {} } }
  const aliases = aliasesFrom(options)
  const server = serverOf(manifest.plugin.name, "work", aliases)
  assert.equal(server.ok, true)
  if (!server.ok) return
  const actionOf = (tool: string) => toolAction(server.value, tool)
  const checks: readonly [string, { all: string; "ask-changes": string; "read-only": string }][] = [
    ["fetch_candidates", { all: "allow", "ask-changes": "allow", "read-only": "allow" }],
    ["get_platform_credits", { all: "allow", "ask-changes": "allow", "read-only": "allow" }],
    ["search_conversations", { all: "allow", "ask-changes": "allow", "read-only": "allow" }],
    ["group_conversations", { all: "allow", "ask-changes": "allow", "read-only": "allow" }],
    ["get_chart_data", { all: "allow", "ask-changes": "allow", "read-only": "allow" }],
    ["enrich_candidate_contacts", { all: "allow", "ask-changes": "ask", "read-only": "deny" }],
    ["post_sourcing_candidates_to_ats", { all: "allow", "ask-changes": "ask", "read-only": "deny" }],
    ["give_application_review_candidate_feedback", { all: "allow", "ask-changes": "ask", "read-only": "deny" }],
    ["manage_candidate_sequence", { all: "allow", "ask-changes": "ask", "read-only": "deny" }],
    ["update_screen_outreach", { all: "allow", "ask-changes": "ask", "read-only": "deny" }],
    ["update_screen_plan", { all: "allow", "ask-changes": "ask", "read-only": "deny" }],
    ["generate_notes", { all: "allow", "ask-changes": "ask", "read-only": "deny" }],
    ["send_reports_message", { all: "allow", "ask-changes": "ask", "read-only": "deny" }],
    ["send_sourcing_message", { all: "allow", "ask-changes": "ask", "read-only": "deny" }],
    ["create_snippet", { all: "allow", "ask-changes": "ask", "read-only": "deny" }],
    ["submit_feedback", { all: "allow", "ask-changes": "ask", "read-only": "deny" }],
  ]
  for (const [tool, expected] of checks) {
    for (const level of ["all", "ask-changes", "read-only"] as const) {
      const rules = rulesFor(manifest, level, aliases)
      assert.equal(evaluate(rules, actionOf(tool)), expected[level], `${tool} at ${level}`)
      const commit = level === "read-only" ? "deny" : level === "ask-changes" ? "ask" : "allow"
      assert.equal(evaluate(rules, "metaview.commit_notes"), commit, `commit_notes at ${level}`)
      assert.equal(evaluate(rules, "metaview.commit_snippet"), commit, `commit_snippet at ${level}`)
      assert.equal(evaluate(rules, "metaview.commit_screen_outreach"), commit, `commit_screen_outreach at ${level}`)
      assert.equal(evaluate(rules, "metaview.commit_application_review_decision"), commit, `commit_application_review_decision at ${level}`)
    }
  }
})

test("only declared commits emit the bus signal for the source they change, scoped to capability and account", async () => {
  const runtime = runtimeFor(undefined, fakeHost())
  const events: { event: string; data: Readonly<Record<string, unknown>> }[] = []
  const bus = recordingBus(events)
  const planned = (await run(runtime, "plan_snippet", { conversationId: 9001, startMs: 0, endMs: 12_000 }, "personal", { bus })) as { planId: string; output: unknown; method: string }
  assert.deepEqual(events, [])
  await run(runtime, "commit_snippet", { planId: planned.planId }, "personal", { bus, plan: planned })
  assert.deepEqual(events, [{ event: "changed", data: { capability: "metaview.conversations", account: "personal", reason: "snippet" } }])

  const outreach = (await run(runtime, "plan_screen_outreach", { screenId: "scr-1", baseVersion: 2, subject: "Hello" }, "work", { bus })) as { planId: string }
  await run(runtime, "commit_screen_outreach", { planId: outreach.planId }, "work", { bus, plan: outreach })
  assert.deepEqual(events.at(-1), { event: "changed", data: { capability: "metaview.screens", account: "work", reason: "outreach" } })

  const decision = (await run(runtime, "plan_application_review_decision", { applicationReviewId: "rev-1", candidateIds: ["cand-1"], decision: "PROGRESS" }, "work", { bus })) as { planId: string }
  await run(runtime, "commit_application_review_decision", { planId: decision.planId }, "work", { bus, plan: decision })
  assert.deepEqual(events.at(-1), { event: "changed", data: { capability: "metaview.application-reviews", account: "work", reason: "decision" } })

  for (const id of ["metaview.conversations", "metaview.screens", "metaview.application-reviews"]) {
    assert.deepEqual(findSource(manifest, id)?.signals, ["bus"], `${id} declares the bus signal`)
  }
  for (const id of ["metaview.conversations.list", "metaview.reports"]) {
    assert.equal(findSource(manifest, id)?.signals, undefined, `${id} is pull only`)
  }
})
