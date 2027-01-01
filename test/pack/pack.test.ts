// The packed tarball: exactly the files whitelist, an install with scripts disabled, and the server entry it exports.
//
// `opencode plugin add` 2.5.1 accepts a registry or Git specifier only, not a local path, so this test installs the
// tarball with npm and loads the installed entry. `plugin-kit check`'s T1 starts the same bundle in the real host.
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { after, test } from "node:test"
import { Plugin } from "@opencode/plugin"
import { OpenCode } from "@opencode/sdk"
import { waitForActivation } from "@we-the-rebel-alliance/plugin-contract/kit"

const root = realpathSync(fileURLToPath(new URL("../..", import.meta.url)))
const work = mkdtempSync(join(realpathSync("/tmp"), "metaview-pack-"))
after(() => rmSync(work, { recursive: true, force: true }))

interface Packed {
  readonly filename: string
  readonly files: readonly { readonly path: string }[]
}

const run = (command: string, args: readonly string[], cwd: string): string =>
  execFileSync(command, args, { cwd, encoding: "utf8", env: { ...process.env, npm_config_audit: "false", npm_config_fund: "false" } })

let cached: Packed | undefined
function pack(): Packed {
  if (cached !== undefined) return cached
  run("npm", ["run", "bundle"], root)
  const [first] = JSON.parse(run("npm", ["pack", "--json", "--ignore-scripts", "--pack-destination", work], root)) as Packed[]
  if (first === undefined) throw new Error("npm pack answered no tarball")
  cached = first
  return first
}

test("the tarball lists exactly the files whitelist, with no source, fixture or contract copy", { timeout: 120_000 }, () => {
  const paths = pack()
    .files.map((file) => file.path)
    .sort()
  const expected = [
    "LICENSE",
    "NOTICE",
    "README.md",
    "assets/icon-128.png",
    "assets/icon-256.png",
    "assets/icon.svg",
    "dist/answer.js",
    "dist/index.js",
    "package.json",
    "presentation.v1.json",
    "skills/metaview-candidate-brief/SKILL.md",
    "skills/metaview-write/SKILL.md",
    "skills/metaview/SKILL.md",
  ].sort()
  assert.deepEqual(paths, expected)
  assert.ok(paths.every((path) => !path.endsWith(".ts") && !path.endsWith(".d.ts") && !path.includes("node_modules/")))
})

test("the installed tarball exports the plugin's one server entry", { timeout: 300_000 }, async () => {
  const project = join(work, "project")
  mkdirSync(project)
  writeFileSync(join(project, "package.json"), JSON.stringify({ name: "metaview-pack-project", private: true, type: "module" }))
  run("npm", ["install", join(work, pack().filename), "@opencode/plugin@2.6.7", "--ignore-scripts", "--no-audit", "--no-fund", "--prefer-offline"], project)
  const installed = join(project, "node_modules", "@we-the-rebel-alliance", "metaview-plugin")
  const pkg = JSON.parse(readFileSync(join(installed, "package.json"), "utf8")) as { version?: unknown; dependencies?: unknown; capabilities?: { plugin?: { name?: unknown } } }
  assert.equal(pkg.version, "0.0.11")
  assert.equal(pkg.dependencies, undefined)
  assert.equal(pkg.capabilities?.plugin?.name, "metaview")
  const entry = (await import(pathToFileURL(join(installed, "dist", "index.js")).href)) as { default?: { id?: unknown; setup?: unknown } }
  assert.equal(entry.default?.id, "metaview")
  assert.equal(typeof entry.default?.setup, "function")
})


const SYNTHETIC_SECRET = ["ghp", "12345678"].join("_")
const ANSWER_SIMILAR = "I led the migration by writing the runbook first."
const ANSWER_OTHER = "I led the migration by writing the checklist first."

interface AnswerConversation {
  readonly id: number
  readonly speaker: string
  readonly range: string
  readonly text: string
  readonly hasTranscript: boolean
  readonly summary: string
}

