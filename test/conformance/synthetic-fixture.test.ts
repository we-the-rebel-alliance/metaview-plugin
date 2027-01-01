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
import { isDeepStrictEqual } from "node:util"
import { after, test } from "node:test"
import {
  isTrustedSyntheticFixture,
  syntheticProviderFixture as pinnedSyntheticProviderFixture,
  type SyntheticEffectInput,
  type SyntheticProviderContext,
  type SyntheticProviderFixtureSpec,
} from "@we-the-rebel-alliance/plugin-contract/conformance"
import { manifest } from "../../src/manifest.ts"
import { disposeFixtureKits, loadFixtureKits, loadObservedFixture } from "../support/observed-fixture.ts"
import { effectProblems, sameJson } from "../support/synthetic-effects.ts"
import {
  callMetaviewMcp,
  createFixture,
  createMetaviewFixtureProvider,
  createMetaviewFixtureState,
  METAVIEW_ACTION_INPUTS,
  METAVIEW_ACTION_TOOL_ARGUMENTS,
  METAVIEW_EXPECTED_EFFECTS,
  METAVIEW_EXPECTED_RESPONSES,
  METAVIEW_INPUTS,
  METAVIEW_MCP_TOOLS,
  METAVIEW_RAW_MUTATION_ARGUMENTS,
  metaviewAnswerAsk,
  metaviewSyntheticFixture,
  verifyMetaviewObservedFixture,
  type MetaviewFixtureControls,
} from "./synthetic-fixture.ts"

after(() => {
  disposeFixtureKits()
})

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

function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null) {
    Object.freeze(value)
    for (const item of Object.values(value as Record<string, unknown>)) deepFreeze(item)
  }
  return value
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

async function rejectsAdapterState(
  state: Record<string, unknown>,
  tool: string,
  args: Readonly<Record<string, unknown>>,
  account: "work" | "personal" = "personal",
): Promise<void> {
  const before = structuredClone(state)
  const effects: SyntheticEffectInput[] = []
  const context: SyntheticProviderContext = {
    state,
    account,
    credentials: { work: "synthetic-metaview-work", personal: "synthetic-metaview-personal" },
    recordEffect(input) {
      effects.push(input)
    },
  }
  await assert.rejects(() =>
    callMetaviewMcp({ server: account === "work" ? "metaview-work" : "metaview-personal", account, tool, arguments: structuredClone(args) }, context),
  )
  assert.deepEqual(effects, [], `${tool} rejection recorded an effect`)
  assert.ok(sameJson(before, state), `${tool} rejection changed state`)
}

const actionCommitMethods = manifest.actions.map((action) => action.commit)
const mutatingTools = Object.entries(manifest.methods)
  .filter(([method, item]) => method.startsWith("mcp:") && item.class !== "read")
  .map(([method]) => method.slice("mcp:".length))
  .sort()

const expectedResponses = METAVIEW_EXPECTED_RESPONSES

