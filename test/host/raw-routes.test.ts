/**
 * Raw vendor tools on the real OpenCode 2.6.7 SDK host, behind the plugin's tool-domain guard.
 *
 * A synthetic vendor plugin supplies get_user_context, search_conversations with transcripts and summaries,
 * group_conversations and get_chart_data for two unrelated accounts. The test calls those tools through the embedded
 * SDK tool domain after setup, checks the real aggregate routes against the fixture counts, and verifies displayed
 * citations character for character against the actual transcript response, including a missing transcript.
 */
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"
import { Plugin } from "@opencode/plugin"
import { load, resolve } from "@opencode/plugin/host"
import { OpenCode } from "@opencode/sdk"
import { waitForActivation } from "@we-the-rebel-alliance/plugin-contract/kit"

const root = fileURLToPath(new URL("../..", import.meta.url))
const SIMILAR_PASSAGE = "I led the migration by writing the runbook first."
const OTHER_PASSAGE = "I led the migration by writing the checklist first."

interface VendorConversation {
  readonly id: number
  readonly start: string
  readonly candidate: { readonly value: string; readonly label: string }
  readonly interviewer: { readonly value: string; readonly label: string }
  readonly hasTranscript: boolean
  readonly speaker?: string
  readonly range?: string
  readonly transcriptText?: string
  readonly summary?: string
}

const DATASETS: Readonly<Record<"work" | "personal", readonly VendorConversation[]>> = {
  work: [
    {
      id: 9801,
      start: "2026-11-18T10:15:00.000Z",
      candidate: { value: "candidate-9801", label: "Synthetic Candidate Alpha" },
      interviewer: { value: "user-9801", label: "Synthetic Interviewer One" },
      hasTranscript: true,
      speaker: "Synthetic Candidate Alpha",
      range: "12:10-12:25",
      transcriptText: SIMILAR_PASSAGE,
      summary: `Synthetic summary: ${SIMILAR_PASSAGE}`,
    },
    {
      id: 9802,
      start: "2026-11-18T10:15:00.000Z",
      candidate: { value: "candidate-9802", label: "Synthetic Candidate Beta" },
      interviewer: { value: "user-9802", label: "Synthetic Interviewer Two" },
      hasTranscript: true,
      speaker: "Synthetic Candidate Beta",
      range: "12:10-12:25",
      transcriptText: SIMILAR_PASSAGE,
      summary: `Synthetic summary with the same passage: ${SIMILAR_PASSAGE}`,
    },
    {
      id: 9803,
      start: "2026-11-19T08:40:00.000Z",
      candidate: { value: "candidate-9803", label: "Synthetic Candidate Gamma" },
      interviewer: { value: "user-9803", label: "Synthetic Interviewer Three" },
      hasTranscript: true,
      speaker: "Synthetic Candidate Gamma",
      range: "15:00-15:12",
      transcriptText: OTHER_PASSAGE,
      summary: `Synthetic summary: ${OTHER_PASSAGE}`,
    },
    {
      id: 9804,
      start: "2026-11-20T14:05:00.000Z",
      candidate: { value: "candidate-9804", label: "Synthetic Candidate Delta" },
      interviewer: { value: "user-9804", label: "Synthetic Interviewer Four" },
      hasTranscript: false,
      summary: "Metaview summary only: no captured transcript is available.",
    },
  ],
  personal: [
    {
      id: 9811,
      start: "2026-11-17T19:05:00.000Z",
      candidate: { value: "candidate-9811", label: "Synthetic Candidate Unrelated" },
      interviewer: { value: "user-9811", label: "Synthetic Interviewer Personal" },
      hasTranscript: true,
      speaker: "Synthetic Candidate Unrelated",
      range: "00:30-00:42",
      transcriptText: SIMILAR_PASSAGE,
      summary: `Unrelated account summary: ${SIMILAR_PASSAGE}`,
    },
    {
      id: 9812,
      start: "2026-11-22T11:30:00.000Z",
      candidate: { value: "candidate-9812", label: "Synthetic Candidate Personal" },
      interviewer: { value: "user-9812", label: "Synthetic Interviewer Personal Two" },
      hasTranscript: false,
      summary: "Metaview summary only: no captured transcript is available.",
    },
  ],
}

const IDENTITIES = {
  work: {
    organization_id: 1,
    workspace_name: "Synthetic Work Workspace",
    user_id: 101,
    participant_id: "participant-synthetic-work",
  },
  personal: {
    organization_id: 2,
    workspace_name: "Synthetic Personal Workspace",
    user_id: 102,
    participant_id: "participant-synthetic-personal",
  },
} as const

