/**
 * The programmatic Metaview synthetic fixture and adapter.
 *
 * These tests validate the fixture through the public conformance surface, drive the actual adapter over the mutable
 * synthetic Metaview workspace, compare every effect and complete state transition against independently declared
 * expectations, and prove negative controls catch malformed, rejected, missing, duplicate, wrong-account and wrong-state
 * answers. The generic v0.8.3 conformance worker is not run on the pinned contract; the model-free packed host
 * integration lives beside the tests in `test/host/synthetic-fixture.test.ts`.
 */
import assert from "node:assert/strict"
import { test } from "node:test"
import {
  isTrustedSyntheticFixture,
  syntheticProviderFixture as pinnedSyntheticProviderFixture,
  type SyntheticEffectInput,
  type SyntheticProviderContext,
  type SyntheticProviderFixtureSpec,
} from "@we-the-rebel-alliance/plugin-contract/conformance"
import { manifest } from "../../src/manifest.ts"
import { effectProblems, sameJson } from "../support/synthetic-effects.ts"
import {
  callMetaviewMcp,
  createFixture,
  createMetaviewFixtureProvider,
  createMetaviewFixtureState,
  METAVIEW_ACTION_INPUTS,
  METAVIEW_ACTION_TOOL_ARGUMENTS,
  METAVIEW_EXPECTED_EFFECTS,
  METAVIEW_INPUTS,
  METAVIEW_MCP_TOOLS,
  METAVIEW_RAW_MUTATION_ARGUMENTS,
  metaviewAnswerAsk,
  metaviewSyntheticFixture,
  type MetaviewFixtureControls,
} from "./synthetic-fixture.ts"

interface CallResult {
  readonly state: Record<string, unknown>
  readonly effects: SyntheticEffectInput[]
  readonly response: unknown
}

async function callAdapter(
  tool: string,
  args: Record<string, unknown>,
  account: "work" | "personal" = "work",
  state: Record<string, unknown> = createMetaviewFixtureState(),
): Promise<CallResult> {
  const effects: SyntheticEffectInput[] = []
  const context: SyntheticProviderContext = {
    state,
    account,
    credentials: { work: "synthetic-metaview-work", personal: "synthetic-metaview-personal" },
    recordEffect(input) {
      effects.push(input)
    },
  }
  const response = await callMetaviewMcp(
    { server: account === "work" ? "metaview-work" : "metaview-personal", account, tool, arguments: structuredClone(args) },
    context,
  )
  return { state, effects, response }
}

async function rejectsAdapter(
  call: { readonly server: string; readonly account?: string; readonly tool: string; readonly arguments: Record<string, unknown> },
  contextAccount: "work" | "personal" = "work",
): Promise<void> {
  const state = createMetaviewFixtureState()
  const before = structuredClone(state)
  const effects: SyntheticEffectInput[] = []
  const context: SyntheticProviderContext = {
    state,
    account: contextAccount,
    credentials: { work: "synthetic-metaview-work", personal: "synthetic-metaview-personal" },
    recordEffect(input) {
      effects.push(input)
    },
  }
  await assert.rejects(() => callMetaviewMcp(call, context))
  assert.deepEqual(effects, [], `${call.tool} rejection recorded an effect`)
  assert.ok(sameJson(before, state), `${call.tool} rejection changed state`)
}

const actionCommitMethods = manifest.actions.map((action) => action.commit)
const mutatingTools = Object.entries(manifest.methods)
  .filter(([method, item]) => method.startsWith("mcp:") && item.class !== "read")
  .map(([method]) => method.slice("mcp:".length))
  .sort()