test("the programmatic Metaview syntheticProviderFixture is trusted, complete and independently specified", () => {
  assert.equal(isTrustedSyntheticFixture(metaviewSyntheticFixture), true)
  assert.equal(metaviewSyntheticFixture.plugin, "metaview")
  assert.deepEqual(
    metaviewSyntheticFixture.accounts.map((account) => account.alias),
    ["work", "personal"],
  )
  for (const account of metaviewSyntheticFixture.accounts) assert.match(account.credential ?? "", /^synthetic-/)
  const fixtureState = metaviewSyntheticFixture.state as Record<string, unknown>
  const accountsState = fixtureState["accounts"] as Record<string, Record<string, unknown>>
  const workState = accountsState["work"]
  const personalState = accountsState["personal"]
  assert.ok(workState !== undefined)
  assert.ok(personalState !== undefined)
  assert.deepEqual(workState["identity"], {
    organization_id: 7,
    workspace_name: "Synthetic Work Recruiting",
    user_id: 101,
    participant_id: "synthetic-participant-work",
    is_admin: true,
    is_paying_plan: true,
    data_access: "Synthetic work fixture identity.",
  })
  assert.deepEqual(
    (workState["conversations"] as Record<string, unknown>[]).map((row) => [
      row["id"],
      row["start"],
      (row["candidate"] as Record<string, unknown>)["value"],
      (row["candidate"] as Record<string, unknown>)["label"],
      (row["interviewer"] as Record<string, unknown>)["value"],
      row["report_id"] ?? null,
      row["url"],
    ]),
    [
      [9001, "2026-11-18T10:15:00.000Z", "candidate-9001", "Synthetic Candidate 9001", "user-101", "rpt-research", "https://app.metaview.ai/conversations/9001"],
      [9002, "2026-11-19T08:40:00.000Z", "candidate-9002", "Synthetic Candidate 9002", "user-101", "rpt-research", "https://app.metaview.ai/conversations/9002"],
      [9003, "2026-11-20T14:05:00.000Z", "candidate-9003", "Synthetic Candidate 9003", "user-102", null, "https://app.metaview.ai/conversations/9003"],
      [9004, "2026-11-21T09:00:00.000Z", "candidate-9004", "Synthetic Candidate 9004", "user-101", null, "https://app.metaview.ai/conversations/9004"],
    ],
  )
  assert.deepEqual(
    (personalState["conversations"] as Record<string, unknown>[]).map((row) => [row["id"], row["start"], row["url"]]),
    [
      [9101, "2026-11-17T19:05:00.000Z", "https://app.metaview.ai/conversations/9101"],
      [9102, "2026-11-22T11:30:00.000Z", "https://app.metaview.ai/conversations/9102"],
    ],
  )
  assert.deepEqual((workState["jobPosts"] as Record<string, unknown>[]).map((row) => [row["id"], row["current_version_id"], row["current_version_operations_count"]]), [
    ["jp-action", "pv-action-3", 4],
    ["jp-raw", "pv-raw-7", 7],
    ["jp-raw-checks", "pv-checks-1", 1],
    ["jp-raw-message", "pv-message-1", 1],
  ])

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
    ["resolve_job_post_suggestion", { job_post_id: "jp-missing" }],
    ["resolve_job_post_suggestion", { base_version_id: "pv-stale" }],
    ["resolve_job_post_suggestion", { base_version_operations_count: 99 }],
    ["resolve_job_post_suggestion", { job_post_id: "jp-raw-checks" }],
    ["resolve_job_post_suggestion", { comment_id: "cm-action" }],
    ["resolve_job_post_suggestion", { job_post_id: "jp-action", comment_id: "cm-old", base_version_id: "pv-action-3", base_version_operations_count: 4 }],
    ["run_job_post_checks", { job_post_id: "jp-personal" }],
    ["run_job_post_checks", { job_post_id: "jp-missing" }],
    ["send_job_post_message", { job_post_id: "jp-personal" }],
    ["send_job_post_message", { job_post_id: "jp-missing" }],
    ["give_sourcing_feedback", { search_id: "search-missing" }],
    ["give_sourcing_feedback", { feedbacks: [{ candidate_id: "cand-ats-1", accepted: "YES", text: "Wrong search candidate." }] }],
    ["post_sourcing_candidates_to_ats", { search_id: "search-missing" }],
    ["post_sourcing_candidates_to_ats", { candidate_ids: ["cand-ats-1", "cand-missing"] }],
    ["post_sourcing_candidates_to_ats", { candidate_ids: ["cand-ats-1", "cand-fb-1"] }],
    ["request_referrals", { search_id: "search-missing" }],
    ["request_referrals", { candidate_ids: ["cand-ref-1", "cand-missing"] }],
    ["request_referrals", { candidate_ids: ["cand-ref-1", "cand-ats-1"] }],
    ["give_application_review_candidate_feedback", { candidate_ids: ["cand-raw-1", "cand-action-1"] }],
    ["give_application_review_candidate_feedback", { candidate_ids: ["cand-missing"] }],
    ["manage_notes_sources", { conversation_id: "999999" }],
    ["manage_notes_sources", { conversation_id: "9004", action: "remove", source_ids: ["source-missing"] }],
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

  await rejectsAdapter({
    server: "metaview-work",
    account: "work",
    tool: "update_screen_plan",
    arguments: {
      screen_id: "scr-raw-plan",
      base_version: 2,
      sections: null,
      role_context: null,
      company_context: null,
      rationale: "Send a null-only screen plan update.",
    },
  })
  await rejectsAdapter({
    server: "metaview-work",
    account: "work",
    tool: "update_screen_plan",
    arguments: {
      screen_id: "scr-raw-plan",
      base_version: 2,
      company_context: "Initial synthetic raw plan company context.",
      rationale: "Repeat the current company context.",
    },
  })
  await rejectsAdapter({
    server: "metaview-work",
    account: "work",
    tool: "update_screen_outreach",
    arguments: {
      screen_id: "scr-raw-outreach",
      base_version: 2,
      subject: "Initial synthetic raw outreach subject",
      rationale: "Repeat the current outreach subject.",
    },
  })
  for (const [tool, patch] of [
    ["resolve_job_post_suggestion", {}],
    ["run_job_post_checks", { job_post_id: "jp-raw-checks" }],
    ["send_job_post_message", { job_post_id: "jp-raw-message" }],
    ["give_sourcing_feedback", {}],
    ["post_sourcing_candidates_to_ats", {}],
    ["request_referrals", {}],
  ] as const) {
    const base = METAVIEW_RAW_MUTATION_ARGUMENTS[tool]
    assert.ok(base !== undefined)
    await rejectsAdapter({
      server: "metaview-personal",
      account: "personal",
      tool,
      arguments: { ...base, ...patch },
    }, "personal")
  }
})