interface VendorCall {
  readonly alias: string
  readonly tool: string
  readonly input: Readonly<Record<string, unknown>>
}

interface ToolEditor {
  namespace(input: { readonly name: string; readonly description: string }): void
  add(input: {
    readonly name: string
    readonly description: string
    readonly input: unknown
    readonly output: unknown
    readonly options: { readonly namespace: string; readonly permission: string; readonly codemode: boolean }
    execute(input: Record<string, unknown>, context: unknown): Promise<{ readonly output: unknown }>
  }): void
}

interface ToolDefinition {
  readonly id: string
  readonly name: string
  execute(input: Record<string, unknown>, context: unknown): Promise<unknown>
}

interface ToolDomain {
  list(): Promise<readonly ToolDefinition[]>
}

function transcriptLine(row: VendorConversation): string {
  return `${row.speaker} (Candidate) @${row.range}: ${row.transcriptText}`
}

function searchConversations(alias: "work" | "personal", input: Readonly<Record<string, unknown>>): unknown {
  const all = DATASETS[alias]
  const requested = Array.isArray(input["conversation_ids"]) ? input["conversation_ids"].map(String) : undefined
  const rows = requested === undefined ? all : all.filter((row) => requested.includes(String(row.id)))
  const fields = Array.isArray(input["fields"]) ? input["fields"].map(String) : ["default:start_time", "default:candidate", "default:interviewer"]
  return {
    field_definitions: [
      { field_id: "default:start_time", name: "Start time", type: "date" },
      { field_id: "default:candidate", name: "Candidate", type: "contact" },
      { field_id: "default:interviewer", name: "Interviewer", type: "contact" },
      { field_id: "default:transcript", name: "Transcript", type: "text" },
      { field_id: "default:summary", name: "Summary", type: "text" },
    ],
    conversations: rows.map((row) => ({
      id: row.id,
      url: row.hasTranscript ? `https://app.metaview.ai/conversations/${row.id}` : null,
      has_transcript: row.hasTranscript,
      fields: {
        ...(fields.includes("default:start_time") ? { "default:start_time": [{ value: row.start, label: row.start.slice(0, 10) }] } : {}),
        ...(fields.includes("default:candidate") ? { "default:candidate": [{ value: row.candidate.value, label: row.candidate.label }] } : {}),
        ...(fields.includes("default:interviewer") ? { "default:interviewer": [{ value: row.interviewer.value, label: row.interviewer.label }] } : {}),
        ...(fields.includes("default:transcript") && row.hasTranscript && row.transcriptText !== undefined
          ? { "default:transcript": [{ value: transcriptLine(row), label: row.speaker }] }
          : {}),
        ...(fields.includes("default:summary") && row.summary !== undefined ? { "default:summary": [{ value: row.summary, label: "Metaview summary" }] } : {}),
      },
    })),
    total_count: rows.length,
    has_more: false,
  }
}

function groupConversations(alias: "work" | "personal", input: Readonly<Record<string, unknown>>): unknown {
  assert.equal(typeof input["group_by"], "string", "group_conversations receives a group_by field")
  const groups = DATASETS[alias].map((row) => ({
    label: row.candidate.label,
    value: row.candidate.value,
    conversation_count: 1,
    metric_values: {},
  }))
  return {
    groups,
    total_groups: groups.length,
    total_conversation_count: groups.reduce((sum, group) => sum + group.conversation_count, 0),
    has_more: false,
  }
}

function chartData(alias: "work" | "personal", input: Readonly<Record<string, unknown>>): unknown {
  const chartInputs = Array.isArray(input["chart_inputs"]) ? input["chart_inputs"] : []
  assert.ok(chartInputs.length > 0, "get_chart_data receives at least one chart specification")
  const count = DATASETS[alias].length
  return {
    charts: chartInputs.map((raw) => {
      const spec = raw as Record<string, unknown>
      return {
        metric_id: spec["metric_id"],
        function: spec["function"],
        interval: spec["interval"],
        data: [{ start_date: "2026-11-01", value: count, values: [] }],
      }
    }),
  }
}