const expectedResponses: Readonly<Record<string, unknown>> = {
  commit_notes: { status: "generation_queued" },
  "mcp:generate_notes": { status: "generation_queued" },
  commit_snippet: {
    conversation_id: 9002,
    snippet: { snippet_id: "snippet-9002", start_ms: 40000, end_ms: 65000, title: "Fixture action snippet" },
    snippets_tab_url: "https://app.metaview.ai/conversations/9002/snippets",
    share_link: null,
  },
  "mcp:create_snippet": {
    conversation_id: 9004,
    snippet: { snippet_id: "snippet-9004", start_ms: 12000, end_ms: 18000, title: "Fixture raw snippet" },
    snippets_tab_url: "https://app.metaview.ai/conversations/9004/snippets",
    share_link: { url: "https://app.metaview.ai/snippets/snippet-9004", scope: "anyone_with_link" },
  },
  commit_report_message: {
    chat_id: "chat-1",
    status: "message_sent",
    url: "https://app.metaview.ai/reports/chat-1",
  },
  "mcp:send_reports_message": {
    chat_id: "chat-raw-reports",
    status: "message_sent",
    url: "https://app.metaview.ai/reports/chat-raw-reports",
  },
  commit_ai_field: { field_id: "AI:field-2", chat_id: "chat-field-2", name: "Fixture action AI field" },
  "mcp:create_ai_field": { field_id: "AI:existing-raw", chat_id: "chat-existing-raw", name: "Fixture raw AI field update" },
  commit_sourcing_search: { search_id: "search-2", status: "queued" },
  "mcp:send_sourcing_message": { search_id: "search-raw-existing", status: "queued" },
  commit_job_post_suggestion: { resolved: true, comment_id: "cm-action", action: "accept" },
  "mcp:resolve_job_post_suggestion": { resolved: true, comment_id: "cm-raw-suggestion", action: "reject" },
  commit_screen_plan: { screen_id: "scr-action-plan", status: "updated", version: 3 },
  "mcp:update_screen_plan": { screen_id: "scr-raw-plan", status: "updated", version: 3 },
  commit_screen_outreach: { screen_id: "scr-action-outreach", status: "updated", version: 3 },
  "mcp:update_screen_outreach": { screen_id: "scr-raw-outreach", status: "updated", version: 3 },
  commit_application_review_decision: {
    application_review_id: "rev-action-decision",
    decision: "PROGRESS",
    candidate_count: 2,
    updated_candidate_ids: ["cand-action-1", "cand-action-2"],
  },
  "mcp:give_application_review_candidate_feedback": {
    application_review_id: "rev-raw-decision",
    decision: "REJECT",
    candidate_count: 2,
    updated_candidate_ids: ["cand-raw-1", "cand-raw-2"],
  },
  "mcp:create_job_post_check": { check_id: "check-1", title: "Fixture raw job post check" },
  "mcp:enrich_candidate_contacts": { enrichment_id: "enrichment-1", status: "queued", candidate_count: 2 },
  "mcp:give_sourcing_feedback": {
    search_id: "search-raw-feedback",
    feedback_count: 1,
    request_refinement: true,
    recorded: true,
  },
  "mcp:manage_candidate_sequence": {
    action: "add",
    sequence_id: "seq-raw-candidates",
    candidate_ids: ["cand-seq-raw-1"],
    candidate_sequence_ids: ["enrollment-1"],
  },
  "mcp:manage_note_template": { action: "create", template_id: "note-template-1", name: "Fixture raw note template" },
  "mcp:manage_notes_sources": {
    conversation_id: "9004",
    action: "add",
    sources: [
      { source_id: "source-conversation-9003", kind: "conversation", conversation_id: "9003" },
      { source_id: "source-document-1", kind: "document", name: "Fixture raw document", content: "Fixture raw notes source content." },
    ],
    status: "updated",
  },
  "mcp:manage_sequence": { sequence_id: "sequence-1", action: "create", name: "Fixture raw sequence" },
  "mcp:manage_sourcing_knowledge": {
    knowledge_id: "knowledge-1",
    action: "create",
    name: "Fixture raw sourcing knowledge",
  },
  "mcp:post_sourcing_candidates_to_ats": {
    search_id: "search-raw-ats",
    posted_candidate_ids: ["cand-ats-1", "cand-ats-2"],
    job_id: "job-raw-ats",
    status: "posted",
  },
  "mcp:request_referrals": {
    search_id: "search-raw-referral",
    requested_candidate_ids: ["cand-ref-1", "cand-ref-2"],
    status: "requested",
  },
  "mcp:restore_application_review_icp": {
    application_review_id: "rev-raw-restore",
    icp: { version: 1, text: "Restored synthetic ICP version 1." },
    status: "restored",
  },
  "mcp:run_job_post_checks": { job_post_id: "jp-raw-checks", status: "queued", check_count: 2 },
  "mcp:send_job_post_message": {
    job_post_id: "jp-raw-message",
    status: "message_sent",
    request_id: "fixture-raw-jobpost-msg",
  },
  "mcp:start_referral_search": { search_id: "referral-1", status: "queued" },
  "mcp:submit_feedback": { feedback_id: "feedback-1", submitted: true },
  "mcp:update_application_review_icp": {
    application_review_id: "rev-raw-icp",
    icp: { version: 3, text: "Fixture raw complete ICP text." },
    status: "updated",
  },
  "mcp:update_application_review_rules": { updated: true, rules: "Fixture raw complete application review rules." },
  "mcp:upsert_job_post_template": { template_id: "job-post-template-1", name: "Fixture raw job post template" },
}

