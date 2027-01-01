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
  type SyntheticMcpCall,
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
  METAVIEW_EXPECTED_RESPONSES,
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

test("exposes deterministic ask answers and the public factory accepts controlled options and MCP status", async () => {
  assert.equal(metaviewAnswerAsk({ action: "metaview.commit_screen_outreach", resources: ["*"], probe: "refusal" }), "deny")
  for (const probe of ["normal", "approval", "repeat", "uncertain"] as const) {
    assert.equal(metaviewAnswerAsk({ action: "metaview.commit_screen_outreach", resources: ["*"], probe }), "approve")
  }

  const publicOf = (fixture: typeof metaviewSyntheticFixture) => ({
    plugin: fixture.plugin,
    accounts: fixture.accounts,
    state: fixture.state,
    inputs: fixture.inputs,
    expectedEffects: fixture.expectedEffects,
  })
  const preFactory = deepFreeze({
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
    /SYNTHETIC_FIXTURE_INVALID: the fixture factory returned a substituted/,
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
    /SYNTHETIC_FIXTURE_INVALID: the fixture factory returned a substituted/,
    "a substituted conversation must not pass",
  )

  const seen: string[] = []
  const adapted = createFixture((spec) => {
    const call = spec.mcp?.call
    assert.ok(call !== undefined)
    Object.assign(spec, {
      mcp: {
        ...spec.mcp,
        call: (request: SyntheticMcpCall, context: SyntheticProviderContext) => {
          seen.push(request.tool)
          return call(request, context)
        },
      },
    })
    return pinnedSyntheticProviderFixture(spec)
  })
  const provider = createMetaviewFixtureProvider(adapted)
  const providerTools = await provider.ctx.tool.list()
  assert.equal(providerTools.length, 146)
  const adaptedTool = providerTools.find((entry) => entry.id === "metaview-work_create_job_post_check")
  assert.ok(adaptedTool !== undefined)
  const adaptedArgs = METAVIEW_RAW_MUTATION_ARGUMENTS["create_job_post_check"]
  assert.ok(adaptedArgs !== undefined)
  const adaptedResult = (await adaptedTool.execute(adaptedArgs, {} as never)) as { readonly output?: unknown }
  assert.deepEqual(adaptedResult.output, expectedResponses["mcp:create_job_post_check"])
  assert.deepEqual(seen, ["create_job_post_check"])
  assert.equal(provider.effects.length, 1)

  const broken = createFixture((spec) => {
    Object.assign(spec, {
      mcp: {
        ...spec.mcp,
        call: () => {
          throw new Error("substituted adapter invoked")
        },
      },
    })
    return pinnedSyntheticProviderFixture(spec)
  })
  const brokenProvider = createMetaviewFixtureProvider(broken)
  const brokenTools = await brokenProvider.ctx.tool.list()
  const brokenTool = brokenTools.find((entry) => entry.id === "metaview-work_create_job_post_check")
  assert.ok(brokenTool !== undefined)
  await assert.rejects(() => brokenTool.execute(adaptedArgs, {} as never), /substituted adapter invoked/)
  assert.equal(brokenProvider.attempts.length, 1)
  assert.equal(brokenProvider.attempts[0]?.ok, false)
  assert.match(brokenProvider.attempts[0]?.error ?? "", /substituted adapter invoked/)
  assert.equal(brokenProvider.effects.length, 0)

  for (const key of ["access", "accounts", "allowUntestedHost", "execution"]) {
    assert.throws(
      () => createFixture(pinnedSyntheticProviderFixture, { options: { [key]: "synthetic-override" } }),
      /SYNTHETIC_FIXTURE_INVALID: options\./,
      `fixture options must not accept ${key}`,
    )
  }
})