test("validates all personal job post routes and refusals independently with zero side effects", async () => {
  const initial = createMetaviewFixtureState()
  const workInitial = structuredClone((initial["accounts"] as Record<string, unknown>)["work"])
  const raw = METAVIEW_RAW_MUTATION_ARGUMENTS
  const checkArgs = {
    title: "Personal raw job post check",
    prompt: "Check the personal synthetic job post for examples.",
    check_type: 1,
    rationale: "Create one personal raw job post check.",
  }
  const resolveArgs = {
    job_post_id: "jp-personal",
    comment_id: "cm-personal",
    action: "accept",
    base_version_id: "pv-personal-1",
    base_version_operations_count: 1,
    request_id: "fixture-personal-jp-1",
    rationale: "Resolve one personal synthetic job post suggestion.",
  }
  const checksArgs = {
    job_post_id: "jp-personal",
    check_ids: ["check-personal-1", "check-personal-2"],
    rationale: "Run personal synthetic job post checks.",
  }
  const messageArgs = {
    message: "Refine the personal synthetic job post.",
    job_post_id: "jp-personal",
    request_id: "fixture-personal-jobpost-msg",
    rationale: "Send one personal synthetic job post message.",
  }
  const templateArgs = {
    name: "Personal raw job post template",
    sections: [
      {
        title: "Personal raw job section",
        content: "Personal raw job section content.",
        static: true,
        prompt: null,
      },
    ],
    title: "Personal raw job title instructions",
    rationale: "Upsert one personal raw job post template.",
  }
  const cases = [
    {
      tool: "create_job_post_check",
      args: checkArgs,
      response: { check_id: "check-1", title: checkArgs.title },
      target: checkArgs.title,
      collection: "jobPostChecks",
      identity: { title: checkArgs.title },
      after: { id: "check-1", title: checkArgs.title, prompt: checkArgs.prompt, check_type: 1, request: checkArgs },
    },
    {
      tool: "resolve_job_post_suggestion",
      args: resolveArgs,
      response: { resolved: true, comment_id: "cm-personal", action: "accept" },
      target: "cm-personal",
      collection: "jobPostSuggestions",
      identity: { comment_id: "cm-personal" },
      after: {
        comment_id: "cm-personal",
        job_post_id: "jp-personal",
        action: "accept",
        base_version_id: "pv-personal-1",
        base_version_operations_count: 1,
        request_id: "fixture-personal-jp-1",
        resolved: true,
        request: resolveArgs,
      },
    },
    {
      tool: "run_job_post_checks",
      args: checksArgs,
      response: { job_post_id: "jp-personal", status: "queued", check_count: 2 },
      target: "jp-personal",
      collection: "jobPostCheckRuns",
      identity: { id: "jp-personal" },
      after: {
        id: "jp-personal",
        job_post_id: "jp-personal",
        check_ids: ["check-personal-1", "check-personal-2"],
        status: "queued",
        request: checksArgs,
      },
    },
    {
      tool: "send_job_post_message",
      args: messageArgs,
      response: {
        job_post_id: "jp-personal",
        status: "message_sent",
        request_id: "fixture-personal-jobpost-msg",
      },
      target: "jp-personal",
      collection: "jobPostMessages",
      identity: { id: "jp-personal" },
      after: {
        id: "jp-personal",
        job_post_id: "jp-personal",
        message: messageArgs.message,
        request_id: messageArgs.request_id,
        status: "message_sent",
        request: messageArgs,
      },
    },
    {
      tool: "upsert_job_post_template",
      args: templateArgs,
      response: { template_id: "job-post-template-1", name: templateArgs.name },
      target: templateArgs.name,
      collection: "jobPostTemplates",
      identity: { name: templateArgs.name },
      after: {
        id: "job-post-template-1",
        name: templateArgs.name,
        sections: templateArgs.sections,
        title: templateArgs.title,
        request: templateArgs,
      },
    },
  ] as const

  const states: Record<string, Record<string, unknown>> = {}
  for (const entry of cases) {
    const state = createMetaviewFixtureState()
    const before = structuredClone(state)
    const result = await callAdapter(entry.tool, entry.args, "personal", state)
    assert.deepEqual(result.response, entry.response, `${entry.tool} personal reply`)
    assert.equal(result.effects.length, 1, `${entry.tool} personal effect count`)
    const expected = {
      operation: `metaview.${entry.tool}`,
      account: "personal",
      target: entry.target,
      state: {
        path: ["accounts", "personal", entry.collection],
        identity: entry.identity,
        after: entry.after,
      },
    }
    assert.deepEqual(effectProblems(result.effects, before, result.state, expected), [], `${entry.tool} complete independent personal state`)
    assert.ok(
      sameJson((result.state["accounts"] as Record<string, unknown>)["work"], workInitial),
      `${entry.tool} personal write leaked into work`,
    )
    states[entry.tool] = state
  }

  const checkState = states["create_job_post_check"]
  assert.ok(checkState !== undefined)
  await rejectsAdapterState(checkState, "create_job_post_check", checkArgs)
  const templateState = states["upsert_job_post_template"]
  assert.ok(templateState !== undefined)
  await rejectsAdapterState(templateState, "upsert_job_post_template", templateArgs)
  const freshPersonal = createMetaviewFixtureState()
  await rejectsAdapterState(freshPersonal, "resolve_job_post_suggestion", {
    ...resolveArgs,
    comment_id: "cm-raw-suggestion",
  })
  await rejectsAdapterState(freshPersonal, "resolve_job_post_suggestion", {
    ...resolveArgs,
    base_version_id: "pv-personal-old",
  })
  const rawChecks = raw["run_job_post_checks"]
  const rawMessage = raw["send_job_post_message"]
  const rawResolve = raw["resolve_job_post_suggestion"]
  assert.ok(rawChecks !== undefined && rawMessage !== undefined && rawResolve !== undefined)
  await rejectsAdapterState(freshPersonal, "run_job_post_checks", rawChecks)
  await rejectsAdapterState(freshPersonal, "send_job_post_message", rawMessage)
  await rejectsAdapterState(freshPersonal, "resolve_job_post_suggestion", rawResolve)
})

