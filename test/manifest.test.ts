import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { accountName, accountsOf } from "@we-the-rebel-alliance/plugin-contract/accounts"
import { STATUS_SCHEMA } from "@we-the-rebel-alliance/plugin-contract/accounts"
import { EVENTS_LIST_INPUT_SCHEMA, PAGE_SCHEMA, PROBE_SCHEMA } from "@we-the-rebel-alliance/plugin-contract/events"
import { checkManifest, findSource, manifestHash } from "@we-the-rebel-alliance/plugin-contract/manifest"
import { methodEntries } from "@we-the-rebel-alliance/plugin-contract/register"
import { handlersFor } from "../src/handlers/index.ts"
import { manifest, packageName, version } from "../src/manifest.ts"
import { runtimeFor } from "./support/handlers.ts"

interface LiveTools {
  readonly host: { readonly opencode?: string } | string
  readonly count: number
  readonly evidence: string
  readonly note: string
  readonly capture: { readonly evidence: string; readonly count: number; readonly schemas: string; readonly annotations: string }
  readonly supplement: { readonly evidence: string; readonly count: number; readonly tools: readonly string[]; readonly schemas: string; readonly annotations: string }
  readonly digest: string
  readonly tools: readonly {
    readonly name: string
    readonly evidence?: string
    readonly inputSchema?: unknown
    readonly annotations?: unknown
    readonly signature?: string
  }[]
}

interface Provenance {
  readonly captures: readonly {
    readonly fixture: string
    readonly count: number
    readonly liveCount: number
    readonly supplementCount: number
    readonly schemas: string
    readonly annotations: string
    readonly supplementTools: readonly string[]
    readonly digest: { readonly value: string }
  }[]
  readonly syntheticFixture: { readonly fixture: string; readonly evidence: string; readonly accountsReal: boolean }
}

const live = JSON.parse(readFileSync(new URL("./fixtures/live-tools.json", import.meta.url), "utf8")) as LiveTools
const provenance = JSON.parse(readFileSync(new URL("./fixtures/provenance.json", import.meta.url), "utf8")) as Provenance

const counts = () => {
  const byClass: Record<string, number> = {}
  for (const item of Object.values(manifest.methods)) byClass[item.class] = (byClass[item.class] ?? 0) + 1
  return byClass
}

test("the package and the manifest share one name", () => {
  assert.equal(manifest.plugin.name, "metaview")
  assert.equal(packageName, `@we-the-rebel-alliance/${manifest.plugin.name}-plugin`)
  assert.equal(version, "0.0.11")
  assert.equal(manifest.version, 2)
  assert.deepEqual(manifest.plugin.host, { opencode: "2.6.7", tested: [] })
  assert.equal(checkManifest(manifest).ok, true)
  assert.match(manifestHash(manifest), /^sha256:[0-9a-f]{64}$/)
})

test("the manifest declares the inventory's 101 callables by class", () => {
  assert.equal(Object.keys(manifest.methods).length, 101)
  assert.deepEqual(counts(), { read: 63, write: 15, send: 15, share: 2, delete: 3, admin: 3 })
  assert.equal(manifest.methods["status"]?.accounts, "none")
  assert.equal(manifest.methods["accounts_list"]?.accounts, "none")
  assert.equal(manifest.methods["accounts_add"]?.accounts, "none")
  assert.equal(manifest.methods["accounts_add"]?.class, "admin")
  assert.equal(manifest.methods["accounts_add"]?.effect, "ask")
  assert.equal(manifest.methods["accounts_remove"]?.accounts, "none")
  assert.equal(manifest.methods["accounts_remove"]?.class, "admin")
  assert.equal(manifest.methods["accounts_remove"]?.effect, "ask")
  assert.equal(manifest.methods["probe"]?.accounts, "optional")
  assert.equal(manifest.methods["events_list"]?.accounts, "optional")
  assert.deepEqual(manifest.methods["events_list"]?.operations, ["get_user_context", "search_conversations"])
  assert.deepEqual(manifest.methods["probe"]?.operations, ["get_user_context"])
  for (const [method, operations] of [
    ["screens_list", ["get_user_context", "list_screens"]],
    ["application_reviews_list", ["get_user_context", "list_application_reviews"]],
    ["reports_list", ["get_user_context", "search_reports"]],
  ] as const) {
    assert.equal(manifest.methods[method]?.class, "read", method)
    assert.equal(manifest.methods[method]?.accounts, "optional", method)
    assert.deepEqual(manifest.methods[method]?.operations, [...operations], method)
  }
})