const ANSWER_ROWS: Readonly<Record<"work" | "personal", readonly AnswerConversation[]>> = {
  work: [
    {
      id: 9801,
      speaker: "Synthetic Candidate Alpha (Candidate)",
      range: "12:10-12:25",
      text: ANSWER_SIMILAR,
      hasTranscript: true,
      summary: `Synthetic summary: ${ANSWER_SIMILAR}`,
    },
    {
      id: 9802,
      speaker: "Synthetic Candidate Beta (Candidate)",
      range: "12:10-12:25",
      text: ANSWER_SIMILAR,
      hasTranscript: true,
      summary: `Synthetic summary with the same passage: ${ANSWER_SIMILAR}`,
    },
    {
      id: 9803,
      speaker: "Synthetic Candidate Gamma (Candidate)",
      range: "15:00-15:12",
      text: ANSWER_OTHER,
      hasTranscript: true,
      summary: `Synthetic summary: ${ANSWER_OTHER}`,
    },
    {
      id: 9804,
      speaker: "Synthetic Candidate Delta (Candidate)",
      range: "00:00-00:00",
      text: "",
      hasTranscript: false,
      summary: "Metaview summary only: no captured transcript is available.",
    },
  ],
  personal: [
    {
      id: 9811,
      speaker: "Synthetic Candidate Unrelated (Candidate)",
      range: "00:30-00:42",
      text: ANSWER_SIMILAR,
      hasTranscript: true,
      summary: `Unrelated account summary: ${ANSWER_SIMILAR}`,
    },
    {
      id: 9812,
      speaker: "Synthetic Candidate Personal (Candidate)",
      range: "00:00-00:00",
      text: "",
      hasTranscript: false,
      summary: "Metaview summary only: no captured transcript is available.",
    },
  ],
}

