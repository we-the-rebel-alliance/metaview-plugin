// The shared MCP action allowance and allow-by-default guard: under `ask-changes` every mutating raw call asks every
// time (declining sends nothing, approving sends once; `read-only` still refuses it), under `all` the person's own
// OpenCode rules decide, and a commit's own fresh inner call id is allowed for its one vendor tool.
import assert from "node:assert/strict"
import { test } from "node:test"
import { toolAction } from "@we-the-rebel-alliance/plugin-contract/access"
import { checkManifest } from "@we-the-rebel-alliance/plugin-contract/manifest"
import { createMcpActionAllowance, register, type McpActionAllowance, type RegisterContext } from "@we-the-rebel-alliance/plugin-contract/register"
import { handlersFor } from "../../src/handlers/index.ts"
import { classifyMcpCall, DISCLOSED_TOOLS, withPermissionDisclosure } from "../../src/mcp-classify.ts"
import { manifest, packageName } from "../../src/manifest.ts"
import { createProvider, type ProviderHost } from "../../src/provider/client.ts"
import { fakeHost } from "../support/fake-metaview.ts"
import { providerCall, runtimeFor } from "../support/handlers.ts"

const actionFor = (alias: string, tool: string): string => toolAction(alias === "default" ? "metaview" : `metaview-${alias}`, tool)

const ROUTES: Readonly<Record<string, string>> = {
  create_snippet: "metaview.snippet",
  create_ai_field: "metaview.ai-field",
  resolve_job_post_suggestion: "metaview.job-post-suggestion",
  update_screen_plan: "metaview.screen-plan",
  generate_notes: "metaview.notes",
  send_reports_message: "metaview.report-message",
  send_sourcing_message: "metaview.sourcing-search",
  update_screen_outreach: "metaview.screen-outreach",
  give_application_review_candidate_feedback: "metaview.application-review-decide",
}

const GUARDED_RAW_WRITES: readonly string[] = Object.keys(ROUTES)

const allowanceFor = (aliases: readonly string[]): McpActionAllowance =>
  createMcpActionAllowance({ plugin: manifest.plugin.name, aliases, manifest, routes: ROUTES })

interface EvaluateEvent {
  readonly sessionID: string
  readonly action: string
  readonly resources: readonly string[]
  readonly metadata?: Record<string, unknown> | undefined
  readonly source?: { readonly type?: string; readonly messageID?: string; readonly id?: string } | undefined
  effect: "allow" | "deny" | "ask"
  message?: string | undefined
}

interface FakeToolEntry {
  readonly id: string
  execute: (input: unknown, call: { readonly sessionID: string; readonly messageID?: string; readonly id?: string }) => Promise<unknown>
}

interface AssertCall {
  readonly action: string
  readonly metadata?: Readonly<Record<string, unknown>> | undefined
}