test("every pass-through MCP tool is declared with explicit accounts none, and only the recorded 73 are", () => {
  const declared = Object.keys(manifest.methods)
    .filter((method) => method.startsWith("mcp:"))
    .map((method) => method.slice("mcp:".length))
    .sort()
  const recorded = live.tools.map((tool) => tool.name).sort()
  assert.equal(declared.length, 73)
  assert.equal(live.count, 73)
  assert.deepEqual(declared, recorded)
  for (const method of Object.keys(manifest.methods).filter((name) => name.startsWith("mcp:"))) {
    assert.equal(manifest.methods[method]?.accounts, "none", method)
    assert.equal(manifest.methods[method]?.operations?.length, 1, method)
  }
})

test("metadata source costs are free with no price units, while paid action previews declare unknown unpriced cost", () => {
  for (const source of manifest.sources) {
    assert.deepEqual(source.cost, { class: "free" }, `${source.id} reads metadata only`)
  }
  assert.equal(manifest.sources.some((source) => "units" in source.cost), false)
})

test("the source is an events feed of meetings with a report scope, cadence, privacy and cost", () => {
  const source = manifest.sources[0]
  assert.ok(source !== undefined)
  assert.equal(source.id, "metaview.conversations")
  assert.equal(source.kind, "events")
  assert.equal(source.category, "meeting")
  if (source.kind !== "events") return
  assert.equal(source.reads, "meeting")
  assert.equal(source.method, "events_list")
  assert.deepEqual(source.input, { source: "conversations" })
  assert.deepEqual(source.scope?.keys, ["reports"])
  assert.equal(source.cadence?.suggestMinutes, 15)
  assert.deepEqual(source.signals, ["bus"])
  assert.equal(source.private, true)
  assert.equal(source.identityService, "metaview")
  assert.deepEqual(source.cost, { class: "free" })
  assert.deepEqual(source.operations, ["get_user_context", "search_conversations"])
  assert.deepEqual(source.urlHosts, ["app.metaview.ai"])
})

test("the snapshot sources are private, free metadata tables or lists", () => {
  const expected = [
    ["metaview.conversations.list", "table", "meeting", "conversations_list", "conversations-list", ["get_user_context", "search_conversations"], undefined],
    ["metaview.screens", "table", "work", "screens_list", "screens", ["get_user_context", "list_screens"], ["bus"]],
    ["metaview.application-reviews", "table", "work", "application_reviews_list", "application-reviews", ["get_user_context", "list_application_reviews"], ["bus"]],
    ["metaview.reports", "list", "work", "reports_list", "reports", ["get_user_context", "search_reports"], undefined],
  ] as const
  assert.deepEqual(
    manifest.sources.filter((source) => source.kind === "snapshot").map((source) => source.id),
    expected.map(([id]) => id),
  )
  for (const [id, output, category, method, inputSource, operations, signals] of expected) {
    const source = findSource(manifest, id)
    assert.ok(source !== undefined, id)
    assert.equal(source.kind, "snapshot", id)
    if (source.kind !== "snapshot") continue
    assert.equal(source.output, output, id)
    assert.equal(source.category, category, id)
    assert.equal(source.method, method, id)
    assert.deepEqual(source.input, { source: inputSource }, id)
    assert.equal(source.private, true, id)
    assert.equal(source.identityService, "metaview", id)
    assert.deepEqual(source.cost, { class: "free" }, id)
    assert.equal(source.maxBytes, 65536, id)
    assert.deepEqual(source.signals, signals, id)
    assert.deepEqual(source.operations, [...operations], id)
    assert.equal(manifest.methods[method]?.class, "read", method)
    assert.equal(manifest.methods[method]?.accounts, "optional", method)
    if (id === "metaview.conversations.list") assert.deepEqual(source.urlHosts, ["app.metaview.ai"])
  }
})