test("the programmatic Metaview syntheticProviderFixture is trusted, complete and independently specified", () => {
  assert.equal(isTrustedSyntheticFixture(metaviewSyntheticFixture), true)
  assert.equal(metaviewSyntheticFixture.plugin, "metaview")
  assert.deepEqual(
    metaviewSyntheticFixture.accounts.map((account) => account.alias),
    ["work", "personal"],
  )
  for (const account of metaviewSyntheticFixture.accounts) assert.match(account.credential ?? "", /^synthetic-/)

  const commitMethods = [...actionCommitMethods].sort()
  assert.equal(commitMethods.length, 9)
  assert.equal(mutatingTools.length, 27)
  const effectKeys = Object.keys(metaviewSyntheticFixture.expectedEffects).sort()
  assert.deepEqual(effectKeys, [...commitMethods, ...mutatingTools.map((tool) => `mcp:${tool}`)].sort())
  assert.equal(effectKeys.length, 36)
  assert.equal(Object.hasOwn(metaviewSyntheticFixture.expectedEffects, "accounts_add"), false)
  assert.equal(Object.hasOwn(metaviewSyntheticFixture.expectedEffects, "accounts_remove"), false)

  for (const action of manifest.actions) {
    assert.ok(metaviewSyntheticFixture.inputs[action.preview], action.id)
    const expected = metaviewSyntheticFixture.expectedEffects[action.commit]
    assert.equal(expected?.account, "work")
    assert.equal(expected?.operation, `metaview.${manifest.methods[action.commit]?.operations?.[0]}`)
    assert.ok((expected?.target ?? "") !== "")
    assert.ok((expected?.state.path.length ?? 0) > 0)
    assert.ok(expected?.state !== undefined && ("before" in expected.state || "after" in expected.state))
  }
  for (const tool of mutatingTools) {
    const expected = metaviewSyntheticFixture.expectedEffects[`mcp:${tool}`]
    assert.ok(expected, tool)
    assert.equal(expected.account, "work")
    assert.equal(expected.operation, `metaview.${tool}`)
    assert.ok(expected.target !== "")
    assert.ok(expected.state.path.length > 0)
    assert.ok(METAVIEW_RAW_MUTATION_ARGUMENTS[tool], tool)
  }
  assert.deepEqual(
    Object.keys(metaviewSyntheticFixture.inputs).sort(),
    [
      ...manifest.actions.map((action) => action.preview),
      "status",
      "accounts_list",
      "probe",
      "events_list",
      "conversations_list",
      "screens_list",
      "application_reviews_list",
      "reports_list",
      "accounts_add",
      "accounts_remove",
    ].sort(),
  )
  assert.deepEqual(metaviewSyntheticFixture.inputs["accounts_add"], { alias: "fixturetemp", label: "Fixture temp account" })
  assert.deepEqual(metaviewSyntheticFixture.inputs["accounts_remove"], { alias: "fixturetemp" })
  assert.equal(METAVIEW_INPUTS["events_list"]?.["limit"], 2)
  assert.equal(METAVIEW_ACTION_INPUTS["metaview.notes"]?.["conversationId"], "9001")

  const declaredMcp = Object.keys(manifest.methods)
    .filter((method) => method.startsWith("mcp:"))
    .map((method) => method.slice("mcp:".length))
    .sort()
  assert.equal(METAVIEW_MCP_TOOLS.length, 73)
  assert.deepEqual(METAVIEW_MCP_TOOLS.map((tool) => tool.name).sort(), declaredMcp)
  assert.deepEqual(
    METAVIEW_MCP_TOOLS.filter((tool) => tool.mutating === true)
      .map((tool) => tool.name)
      .sort(),
    mutatingTools,
  )
  for (const tool of METAVIEW_MCP_TOOLS.filter((entry) => entry.mutating === true)) {
    assert.deepEqual(tool.arguments, METAVIEW_RAW_MUTATION_ARGUMENTS[tool.name], tool.name)
  }
  assert.equal(Object.keys(METAVIEW_EXPECTED_EFFECTS).length, 36)
})