interface AnswerToolEditor {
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

interface AnswerToolDefinition {
  readonly id: string
  execute(input: Record<string, unknown>, context: unknown): Promise<unknown>
}

interface AnswerToolDomain {
  list(): Promise<readonly AnswerToolDefinition[]>
}

const ANSWER_SPECIAL_ROWS: Readonly<Record<string, readonly Record<string, unknown>[]>> = {
  "9821": [
    {
      id: 9821,
      url: "https://app.metaview.ai/conversations/9821",
      has_transcript: true,
      fields: {
        "default:transcript": [
          { value: "Alpha (Candidate) @0:01-0:03: I read Beta (Interviewer) @2:10-2:20: yes", label: "Transcript" },
        ],
      },
    },
  ],
  "9822": [
    {
      id: 9822,
      url: "https://app.metaview.ai/conversations/9822",
      has_transcript: true,
      fields: {
        "default:transcript": [{ value: "Alpha (Candidate) @0:60-1:00: bad seconds", label: "Transcript" }],
      },
    },
  ],
  "9823": [
    {
      id: 9823,
      url: "https://app.metaview.ai/conversations/9823",
      has_transcript: true,
      fields: {
        "default:transcript": [{ value: "Alpha (Candidate) @0:01-0:03:    ", label: "Transcript" }],
      },
    },
  ],
  "9824": [
    {
      id: 9824,
      url: "https://app.metaview.ai/conversations/2",
      has_transcript: true,
      fields: {
        "default:transcript": [{ value: `Alpha (Candidate) @0:01-0:03: ${ANSWER_OTHER}`, label: "Transcript" }],
      },
    },
  ],
  "9825": [
    {
      id: 9825,
      url: "https://app.metaview.ai/conversations/9825",
      has_transcript: true,
      fields: {
        "default:transcript": [{ value: "Duplicate Speaker (Candidate) @0:01-0:03: duplicate quote", label: "Transcript" }],
      },
    },
    {
      id: 9825,
      url: null,
      has_transcript: false,
      fields: {
        "default:summary": [{ value: "Metaview summary only: no captured transcript is available.", label: "Metaview summary" }],
      },
    },
  ],
  "9826": [
    {
      url: "https://app.metaview.ai/conversations/9826",
      has_transcript: true,
      fields: {
        "default:transcript": [{ value: "No Id (Candidate) @0:01-0:03: unidentifiable quote", label: "Transcript" }],
      },
    },
  ],
  "9827": [
    {
      id: 9827,
      url: "https://app.metaview.ai/conversations/9827",
      has_transcript: true,
      fields: {
        "default:transcript": [{ value: `${SYNTHETIC_SECRET} (Candidate) @0:01-0:03: secret speaker quote`, label: "Transcript" }],
      },
    },
  ],
  "9828": [
    {
      id: 9828,
      url: "https://app.metaview.ai/conversations/9828",
      has_transcript: true,
      fields: {
        "default:transcript": [{ value: `Alpha (Candidate) @0:01-0:03: ${SYNTHETIC_SECRET} secret quote`, label: "Transcript" }],
      },
    },
  ],
  "9829": [
    {
      id: SYNTHETIC_SECRET,
      url: `https://app.metaview.ai/conversations/${SYNTHETIC_SECRET}`,
      has_transcript: true,
      fields: {
        "default:transcript": [{ value: "Alpha (Candidate) @0:01-0:03: secret id quote", label: "Transcript" }],
      },
    },
  ],
  "9830": [
    {
      id: 9830,
      url: "https://app.metaview.ai/conversations/9830",
      has_transcript: true,
      fields: {
        "default:transcript": [{ value: "Alpha (Candidate) @0:01-0:03: I did\nnot agree.", label: "Transcript" }],
      },
    },
  ],
  "9831": [
    {
      id: 9831,
      url: "https://app.metaview.ai/conversations/9831",
      has_transcript: true,
      fields: {
        "default:transcript": [{ value: "Alpha (Candidate) @0:01-0:03: I did\rnot agree.", label: "Transcript" }],
      },
    },
  ],
  "9832": [
    {
      id: 9832,
      url: "https://app.metaview.ai/conversations/9832",
      has_transcript: true,
      fields: {
        "default:transcript": [
          { value: "Alpha (Candidate) @0:01-0:03: yes", label: "Transcript" },
          { value: "Alpha (Candidate) @00:01-00:03: no", label: "Transcript" },
        ],
      },
    },
  ],
  "9833": [
    {
      id: 9833,
      url: "https://app.metaview.ai/conversations/9833",
      has_transcript: true,
      fields: {
        "default:transcript": [
          { value: "Alpha (Candidate) @0:01-0:03: first\r\nBeta (Candidate) @0:04-0:05: second", label: "Transcript" },
        ],
      },
    },
  ],
  "9834": [
    {
      id: 9834,
      url: "https://app.metaview.ai/conversations/9834",
      has_transcript: true,
      fields: {
        "default:transcript": [{ value: { nested: "not a string" } }],
      },
    },
  ],
  "9835": [
    {
      id: 9835,
      url: "https://app.metaview.ai/conversations/9835",
      has_transcript: true,
      fields: {
        "default:transcript": [{ value: "Alpha \u202E(Candidate) @0:01-0:03: bidi quote", label: "Transcript" }],
      },
    },
  ],
  "9836": [
    {
      id: 9836,
      url: "https://app.metaview.ai/conversations/9836",
      has_transcript: true,
      fields: {
        "default:transcript": [
          { value: "Alpha (Candidate) @0:01-0:03: I did\nnot agree @0:04-0:05: ever.", label: "Transcript" },
        ],
      },
    },
  ],
  "9837": [
    {
      id: 9837,
      url: "https://app.metaview.ai/conversations/9837",
      has_transcript: true,
      fields: {
        "default:transcript": [
          {
            value:
              "Dr. Mary-Jane O'Neil (Hiring Manager) @0:01-0:03: first\r\nJosé Álvarez (Candidate) @0:04-0:05: second\nZoë (Interviewer) @0:06-0:07: third",
            label: "Transcript",
          },
        ],
      },
    },
  ],
}

function answerSearch(alias: "work" | "personal", input: Readonly<Record<string, unknown>>): unknown {
  const recordedOnly = input["only_show_recorded_conversations"] !== false
  const available = recordedOnly ? ANSWER_ROWS[alias].filter((row) => row.hasTranscript) : ANSWER_ROWS[alias]
  const requested = Array.isArray(input["conversation_ids"]) ? input["conversation_ids"].map(String) : undefined
  const fields = Array.isArray(input["fields"]) ? input["fields"].map(String) : []
  const normalRows = requested === undefined ? available : available.filter((row) => requested.includes(String(row.id)))
  const specialRows =
    requested === undefined
      ? []
      : requested.flatMap((id) => ANSWER_SPECIAL_ROWS[id] ?? []).map((row) => ({ ...row }))
  const rows = [
    ...normalRows.map((row) => ({
      id: row.id,
      url: row.hasTranscript ? `https://app.metaview.ai/conversations/${row.id}` : null,
      has_transcript: row.hasTranscript,
      fields: {
        ...(fields.includes("default:transcript") && row.hasTranscript
          ? { "default:transcript": [{ value: `${row.speaker} @${row.range}: ${row.text}`, label: row.speaker }] }
          : {}),
        ...(fields.includes("default:summary") ? { "default:summary": [{ value: row.summary, label: "Metaview summary" }] } : {}),
      },
    })),
    ...specialRows,
  ]
  return {
    field_definitions: [
      { field_id: "default:transcript", name: "Transcript", type: "text" },
      { field_id: "default:summary", name: "Summary", type: "text" },
    ],
    conversations: rows,
    total_count: rows.length,
    has_more: false,
  }
}

function answerVendor(alias: "work" | "personal") {
  const namespace = `metaview-${alias}`
  return Plugin.define({
    id: namespace,
    async setup(context) {
      await context.tool.transform((raw) => {
        const editor = raw as AnswerToolEditor
        editor.namespace({ name: namespace, description: `Synthetic ${namespace} vendor server` })
        const add = (name: string, execute: (input: Readonly<Record<string, unknown>>) => unknown) => {
          editor.add({
            name,
            description: `Synthetic ${name}`,
            input: { type: "object" },
            output: { type: "object" },
            options: { namespace, permission: `${namespace}.${name}`, codemode: true },
            async execute(input) {
              return { output: execute(input) }
            },
          })
        }
        add("get_user_context", () => ({ organization_id: 1, workspace_name: `Synthetic ${alias} workspace`, participant_id: `participant-${alias}` }))
        add("search_conversations", (input) => answerSearch(alias, input))
      })
    },
  })
}

function answerToolContext(sessionID: string, index: number): unknown {
  return {
    sessionID,
    agent: "build",
    messageID: "msg_packed_answer",
    id: `call_packed_answer_${index}`,
    signal: new AbortController().signal,
    progress: async (_update?: unknown) => undefined,
    tool: { call: async () => Promise.reject(new Error("nested tool calls are not used")) },
  }
}

test("the packed answer entry renders actual packed synthetic host transcript outputs", { timeout: 300_000 }, async () => {
  const project = join(work, "answer-project")
  mkdirSync(project)
  writeFileSync(join(project, "package.json"), JSON.stringify({ name: "metaview-answer-project", private: true, type: "module" }))
  run("npm", ["install", join(work, pack().filename), "@opencode/plugin@2.6.7", "--ignore-scripts", "--no-audit", "--no-fund", "--prefer-offline"], project)
  const installed = join(project, "node_modules", "@we-the-rebel-alliance", "metaview-plugin")
  const pkg = JSON.parse(readFileSync(join(installed, "package.json"), "utf8")) as { readonly exports?: Readonly<Record<string, string>> }
  assert.equal(pkg.exports?.["./answer"], "./dist/answer.js")
  const answerModule = (await import(pathToFileURL(join(installed, "dist", "answer.js")).href)) as {
    readonly renderTranscriptAnswer?: (request: Readonly<Record<string, unknown>>) => {
      readonly status: string
      readonly text?: string
      readonly reason?: string
    }
  }
  assert.equal(typeof answerModule.renderTranscriptAnswer, "function")
  const pluginModule = (await import(pathToFileURL(join(installed, "dist", "index.js")).href)) as { readonly default?: Plugin.Plugin }
  const definition = pluginModule.default
  assert.ok(definition !== undefined)

  const homeRoot = mkdtempSync(join(work, "answer-home-"))
  const envKeys = ["HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME"] as const
  const previous = new Map<string, string | undefined>(envKeys.map((key) => [key, process.env[key]]))
  for (const [key, dir] of Object.entries({
    HOME: homeRoot,
    XDG_CONFIG_HOME: join(homeRoot, "config"),
    XDG_CACHE_HOME: join(homeRoot, "cache"),
    XDG_DATA_HOME: join(homeRoot, "data"),
    XDG_STATE_HOME: join(homeRoot, "state"),
  })) {
    process.env[key] = dir
    if (key !== "HOME") mkdirSync(dir, { recursive: true })
  }
  let toolDomain: AnswerToolDomain | undefined
  const options = { accounts: { work: {}, personal: {} } }
  const wrapper = {
    id: definition.id,
    async setup(context: unknown) {
      const real = context as { readonly tool: AnswerToolDomain }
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
    plugins: [answerVendor("work"), answerVendor("personal"), wrapper],
    config: { directory: project },
    app: { name: "opencode", version: "2.6.7" },
    log: { level: "error", emit: () => undefined },
  })
  try {
    const session = await host.sessions.create({ location: { directory: project }, agent: "build", permissions: [] })
    await host.sessions.prompt({
      sessionID: session.id,
      text: "activate the packed synthetic transcript host",
      delivery: "queue",
      resume: false,
    })
    await waitForActivation({
      isActive: async () => {
        const list = await host.plugin.list({ location: { directory: project } })
        return list.data.some((entry: { readonly id?: string }) => entry.id === definition.id)
      },
      timeoutMs: 60_000,
    })
    assert.ok(toolDomain !== undefined)
    const tools = await toolDomain.list()
    const callRaw = async (id: string, input: Readonly<Record<string, unknown>>, index: number): Promise<Record<string, unknown>> => {
      const tool = tools.find((entry) => entry.id === id)
      assert.ok(tool !== undefined, `the packed host exposes ${id}`)
      const result = (await tool.execute(input, answerToolContext(session.id, index))) as { readonly output?: unknown }
      assert.ok(typeof result.output === "object" && result.output !== null && !Array.isArray(result.output))
      return result.output as Record<string, unknown>
    }
    const workResponse = await callRaw(
      "metaview-work_search_conversations",
      {
        conversation_ids: [9801, 9802, 9803, 9804],
        fields: ["default:transcript", "default:summary"],
        only_show_recorded_conversations: false,
        rationale: "Read synthetic work transcripts for the packed answer formatter.",
      },
      1,
    )
    const personalResponse = await callRaw(
      "metaview-personal_search_conversations",
      {
        conversation_ids: [9811, 9812],
        fields: ["default:transcript", "default:summary"],
        only_show_recorded_conversations: false,
        rationale: "Read synthetic personal transcripts for the packed answer formatter.",
      },
      2,
    )
    const render = answerModule.renderTranscriptAnswer
    assert.ok(render !== undefined)
    const work = render({ response: workResponse, conversationId: "9801", quote: ANSWER_SIMILAR })
    assert.equal(work.status, "available")
    assert.equal(
      work.text,
      `Synthetic Candidate Alpha (Candidate) @12:10-12:25: "${ANSWER_SIMILAR}"\nhttps://app.metaview.ai/conversations/9801`,
    )
    const ambiguous = render({ response: workResponse, quote: ANSWER_SIMILAR })
    assert.equal(ambiguous.status, "unavailable")
    assert.equal(ambiguous.reason, "ambiguous")
    const missing = render({ response: workResponse, conversationId: "9804", quote: "Metaview summary only: no captured transcript is available." })
    assert.equal(missing.status, "unavailable")
    assert.equal(missing.reason, "missing")
    const personal = render({ response: personalResponse, conversationId: "9811", quote: ANSWER_SIMILAR })
    assert.equal(personal.status, "available")
    assert.equal(
      personal.text,
      `Synthetic Candidate Unrelated (Candidate) @00:30-00:42: "${ANSWER_SIMILAR}"\nhttps://app.metaview.ai/conversations/9811`,
    )
    assert.equal(work.text?.includes("Synthetic Candidate Unrelated"), false)
    assert.equal(work.text?.includes("conversations/9811"), false)
    assert.equal(personal.text?.includes("Synthetic Candidate Alpha"), false)
    assert.equal(personal.text?.includes("conversations/9801"), false)
    assert.equal(work.text?.includes("candidate-9801"), false)
    assert.equal(work.text?.includes("Synthetic summary"), false)

    const special = await callRaw(
      "metaview-work_search_conversations",
      {
        conversation_ids: [9821, 9822, 9823, 9824],
        fields: ["default:transcript", "default:summary"],
        only_show_recorded_conversations: false,
        rationale: "Read synthetic boundary, malformed and contradictory-link cases.",
      },
      3,
    )
    const nested = render({
      response: special,
      conversationId: "9821",
      quote: "I read Beta (Interviewer) @2:10-2:20: yes",
    })
    assert.equal(nested.status, "available")
    assert.equal(
      nested.text,
      `Alpha (Candidate) @0:01-0:03: "I read Beta (Interviewer) @2:10-2:20: yes"\nhttps://app.metaview.ai/conversations/9821`,
    )
    const malformed = render({ response: special, conversationId: "9822", quote: "bad seconds" })
    assert.equal(malformed.status, "unavailable")
    assert.equal(malformed.reason, "missing")
    const empty = render({ response: special, conversationId: "9823", quote: "empty evidence" })
    assert.equal(empty.status, "unavailable")
    assert.equal(empty.reason, "missing")
    const contradictory = render({ response: special, conversationId: 9824, quote: ANSWER_OTHER })
    assert.equal(contradictory.status, "unavailable")
    assert.equal(contradictory.reason, "unsafe-link")

    const duplicate = await callRaw(
      "metaview-work_search_conversations",
      {
        conversation_ids: [9825],
        fields: ["default:transcript", "default:summary"],
        only_show_recorded_conversations: false,
        rationale: "Read synthetic duplicate-row case with opposite transcript flags.",
      },
      4,
    )
    const duplicated = render({ response: duplicate, quote: "duplicate quote" })
    assert.equal(duplicated.status, "unavailable")
    assert.equal(duplicated.reason, "ambiguous")
    const unidentifiable = await callRaw(
      "metaview-work_search_conversations",
      {
        conversation_ids: [9826],
        fields: ["default:transcript", "default:summary"],
        only_show_recorded_conversations: false,
        rationale: "Read synthetic row without an identifiable id.",
      },
      5,
    )
    const unidentified = render({ response: unidentifiable, quote: "unidentifiable quote" })
    assert.equal(unidentified.status, "unavailable")
    assert.equal(unidentified.reason, "ambiguous")

    for (const [id, selector] of [
      [9827, { speaker: `${SYNTHETIC_SECRET} (Candidate)`, quote: "secret speaker quote" }],
      [9828, { quote: `${SYNTHETIC_SECRET} secret quote` }],
      [9829, { conversationId: SYNTHETIC_SECRET, quote: "secret id quote" }],
    ] as const) {
      const secretResponse = await callRaw(
        "metaview-work_search_conversations",
        {
          conversation_ids: [id],
          fields: ["default:transcript", "default:summary"],
          only_show_recorded_conversations: false,
          rationale: "Read synthetic credential-shaped evidence.",
        },
        id,
      )
      const refused = render({ response: secretResponse, ...selector })
      assert.equal(refused.status, "unavailable")
      assert.equal(refused.reason, "unsafe-evidence")
      assert.equal(JSON.stringify(refused).includes(SYNTHETIC_SECRET), false)
    }

    const continuation = await callRaw(
      "metaview-work_search_conversations",
      {
        conversation_ids: [9830],
        fields: ["default:transcript", "default:summary"],
        only_show_recorded_conversations: false,
        rationale: "Read synthetic multiline continuation evidence.",
      },
      10,
    )
    const continued = render({ response: continuation, quote: "I did" })
    assert.equal(continued.status, "unavailable")
    assert.equal(continued.text?.includes("I did"), false)

    for (const id of [9831, 9835]) {
      const unsafe = await callRaw(
        "metaview-work_search_conversations",
        {
          conversation_ids: [id],
          fields: ["default:transcript", "default:summary"],
          only_show_recorded_conversations: false,
          rationale: "Read synthetic unsafe display control evidence.",
        },
        id,
      )
      const refused = render({ response: unsafe, conversationId: id })
      assert.equal(refused.status, "unavailable")
      assert.equal(refused.reason, "missing")
    }

    const conflict = await callRaw(
      "metaview-work_search_conversations",
      {
        conversation_ids: [9832],
        fields: ["default:transcript", "default:summary"],
        only_show_recorded_conversations: false,
        rationale: "Read synthetic conflicting equivalent ranges.",
      },
      13,
    )
    for (const selector of [{ quote: "yes" }, { quote: "no" }, { conversationId: 9832 }]) {
      const refused = render({ response: conflict, ...selector })
      assert.equal(refused.status, "unavailable")
      assert.equal(refused.reason, "ambiguous")
    }

    const genuine = await callRaw(
      "metaview-work_search_conversations",
      {
        conversation_ids: [9833],
        fields: ["default:transcript", "default:summary"],
        only_show_recorded_conversations: false,
        rationale: "Read synthetic genuine CRLF separated speaker rows.",
      },
      14,
    )
    const genuineAnswer = render({ response: genuine, quote: "second" })
    assert.equal(genuineAnswer.status, "available")
    assert.ok(genuineAnswer.text?.includes("Beta (Candidate) @0:04-0:05: \"second\""))

    const nestedMalformed = await callRaw(
      "metaview-work_search_conversations",
      {
        conversation_ids: [9834],
        fields: ["default:transcript", "default:summary"],
        only_show_recorded_conversations: false,
        rationale: "Read synthetic malformed nested transcript entry.",
      },
      15,
    )
    const malformedAnswer = render({ response: nestedMalformed, conversationId: 9834 })
    assert.equal(malformedAnswer.status, "unavailable")

    const forged = await callRaw(
      "metaview-work_search_conversations",
      {
        conversation_ids: [9836],
        fields: ["default:transcript", "default:summary"],
        only_show_recorded_conversations: false,
        rationale: "Read synthetic unsupported speaker boundary continuation.",
      },
      16,
    )
    for (const selector of [
      { conversationId: 9836 },
      { conversationId: 9836, quote: "I did" },
      { quote: "ever." },
      { speaker: "not agree", quote: "ever." },
    ]) {
      const refused = render({ response: forged, ...selector })
      assert.equal(refused.status, "unavailable")
      assert.equal(JSON.stringify(refused).includes("I did"), false)
      assert.equal(JSON.stringify(refused).includes("not agree"), false)
    }

    const genuineNames = await callRaw(
      "metaview-work_search_conversations",
      {
        conversation_ids: [9837],
        fields: ["default:transcript", "default:summary"],
        only_show_recorded_conversations: false,
        rationale: "Read synthetic genuine Name (Role) multi-line turns.",
      },
      17,
    )
    const wholeNames = render({ response: genuineNames, conversationId: 9837 })
    assert.equal(wholeNames.status, "available")
    assert.ok(wholeNames.text?.includes("Dr. Mary-Jane O'Neil (Hiring Manager) @0:01-0:03: \"first\""))
    assert.ok(wholeNames.text?.includes("José Álvarez (Candidate) @0:04-0:05: \"second\""))
    assert.ok(wholeNames.text?.includes("Zoë (Interviewer) @0:06-0:07: \"third\""))
    const selectedName = render({
      response: genuineNames,
      conversationId: 9837,
      speaker: "José Álvarez (Candidate)",
      quote: "second",
    })
    assert.equal(selectedName.status, "available")
    assert.equal(
      selectedName.text,
      `José Álvarez (Candidate) @0:04-0:05: "second"\nhttps://app.metaview.ai/conversations/9837`,
    )
  } finally {
    await host.close()
    for (const key of envKeys) {
      const value = previous.get(key)
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})