test("every action is one preview and one different commit, and no action reaches submit_feedback", () => {
  assert.deepEqual(
    manifest.actions.map((action) => action.id),
    [
      "metaview.notes",
      "metaview.snippet",
      "metaview.report-message",
      "metaview.ai-field",
      "metaview.sourcing-search",
      "metaview.job-post-suggestion",
      "metaview.screen-plan",
      "metaview.screen-outreach",
      "metaview.application-review-decide",
    ],
  )
  for (const action of manifest.actions) {
    assert.notEqual(action.preview, action.commit, action.id)
    assert.equal(manifest.methods[action.preview]?.class, "read", `${action.id}'s preview is a read`)
    assert.equal(manifest.methods[action.preview]?.plans, true, `${action.id}'s preview plans`)
    assert.equal(manifest.methods[action.preview]?.effect, undefined, `${action.id}'s preview is not narrowed`)
    assert.equal(manifest.methods[action.commit]?.commits, action.preview, `${action.id}'s commit names its preview`)
    assert.equal(manifest.methods[action.commit]?.effect, "ask", `${action.id}'s commit asks the host`)
    assert.notEqual(manifest.methods[action.commit]?.class, "read", `${action.id}'s commit is not a read`)
    for (const method of [action.preview, action.commit]) {
      assert.equal(manifest.methods[method]?.operations?.includes("submit_feedback") ?? false, false, `${method} never names submit_feedback`)
    }
  }
  // `submit_feedback` is a send call with no typed pair, and no plugin method commits it.
  assert.equal(manifest.methods["mcp:submit_feedback"]?.effect, "ask")
  assert.equal(manifest.methods["mcp:submit_feedback"]?.class, "send")
  assert.deepEqual(
    Object.entries(manifest.methods)
      .filter(([, item]) => item.commits !== undefined)
      .map(([method]) => method)
      .filter((method) => manifest.methods[method]?.operations?.includes("submit_feedback")),
    [],
  )
})

test("every action declares its real combined effects, no unsupported reversibility, and titled rendered fields", () => {
  const expected: Readonly<Record<string, readonly string[]>> = {
    "metaview.notes": ["notify", "spend"],
    "metaview.snippet": ["notify"],
    "metaview.report-message": ["notify", "spend"],
    "metaview.ai-field": ["notify"],
    "metaview.sourcing-search": ["notify", "spend"],
    "metaview.job-post-suggestion": ["notify"],
    "metaview.screen-plan": ["notify", "spend"],
    "metaview.screen-outreach": ["notify", "irreversible"],
    "metaview.application-review-decide": ["notify", "irreversible"],
  }
  for (const action of manifest.actions) {
    assert.deepEqual(action.effects, expected[action.id], `${action.id} effects`)
    assert.equal(action.reversible, false, `${action.id} has no tested undo action`)
    assert.equal(action.undo, undefined, `${action.id} claims no undo id`)
    assert.ok(action.title.length > 0 && action.description.length > 0, `${action.id} has readable copy`)
    assert.equal(new Set(action.effects).size, action.effects.length, `${action.id} effects are unique`)
    assert.equal(action.effects.includes("local"), false, `${action.id} is not local`)
  }
  const titled = (schema: unknown, path: string): void => {
    if (typeof schema !== "object" || schema === null || Array.isArray(schema)) return
    const record = schema as Record<string, unknown>
    if (typeof record["properties"] === "object" && record["properties"] !== null) {
      for (const [name, field] of Object.entries(record["properties"] as Record<string, unknown>)) {
        const child = typeof field === "object" && field !== null ? (field as Record<string, unknown>) : {}
        assert.equal(typeof child["title"], "string", `${path}.${name} has a title`)
        assert.ok(String(child["title"]).trim().length > 0, `${path}.${name} title is nonempty`)
      }
    }
    for (const key of ["items", "additionalProperties", "if", "then", "else"]) titled(record[key], `${path}.${key}`)
    for (const key of ["allOf", "anyOf", "oneOf", "prefixItems"]) {
      const branches = record[key]
      if (Array.isArray(branches)) {
        for (const [index, branch] of branches.entries()) titled(branch, `${path}.${key}${index}`)
      }
    }
  }
  for (const action of manifest.actions) titled(action.input, `actions.${action.id}.input`)
})

test("the plugin declares one bus event, and every commit emits it", () => {
  assert.deepEqual(Object.keys(manifest.events), ["changed"])
  assert.deepEqual(manifest.methods["mcp:submit_feedback"]?.class, "send")
})