test("separates notes-source listing reads, rejects no-op removals and honours exact conversation time filters", async () => {
  const before = createMetaviewFixtureState()
  const listArguments = {
    conversation_id: "9004",
    action: "list",
    rationale: "List the raw synthetic notes sources without changing them.",
  }
  const listed = await callAdapter("manage_notes_sources", listArguments)
  assert.deepEqual(listed.response, { conversation_id: "9004", action: "list", sources: [] })
  assert.deepEqual(listed.effects, [])
  assert.ok(sameJson(listed.state, before), "a notes source listing changed state")

  const addArguments = METAVIEW_RAW_MUTATION_ARGUMENTS["manage_notes_sources"]
  assert.ok(addArguments !== undefined)
  const added = await callAdapter("manage_notes_sources", addArguments)
  assert.equal(added.effects.length, 1)
  const addedState = structuredClone(added.state)
  const afterAdd = await callAdapter("manage_notes_sources", listArguments, "work", added.state)
  const addedSources = (expectedResponses["mcp:manage_notes_sources"] as { readonly sources: unknown }).sources
  assert.deepEqual(afterAdd.response, { conversation_id: "9004", action: "list", sources: addedSources })
  assert.deepEqual(afterAdd.effects, [])
  assert.ok(sameJson(added.state, addedState), "listing sources after an add changed state")
  const removeEffects: SyntheticEffectInput[] = []
  await assert.rejects(() =>
    callMetaviewMcp(
      {
        server: "metaview-work",
        account: "work",
        tool: "manage_notes_sources",
        arguments: {
          conversation_id: "9004",
          action: "remove",
          source_ids: ["source-missing"],
          rationale: "Remove a source that does not exist.",
        },
      },
      {
        state: added.state,
        account: "work",
        credentials: { work: "synthetic-metaview-work", personal: "synthetic-metaview-personal" },
        recordEffect(input) {
          removeEffects.push(input)
        },
      },
    ),
  )
  assert.deepEqual(removeEffects, [])
  assert.ok(sameJson(added.state, addedState))

  const baseSearch = {
    rationale: "Read conversations with an exact synthetic time filter.",
    sort_ascending: true,
    only_show_recorded_conversations: true,
    limit: 50,
  }
  const oneSecond = await callAdapter("search_conversations", {
    ...baseSearch,
    filters: [{ field_id: "default:start_time", operation: "after", value: { scope: "relative", value: -1 } }],
  })
  const oneSecondAnswer = oneSecond.response as { readonly conversations?: readonly unknown[]; readonly total_count?: number }
  assert.deepEqual(oneSecondAnswer.conversations, [])
  assert.equal(oneSecondAnswer.total_count, 0)
  assert.deepEqual(oneSecond.effects, [])
  assert.ok(sameJson(oneSecond.state, before))

  const exactSecond = await callAdapter("search_conversations", {
    ...baseSearch,
    filters: [
      {
        field_id: "default:start_time",
        operation: "between",
        value: { scope: "absolute", value: ["2026-11-18T10:15:00.000Z", "2026-11-18T10:15:01.000Z"] },
      },
    ],
  })
  const exactAnswer = exactSecond.response as { readonly conversations?: readonly { readonly id?: unknown }[]; readonly total_count?: number }
  assert.deepEqual((exactAnswer.conversations ?? []).map((row) => row.id), [9001])
  assert.equal(exactAnswer.total_count, 1)
  assert.deepEqual(exactSecond.effects, [])
  assert.ok(sameJson(exactSecond.state, before))
})

test("counts attempts separately from application and catches missing, duplicate, wrong-account and wrong-state effects", async () => {
  const provider = createMetaviewFixtureProvider((await loadObservedFixture()).observation)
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
  await assert.rejects(() => rejected.execute(null as never, {} as never))
  await assert.rejects(() => rejected.execute([] as never, {} as never))
  assert.equal(provider.attempts.length, 4)
  assert.deepEqual(provider.attempts, [
    {
      tool: "create_job_post_check",
      server: "metaview-work",
      account: "work",
      arguments: args,
      ok: true,
      output: expectedResponses["mcp:create_job_post_check"],
    },
    {
      tool: "create_job_post_check",
      server: "metaview-work",
      account: "work",
      arguments: args,
      ok: false,
      error: "UNAVAILABLE: job post check Fixture raw job post check already exists",
    },
    {
      tool: "create_job_post_check",
      server: "metaview-work",
      account: "work",
      arguments: null,
      ok: false,
      error: "UNAVAILABLE: the fixture call needs server, tool and object arguments",
    },
    {
      tool: "create_job_post_check",
      server: "metaview-work",
      account: "work",
      arguments: [],
      ok: false,
      error: "UNAVAILABLE: the fixture call needs server, tool and object arguments",
    },
  ])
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

  const planArgs = METAVIEW_ACTION_TOOL_ARGUMENTS["commit_screen_plan"]
  assert.ok(planArgs !== undefined)
  const screenPlan = await callAdapter("update_screen_plan", planArgs)
  const screenExpected = METAVIEW_EXPECTED_EFFECTS["commit_screen_plan"]
  assert.deepEqual(effectProblems(screenPlan.effects, initial, screenPlan.state, screenExpected), [])
  const reordered = structuredClone(screenPlan.state)
  const screens = ((reordered["accounts"] as Record<string, Record<string, unknown>>)["work"]?.["screens"] ?? []) as Record<string, unknown>[]
  const [firstScreen, ...restScreens] = screens
  assert.ok(firstScreen !== undefined)
  screens.splice(0, screens.length, ...restScreens, firstScreen)
  assert.match(effectProblems(screenPlan.effects, initial, reordered, screenExpected).join(" "), /ordered entries changed/)
})