function syntheticVendor(alias: "work" | "personal", calls: VendorCall[]) {
  const namespace = `metaview-${alias}`
  return Plugin.define({
    id: namespace,
    async setup(context) {
      await context.tool.transform((raw) => {
        const editor = raw as ToolEditor
        editor.namespace({ name: namespace, description: `Synthetic ${namespace} vendor server` })
        const add = (name: string, execute: (input: Readonly<Record<string, unknown>>) => unknown) => {
          editor.add({
            name,
            description: `Synthetic ${name}`,
            input: { type: "object" },
            output: { type: "object" },
            options: { namespace, permission: `${namespace}.${name}`, codemode: true },
            async execute(input) {
              calls.push({ alias, tool: name, input })
              return { output: execute(input) }
            },
          })
        }
        add("get_user_context", () => IDENTITIES[alias])
        add("search_conversations", (input) => searchConversations(alias, input))
        add("group_conversations", (input) => groupConversations(alias, input))
        add("get_chart_data", (input) => chartData(alias, input))
      })
    },
  })
}

interface Isolated {
  readonly home: string
  restore(): void
}

function isolate(): Isolated {
  const home = mkdtempSync(join(tmpdir(), "metaview-raw-home-"))
  const keys = ["HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME"] as const
  const previous = new Map<string, string | undefined>(keys.map((key) => [key, process.env[key]]))
  const dirs = {
    HOME: home,
    XDG_CONFIG_HOME: join(home, "config"),
    XDG_CACHE_HOME: join(home, "cache"),
    XDG_DATA_HOME: join(home, "data"),
    XDG_STATE_HOME: join(home, "state"),
  }
  for (const [key, value] of Object.entries(dirs)) {
    process.env[key] = value
    if (key !== "HOME") mkdirSync(value, { recursive: true })
  }
  return {
    home,
    restore() {
      for (const key of keys) {
        const value = previous.get(key)
        if (value === undefined) delete process.env[key]
        else process.env[key] = value
      }
    },
  }
}

interface RawSearchResponse {
  readonly conversations: readonly {
    readonly id: number | string
    readonly url: string | null
    readonly has_transcript: boolean
    readonly fields?: Readonly<Record<string, readonly { readonly value?: unknown; readonly label?: unknown }[]>>
  }[]
}

interface Citation {
  readonly conversationId: string
  readonly speaker: string
  readonly range: string
  readonly quote: string
}

type QuoteVerdict =
  | { readonly status: "matched"; readonly conversationId: string; readonly speaker: string; readonly range: string; readonly quote: string }
  | { readonly status: "unavailable"; readonly reason: string }
  | { readonly status: "mismatch"; readonly reason: string }

/** Independently match a displayed quote to the actual transcript line returned by the raw tool. */
function verifyCitation(response: RawSearchResponse, citation: Citation): QuoteVerdict {
  const conversation = response.conversations.find((entry) => String(entry.id) === citation.conversationId)
  if (conversation === undefined) return { status: "mismatch", reason: "cited conversation is not in the response" }
  if (conversation.has_transcript !== true || conversation.url === null) {
    return { status: "unavailable", reason: "no captured transcript is available" }
  }
  const transcript = conversation.fields?.["default:transcript"]
  if (!Array.isArray(transcript) || transcript.length === 0) {
    return { status: "unavailable", reason: "the transcript field is unavailable" }
  }
  for (const entry of transcript) {
    const line = typeof entry.value === "string" ? entry.value : ""
    const match = /^(.+) \([^()]+\) @(\d+:\d{2}-\d+:\d{2}): ([\s\S]*)$/.exec(line)
    if (match === null) continue
    const [, speaker, range, text] = match
    if (speaker === citation.speaker && range === citation.range && text === citation.quote) {
      return { status: "matched", conversationId: citation.conversationId, speaker: speaker ?? "", range: range ?? "", quote: text ?? "" }
    }
  }
  return { status: "mismatch", reason: "no transcript line matches the cited conversation, speaker, range and exact text" }
}

function toolContext(sessionID: string, index: number): unknown {
  return {
    sessionID,
    agent: "build",
    messageID: "msg_synthetic_raw",
    id: `call_synthetic_raw_${index}`,
    signal: new AbortController().signal,
    progress: async (_update?: unknown) => undefined,
    tool: { call: async () => Promise.reject(new Error("nested tool calls are not used")) },
  }
}