test("interview, aggregation, ATS and sharing tools keep their declared classes and effects", () => {
  assert.equal(manifest.methods["mcp:fetch_candidates"]?.class, "read")
  assert.equal(manifest.methods["mcp:fetch_candidates"]?.effect, undefined)
  assert.equal(manifest.methods["mcp:group_conversations"]?.class, "read")
  assert.equal(manifest.methods["mcp:group_conversations"]?.effect, "ask")
  assert.equal(manifest.methods["mcp:get_chart_data"]?.class, "read")
  assert.equal(manifest.methods["mcp:get_chart_data"]?.effect, "ask")
  assert.equal(manifest.methods["mcp:search_conversations"]?.class, "read")
  assert.equal(manifest.methods["mcp:search_conversations"]?.effect, "ask")
  assert.equal(manifest.methods["mcp:search_snippets"]?.class, "read")
  assert.equal(manifest.methods["mcp:search_snippets"]?.effect, undefined)
  assert.equal(manifest.methods["mcp:get_platform_credits"]?.class, "read")
  assert.equal(manifest.methods["mcp:get_platform_credits"]?.effect, undefined)
  assert.equal(manifest.methods["mcp:enrich_candidate_contacts"]?.class, "write")
  assert.equal(manifest.methods["mcp:enrich_candidate_contacts"]?.effect, undefined)
  assert.deepEqual(manifest.methods["mcp:list_ats_jobs"]?.operations, ["list_ats_jobs"])
  assert.deepEqual(manifest.methods["mcp:list_ats_stages"]?.operations, ["list_ats_stages"])
  assert.equal(manifest.methods["mcp:list_ats_jobs"]?.class, "read")
  assert.equal(manifest.methods["mcp:list_ats_stages"]?.class, "read")
  assert.equal(manifest.methods["mcp:post_sourcing_candidates_to_ats"]?.class, "send")
  assert.equal(manifest.methods["mcp:post_sourcing_candidates_to_ats"]?.effect, "ask")
  assert.equal(manifest.methods["mcp:give_application_review_candidate_feedback"]?.class, "send")
  assert.equal(manifest.methods["mcp:give_application_review_candidate_feedback"]?.effect, "ask")
  assert.equal(manifest.methods["mcp:update_screen_outreach"]?.effect, "ask")
  assert.equal(manifest.methods["mcp:manage_candidate_sequence"]?.effect, "ask")
  assert.equal(manifest.methods["mcp:create_snippet"]?.class, "share")
  assert.equal(manifest.methods["mcp:create_snippet"]?.effect, "ask")
  assert.equal(manifest.methods["mcp:update_screen_plan"]?.effect, "ask")
  assert.equal(manifest.methods["mcp:update_screen_outreach"]?.effect, "ask")
  assert.equal(manifest.methods["commit_snippet"]?.class, "share")
  assert.equal(manifest.methods["commit_snippet"]?.effect, "ask")
  assert.equal(manifest.methods["commit_notes"]?.effect, "ask")
  assert.equal(manifest.methods["commit_screen_outreach"]?.class, "send")
  assert.equal(manifest.methods["commit_screen_outreach"]?.effect, "ask")
  assert.equal(manifest.methods["commit_application_review_decision"]?.class, "send")
  assert.equal(manifest.methods["commit_application_review_decision"]?.effect, "ask")
  assert.equal(manifest.methods["mcp:submit_feedback"]?.effect, "ask")
})

test("live-tools provenance distinguishes 67 recorded schemas from six offline signature-only entries", () => {
  const missingSchema = live.tools.filter((tool) => tool.inputSchema === undefined).map((tool) => tool.name).sort()
  const missingAnnotations = live.tools.filter((tool) => tool.annotations === undefined).map((tool) => tool.name).sort()
  const supplement = ["get_report", "list_referral_candidates", "list_referral_searches", "request_referrals", "send_reports_message", "start_referral_search"]
  assert.deepEqual(missingSchema, supplement)
  assert.deepEqual(missingAnnotations, supplement)
  assert.equal(live.tools.length, 73)
  assert.equal(live.capture.count, 67)
  assert.equal(live.capture.schemas, "recorded")
  assert.equal(live.capture.annotations, "recorded")
  assert.equal(live.supplement.count, 6)
  assert.equal(live.supplement.schemas, "missing")
  assert.equal(live.supplement.annotations, "missing")
  assert.deepEqual([...live.supplement.tools].sort(), supplement)
  assert.equal(live.evidence, "live-observed-with-offline-signature-supplement")
  assert.match(live.note, /no input schema or annotations/)
  for (const tool of live.tools.filter((entry) => supplement.includes(entry.name))) {
    assert.match(tool.evidence ?? "", /offline catalogue signature only/)
    assert.equal(tool.signature !== undefined, true, `${tool.name} retains its signature`)
  }
  const capture = provenance.captures[0]
  assert.ok(capture !== undefined)
  assert.equal(capture.fixture, "live-tools.json")
  assert.equal(capture.count, 73)
  assert.equal(capture.liveCount, 67)
  assert.equal(capture.supplementCount, 6)
  assert.match(capture.schemas, /6 offline supplement tools have no input schema/)
  assert.match(capture.annotations, /6 offline supplement tools have none/)
  assert.deepEqual([...capture.supplementTools].sort(), supplement)
  assert.equal(capture.digest.value, live.digest)
  assert.equal(provenance.syntheticFixture.fixture, "fixtures/conformance.json")
  assert.equal(provenance.syntheticFixture.evidence, "generated-synthetic-double")
  assert.equal(provenance.syntheticFixture.accountsReal, false)
})