test("drives the actual adapter for every action commit and raw MCP mutation with exact effects, response and state", async () => {
  const initial = createMetaviewFixtureState()
  const personalInitial = structuredClone((initial["accounts"] as Record<string, unknown>)["personal"])

  for (const action of manifest.actions) {
    const tool = manifest.methods[action.commit]?.operations?.[0]
    assert.ok(tool, action.commit)
    const args = METAVIEW_ACTION_TOOL_ARGUMENTS[action.commit]
    assert.ok(args, action.commit)
    const before = structuredClone(args)
    const result = await callAdapter(tool, args)
    assert.ok(sameJson(args, before), `${action.commit} mutated its caller arguments`)
    const expected = metaviewSyntheticFixture.expectedEffects[action.commit]
    assert.deepEqual(effectProblems(result.effects, initial, result.state, expected), [], action.id)
    assert.deepEqual(result.response, expectedResponses[action.commit], `${action.commit} response`)
    assert.ok(
      sameJson((result.state["accounts"] as Record<string, unknown>)["personal"], personalInitial),
      `${action.id} leaked into personal`,
    )
  }

  for (const tool of mutatingTools) {
    const args = METAVIEW_RAW_MUTATION_ARGUMENTS[tool]
    assert.ok(args, tool)
    const before = structuredClone(args)
    const result = await callAdapter(tool, args)
    assert.ok(sameJson(args, before), `mcp:${tool} mutated its caller arguments`)
    const expected = metaviewSyntheticFixture.expectedEffects[`mcp:${tool}`]
    assert.deepEqual(effectProblems(result.effects, initial, result.state, expected), [], `mcp:${tool}`)
    assert.deepEqual(result.response, expectedResponses[`mcp:${tool}`], `mcp:${tool} response`)
    assert.ok(
      sameJson((result.state["accounts"] as Record<string, unknown>)["personal"], personalInitial),
      `mcp:${tool} leaked into personal`,
    )
  }
})