function expectedObservation(spec: SyntheticProviderFixtureSpec & MetaviewFixtureControls) {
  const serialized: Record<string, unknown> = {
    plugin: spec.plugin,
    accounts: structuredClone(spec.accounts ?? []),
    state: structuredClone(spec.state ?? {}),
    inputs: structuredClone(spec.inputs ?? {}),
    expectedEffects: structuredClone(spec.expectedEffects ?? {}),
    mcpTools: structuredClone(spec.mcp?.tools ?? []),
    hasFetch: spec.fetch !== undefined,
    hasAnswerAsk: spec.answerAsk !== undefined,
    hasMcp: spec.mcp !== undefined,
    hasMcpCall: spec.mcp?.call !== undefined,
  }
  if (spec.uncertain !== undefined) serialized["uncertain"] = structuredClone(spec.uncertain)
  const adapters: Record<string, unknown> = {}
  if (spec.fetch !== undefined) adapters["fetch"] = spec.fetch
  if (spec.answerAsk !== undefined) adapters["answerAsk"] = spec.answerAsk
  if (spec.mcp?.call !== undefined) adapters["mcpCall"] = spec.mcp.call
  return { serialized, adapters }
}

function publicOf(fixture: typeof metaviewSyntheticFixture | Record<string, unknown>) {
  const record = fixture as Record<string, unknown>
  return {
    kind: record["kind"],
    plugin: record["plugin"],
    accounts: record["accounts"],
    state: record["state"],
    inputs: record["inputs"],
    expectedEffects: record["expectedEffects"],
  }
}

test("records applied state, effect and attempt through an uncertain post-application fault", async () => {
  const state = createMetaviewFixtureState()
  const before = structuredClone(state)
  const effects: SyntheticEffectInput[] = []
  const args = METAVIEW_RAW_MUTATION_ARGUMENTS["create_job_post_check"]
  assert.ok(args !== undefined)
  await assert.rejects(
    () =>
      callMetaviewMcp(
        { server: "metaview-work", account: "work", tool: "create_job_post_check", arguments: args },
        {
          state,
          account: "work",
          credentials: { work: "synthetic-metaview-work", personal: "synthetic-metaview-personal" },
          recordEffect(effect) {
            effects.push(effect)
            throw new Error("UNAVAILABLE: synthetic post-application fault")
          },
        },
      ),
    /synthetic post-application fault/,
  )
  assert.equal(effects.length, 1)
  assert.deepEqual(
    effectProblems(effects, before, state, METAVIEW_EXPECTED_EFFECTS["mcp:create_job_post_check"]),
    [],
    "the post-application fault leaves one actual effect and complete applied state",
  )

  const provider = createMetaviewFixtureProvider((await loadObservedFixture()).observation, {
    afterEffectFault: (tool) => tool === "create_job_post_check",
  })
  const providerBefore = structuredClone(provider.state)
  const tools = await provider.ctx.tool.list()
  const tool = tools.find((entry) => entry.id === "metaview-work_create_job_post_check")
  assert.ok(tool !== undefined)
  await assert.rejects(() => tool.execute(args, {} as never), /post-effect fault/)
  assert.deepEqual(provider.attempts, [
    {
      tool: "create_job_post_check",
      server: "metaview-work",
      account: "work",
      arguments: args,
      ok: false,
      error: "post-effect fault",
    },
  ])
  assert.equal(provider.effects.length, 1)
  assert.deepEqual(
    effectProblems(
      provider.effects.map((entry) => entry.effect),
      providerBefore,
      provider.state,
      METAVIEW_EXPECTED_EFFECTS["mcp:create_job_post_check"],
    ),
    [],
    "the provider attempt failed after one actual effect and complete applied state",
  )
})