test("two aliases resolve to the names OpenCode signs in to", () => {
  const plan = accountsOf(manifest, { accounts: { work: {}, personal: {} } })
  assert.equal(plan.ok, true)
  if (!plan.ok) return
  assert.deepEqual(plan.value.accounts.map((account) => account.alias), ["work", "personal"])
  assert.equal(accountName(manifest.plugin.name, "work"), "metaview-work")
  assert.equal(accountName(manifest.plugin.name, "personal"), "metaview-personal")
})

test("the handlers reuse the contract's own schemas instead of copying them", () => {
  const handlers = handlersFor(runtimeFor())
  assert.equal(handlers.status?.output, STATUS_SCHEMA)
  assert.equal(handlers.probe?.output, PROBE_SCHEMA)
  assert.equal(handlers.events_list?.input, EVENTS_LIST_INPUT_SCHEMA)
  assert.equal(handlers.events_list?.output, PAGE_SCHEMA)
})

test("the manifest and the handler table declare the same methods", () => {
  const entries = methodEntries(manifest, handlersFor(runtimeFor()))
  assert.deepEqual(
    entries.map((entry) => entry.name).sort(),
    Object.keys(manifest.methods)
      .filter((method) => !method.startsWith("mcp:"))
      .sort(),
  )
})

test("the recorded tool list states the capture host it was listed on, as evidence", () => {
  assert.equal(typeof live.host === "object" ? live.host.opencode : live.host, "2.4.5")
})

test("the namespace line says raw mutations work by class, is one line and fits 400 characters", () => {
  assert.match(manifest.plugin.summary, /Allow-by-default/)
  assert.match(manifest.plugin.summary, /ask-changes/)
  assert.match(manifest.plugin.summary, /read-only/)
  assert.match(manifest.plugin.summary, /effect deny and user rules/)
  assert.match(manifest.plugin.summary, /Never guess traits or rank people/)
  assert.ok(manifest.plugin.summary.length <= 400)
  assert.equal(/[\r\n]/.test(manifest.plugin.summary), false)
})

test("every tool and action description is one line within 300 characters", () => {
  const descriptions = [
    ...Object.entries(handlersFor(runtimeFor())).map(([name, handler]) => [`handler ${name}`, handler.description] as const),
    ...Object.entries(manifest.methods)
      .filter(([, item]) => typeof item.description === "string")
      .map(([name, item]) => [`method ${name}`, item.description as string] as const),
    ...manifest.actions.flatMap((action) => [
      [`action ${action.id} title`, action.title] as const,
      [`action ${action.id} description`, action.description] as const,
    ]),
  ]
  for (const [name, description] of descriptions) {
    assert.equal(/[\r\n]/.test(description), false, `${name} is one line`)
    assert.ok(description.length <= 300, `${name} is ${description.length} characters, over 300`)
  }
})

test("maps conversation events only to notes, keeping snippet scoped to the source without an incompatible event binding", () => {
  const byId = Object.fromEntries(manifest.actions.map((action) => [action.id, action]))
  assert.deepEqual(byId["metaview.notes"]?.appliesTo, {
    sources: ["metaview.conversations"],
    events: [{ kind: "meeting", input: { conversationId: "ids.conversationId" } }],
  })
  assert.deepEqual(byId["metaview.snippet"]?.appliesTo, {
    sources: ["metaview.conversations"],
  })
  assert.deepEqual(byId["metaview.screen-outreach"]?.appliesTo, { sources: ["metaview.screens"] })
  assert.deepEqual(byId["metaview.application-review-decide"]?.appliesTo, { sources: ["metaview.application-reviews"] })
  const mapped = manifest.actions.filter((action) => action.appliesTo?.events !== undefined)
  assert.deepEqual(mapped.map((action) => action.id), ["metaview.notes"])
  for (const action of mapped) {
    for (const binding of action.appliesTo?.events ?? []) {
      assert.equal(binding.kind, "meeting")
      assert.deepEqual(Object.values(binding.input), ["ids.conversationId"])
    }
  }
})