test("rejects unknown, malformed, wrong-account and wrong-server calls without effects or state changes", async () => {
  const sample = METAVIEW_RAW_MUTATION_ARGUMENTS["create_snippet"]
  assert.ok(sample !== undefined)
  await rejectsAdapter({ server: "metaview-work", account: "nobody", tool: "create_snippet", arguments: sample })
  await rejectsAdapter({ server: "metaview-work", account: "work", tool: "create_snippet", arguments: sample }, "personal")
  await rejectsAdapter({ server: "foreign-work", account: "work", tool: "create_snippet", arguments: sample })
  await rejectsAdapter({ server: "metaview-personal", account: "work", tool: "create_snippet", arguments: sample })
  await rejectsAdapter({ server: "metaview-work", account: "work", tool: "not_a_tool", arguments: { rationale: "No such tool." } })

  for (const tool of mutatingTools) {
    const args = METAVIEW_RAW_MUTATION_ARGUMENTS[tool]
    assert.ok(args !== undefined, tool)
    await rejectsAdapter({
      server: "metaview-work",
      account: "work",
      tool,
      arguments: { ...args, fixture_unknown_argument: true },
    })
    const withoutRationale = { ...args }
    delete withoutRationale["rationale"]
    await rejectsAdapter({ server: "metaview-work", account: "work", tool, arguments: withoutRationale })
  }

  for (const [tool, patch] of [
    ["generate_notes", { conversation_id: "999999" }],
    ["create_snippet", { conversation_id: 999999 }],
    ["send_sourcing_message", { search_id: "search-missing" }],
    ["create_ai_field", { field_id: "AI:missing" }],
    ["give_application_review_candidate_feedback", { application_review_id: "rev-missing" }],
    ["update_application_review_icp", { application_review_id: "rev-missing" }],
    ["update_application_review_icp", { base_version: 99 }],
    ["restore_application_review_icp", { version: 99 }],
    ["update_screen_plan", { screen_id: "scr-missing" }],
    ["update_screen_plan", { base_version: 99 }],
    ["update_screen_outreach", { screen_id: "scr-missing" }],
    ["update_screen_outreach", { base_version: 99 }],
    ["manage_notes_sources", { conversation_id: "999999" }],
  ] as const) {
    const base = METAVIEW_RAW_MUTATION_ARGUMENTS[tool]
    assert.ok(base !== undefined)
    await rejectsAdapter({
      server: "metaview-work",
      account: "work",
      tool,
      arguments: { ...base, ...patch },
    })
  }
})