async function hookHost(options: {
  readonly access?: "all" | "ask-changes" | "read-only"
  readonly rawTools?: readonly FakeToolEntry[]
  readonly onAssert?: (call: AssertCall) => Promise<void> | void
} = {}): Promise<{ evaluate: (event: EvaluateEvent) => void | Promise<void>; readonly asks: AssertCall[]; dispose: () => Promise<void> }> {
  const agents = [{ id: "build", permissions: [{ action: "*", resource: "*", effect: "allow" }] }]
  const rawTools = options.rawTools ?? []
  const asks: AssertCall[] = []
  const evaluators: ((event: EvaluateEvent) => void | Promise<void>)[] = []
  const context = {
    options: { access: options.access ?? "all", accounts: { work: {}, personal: {} } },
    agent: {
      async list() {
        return { data: agents }
      },
      async get() {
        return { data: { permissions: agents[0]?.permissions ?? [] } }
      },
      async transform(callback: (editor: { list(): readonly (typeof agents)[number][]; update(id: string, change: (agent: { permissions: unknown[] }) => void): void }) => void) {
        callback({
          list: () => agents,
          update: (id, change) => {
            const agent = agents.find((candidate) => candidate.id === id)
            if (agent !== undefined) change(agent)
          },
        })
        return { dispose: async () => {} }
      },
    },
    tool: {
      async transform(callback: (editor: { list(): readonly FakeToolEntry[]; update(id: string, change: (tool: FakeToolEntry) => void): void; namespace(values: unknown): void; add(tool: unknown): void }) => void) {
        callback({
          list: () => rawTools,
          update: (id, change) => {
            const tool = rawTools.find((entry) => entry.id === id)
            if (tool !== undefined) change(tool)
          },
          namespace: () => {},
          add: () => {},
        })
        return { dispose: async () => {} }
      },
    },
    session: {
      async get() {
        return { agent: "build", permissions: [] }
      },
    },
    permission: {
      async hook(name: string, callback: (event: EvaluateEvent) => void | Promise<void>) {
        if (name === "evaluate") evaluators.push(callback)
        return {
          dispose: async () => {
            const index = evaluators.indexOf(callback)
            if (index !== -1) evaluators.splice(index, 1)
          },
        }
      },
      async assert(call: AssertCall) {
        asks.push(call)
        await options.onAssert?.(call)
      },
      async list() {
        return []
      },
      async reply() {},
    },
    rpc: {
      async register() {
        return { events: { emit: async () => {} }, dispose: async () => {} }
      },
    },
  } as unknown as RegisterContext
  const allowance = allowanceFor(["work", "personal"])
  const registration = await register(context, manifest, handlersFor(runtimeFor()), { mcpGuard: { actions: allowance, classifyMcpCall } })
  assert.ok(evaluators.length >= 1, "the shared guard installs at least one evaluate hook")
  const evaluate = async (event: EvaluateEvent): Promise<void> => {
    for (const callback of evaluators) await callback(event)
  }
  return { evaluate, asks, dispose: registration.dispose }
}

const eventFor = (alias: string, tool: string, id: string, effect: "allow" | "deny" | "ask" = "ask"): EvaluateEvent => ({
  sessionID: "ses_test",
  action: actionFor(alias, tool),
  resources: ["*"],
  metadata: { input: {} },
  source: { type: "tool", messageID: "msg_test", id },
  effect,
})

const expectAsk = (event: EvaluateEvent): void => {
  assert.equal(event.effect, "ask")
  assert.equal(event.metadata?.["required"], true)
}