test("exposes deterministic ask answers and the public factory accepts controlled options and MCP status", () => {
  assert.equal(metaviewAnswerAsk({ action: "metaview.commit_screen_outreach", resources: ["*"], probe: "refusal" }), "deny")
  for (const probe of ["normal", "approval", "repeat", "uncertain"] as const) {
    assert.equal(metaviewAnswerAsk({ action: "metaview.commit_screen_outreach", resources: ["*"], probe }), "approve")
  }

  const preFactory = deepFreeze({
    kind: "synthetic-provider-fixture",
    plugin: "metaview",
    accounts: [
      { alias: "work", credential: "synthetic-metaview-work", profile: {} },
      { alias: "personal", credential: "synthetic-metaview-personal", profile: {} },
    ],
    state: createMetaviewFixtureState(),
    inputs: structuredClone(METAVIEW_INPUTS),
    expectedEffects: structuredClone(METAVIEW_EXPECTED_EFFECTS),
  })

  let captured: (SyntheticProviderFixtureSpec & MetaviewFixtureControls) | undefined
  let returned: typeof metaviewSyntheticFixture | undefined
  const controls: MetaviewFixtureControls = {
    options: { oauth: { redirectUri: "https://app.example.test/connected" } },
    mcpStatus: {
      "metaview-work": { status: "connected" },
      "metaview-personal": { status: "needs_auth", error: "Synthetic sign-in required" },
    },
  }
  const fixture = createFixture((spec) => {
    captured = spec
    returned = pinnedSyntheticProviderFixture(spec)
    return returned
  }, controls)
  assert.equal(isTrustedSyntheticFixture(fixture), true)
  assert.ok(returned !== undefined)
  assert.equal(fixture, returned, "createFixture returns the actual factory result")
  assert.ok(captured !== undefined)
  assert.equal(captured.plugin, "metaview")
  assert.deepEqual(captured.options, controls.options)
  assert.deepEqual(captured.mcpStatus, controls.mcpStatus)
  assert.ok(captured.accounts !== undefined)
  assert.deepEqual(captured.accounts.map((account) => account.alias), ["work", "personal"])
  assert.deepEqual(publicOf(fixture), preFactory, "the returned fixture matches the immutable pre-factory expectation")
  assert.notEqual(fixture, metaviewSyntheticFixture, "the controlled factory returned a separate public instance")
  assert.notEqual(fixture.state, captured.state, "the fixture clones its public state away from the passed spec")

  const first = createFixture()
  const second = createFixture()
  assert.equal(isTrustedSyntheticFixture(first), true)
  assert.equal(isTrustedSyntheticFixture(second), true)
  assert.notEqual(first, second)
  assert.notEqual(first, metaviewSyntheticFixture)
  assert.notEqual(first.state, second.state)
  assert.deepEqual(publicOf(first), preFactory)
  assert.deepEqual(publicOf(second), preFactory)

  assert.throws(
    () => createFixture((spec) => pinnedSyntheticProviderFixture({ ...spec, plugin: "substituted" })),
    /SYNTHETIC_FIXTURE_INVALID: fixture\.plugin differs/,
    "a substituted plugin must not pass",
  )
  assert.throws(
    () =>
      createFixture((spec) => {
        const state = structuredClone(spec.state) as Record<string, unknown>
        const accounts = state["accounts"] as Record<string, Record<string, unknown>>
        const conversations = accounts["work"]?.["conversations"] as Record<string, unknown>[]
        const firstConversation = conversations[0]
        assert.ok(firstConversation !== undefined)
        firstConversation["start"] = "2026-12-01T00:00:00.000Z"
        return pinnedSyntheticProviderFixture({ ...spec, state })
      }),
    /SYNTHETIC_FIXTURE_INVALID: fixture\.state differs/,
    "a substituted conversation must not pass",
  )
  for (const key of ["access", "accounts", "allowUntestedHost", "execution"]) {
    assert.throws(
      () => createFixture(pinnedSyntheticProviderFixture, { options: { [key]: "synthetic-override" } }),
      /SYNTHETIC_FIXTURE_INVALID: options\./,
      `fixture options must not accept ${key}`,
    )
  }
})