test("counts attempts separately from application and catches missing, duplicate, wrong-account and wrong-state effects", async () => {
  const provider = createMetaviewFixtureProvider()
  const tools = await provider.ctx.tool.list()
  assert.equal(tools.length, 146)
  const statuses = await provider.ctx.mcp.list()
  assert.deepEqual(
    statuses.data.map((entry) => entry.name).sort(),
    ["metaview-personal", "metaview-work"],
  )
  const before = structuredClone(provider.state)
  const create = tools.find((entry) => entry.id === "metaview-work_create_job_post_check")
  assert.ok(create !== undefined)
  const args = METAVIEW_RAW_MUTATION_ARGUMENTS["create_job_post_check"]
  assert.ok(args !== undefined)
  const result = (await create.execute(args, {} as never)) as { readonly output?: unknown }
  assert.deepEqual(result.output, expectedResponses["mcp:create_job_post_check"])
  assert.equal(provider.attempts.length, 1)
  assert.equal(provider.attempts[0]?.ok, true)
  assert.deepEqual(provider.attempts[0]?.arguments, args)
  assert.equal(provider.effects.length, 1)
  assert.deepEqual(
    effectProblems(
      provider.effects.map((entry) => entry.effect),
      before,
      provider.state,
      METAVIEW_EXPECTED_EFFECTS["mcp:create_job_post_check"],
    ),
    [],
  )
  const afterFirst = structuredClone(provider.state)
  const rejected = tools.find((entry) => entry.id === "metaview-work_create_job_post_check")
  assert.ok(rejected !== undefined)
  await assert.rejects(() => rejected.execute(args, {} as never))
  assert.equal(provider.attempts.length, 2)
  assert.equal(provider.attempts[1]?.ok, false)
  assert.match(provider.attempts[1]?.error ?? "", /already exists/)
  assert.equal(provider.effects.length, 1)
  assert.ok(sameJson(provider.state, afterFirst))

  const initial = createMetaviewFixtureState()
  const notesArgs = METAVIEW_ACTION_TOOL_ARGUMENTS["commit_notes"]
  assert.ok(notesArgs !== undefined)
  const resultNotes = await callAdapter("generate_notes", notesArgs)
  const expected = METAVIEW_EXPECTED_EFFECTS["commit_notes"]
  assert.ok(expected !== undefined)
  const effect = resultNotes.effects[0]
  assert.ok(effect !== undefined)
  assert.deepEqual(effectProblems([effect], initial, resultNotes.state, expected), [])
  assert.match(effectProblems([effect, effect], initial, resultNotes.state, expected).join(" "), /not exactly one/)
  assert.match(effectProblems([], initial, resultNotes.state, expected).join(" "), /not exactly one/)
  assert.match(effectProblems([{ ...effect, operation: "metaview.wrong" }], initial, resultNotes.state, expected).join(" "), /operation/)
  assert.match(effectProblems([{ ...effect, account: "personal" }], initial, resultNotes.state, expected).join(" "), /account/)
  assert.match(effectProblems([{ ...effect, target: "9999" }], initial, resultNotes.state, expected).join(" "), /target/)
  assert.match(effectProblems([effect], initial, resultNotes.state, undefined).join(" "), /no expected effect/)
  const wrongState = structuredClone(resultNotes.state)
  const account = (wrongState["accounts"] as Record<string, Record<string, unknown>>)["work"]
  assert.ok(account !== undefined)
  const notes = account["notes"] as Record<string, unknown>[]
  const firstNote = notes[0]
  assert.ok(firstNote !== undefined)
  firstNote["template"] = "tampered"
  assert.match(effectProblems([effect], initial, wrongState, expected).join(" "), /after (?:state|entity) differs/)
})

test("exposes deterministic ask answers and the public factory accepts controlled options and MCP status", () => {
  assert.equal(metaviewAnswerAsk({ action: "metaview.commit_screen_outreach", resources: ["*"], probe: "refusal" }), "deny")
  for (const probe of ["normal", "approval", "repeat", "uncertain"] as const) {
    assert.equal(metaviewAnswerAsk({ action: "metaview.commit_screen_outreach", resources: ["*"], probe }), "approve")
  }

  let captured: (SyntheticProviderFixtureSpec & MetaviewFixtureControls) | undefined
  const controls: MetaviewFixtureControls = {
    options: { oauth: { redirectUri: "https://app.example.test/connected" } },
    mcpStatus: {
      "metaview-work": { status: "connected" },
      "metaview-personal": { status: "needs_auth", error: "Synthetic sign-in required" },
    },
  }
  const fixture = createFixture((spec) => {
    captured = spec
    return pinnedSyntheticProviderFixture(spec)
  }, controls)
  assert.equal(isTrustedSyntheticFixture(fixture), true)
  assert.ok(captured !== undefined)
  assert.equal(captured.plugin, "metaview")
  assert.deepEqual(captured.options, controls.options)
  assert.deepEqual(captured.mcpStatus, controls.mcpStatus)
  assert.ok(captured.accounts !== undefined)
  assert.deepEqual(captured.accounts.map((account) => account.alias), ["work", "personal"])
  assert.equal(isTrustedSyntheticFixture(createFixture()), true)
  for (const key of ["access", "accounts", "allowUntestedHost", "execution"]) {
    assert.throws(
      () => createFixture(pinnedSyntheticProviderFixture, { options: { [key]: "synthetic-override" } }),
      /SYNTHETIC_FIXTURE_INVALID: options\./,
      `fixture options must not accept ${key}`,
    )
  }
})