async function callTool(tools: readonly ToolDefinition[], sessionID: string, id: string, input: Readonly<Record<string, unknown>>, index: number): Promise<Record<string, unknown>> {
  const tool = tools.find((entry) => entry.id === id)
  assert.ok(tool !== undefined, `the embedded SDK exposes ${id}`)
  const result = await tool.execute(input, toolContext(sessionID, index))
  const record = result as { readonly output?: unknown }
  assert.ok(typeof record.output === "object" && record.output !== null && !Array.isArray(record.output), `${id} answers an object`)
  return record.output as Record<string, unknown>
}

async function definitionOf() {
  const entry = resolve({ directory: root }).server
  assert.ok(entry !== undefined, "the package has no server entry")
  const module = (await load(entry)) as { readonly default?: Plugin.Plugin }
  const definition = module.default
  assert.ok(definition !== undefined, "the server entry exports no Plugin.define value")
  return definition
}

test("raw aggregate routes and cited transcript responses on the embedded OpenCode 2.6.7 SDK", { timeout: 120_000 }, async () => {
  const fixture = JSON.parse(readFileSync(new URL("../../fixtures/conformance.json", import.meta.url), "utf8")) as {
    readonly sources: Record<string, { readonly cases: readonly { readonly case: string; readonly answer: { readonly events: readonly unknown[] } }[] }>
  }
  const fixtureCase = (name: string): number => {
    const entry = fixture.sources["metaview.conversations"]?.cases.find((item) => item.case === name)
    if (entry === undefined) throw new Error(`fixtures/conformance.json has no case ${name}`)
    return entry.answer.events.length
  }
  const expectedWork = fixtureCase("a work page")
  const expectedPersonal = fixtureCase("a personal page")
  assert.equal(expectedWork, 4)
  assert.equal(expectedPersonal, 2)

  const definition = await definitionOf()
  const project = mkdtempSync(join(tmpdir(), "metaview-raw-project-"))
  const isolated = isolate()
  const calls: VendorCall[] = []
  let toolDomain: ToolDomain | undefined
  const options = { accounts: { work: {}, personal: {} } }
  const wrapper = {
    id: definition.id,
    async setup(context: unknown) {
      const real = context as { readonly tool: ToolDomain }
      toolDomain = real.tool
      return definition.setup(
        new Proxy(context as object, {
          get(target, property, receiver) {
            return property === "options" ? options : Reflect.get(target, property, receiver)
          },
        }) as never,
      )
    },
  }
  const host = await OpenCode.create({
    plugins: [syntheticVendor("work", calls), syntheticVendor("personal", calls), wrapper],
    config: { directory: project },
    app: { name: "opencode", version: "2.6.7" },
    log: { level: "error", emit: () => undefined },
  })
  try {
    const session = await host.sessions.create({ location: { directory: project }, agent: "build", permissions: [] })
    await host.sessions.prompt({ sessionID: session.id, text: "activate the synthetic raw vendor routes", delivery: "queue" }).catch(() => undefined)
    await waitForActivation({
      isActive: async () => {
        const list = await host.plugin.list({ location: { directory: project } }).catch(() => undefined)
        return list?.data.some((entry: { readonly id?: string }) => entry.id === definition.id) ?? false
      },
      timeoutMs: 60_000,
    })
    assert.ok(toolDomain !== undefined, "the embedded SDK plugin context exposed the tool domain")
    const tools = await toolDomain.list()
    const has = (id: string) => tools.some((entry) => entry.id === id)
    for (const id of [
      "metaview-work_group_conversations",
      "metaview-work_get_chart_data",
      "metaview-work_search_conversations",
      "metaview-personal_group_conversations",
      "metaview-personal_get_chart_data",
    ]) {
      assert.ok(has(id), `the embedded SDK exposes ${id}`)
    }
    const workGroups = await callTool(
      tools,
      session.id,
      "metaview-work_group_conversations",
      {
        group_by: "default:candidate",
        only_show_recorded_conversations: true,
        rationale: "Group synthetic work conversations for the aggregate count check.",
      },
      1,
    )
    const personalGroups = await callTool(
      tools,
      session.id,
      "metaview-personal_group_conversations",
      {
        group_by: "default:candidate",
        only_show_recorded_conversations: true,
        rationale: "Group synthetic personal conversations for the aggregate count check.",
      },
      2,
    )
    assert.equal(workGroups["total_conversation_count"], expectedWork, "group_conversations counts the work fixture")
    assert.equal(personalGroups["total_conversation_count"], expectedPersonal, "group_conversations counts the personal fixture")
    const workGroupRows = workGroups["groups"] as readonly { readonly conversation_count: number }[]
    const personalGroupRows = personalGroups["groups"] as readonly { readonly conversation_count: number }[]
    assert.equal(workGroupRows.reduce((sum, group) => sum + group.conversation_count, 0), expectedWork)
    assert.equal(personalGroupRows.reduce((sum, group) => sum + group.conversation_count, 0), expectedPersonal)

    const workChart = await callTool(
      tools,
      session.id,
      "metaview-work_get_chart_data",
      {
        chart_inputs: [{ metric_id: "aggregation:conversation_count", function: "Count", interval: "month" }],
        rationale: "Chart the synthetic work conversation count.",
      },
      3,
    )
    const personalChart = await callTool(
      tools,
      session.id,
      "metaview-personal_get_chart_data",
      {
        chart_inputs: [{ metric_id: "aggregation:conversation_count", function: "Count", interval: "month" }],
        rationale: "Chart the synthetic personal conversation count.",
      },
      4,
    )
    const workChartRows = workChart["charts"] as readonly { readonly data: readonly { readonly value: number }[] }[]
    const personalChartRows = personalChart["charts"] as readonly { readonly data: readonly { readonly value: number }[] }[]
    assert.equal(workChartRows[0]?.data[0]?.value, expectedWork, "get_chart_data counts the work fixture")
    assert.equal(personalChartRows[0]?.data[0]?.value, expectedPersonal, "get_chart_data counts the personal fixture")
    assert.equal(
      calls.filter((call) => call.alias === "work" && (call.tool === "group_conversations" || call.tool === "get_chart_data")).length,
      2,
      "the work aggregate routes called only the work vendor",
    )
    assert.equal(
      calls.filter((call) => call.alias === "personal" && (call.tool === "group_conversations" || call.tool === "get_chart_data")).length,
      2,
      "the personal aggregate routes called only the personal vendor",
    )

    const response = (await callTool(
      tools,
      session.id,
      "metaview-work_search_conversations",
      {
        conversation_ids: [9801, 9802, 9803, 9804],
        fields: ["default:transcript", "default:summary"],
        rationale: "Read synthetic transcript lines for citation provenance verification.",
      },
      5,
    )) as unknown as RawSearchResponse
    const citations: readonly { readonly citation: Citation; readonly expect: "matched" | "mismatch" | "unavailable" }[] = [
      {
        citation: { conversationId: "9801", speaker: "Synthetic Candidate Alpha", range: "12:10-12:25", quote: SIMILAR_PASSAGE },
        expect: "matched",
      },
      {
        citation: { conversationId: "9802", speaker: "Synthetic Candidate Beta", range: "12:10-12:25", quote: SIMILAR_PASSAGE },
        expect: "matched",
      },
      {
        citation: { conversationId: "9801", speaker: "Synthetic Candidate Beta", range: "12:10-12:25", quote: SIMILAR_PASSAGE },
        expect: "mismatch",
      },
      {
        citation: { conversationId: "9801", speaker: "Synthetic Candidate Alpha", range: "12:10-12:25", quote: SIMILAR_PASSAGE.replace(/\.$/, "") },
        expect: "mismatch",
      },
      {
        citation: { conversationId: "9801", speaker: "Synthetic Candidate Alpha", range: "12:10-12:25", quote: `Synthetic summary: ${SIMILAR_PASSAGE}` },
        expect: "mismatch",
      },
      {
        citation: { conversationId: "9804", speaker: "Synthetic Candidate Delta", range: "00:00-00:00", quote: "Metaview summary only: no captured transcript is available." },
        expect: "unavailable",
      },
    ]
    for (const item of citations) {
      const verdict = verifyCitation(response, item.citation)
      assert.equal(verdict.status, item.expect, `${item.citation.conversationId} ${item.citation.speaker} ${item.citation.range}`)
      if (verdict.status === "matched") {
        assert.equal(verdict.quote, item.citation.quote, "the matched quote is character for character the cited text")
        assert.equal(verdict.speaker, item.citation.speaker)
        assert.equal(verdict.range, item.citation.range)
      }
    }
    const missing = response.conversations.find((entry) => String(entry.id) === "9804")
    assert.ok(missing !== undefined)
    assert.equal(missing.has_transcript, false)
    assert.equal(missing.url, null)
    assert.equal(missing.fields?.["default:transcript"], undefined, "a missing transcript is not fabricated")
  } finally {
    await host.close()
    isolated.restore()
    rmSync(isolated.home, { recursive: true, force: true })
    rmSync(project, { recursive: true, force: true })
  }
})