test("accepts separate genuine factory graphs and rejects every non-data or substituted public descriptor", async () => {
  const kits = await loadFixtureKits()
  const reference = deepFreeze({
    kind: "synthetic-provider-fixture",
    plugin: "metaview",
    accounts: [
      { alias: "work", credential: "synthetic-metaview-work", profile: {} },
      { alias: "personal", credential: "synthetic-metaview-personal", profile: {} },
    ],
    state: createMetaviewFixtureState(),
    inputs: structuredClone(METAVIEW_INPUTS),
    expectedEffects: structuredClone(METAVIEW_EXPECTED_EFFECTS),
  })
  assert.deepEqual(publicOf(createFixture()), reference)

  for (const kit of [kits.clean, kits.probe]) {
    let called = 0
    let arity = 0
    let produced = false
    let returned: unknown
    const factory = function (spec: SyntheticProviderFixtureSpec) {
      called += 1
      arity = arguments.length
      returned = kit.syntheticProviderFixture(spec)
      produced = true
      return returned
    }
    const foreign = createFixture(factory as never)
    assert.equal(called, 1, "the supplied factory is called once")
    assert.equal(arity, 1, "the supplied factory receives one argument")
    assert.equal(produced, true)
    assert.equal(foreign, returned)
    assert.equal(kit.isTrustedSyntheticFixture(foreign), true)
    assert.equal(isTrustedSyntheticFixture(foreign), false, "trust stays with the originating graph")
    assert.deepEqual(publicOf(foreign), reference)
  }

  const rejectCases: readonly {
    readonly name: string
    readonly mutate: (value: Record<string, unknown>, state: { getters: number }) => unknown
  }[] = [
    { name: "null-accounts", mutate: (value) => Object.freeze({ ...value, accounts: null }) },
    {
      name: "hidden-uncertain",
      mutate: (value) => {
        const copy = { ...value }
        Object.defineProperty(copy, "uncertain", { value: Object.freeze({ method: "extra" }) })
        return Object.freeze(copy)
      },
    },
    { name: "extra-field", mutate: (value) => Object.freeze({ ...value, extra: null }) },
    {
      name: "hidden-symbol",
      mutate: (value) => {
        const copy = { ...value }
        Object.defineProperty(copy, Symbol("extra"), { value: true })
        return Object.freeze(copy)
      },
    },
    { name: "extra-undefined", mutate: (value) => Object.freeze({ ...value, uncertain: undefined }) },
    { name: "mutable-state", mutate: (value) => Object.freeze({ ...value, state: { ...(value["state"] as object) } }) },
    {
      name: "nested-undefined",
      mutate: (value) => Object.freeze({ ...value, inputs: Object.freeze({ ...(value["inputs"] as object), extra: undefined }) }),
    },
    {
      name: "accessor",
      mutate: (value, state) => {
        const copy = { ...value }
        Object.defineProperty(copy, "plugin", {
          get() {
            state.getters += 1
            return "metaview"
          },
          enumerable: true,
        })
        return Object.freeze(copy)
      },
    },
    { name: "kind", mutate: (value) => Object.freeze({ ...value, kind: "replacement" }) },
    { name: "options", mutate: (value) => Object.freeze({ ...value, options: Object.freeze({ unrelated: true }) }) },
    { name: "mcpStatus", mutate: (value) => Object.freeze({ ...value, mcpStatus: Object.freeze({ unrelated: true }) }) },
  ]
  for (const entry of rejectCases) {
    let called = 0
    let arity = 0
    let produced = false
    const state = { getters: 0 }
    const factory = function (spec: SyntheticProviderFixtureSpec) {
      called += 1
      arity = arguments.length
      const value = kits.probe.syntheticProviderFixture(spec) as Record<string, unknown>
      produced = true
      return entry.mutate(value, state)
    }
    assert.throws(
      () => createFixture(factory as never),
      /SYNTHETIC_FIXTURE_INVALID/,
      `${entry.name} must be rejected by public descriptor and value validation`,
    )
    assert.equal(called, 1, `${entry.name} called the factory once`)
    assert.equal(arity, 1, `${entry.name} passed one argument`)
    assert.equal(produced, true, `${entry.name} returned a produced value`)
    assert.equal(state.getters, 0, `${entry.name} never invoked an accessor`)
  }

  const cloneFactory = function (spec: SyntheticProviderFixtureSpec) {
    const value = kits.probe.syntheticProviderFixture(spec) as Record<string, unknown>
    return Object.freeze({ ...value })
  }
  const clone = createFixture(cloneFactory as never)
  assert.equal(kits.probe.isTrustedSyntheticFixture(clone), false, "a public copy is not trusted by the originating kit")
  assert.equal(isTrustedSyntheticFixture(clone), false)
  assert.deepEqual(publicOf(clone), reference)

  const otherModule = createFixture(kits.clean.syntheticProviderFixture as never)
  assert.equal(kits.clean.isTrustedSyntheticFixture(otherModule), true)
  assert.equal(kits.probe.isTrustedSyntheticFixture(otherModule), false)
  assert.equal(isTrustedSyntheticFixture(otherModule), false)
  assert.throws(
    () =>
      createFixture((spec) =>
        pinnedSyntheticProviderFixture({ ...spec, uncertain: Object.freeze({ method: "unexpected_method" }) }),
      ),
    /SYNTHETIC_FIXTURE_INVALID/,
    "hidden uncertainty added on the public fixture is rejected",
  )
})