test("under ask-changes a direct raw Metaview action write asks every time: no sends nothing, yes sends once", async () => {
  assert.deepEqual([...GUARDED_RAW_WRITES].sort(), [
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
  const allowance = allowanceFor(["default", "work", "personal"])
  for (const alias of ["default", "work", "personal"]) {
    for (const tool of GUARDED_RAW_WRITES) {
      const route = allowance.routeFor(actionFor(alias, tool))
      assert.ok(route !== undefined)
      assert.ok(allowance.actions.includes(actionFor(alias, tool)))
    }
  }
  const { evaluate, dispose } = await hookHost({ access: "ask-changes" })
  try {
    for (const alias of ["work", "personal"]) {
      for (const tool of GUARDED_RAW_WRITES) {
        const event = eventFor(alias, tool, "call_direct", "allow")
        await evaluate(event)
        expectAsk(event)
      }
    }
  } finally {
    await dispose()
  }

  let calls = 0
  let approved = false
  const rawAction = actionFor("work", "create_ai_field")
  const rawTool: FakeToolEntry = {
    id: rawAction,
    execute: async () => {
      calls += 1
      return { ok: true }
    },
  }
  const wrapped = await hookHost({
    access: "ask-changes",
    rawTools: [rawTool],
    onAssert: async () => {
      if (!approved) throw new Error("declined by user")
    },
  })
  try {
    await assert.rejects(() => rawTool.execute({ name: "Field" }, { sessionID: "ses_test", messageID: "msg_test", id: "call_no" }), /declined by user/)
    assert.equal(calls, 0, "declining a direct raw tool sends nothing")

    approved = true
    await rawTool.execute({ name: "Field" }, { sessionID: "ses_test", messageID: "msg_test", id: "call_yes" })
    assert.equal(calls, 1, "approving a direct raw tool sends once")
    assert.equal(wrapped.asks.length, 2)
    assert.equal(wrapped.asks[0]?.metadata?.["required"], true)
    assert.equal(wrapped.asks[1]?.metadata?.["required"], true)
  } finally {
    await wrapped.dispose()
  }
})

test("allow-by-default leaves raw tools to the person's rules, and ask-changes forces every mutating call", async () => {
  const allow = await hookHost({ access: "all" })
  try {
    const untouched: EvaluateEvent[] = [
      eventFor("work", "search_conversations", "call_read", "ask"),
      eventFor("work", "upsert_job_post_template", "call_raw_other", "allow"),
      eventFor("work", "enrich_candidate_contacts", "call_spending", "allow"),
      eventFor("work", "update_screen_outreach", "call_outreach", "allow"),
      { ...eventFor("work", "search_conversations", "call_commit"), action: "metaview.commit_snippet", effect: "ask" },
      { ...eventFor("work", "search_conversations", "call_plan"), action: "metaview.plan_snippet", effect: "allow" },
      { ...eventFor("work", "search_conversations", "call_other"), action: "github_create_issue", effect: "ask" },
    ]
    for (const event of untouched) {
      const effect = event.effect
      await allow.evaluate(event)
      assert.equal(event.effect, effect, event.action)
    }
    const denied = eventFor("work", "update_screen_outreach", "call_denied", "deny")
    await allow.evaluate(denied)
    assert.equal(denied.effect, "deny", "a user deny rule still applies under all")
  } finally {
    await allow.dispose()
  }

  const strict = await hookHost({ access: "ask-changes" })
  try {
    for (const tool of ["enrich_candidate_contacts", "manage_notes_sources", "run_job_post_checks", "give_sourcing_feedback", "update_screen_outreach", "submit_feedback", "create_job_post_check"]) {
      const event = eventFor("work", tool, `call_${tool}`, "allow")
      await strict.evaluate(event)
      expectAsk(event)
    }
  } finally {
    await strict.dispose()
  }
})

test("a matched inner call is allowed only for the dispatched tool id, and the allowance does not leak", async () => {
  const allowance = allowanceFor(["default", "work", "personal"])
  const expected = actionFor("work", "create_ai_field")
  const release = allowance.dispatch("call_inner", expected)
  assert.equal(allowance.allows("call_inner", expected), true)
  assert.equal(allowance.allows("call_inner", actionFor("work", "create_snippet")), false)
  assert.equal(allowance.allows("call_inner", actionFor("default", "create_ai_field")), false)
  release()
  assert.equal(allowance.allows("call_inner", expected), false)

  const { evaluate, dispose } = await hookHost({ access: "ask-changes" })
  try {
    const allowed = eventFor("work", "create_ai_field", "call_inner")
    const wrongTool = eventFor("work", "create_snippet", "call_inner")
    const wrongAlias = eventFor("personal", "create_ai_field", "call_inner")
    const releaseHook = allowance.dispatch("call_inner", expected)
    await evaluate(allowed)
    await evaluate(wrongTool)
    await evaluate(wrongAlias)
    assert.equal(allowed.effect, "allow")
    expectAsk(wrongTool)
    expectAsk(wrongAlias)
    releaseHook()
    const after = eventFor("work", "create_ai_field", "call_inner")
    await evaluate(after)
    expectAsk(after)
  } finally {
    await dispose()
  }
})

test("a commit runs its vendor tool under a fresh call_<uuid> id while the outer id still asks", async () => {
  const allowance = allowanceFor(["work"])
  const action = actionFor("work", "create_ai_field")
  let seen = ""
  let allowedDuring = false
  const innerHost = fakeHost()
  const originalList = innerHost.tool.list
  const host = {
    ...innerHost,
    tool: {
      list: async () =>
        (await originalList()).map((entry) =>
          entry.id === action
            ? {
                ...entry,
                execute: async (_input: unknown, callContext: { id?: string | undefined }) => {
                  seen = callContext.id ?? ""
                  allowedDuring = allowance.allows(seen, action)
                  return { output: { field_id: "AI:created" } }
                },
              }
            : entry,
        ),
    },
  } as unknown as ProviderHost
  const provider = createProvider(host, { plugin: manifest.plugin.name, package: packageName, mcpAllowance: allowance })
  const answer = await provider.tool("work", "create_ai_field", { name: "Field", prompt: "P", value_type: "single_line_text" }, providerCall())
  assert.deepEqual(answer, { field_id: "AI:created" })
  assert.match(seen, /^call_[0-9a-f-]{36}$/)
  assert.notEqual(seen, "call_test")
  assert.equal(allowedDuring, true)
  assert.equal(allowance.allows(seen, action), false)
  assert.equal(allowance.allows("call_test", action), false)
})

test("the manifest keeps guarded rows asking, other raw mutations class-based, and spending tools classified", () => {
  const checked = checkManifest(manifest)
  assert.equal(checked.ok, true, checked.ok ? "" : checked.problems.join("; "))
  for (const action of manifest.actions) {
    assert.equal(manifest.methods[action.commit]?.effect, "ask", `${action.commit} asks`)
    for (const operation of manifest.methods[action.commit]?.operations ?? []) {
      const expected = GUARDED_RAW_WRITES.includes(operation) ? "ask" : undefined
      assert.equal(manifest.methods[`mcp:${operation}`]?.effect, expected, `${operation} raw tool is ${expected}`)
    }
  }
  for (const [name, method] of Object.entries(manifest.methods)) {
    if (name.startsWith("mcp:")) {
      if (method.class === "read") continue
      const tool = name.slice("mcp:".length)
      const strict = ["send", "share", "delete", "admin", "export"].includes(method.class)
      const expected = GUARDED_RAW_WRITES.includes(tool) || strict ? "ask" : undefined
      assert.equal(method.effect, expected, `${name} is ${expected}`)
      continue
    }
    if (method.commits !== undefined || name === "accounts_add" || name === "accounts_remove") assert.equal(method.effect, "ask", `${name} asks`)
    else assert.equal(method.effect, undefined, `${name} has no unexpected effect`)
  }
  assert.equal(manifest.methods["mcp:update_screen_plan"]?.effect, "ask", "the action-backed screen plan tool asks")
  assert.equal(manifest.methods["mcp:update_application_review_rules"]?.class, "admin", "workspace-wide rules are admin")
  assert.equal(manifest.methods["mcp:update_application_review_rules"]?.effect, "ask", "workspace-wide rules ask every time")
  for (const tool of [
    "enrich_candidate_contacts",
    "manage_notes_sources",
    "run_job_post_checks",
    "give_sourcing_feedback",
    "update_screen_outreach",
    "update_application_review_icp",
    "restore_application_review_icp",
  ]) {
    assert.deepEqual(classifyMcpCall(tool), { class: manifest.methods[`mcp:${tool}`]?.class, forced: true }, `${tool} is forced`)
  }
  for (const tool of ["create_job_post_check", "upsert_job_post_template"]) {
    assert.equal(classifyMcpCall(tool), undefined, `${tool} is ordinary`)
  }
})

test("permission questions put ATS, email, admin, rerank and enrichment price lines first", () => {
  const toolByAction = new Map<string, string>()
  for (const tool of DISCLOSED_TOOLS) {
    toolByAction.set(actionFor("default", tool), tool)
    toolByAction.set(actionFor("work", tool), tool)
  }
  const ask = (action: string, input: Record<string, unknown>) =>
    withPermissionDisclosure({ action, metadata: { required: true, input } }, toolByAction) as {
      metadata: { required: true; input: Record<string, unknown> }
    }

  const reject = ask(actionFor("work", "give_application_review_candidate_feedback"), { decision: "REJECT", candidate_ids: ["c1"], warning: "safe" })
  assert.equal(Object.keys(reject.metadata.input)[0], "warning")
  assert.match(String(reject.metadata.input["warning"]), /ATS/)
  assert.match(String(reject.metadata.input["warning"]), /rejection email/)
  assert.match(String(reject.metadata.input["warning"]), /cannot be undone/)

  const deadline = ask(actionFor("default", "update_screen_outreach"), { reject_at_deadline: true })
  assert.equal(Object.keys(deadline.metadata.input)[0], "warning")
  assert.match(String(deadline.metadata.input["warning"]), /reject_at_deadline is true/)
  assert.match(String(deadline.metadata.input["warning"]), /ATS/)

  const seq = ask(actionFor("default", "manage_candidate_sequence"), { action: "enroll" })
  assert.equal(Object.keys(seq.metadata.input)[0], "warning")
  assert.match(String(seq.metadata.input["warning"]), /outreach/i)

  const ats = ask(actionFor("default", "post_sourcing_candidates_to_ats"), { candidate_ids: ["c1"] })
  assert.equal(Object.keys(ats.metadata.input)[0], "warning")
  assert.match(String(ats.metadata.input["warning"]), /ATS/)
  assert.match(String(ats.metadata.input["warning"]), /cannot be undone/)

  const rules = ask(actionFor("default", "update_application_review_rules"), { rules: "" })
  assert.equal(Object.keys(rules.metadata.input)[0], "warning")
  assert.match(String(rules.metadata.input["warning"]), /Clears all workspace-wide/)

  const icp = ask(actionFor("default", "update_application_review_icp"), { application_review_id: "r1" })
  assert.equal(Object.keys(icp.metadata.input)[0], "warning")
  assert.match(String(icp.metadata.input["warning"]), /reranks every admitted candidate/)

  const restore = ask(actionFor("default", "restore_application_review_icp"), { application_review_id: "r1" })
  assert.equal(Object.keys(restore.metadata.input)[0], "warning")
  assert.match(String(restore.metadata.input["warning"]), /reranks every admitted candidate/)

  const phone = ask(actionFor("work", "enrich_candidate_contacts"), { candidate_ids: ["c1"], enrichment_type: "phone", cost: "free" })
  assert.equal(Object.keys(phone.metadata.input)[0], "cost")
  assert.match(String(phone.metadata.input["cost"]), /10 credits per net-new phone number found/)

  const email = ask(actionFor("work", "enrich_candidate_contacts"), { candidate_ids: ["c1"], enrichment_type: "email" })
  assert.equal(Object.keys(email.metadata.input)[0], "cost")
  assert.match(String(email.metadata.input["cost"]), /3 credits per net-new email found/)

  const untouched = { action: actionFor("work", "fetch_candidates"), metadata: { required: true, input: { ids: ["1"] } } }
  assert.equal(withPermissionDisclosure(untouched, toolByAction), untouched)
})

test("under ask-changes update_screen_outreach asks freshly with its disclosure and sends nothing when declined", async () => {
  let calls = 0
  let approved = false
  const action = actionFor("work", "update_screen_outreach")
  const toolByAction = new Map<string, string>([[action, "update_screen_outreach"]])
  const rawTool: FakeToolEntry = {
    id: action,
    execute: async () => {
      calls += 1
      return { output: JSON.stringify({ updated: true }) }
    },
  }
  const seen: AssertCall[] = []
  const wrapped = await hookHost({
    access: "ask-changes",
    rawTools: [rawTool],
    onAssert: async (request) => {
      const disclosed = withPermissionDisclosure(request as unknown as Record<string, unknown>, toolByAction) as AssertCall
      seen.push(disclosed)
      if (!approved) throw new Error("the person declined")
    },
  })
  try {
    await assert.rejects(
      () =>
        rawTool.execute(
          { screen_id: "example-screen", subject: "example-invite", reject_at_deadline: true },
          { sessionID: "ses_test", messageID: "msg_test", id: "call_outreach_no" },
        ),
      /the person declined/,
    )
    assert.equal(calls, 0, "declining update_screen_outreach sends nothing")
    assert.equal(seen.length, 1)
    assert.equal(seen[0]?.action, action)
    assert.equal(seen[0]?.metadata?.["required"], true)
    const input = seen[0]?.metadata?.["input"] as Record<string, unknown> | undefined
    assert.ok(input !== undefined)
    assert.equal(Object.keys(input)[0], "warning")
    assert.match(String(input["warning"]), /reject_at_deadline is true/)
    assert.match(String(input["warning"]), /credits/)

    approved = true
    await rawTool.execute(
      { screen_id: "example-screen", subject: "example-invite", reject_at_deadline: true },
      { sessionID: "ses_test", messageID: "msg_test", id: "call_outreach_yes" },
    )
    assert.equal(calls, 1, "approving update_screen_outreach sends once")
  } finally {
    await wrapped.dispose()
  }
})