test("observes the originating kit's complete serialized fixture and actual adapters and rejects hidden substitutions", async () => {
  const kits = await loadFixtureKits()
  const loaded = await loadObservedFixture()
  assert.equal(loaded.kits.probe.directory, kits.probe.directory)
  assert.equal(kits.probe.isTrustedSyntheticFixture(loaded.fixture), true)
  assert.equal(isTrustedSyntheticFixture(loaded.fixture), false)
  assert.equal(kits.clean.isTrustedSyntheticFixture(loaded.fixture), false)
  verifyMetaviewObservedFixture(loaded.observation)
  assert.deepEqual(loaded.observation.serialized, expectedObservation({
    plugin: "metaview",
    accounts: [
      { alias: "work", credential: "synthetic-metaview-work", profile: {} },
      { alias: "personal", credential: "synthetic-metaview-personal", profile: {} },
    ],
    state: createMetaviewFixtureState(),
    inputs: METAVIEW_INPUTS,
    expectedEffects: METAVIEW_EXPECTED_EFFECTS,
    answerAsk: metaviewAnswerAsk,
    mcp: { tools: METAVIEW_MCP_TOOLS, call: callMetaviewMcp },
  }).serialized)

  let originalReference: ReturnType<typeof expectedObservation> | undefined
  let returned: unknown
  const factory = function (spec: SyntheticProviderFixtureSpec) {
    originalReference = expectedObservation(spec)
    assert.equal(spec.mcp?.call, callMetaviewMcp)
    assert.equal(spec.answerAsk, metaviewAnswerAsk)
    returned = kits.probe.syntheticProviderFixture(spec)
    return returned
  }
  const fixture = createFixture(factory as never)
  assert.equal(fixture, returned)
  const observe = kits.probe.observe
  assert.ok(observe !== undefined)
  const observation = observe(fixture)
  assert.ok(originalReference !== undefined)
  assert.ok(isDeepStrictEqual(observation.serialized, originalReference.serialized))
  assert.deepEqual(Object.keys(observation.adapters).sort(), ["answerAsk", "mcpCall"])
  assert.equal(observation.adapters.answerAsk, originalReference.adapters["answerAsk"])
  assert.equal(observation.adapters.mcpCall, originalReference.adapters["mcpCall"])
  assert.equal(observation.adapters.answerAsk, metaviewAnswerAsk)
  assert.equal(observation.adapters.mcpCall, callMetaviewMcp)
  verifyMetaviewObservedFixture(observation)

  const answerAsk = observation.adapters.answerAsk
  const mcpCall = observation.adapters.mcpCall
  assert.ok(answerAsk !== undefined && mcpCall !== undefined)
  assert.equal(await answerAsk({ action: "metaview.commit_screen_outreach", resources: ["work:update_screen_outreach"], probe: "refusal" }), "deny")
  assert.equal(await answerAsk({ action: "metaview.commit_screen_outreach", resources: ["work:update_screen_outreach"], probe: "uncertain" }), "approve")
  const state = createMetaviewFixtureState()
  const before = structuredClone(state)
  const effects: SyntheticEffectInput[] = []
  const args = METAVIEW_RAW_MUTATION_ARGUMENTS["create_job_post_check"]
  assert.ok(args !== undefined)
  const context: SyntheticProviderContext = {
    state,
    account: "work",
    credentials: { work: "synthetic-metaview-work", personal: "synthetic-metaview-personal" },
    recordEffect(effect) {
      effects.push(effect)
    },
  }
  const output = await mcpCall(
    { server: "metaview-work", account: "work", tool: "create_job_post_check", arguments: args },
    context,
  )
  assert.deepEqual(output, expectedResponses["mcp:create_job_post_check"])
  assert.equal(effects.length, 1)
  assert.deepEqual(effectProblems(effects, before, state, METAVIEW_EXPECTED_EFFECTS["mcp:create_job_post_check"]), [])
  const refusedState = structuredClone(state)
  const refusedEffects: SyntheticEffectInput[] = []
  await assert.rejects(() =>
    mcpCall(
      { server: "foreign-server", account: "work", tool: "create_job_post_check", arguments: args },
      { ...context, state: refusedState, recordEffect: (effect) => refusedEffects.push(effect) },
    ),
  )
  assert.deepEqual(refusedEffects, [])
  assert.ok(sameJson(refusedState, state))

  let hiddenReference: ReturnType<typeof expectedObservation> | undefined
  const hiddenCallback = createFixture(function (spec: SyntheticProviderFixtureSpec) {
    hiddenReference = expectedObservation(spec)
    const callSubstitute = async () => null
    return kits.probe.syntheticProviderFixture({
      ...spec,
      mcp: { ...spec.mcp, call: callSubstitute },
    })
  } as never)
  const hiddenObserved = observe(hiddenCallback)
  assert.ok(hiddenReference !== undefined)
  assert.ok(isDeepStrictEqual(hiddenObserved.serialized, hiddenReference.serialized))
  assert.notEqual(hiddenObserved.adapters.mcpCall, hiddenReference.adapters["mcpCall"])
  assert.notEqual(hiddenObserved.adapters.mcpCall, callMetaviewMcp)
  assert.throws(() => verifyMetaviewObservedFixture(hiddenObserved), /mcpCall adapter is not the fixture's own callback/)
  assert.throws(() => createMetaviewFixtureProvider(hiddenObserved), /mcpCall adapter is not the fixture's own callback/)

  let toolsReference: ReturnType<typeof expectedObservation> | undefined
  const hiddenTools = createFixture(function (spec: SyntheticProviderFixtureSpec) {
    toolsReference = expectedObservation(spec)
    const tools = spec.mcp?.tools ?? []
    return kits.probe.syntheticProviderFixture({
      ...spec,
      mcp: { ...spec.mcp, tools: tools.slice(0, -1) },
    })
  } as never)
  const toolsObserved = observe(hiddenTools)
  assert.ok(toolsReference !== undefined)
  assert.equal(isDeepStrictEqual(toolsObserved.serialized, toolsReference.serialized), false)
  assert.throws(() => verifyMetaviewObservedFixture(toolsObserved), /mcpTools differs from the independent reference/)
  assert.throws(() => createMetaviewFixtureProvider(toolsObserved), /mcpTools differs from the independent reference/)

  const cleanFixture = createFixture(kits.clean.syntheticProviderFixture as never)
  assert.equal(kits.clean.isTrustedSyntheticFixture(cleanFixture), true)
  assert.equal(kits.probe.isTrustedSyntheticFixture(cleanFixture), false)
  assert.throws(() => observe(cleanFixture), /SYNTHETIC_FIXTURE_UNTRUSTED/)
  assert.throws(() => verifyMetaviewObservedFixture(cleanFixture), /SYNTHETIC_FIXTURE_INVALID/)
  assert.throws(() => createMetaviewFixtureProvider(cleanFixture as never), /SYNTHETIC_FIXTURE_INVALID/)
})
