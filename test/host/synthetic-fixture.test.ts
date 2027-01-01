/**
 * Model-free packed host proof for the programmatic Metaview synthetic fixture.
 *
 * The tarball is produced with `npm pack --ignore-scripts`, its `dist/index.js` is byte-checked against the committed
 * bundle, extracted, and loaded from the installed package bytes. The real OpenCode 2.6.7 SDK host drives all nine
 * action pairs through the registered RPC door (preview, declined ask, approved ask and replay with no second
 * attempt), all 27 raw mutating vendor tools through the SDK tool domain, dynamic account add/remove host state, and
 * two nonempty conversation cursor pages across a fresh host with wrong-owner and wrong-alias refusals. The pinned
 * contract v0.8.3 generic conformance worker is deliberately not run.
 */
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { after, test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"
import { DatabaseSync } from "node:sqlite"
import { Plugin } from "@opencode/plugin"
import { OpenCode } from "@opencode/sdk"
import type { PermissionRule } from "@we-the-rebel-alliance/plugin-contract/access"
import { accountName, DYNAMIC_ACCOUNTS_STORAGE_KEY } from "@we-the-rebel-alliance/plugin-contract/accounts"
import { waitForActivation } from "@we-the-rebel-alliance/plugin-contract/kit"
import { manifest } from "../../src/manifest.ts"
import {
  createMetaviewFixtureState,
  createMetaviewFixtureProvider,
  METAVIEW_ACTION_INPUTS,
  METAVIEW_ACTION_TOOL_ARGUMENTS,
  METAVIEW_EXPECTED_EFFECTS,
  METAVIEW_EXPECTED_RESPONSES,
  METAVIEW_RAW_MUTATION_ARGUMENTS,
  type MetaviewFixtureProvider,
} from "../conformance/synthetic-fixture.ts"
import { disposeFixtureKits, loadObservedFixture } from "../support/observed-fixture.ts"
import { effectProblems, sameJson } from "../support/synthetic-effects.ts"

const root = realpathSync(fileURLToPath(new URL("../..", import.meta.url)))
const OPEN: readonly PermissionRule[] = [{ action: "*", resource: "*", effect: "allow" }]
const ENV_KEYS = ["HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME"] as const
const DYNAMIC_ACCOUNT_KEY = `plugin:${[..."metaview"].map((character) => character.charCodeAt(0).toString(16).padStart(4, "0")).join("")}:${DYNAMIC_ACCOUNTS_STORAGE_KEY}`

function persistedDynamicRecords(databasePath: string): Record<string, unknown>[] {
  const database = new DatabaseSync(databasePath, { readOnly: true })
  try {
    const row = database.prepare("SELECT value FROM kv WHERE key = ?").get(DYNAMIC_ACCOUNT_KEY) as { readonly value?: unknown } | undefined
    if (row === undefined) return []
    const parsed = typeof row.value === "string" ? (JSON.parse(row.value) as unknown) : row.value
    if (!Array.isArray(parsed)) throw new Error("the dynamic account storage row is not a list")
    return parsed as Record<string, unknown>[]
  } finally {
    database.close()
  }
}

const temporaryDirectories: string[] = []
after(() => {
  disposeFixtureKits()
  for (const directory of temporaryDirectories) rmSync(directory, { recursive: true, force: true })
})

interface PackedEntry {
  readonly url: string
  readonly entrySha: string
  readonly committedSha: string
}

let cachedEntry: PackedEntry | undefined
function packedEntry(): PackedEntry {
  if (cachedEntry !== undefined) return cachedEntry
  for (const dependency of ["@opencode/plugin", "@opencode/sdk"]) {
    const installed = JSON.parse(readFileSync(join(root, "node_modules", dependency, "package.json"), "utf8")) as { readonly version?: unknown }
    assert.equal(installed.version, "2.6.7", `${dependency} must be pinned 2.6.7`)
  }
  const work = mkdtempSync(join(tmpdir(), "metaview-fixture-pack-"))
  temporaryDirectories.push(work)
  const output = execFileSync("npm", ["pack", "--json", "--ignore-scripts", "--pack-destination", work], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, npm_config_offline: "true", npm_config_audit: "false", npm_config_fund: "false" },
  })
  const packed = JSON.parse(output) as { readonly filename?: string }[]
  const tarball = packed[0]?.filename
  assert.ok(tarball !== undefined, "npm pack answered no tarball")
  const extracted = join(work, "extracted")
  mkdirSync(extracted)
  execFileSync("tar", ["-xzf", join(work, tarball), "-C", extracted], {
    cwd: work,
    encoding: "utf8",
  })
  const entryPath = join(extracted, "package", "dist", "index.js")
  const committed = readFileSync(join(root, "dist", "index.js"))
  const packaged = readFileSync(entryPath)
  const committedSha = createHash("sha256").update(committed).digest("hex")
  const entrySha = createHash("sha256").update(packaged).digest("hex")
  assert.equal(entrySha, committedSha, "the packed server entry differs from the committed dist/index.js")
  symlinkSync(join(root, "node_modules"), join(extracted, "package", "node_modules"), "dir")
  cachedEntry = { url: pathToFileURL(entryPath).href, entrySha, committedSha }
  return cachedEntry
}

interface Isolated {
  readonly restore: () => void
}

function isolate(existing?: string): Isolated {
  const home = existing ?? mkdtempSync(join(tmpdir(), "metaview-fixture-home-"))
  if (existing === undefined) temporaryDirectories.push(home)
  const previous = new Map<string, string | undefined>(ENV_KEYS.map((key) => [key, process.env[key]]))
  for (const [key, value] of Object.entries({
    HOME: home,
    XDG_CONFIG_HOME: join(home, "config"),
    XDG_CACHE_HOME: join(home, "cache"),
    XDG_DATA_HOME: join(home, "data"),
    XDG_STATE_HOME: join(home, "state"),
  })) {
    process.env[key] = value
    if (key !== "HOME") mkdirSync(value, { recursive: true })
  }
  return {
    restore() {
      for (const key of ENV_KEYS) {
        const value = previous.get(key)
        if (value === undefined) delete process.env[key]
        else process.env[key] = value
      }
    },
  }
}

interface ToolEditor {
  namespace(input: { readonly name: string; readonly description: string }): void
  add(input: {
    readonly name: string
    readonly description: string
    readonly input: unknown
    readonly output: unknown
    readonly options: { readonly namespace: string; readonly permission?: string; readonly codemode?: boolean }
    execute(input: Record<string, unknown>, context: unknown): Promise<{ readonly output: unknown }>
  }): void
}

interface ToolDefinition {
  readonly id: string
  execute(input: Record<string, unknown>, context: unknown): Promise<{ readonly output?: unknown }>
}

interface ToolDomain {
  list(): Promise<readonly ToolDefinition[]>
}

interface RpcResult {
  readonly ok: boolean
  readonly answer?: unknown
  readonly code?: string
  readonly message?: string
}

interface Host {
  readonly sessions: {
    create(input: Record<string, unknown>): Promise<{ readonly id: string }>
    prompt(input: Record<string, unknown>): Promise<unknown>
  }
  readonly plugin: { list(input: Record<string, unknown>): Promise<{ readonly data: readonly { readonly id?: string }[] }> }
  readonly rpc: {
    call(input: {
      readonly rpcID: string
      readonly method: string
      readonly input: { readonly sessionID: string; readonly input: unknown }
      readonly location: { readonly directory: string }
    }): Promise<{ readonly output?: unknown }>
  }
  readonly permission?: {
    list(input: { readonly sessionID: string }): Promise<unknown>
    reply(input: { readonly sessionID: string; readonly requestID: string; readonly decision: string }): Promise<unknown>
  }
  readonly mcp: { list(input: Record<string, unknown>): Promise<{ readonly data: readonly { readonly name: string }[] }> }
  close(): Promise<void>
}

interface HostHarness {
  readonly host: Host
  readonly provider: MetaviewFixtureProvider
  readonly directory: string
  readonly toolDomain: ToolDomain
  rpc(method: string, input: unknown, sessionID: string): Promise<RpcResult>
  session(rules: readonly PermissionRule[]): Promise<string>
  toolContext(tool: string, index: number): Record<string, unknown>
  resetState(): Record<string, unknown>
  cleanup(): Promise<void>
}

function vendorPlugin(alias: "work" | "personal", provider: MetaviewFixtureProvider, includePermission: boolean) {
  const server = accountName("metaview", alias)
  const tools = provider.tools
  return Plugin.define({
    id: server,
    async setup(context) {
      await context.tool.transform((raw) => {
        const editor = raw as ToolEditor
        editor.namespace({ name: server, description: `Synthetic ${server} vendor server` })
        for (const entry of tools) {
          const tool = entry as {
            readonly id: string
            readonly name: string
            readonly description: string
            readonly input: unknown
            readonly output: unknown
            readonly options: { readonly namespace: string; readonly permission?: string; readonly codemode?: boolean }
            readonly execute: (input: Record<string, unknown>, context: unknown) => Promise<{ readonly output: unknown }>
          }
          if (!tool.id.startsWith(`${server}_`)) continue
          editor.add({
            name: tool.name,
            description: tool.description,
            input: tool.input,
            output: tool.output,
            options: {
              namespace: server,
              ...(includePermission ? { permission: tool.id } : {}),
              codemode: true,
            },
            execute: tool.execute,
          })
        }
      })
    },
  })
}

async function startHarness(options: {
  readonly provider?: MetaviewFixtureProvider
  readonly access?: "all" | "ask-changes" | "read-only"
  readonly includePermission?: boolean
  readonly directory?: string
  readonly home?: string
  readonly databasePath?: string
} = {}): Promise<HostHarness> {
  const entry = packedEntry()
  const provider = options.provider ?? createMetaviewFixtureProvider((await loadObservedFixture()).observation)
  const initial = createMetaviewFixtureState()
  const directory = options.directory ?? mkdtempSync(join(tmpdir(), "metaview-fixture-project-"))
  if (options.directory === undefined) temporaryDirectories.push(directory)
  const isolated = isolate(options.home)
  const loaded = (await import(entry.url)) as { readonly default?: Plugin.Plugin }
  const definition = loaded.default
  assert.ok(definition !== undefined, "the packed entry exports no Plugin.define value")
  let toolDomain: ToolDomain | undefined
  const pluginOptions = {
    ...(options.access === undefined ? {} : { access: options.access }),
    accounts: { work: {}, personal: {} },
  }
  const wrapper = {
    id: definition.id,
    async setup(context: unknown) {
      toolDomain = (context as { readonly tool: ToolDomain }).tool
      return definition.setup(
        new Proxy(context as object, {
          get(target, property, receiver) {
            return property === "options" ? pluginOptions : Reflect.get(target, property, receiver)
          },
        }) as never,
      )
    },
  }
  const includePermission = options.includePermission !== false
  const host = (await OpenCode.create({
    plugins: [vendorPlugin("work", provider, includePermission), vendorPlugin("personal", provider, includePermission), wrapper],
    config: { directory },
    ...(options.databasePath === undefined ? {} : { database: { path: options.databasePath } }),
    app: { name: "opencode", version: "2.6.7" },
    log: { level: "error", emit: () => undefined },
  })) as unknown as Host
  try {
    const activation = await host.sessions.create({ location: { directory }, agent: "build", permissions: OPEN })
    await host.sessions.prompt({
      sessionID: activation.id,
      text: "activate the packed synthetic Metaview fixture host",
      delivery: "queue",
      resume: false,
    })
    await waitForActivation({
      isActive: async () => {
        const list = await host.plugin.list({ location: { directory } }).catch(() => undefined)
        return list?.data.some((entry) => entry.id === "metaview") ?? false
      },
      timeoutMs: 60_000,
    })
    assert.ok(toolDomain !== undefined, "the embedded host exposed the tool domain")
  } catch (error) {
    await host.close().catch(() => undefined)
    isolated.restore()
    throw error
  }

  const rpc = async (method: string, input: unknown, sessionID: string): Promise<RpcResult> => {
    try {
      const answer = await host.rpc.call({
        rpcID: "metaview",
        method,
        input: { sessionID, input },
        location: { directory },
      })
      return { ok: true, answer: answer.output }
    } catch (error) {
      const held = error as { readonly message?: unknown; readonly data?: unknown; readonly code?: unknown }
      const data = typeof held?.data === "object" && held.data !== null ? (held.data as Record<string, unknown>) : {}
      const message = [held?.message, data["message"], data["next"], String(error)]
        .filter((part): part is string => typeof part === "string")
        .join(" ")
      const code =
        typeof data["code"] === "string"
          ? data["code"]
          : typeof held?.code === "string"
            ? held.code
            : (/(?:^|\s)([A-Z][A-Z0-9_]+):/.exec(message)?.[1] ?? "UNAVAILABLE")
      return { ok: false, code, message }
    }
  }

  return {
    host,
    provider,
    directory,
    get toolDomain() {
      assert.ok(toolDomain !== undefined)
      return toolDomain
    },
    rpc,
    async session(rules) {
      const created = await host.sessions.create({ location: { directory }, agent: "build", permissions: rules })
      return created.id
    },
    toolContext(tool, index) {
      return {
        sessionID: "session-replaced",
        agent: "build",
        messageID: "msg_fixture_host",
        id: `call_fixture_${tool}_${index}`,
        signal: new AbortController().signal,
        progress: async (_update?: unknown) => undefined,
        tool: { call: async () => Promise.reject(new Error("nested tool calls are not used")) },
      }
    },
    resetState() {
      for (const key of Object.keys(provider.state)) delete provider.state[key]
      Object.assign(provider.state, createMetaviewFixtureState())
      provider.effects.splice(0, provider.effects.length)
      provider.attempts.splice(0, provider.attempts.length)
      return structuredClone(initial)
    },
    async cleanup() {
      await host.close().catch(() => undefined)
      isolated.restore()
    },
  }
}

interface PermissionRow {
  readonly id: string
  readonly sessionID?: string
  readonly action?: unknown
  readonly resources?: unknown
  readonly metadata?: Record<string, unknown>
}

interface ExpectedPermission {
  readonly action: string
  readonly resources: readonly string[]
  readonly alias: string
  readonly decision: "once" | "reject"
  readonly beforeReply?: (row: PermissionRow) => void | Promise<void>
  readonly aliasCheck?: (row: PermissionRow) => boolean
}

function permissionInput(row: PermissionRow): Record<string, unknown> {
  const input = row.metadata?.["input"]
  return typeof input === "object" && input !== null && !Array.isArray(input) ? (input as Record<string, unknown>) : {}
}

function answerPermissions(host: Host, sessionID: string, expected: ExpectedPermission) {
  let replied = 0
  let stopped = false
  let loopError: unknown
  const seen = new Set<string>()
  const permissions = host.permission
  const loop = (async () => {
    if (permissions === undefined) {
      loopError = new Error("the host exposes no permission domain")
      return
    }
    while (!stopped) {
      let listed: unknown
      try {
        listed = await permissions.list({ sessionID })
      } catch (error) {
        if (stopped) return
        loopError = error
        return
      }
      const rows = (Array.isArray(listed) ? listed : ((listed as { readonly data?: unknown[] } | undefined)?.data ?? [])) as readonly PermissionRow[]
      for (const row of rows) {
        if (typeof row["id"] !== "string" || seen.has(row.id)) continue
        seen.add(row.id)
        let answered = false
        try {
          assert.equal(row.sessionID, sessionID, "the permission prompt belongs to the expected session")
          assert.equal(row.action, expected.action, "the permission prompt names the exact action")
          assert.deepEqual(row.resources, expected.resources, "the permission prompt names the exact resource")
          const input = permissionInput(row)
          const aliasInAction = expected.action.startsWith(`metaview-${expected.alias}_`)
          const aliasInResources =
            expected.resources.length > 0 && expected.resources.every((resource) => resource === `${expected.alias}:*` || resource.startsWith(`${expected.alias}:`))
          const account = input["account"]
          const exactAlias =
            expected.aliasCheck?.(row) ??
            (aliasInAction
              ? account === undefined || account === expected.alias
              : account === expected.alias && aliasInResources)
          assert.equal(exactAlias, true, `the permission prompt names the exact ${expected.alias} alias`)
          await expected.beforeReply?.(row)
          await permissions.reply({ sessionID, requestID: row.id, decision: expected.decision })
          answered = true
          replied += 1
        } catch (error) {
          if (!answered) await permissions.reply({ sessionID, requestID: row.id, decision: "reject" }).catch(() => undefined)
          loopError = error
          stopped = true
          return
        }
      }
      if (!stopped) await new Promise((resolve) => setTimeout(resolve, 5))
    }
  })()
  return {
    replied: () => replied,
    stop: async () => {
      stopped = true
      await loop
      if (loopError !== undefined) throw loopError
    },
  }
}

function planIdOf(result: RpcResult): string {
  assert.equal(result.ok, true, result.ok ? "" : `${result.code}: ${result.message}`)
  const answer = result.answer as Record<string, unknown> | undefined
  const inner = answer !== undefined && typeof answer["output"] === "object" && answer["output"] !== null ? (answer["output"] as Record<string, unknown>) : answer
  const planId = inner?.["planId"] ?? answer?.["planId"]
  assert.equal(typeof planId, "string", "the plan answered no planId")
  assert.ok(String(planId).length > 0)
  return String(planId)
}

const UNKNOWN_PAID_COST = { kind: "unknown", unit: "credits", note: "Metaview publishes no per-call price" }
const FREE_SNIPPET_COST = {
  class: "free",
  note: "Saving a snippet is free; Metaview's own limits apply, and its clip renders about a minute after the call.",
}
const FREE_AI_FIELD_COST = {
  class: "free",
  note: "Creating an AI field is free; reading its values over many conversations can spend the workspace's plan or credits, and that read has no published price, finite bound or measured usage here.",
}
const FREE_JOB_POST_COST = { class: "free", note: "Resolving a suggestion is free; Metaview's own limits apply." }
const FREE_OUTREACH_COST = {
  class: "free",
  note: "Updating a screening outreach is free; screening admission spends credits; Metaview's own limits apply.",
}
const FREE_DECISION_COST = {
  class: "free",
  note: "Recording an application review decision is free; ATS sync and rejection emails follow the connected ATS.",
}
const REPORT_REQUEST_ID = "metaview-ef87650fcb49794c03a7482c92493bbe"

const ACTION_EXPECTED_PLANS: Readonly<Record<string, Record<string, unknown>>> = {
  "metaview.notes": {
    method: "commit_notes",
    output: { account: "work", conversationId: "9001", template: "technical_role_debrief", queued: true },
    changes: [
      "Write new AI notes for conversation 9001 with the technical_role_debrief template.",
      "The earlier notes stay as a version the workspace can revert to, and everyone who can see the conversation sees the new notes.",
    ],
    cost: UNKNOWN_PAID_COST,
    trust: "untrusted",
  },
  "metaview.snippet": {
    method: "commit_snippet",
    output: {
      account: "work",
      conversationId: 9002,
      startMs: 40000,
      endMs: 65000,
      title: "Fixture action snippet",
      shareScope: "anyone_in_org",
      created: true,
    },
    changes: [
      'Save the clip from 40.0 s to 65.0 s of conversation 9002 as a snippet titled "Fixture action snippet".',
      "The share link opens for signed-in members of the workspace only.",
    ],
    cost: FREE_SNIPPET_COST,
    trust: "untrusted",
  },
  "metaview.report-message": {
    method: "commit_report_message",
    output: {
      account: "work",
      message: "Fixture synthetic technical debrief table by interviewer over thirty days.",
      requestId: REPORT_REQUEST_ID,
      sent: true,
    },
    changes: [
      'Start a Reports chat with the request "Fixture synthetic technical debrief table by interviewer over thirty days.".',
      "The agent runs for minutes and saves tables, charts and pages in Metaview, where every workspace member who can see reports reads them. It reaches no candidate by itself.",
    ],
    cost: UNKNOWN_PAID_COST,
    trust: "untrusted",
  },
  "metaview.ai-field": {
    method: "commit_ai_field",
    output: {
      account: "work",
      name: "Fixture action AI field",
      prompt: "Extract the synthetic fixture value from each transcript.",
      valueType: "number",
      created: true,
    },
    changes: [
      'Create the AI field "Fixture action AI field" of type number over a new report named after the field.',
      'It answers: "Extract the synthetic fixture value from each transcript.". Metaview may improve the instruction before it saves the field, so the stored prompt can differ.',
      "Every workspace member who can see the report sees the new field, and its values are worked out on every conversation as the field is read.",
    ],
    cost: FREE_AI_FIELD_COST,
    trust: "untrusted",
  },
  "metaview.sourcing-search": {
    method: "commit_sourcing_search",
    output: {
      account: "work",
      message: "Fixture synthetic platform engineer in Amsterdam with Go and Kubernetes.",
      sent: true,
    },
    changes: [
      'Start a new agent search with the brief "Fixture synthetic platform engineer in Amsterdam with Go and Kubernetes.".',
      "The sourcing agent runs for minutes and its candidates appear in the workspace the signed-in user can see. It reaches no candidate by itself.",
    ],
    cost: UNKNOWN_PAID_COST,
    trust: "untrusted",
  },
  "metaview.job-post-suggestion": {
    method: "commit_job_post_suggestion",
    output: {
      account: "work",
      jobPostId: "jp-action",
      commentId: "cm-action",
      action: "accept",
      baseVersionId: "pv-action-3",
      baseVersionOperationsCount: 4,
      requestId: "fixture-action-jp-1",
      resolved: true,
    },
    changes: [
      "Accept suggestion cm-action on job post jp-action, against version pv-action-3.",
      "The shared post text changes for every member who can see it, and the thread's earlier suggestions are superseded.",
    ],
    cost: FREE_JOB_POST_COST,
    trust: "untrusted",
  },
  "metaview.screen-plan": {
    method: "commit_screen_plan",
    output: {
      account: "work",
      screenId: "scr-action-plan",
      baseVersion: 2,
      roleContext: "Fixture action role context for the synthetic platform role.",
      updated: true,
    },
    changes: [
      'Replace the role context of screen scr-action-plan with "Fixture action role context for the synthetic platform role.".',
      "The plan is live at once; candidates already invited see it, and changed questions, rubrics, section goals or titles, or a new role context re-score their undecided completed interviews (company context does not).",
    ],
    cost: UNKNOWN_PAID_COST,
    trust: "untrusted",
  },
  "metaview.screen-outreach": {
    method: "commit_screen_outreach",
    output: {
      account: "work",
      screenId: "scr-action-outreach",
      baseVersion: 2,
      subject: "Fixture action interview subject",
      deadlineAfterDays: 5,
      deadlineDayKind: "business",
      rejectAtDeadline: false,
      includeOptOutLink: true,
      updated: true,
    },
    changes: [
      'Replace the invitation subject of screen scr-action-outreach with "Fixture action interview subject".',
      "Set the completion deadline of screen scr-action-outreach to 5 business days after admission.",
      "Set rejectAtDeadline of screen scr-action-outreach to false: the deadline stays candidate-facing urgency only.",
      "Set includeOptOutLink of screen scr-action-outreach to true.",
      "The outreach change is live at once for every unsent invitation and reminder; deadlines candidates were already told stay; screening admission spends credits.",
      "Outreach changes never re-score or re-interview anyone.",
    ],
    cost: FREE_OUTREACH_COST,
    trust: "untrusted",
  },
  "metaview.application-review-decide": {
    method: "commit_application_review_decision",
    output: {
      account: "work",
      applicationReviewId: "rev-action-decision",
      candidateIds: ["cand-action-1", "cand-action-2"],
      decision: "PROGRESS",
      feedbackText: "Fixture action decision feedback.",
      recorded: true,
    },
    changes: [
      'Record PROGRESS for 2 candidates in Application Review rev-action-decision with feedback "Fixture action decision feedback.".',
      "This is a live decision, not a draft: it syncs to the connected ATS and can advance the candidate's ATS stage; review decisions that applicant_source is UPLOAD saves in Metaview only.",
    ],
    cost: FREE_DECISION_COST,
    trust: "untrusted",
  },
}

const ACTION_EXPECTED_COMMITS: Readonly<Record<string, unknown>> = {
  "metaview.notes": {
    account: "work",
    conversationId: "9001",
    template: "technical_role_debrief",
    queued: true,
    status: "generation_queued",
  },
  "metaview.snippet": {
    account: "work",
    conversationId: 9002,
    startMs: 40000,
    endMs: 65000,
    title: "Fixture action snippet",
    shareScope: "anyone_in_org",
    snippetId: "snippet-9002",
    snippetsTabUrl: "https://app.metaview.ai/conversations/9002/snippets",
    created: true,
  },
  "metaview.report-message": {
    account: "work",
    message: "Fixture synthetic technical debrief table by interviewer over thirty days.",
    requestId: REPORT_REQUEST_ID,
    chatId: "chat-1",
    chatUrl: "https://app.metaview.ai/reports/chat-1",
    sent: true,
  },
  "metaview.ai-field": {
    account: "work",
    name: "Fixture action AI field",
    prompt: "Extract the synthetic fixture value from each transcript.",
    valueType: "number",
    chatId: "chat-field-2",
    fieldId: "AI:field-2",
    created: true,
  },
  "metaview.sourcing-search": {
    account: "work",
    message: "Fixture synthetic platform engineer in Amsterdam with Go and Kubernetes.",
    searchId: "search-2",
    sent: true,
  },
  "metaview.job-post-suggestion": {
    account: "work",
    jobPostId: "jp-action",
    commentId: "cm-action",
    action: "accept",
    baseVersionId: "pv-action-3",
    baseVersionOperationsCount: 4,
    requestId: "fixture-action-jp-1",
    resolved: true,
  },
  "metaview.screen-plan": {
    account: "work",
    screenId: "scr-action-plan",
    baseVersion: 2,
    roleContext: "Fixture action role context for the synthetic platform role.",
    updated: true,
  },
  "metaview.screen-outreach": {
    account: "work",
    screenId: "scr-action-outreach",
    baseVersion: 2,
    subject: "Fixture action interview subject",
    deadlineAfterDays: 5,
    deadlineDayKind: "business",
    rejectAtDeadline: false,
    includeOptOutLink: true,
    updated: true,
    status: "updated",
  },
  "metaview.application-review-decide": {
    account: "work",
    applicationReviewId: "rev-action-decision",
    candidateIds: ["cand-action-1", "cand-action-2"],
    decision: "PROGRESS",
    feedbackText: "Fixture action decision feedback.",
    recorded: true,
  },
}

const PERSONAL_OUTREACH_INPUT = { account: "personal", screenId: "scr-personal", baseVersion: 2, subject: "Personal synthetic subject" }
const PERSONAL_OUTREACH_PLAN: Record<string, unknown> = {
  method: "commit_screen_outreach",
  output: {
    account: "personal",
    screenId: "scr-personal",
    baseVersion: 2,
    subject: "Personal synthetic subject",
    updated: true,
  },
  changes: [
    'Replace the invitation subject of screen scr-personal with "Personal synthetic subject".',
    "The outreach change is live at once for every unsent invitation and reminder; deadlines candidates were already told stay; screening admission spends credits.",
    "Outreach changes never re-score or re-interview anyone.",
  ],
  cost: FREE_OUTREACH_COST,
  trust: "untrusted",
}
const PERSONAL_OUTREACH_COMMIT = {
  account: "personal",
  screenId: "scr-personal",
  baseVersion: 2,
  subject: "Personal synthetic subject",
  updated: true,
  status: "updated",
}

const IDENTITIES = {
  work: {
    organization_id: 7,
    workspace_name: "Synthetic Work Recruiting",
    user_id: 101,
    participant_id: "synthetic-participant-work",
    is_admin: true,
    is_paying_plan: true,
    data_access: "Synthetic work fixture identity.",
  },
  personal: {
    organization_id: 7,
    workspace_name: "Synthetic Personal Recruiting",
    user_id: 102,
    participant_id: "synthetic-participant-personal",
    is_admin: false,
    is_paying_plan: false,
    data_access: "Synthetic personal fixture identity.",
  },
} as const

const OWNER_READ_ARGUMENTS = { rationale: "List the recruiting conversations this signed-in account may read for its own timeline." }

function ownerRead(alias: "work" | "personal", output: unknown = IDENTITIES[alias]) {
  return {
    tool: "get_user_context",
    server: accountName("metaview", alias),
    account: alias,
    arguments: OWNER_READ_ARGUMENTS,
    ok: true,
    output,
  }
}

function expectedRelativeFilterValue(anchor: string, asOf: string): number {
  const anchorMs = Date.parse(anchor)
  const nowMs = Date.parse(asOf)
  assert.ok(Number.isFinite(anchorMs) && Number.isFinite(nowMs), "the exact time-filter anchors are valid times")
  return -Math.max(1, Math.ceil((nowMs - anchorMs) / 1000) + 1)
}

function assertSearchAttempt(
  attempt: MetaviewFixtureProvider["attempts"][number] | undefined,
  alias: "work" | "personal",
  timing: { readonly anchor: string; readonly asOf: string },
): void {
  assert.ok(attempt !== undefined, "the owner read and search attempt are both present")
  assert.equal(attempt.tool, "search_conversations")
  assert.equal(attempt.server, accountName("metaview", alias))
  assert.equal(attempt.account, alias)
  assert.equal(attempt.ok, true)
  const args = attempt.arguments as Record<string, unknown>
  assert.deepEqual(Object.keys(args).sort(), [
    "fields",
    "filters",
    "limit",
    "offset",
    "only_show_recorded_conversations",
    "rationale",
    "sort_ascending",
    "sort_by",
  ])
  assert.deepEqual(args["fields"], ["default:start_time", "default:candidate", "default:interviewer"])
  assert.equal(args["only_show_recorded_conversations"], true)
  assert.equal(args["sort_by"], "default:start_time")
  assert.equal(args["sort_ascending"], true)
  assert.equal(args["limit"], 50)
  assert.equal(args["offset"], 0)
  assert.equal(args["rationale"], OWNER_READ_ARGUMENTS.rationale)
  const filters = args["filters"] as unknown[]
  assert.equal(filters.length, 1)
  const filter = filters[0] as Record<string, unknown>
  assert.deepEqual(Object.keys(filter).sort(), ["field_id", "operation", "value"])
  assert.equal(filter["field_id"], "default:start_time")
  assert.equal(filter["operation"], "after")
  const value = filter["value"] as Record<string, unknown>
  assert.deepEqual(Object.keys(value).sort(), ["scope", "value"])
  assert.equal(value["scope"], "relative")
  assert.equal(typeof value["value"], "number")
  assert.equal(
    value["value"],
    expectedRelativeFilterValue(timing.anchor, timing.asOf),
    "the exact relative time filter matches the response clock and anchor",
  )
}

type ExpectedReadAttempt =
  | { readonly alias: "work" | "personal"; readonly kind: "owner"; readonly output?: unknown }
  | { readonly alias: "work" | "personal"; readonly kind: "search"; readonly anchor: string; readonly asOf: string }

function assertReadAttempts(provider: MetaviewFixtureProvider, sequence: readonly ExpectedReadAttempt[]): void {
  assert.equal(provider.attempts.length, sequence.length, "the continuous ordered provider attempts")
  for (const [index, expected] of sequence.entries()) {
    const attempt = provider.attempts[index]
    if (expected.kind === "owner") {
      assert.deepEqual(attempt, ownerRead(expected.alias, expected.output))
    } else {
      assertSearchAttempt(attempt, expected.alias, { anchor: expected.anchor, asOf: expected.asOf })
    }
  }
}

function assertEventPage(
  result: RpcResult,
  expected: {
    readonly account: "work" | "personal"
    readonly events: readonly unknown[]
    readonly more: boolean
  },
): { readonly cursor: string; readonly asOf: string } {
  assert.equal(result.ok, true, result.ok ? "" : `${result.code}: ${result.message}`)
  assert.ok(typeof result.answer === "object" && result.answer !== null && !Array.isArray(result.answer))
  const answer = result.answer as Record<string, unknown>
  const { cursor, asOf, ...rest } = answer
  assert.equal(typeof cursor, "string")
  assert.ok(String(cursor).length > 0)
  assert.equal(typeof asOf, "string")
  assert.ok(Number.isFinite(Date.parse(String(asOf))))
  const owner = {
    id: `metaview:synthetic-participant-${expected.account}`,
    label: expected.account === "work" ? "Synthetic Work Recruiting" : "Synthetic Personal Recruiting",
  }
  assert.deepEqual(rest, {
    source: "conversations",
    account: expected.account,
    owner,
    events: expected.events,
    more: expected.more,
    trust: "untrusted",
    plugin: "@we-the-rebel-alliance/metaview-plugin",
  })
  return { cursor: String(cursor), asOf: String(asOf) }
}

function writeSuccess(alias: "work" | "personal", tool: string, args: unknown, output: unknown) {
  return { tool, server: accountName("metaview", alias), account: alias, arguments: args, ok: true, output }
}

function writeFailure(alias: "work" | "personal", tool: string, args: unknown, error: string) {
  return { tool, server: accountName("metaview", alias), account: alias, arguments: args, ok: false, error }
}

function assertAttempts(provider: MetaviewFixtureProvider, expected: readonly unknown[]): void {
  assert.deepEqual(provider.attempts, expected)
}

function assertPlanReply(result: RpcResult, expected: Record<string, unknown>): string {
  assert.equal(result.ok, true, result.ok ? "" : `${result.code}: ${result.message}`)
  assert.ok(typeof result.answer === "object" && result.answer !== null && !Array.isArray(result.answer), "the plan answered an object")
  const answer = result.answer as Record<string, unknown>
  const { planId, ...rest } = answer
  assert.equal(typeof planId, "string")
  assert.ok(String(planId).length > 0)
  assert.deepEqual(Object.keys(answer).sort(), [...Object.keys(expected), "planId"].sort(), "the plan has exactly the expected fields")
  assert.deepEqual(rest, expected, "the complete plan reply")
  return String(planId)
}

function assertCommitReply(result: RpcResult, expectedOutput: unknown): void {
  assert.equal(result.ok, true, result.ok ? "" : `${result.code}: ${result.message}`)
  assert.deepEqual(result.answer, { output: expectedOutput, trust: "untrusted" }, "the complete commit reply")
}

const DECLINED_NEXT =
  "The person declined this change, or cannot be asked in this run. Do not ask again, do not try another tool for the same change, and do not look for another way. Tell the person it was not done."

const WORK_EVENTS = [
  {
    source: "conversations",
    account: "work",
    external_id: "9001",
    kind: "meeting",
    occurred_at: "2026-11-18T10:15:00.000Z",
    thread: null,
    actors: [
      { role: "participant", id: "metaview:synthetic-participant-work", self: true },
      { role: "candidate", id: "metaview:candidate-9001", name: "Synthetic Candidate 9001" },
      { role: "interviewer", id: "metaview:user-101", name: "Synthetic Interviewer 101" },
    ],
    title: "Metaview conversation 9001",
    text: "",
    url: "https://app.metaview.ai/conversations/9001",
    labels: [],
    ids: { conversationId: "9001", candidateId: "candidate-9001" },
    hash: "sha256:05193ff9ae0f2ef43a73d7f03c5531df3653d57fd15867528c4cfb3ac4433c45",
  },
  {
    source: "conversations",
    account: "work",
    external_id: "9002",
    kind: "meeting",
    occurred_at: "2026-11-19T08:40:00.000Z",
    thread: null,
    actors: [
      { role: "participant", id: "metaview:synthetic-participant-work", self: true },
      { role: "candidate", id: "metaview:candidate-9002", name: "Synthetic Candidate 9002" },
      { role: "interviewer", id: "metaview:user-101", name: "Synthetic Interviewer 101" },
    ],
    title: "Metaview conversation 9002",
    text: "",
    url: "https://app.metaview.ai/conversations/9002",
    labels: [],
    ids: { conversationId: "9002", candidateId: "candidate-9002" },
    hash: "sha256:4761e13f104c1a26736dcb157fe973b227335d13aad9ca57ad8bcd0497a6bd5c",
  },
  {
    source: "conversations",
    account: "work",
    external_id: "9003",
    kind: "meeting",
    occurred_at: "2026-11-20T14:05:00.000Z",
    thread: null,
    actors: [
      { role: "participant", id: "metaview:synthetic-participant-work", self: true },
      { role: "candidate", id: "metaview:candidate-9003", name: "Synthetic Candidate 9003" },
      { role: "interviewer", id: "metaview:user-102", name: "Synthetic Interviewer 102" },
    ],
    title: "Metaview conversation 9003",
    text: "",
    url: "https://app.metaview.ai/conversations/9003",
    labels: [],
    ids: { conversationId: "9003", candidateId: "candidate-9003" },
    hash: "sha256:06d6020af28c538c02c1aa7cc1b0ad5bc5af080cc2864572925e59677267342f",
  },
  {
    source: "conversations",
    account: "work",
    external_id: "9004",
    kind: "meeting",
    occurred_at: "2026-11-21T09:00:00.000Z",
    thread: null,
    actors: [
      { role: "participant", id: "metaview:synthetic-participant-work", self: true },
      { role: "candidate", id: "metaview:candidate-9004", name: "Synthetic Candidate 9004" },
      { role: "interviewer", id: "metaview:user-101", name: "Synthetic Interviewer 101" },
    ],
    title: "Metaview conversation 9004",
    text: "",
    url: "https://app.metaview.ai/conversations/9004",
    labels: [],
    ids: { conversationId: "9004", candidateId: "candidate-9004" },
    hash: "sha256:2e7bc65d0e6d99f842c72d944d701f9e113713e62f2c12933a32aba7c9bb04a2",
  },
]

const PERSONAL_EVENTS = [
  {
    source: "conversations",
    account: "personal",
    external_id: "9101",
    kind: "meeting",
    occurred_at: "2026-11-17T19:05:00.000Z",
    thread: null,
    actors: [
      { role: "participant", id: "metaview:synthetic-participant-personal", self: true },
      { role: "candidate", id: "metaview:candidate-9101", name: "Synthetic Candidate 9101" },
      { role: "interviewer", id: "metaview:user-103", name: "Synthetic Interviewer 103" },
    ],
    title: "Metaview conversation 9101",
    text: "",
    url: "https://app.metaview.ai/conversations/9101",
    labels: [],
    ids: { conversationId: "9101", candidateId: "candidate-9101" },
    hash: "sha256:6d4cdce8e5635bdc6e2564e07e78ae3505ee75da566d625c5163af06399f334f",
  },
  {
    source: "conversations",
    account: "personal",
    external_id: "9102",
    kind: "meeting",
    occurred_at: "2026-11-22T11:30:00.000Z",
    thread: null,
    actors: [
      { role: "participant", id: "metaview:synthetic-participant-personal", self: true },
      { role: "candidate", id: "metaview:candidate-9102", name: "Synthetic Candidate 9102" },
      { role: "interviewer", id: "metaview:user-103", name: "Synthetic Interviewer 103" },
    ],
    title: "Metaview conversation 9102",
    text: "",
    url: "https://app.metaview.ai/conversations/9102",
    labels: [],
    ids: { conversationId: "9102", candidateId: "candidate-9102" },
    hash: "sha256:1f5d43f8557437a613f7fc1adf3d9289aff1af925960fb1e5ae58ac322efa764",
  },
]

test("the byte-checked packed entry drives all nine action pairs, declines, approvals and replays on OpenCode 2.6.7", { timeout: 300_000 }, async () => {
  const harness = await startHarness()
  try {
    const entry = packedEntry()
    assert.equal(entry.entrySha, entry.committedSha)
    const allow = await harness.session(OPEN)
    const status = await harness.rpc("status", {}, allow)
    assert.equal(status.ok, true, status.ok ? "" : `${status.code}: ${status.message}`)
    const initial = createMetaviewFixtureState()
    const personalInitial = structuredClone((initial["accounts"] as Record<string, unknown>)["personal"])

    for (const action of manifest.actions) {
      const before = harness.resetState()
      const input = METAVIEW_ACTION_INPUTS[action.id]
      assert.ok(input, action.id)
      const expectedPlan = ACTION_EXPECTED_PLANS[action.id]
      assert.ok(expectedPlan, action.id)
      const expectedCommit = ACTION_EXPECTED_COMMITS[action.id]
      assert.ok(expectedCommit !== undefined, action.id)
      const preview = await harness.rpc(action.preview, { account: "work", ...input }, allow)
      const planId = assertPlanReply(preview, expectedPlan)
      const previewAttempts = [ownerRead("work")]
      assertAttempts(harness.provider, previewAttempts)
      assert.equal(harness.provider.effects.length, 0, `${action.id} preview recorded an effect`)
      assert.ok(sameJson(harness.provider.state, before), `${action.id} preview changed provider state`)

      const operation = String(manifest.methods[action.commit]?.operations?.[0])
      const permission = {
        action: `metaview.${action.commit}`,
        resources: [`work:${operation}`],
        alias: "work",
      }
      const declineSession = await harness.session([...OPEN, { action: `metaview.${action.commit}`, resource: "*", effect: "ask" }])
      const rejecter = answerPermissions(harness.host, declineSession, {
        ...permission,
        decision: "reject",
        beforeReply: () => {
          assertAttempts(harness.provider, previewAttempts)
        },
      })
      let declined: RpcResult
      try {
        declined = await harness.rpc(action.commit, { planId }, declineSession)
      } finally {
        await rejecter.stop()
      }
      assert.equal(rejecter.replied(), 1, `${action.id} declined ask must await one successful rejection`)
      assert.equal(declined.ok, false, `${action.id} declined ask must refuse`)
      assert.equal(declined.code, "PERMISSION_DENIED", `${action.id} declined ask code`)
      const declineMessage = declined.message ?? ""
      assert.ok(declineMessage.includes(`PERMISSION_DENIED: metaview.${action.commit} was refused:`), `${action.id} specific denial`)
      assert.ok(declineMessage.includes(DECLINED_NEXT), `${action.id} declined next step`)
      assertAttempts(harness.provider, previewAttempts)
      assert.equal(harness.provider.effects.length, 0, `${action.id} decline recorded an effect`)
      assert.ok(sameJson(harness.provider.state, before), `${action.id} decline changed state`)

      const approveSession = await harness.session([...OPEN, { action: `metaview.${action.commit}`, resource: "*", effect: "ask" }])
      const approver = answerPermissions(harness.host, approveSession, {
        ...permission,
        decision: "once",
        beforeReply: () => {
          assertAttempts(harness.provider, previewAttempts)
        },
      })
      let committed: RpcResult
      try {
        committed = await harness.rpc(action.commit, { planId }, approveSession)
      } finally {
        await approver.stop()
      }
      assert.equal(approver.replied(), 1, `${action.id} approved ask must await one successful approval`)
      assertCommitReply(committed, expectedCommit)
      const expectedArgs = METAVIEW_ACTION_TOOL_ARGUMENTS[action.commit]
      assert.ok(expectedArgs, action.commit)
      const commitAttempts = [
        ...previewAttempts,
        ownerRead("work"),
        writeSuccess("work", operation, expectedArgs, METAVIEW_EXPECTED_RESPONSES[action.commit]),
      ]
      assertAttempts(harness.provider, commitAttempts)
      assert.deepEqual(
        effectProblems(
          harness.provider.effects.map((entry) => entry.effect),
          before,
          harness.provider.state,
          METAVIEW_EXPECTED_EFFECTS[action.commit],
        ),
        [],
        `${action.id} exact effect and state`,
      )
      assert.ok(
        sameJson((harness.provider.state["accounts"] as Record<string, unknown>)["personal"], personalInitial),
        `${action.id} leaked into personal`,
      )
      const afterCommit = structuredClone(harness.provider.state)
      const replay = await harness.rpc(action.commit, { planId }, allow)
      assertCommitReply(replay, expectedCommit)
      assert.deepEqual(replay.answer, committed.answer, `${action.id} replay response`)
      assertAttempts(harness.provider, commitAttempts)
      assert.equal(harness.provider.effects.length, 1, `${action.id} replay recorded another effect`)
      assert.ok(sameJson(harness.provider.state, afterCommit), `${action.id} replay changed state`)
    }
  } finally {
    await harness.cleanup()
  }
})

test("an uncertain post-application fault leaves applied state and one effect and a replay makes no second write", { timeout: 300_000 }, async () => {
  const provider = createMetaviewFixtureProvider((await loadObservedFixture()).observation, {
    afterEffectFault: (tool) => tool === "update_screen_outreach",
  })
  const harness = await startHarness({ provider })
  try {
    const allow = await harness.session(OPEN)
    const before = structuredClone(provider.state)
    const input = METAVIEW_ACTION_INPUTS["metaview.screen-outreach"]
    assert.ok(input !== undefined)
    const expectedPlan = ACTION_EXPECTED_PLANS["metaview.screen-outreach"]
    assert.ok(expectedPlan !== undefined)
    const preview = await harness.rpc("plan_screen_outreach", { account: "work", ...input }, allow)
    const planId = assertPlanReply(preview, expectedPlan)
    const previewAttempts = [ownerRead("work")]
    assertAttempts(provider, previewAttempts)
    assert.equal(provider.effects.length, 0)
    assert.ok(sameJson(provider.state, before))

    const askSession = await harness.session([...OPEN, { action: "metaview.commit_screen_outreach", resource: "*", effect: "ask" }])
    const approver = answerPermissions(harness.host, askSession, {
      action: "metaview.commit_screen_outreach",
      resources: ["work:update_screen_outreach"],
      alias: "work",
      decision: "once",
      beforeReply: () => assertAttempts(provider, previewAttempts),
    })
    let uncertainResult: RpcResult
    try {
      uncertainResult = await harness.rpc("commit_screen_outreach", { planId }, askSession)
    } finally {
      await approver.stop()
    }
    assert.equal(approver.replied(), 1, "the uncertain commit awaited one fresh approval")
    assert.equal(uncertainResult.ok, false, "an uncertain post-application fault must fail closed")
    assert.equal(uncertainResult.code, "UNAVAILABLE")
    const uncertainMessage = uncertainResult.message ?? ""
    assert.ok(uncertainMessage.includes("commit_screen_outreach was dispatched, but its outcome could not be confirmed:"))
    assert.ok(uncertainMessage.includes("Metaview's update_screen_outreach failed: post-effect fault"), uncertainMessage)
    const expectedArgs = METAVIEW_ACTION_TOOL_ARGUMENTS["commit_screen_outreach"]
    assert.ok(expectedArgs !== undefined)
    assertAttempts(provider, [
      ...previewAttempts,
      ownerRead("work"),
      writeFailure("work", "update_screen_outreach", expectedArgs, "post-effect fault"),
    ])
    assert.equal(provider.effects.length, 1)
    assert.deepEqual(
      effectProblems(
        provider.effects.map((entry) => entry.effect),
        before,
        provider.state,
        METAVIEW_EXPECTED_EFFECTS["commit_screen_outreach"],
      ),
      [],
      "the uncertain write still applied exactly one complete expected effect and state",
    )
    const stateAfterUncertain = structuredClone(provider.state)
    const attemptsAfterUncertain = provider.attempts.length
    const replay = await harness.rpc("commit_screen_outreach", { planId }, allow)
    assert.equal(replay.ok, false, "the uncertain plan is not replayed as a second accepted operation")
    assert.equal(replay.code, "PLAN_USED")
    assert.equal(provider.attempts.length, attemptsAfterUncertain, "the uncertain replay made no second provider attempt")
    assert.equal(provider.effects.length, 1, "the uncertain replay recorded no second effect")
    assert.ok(sameJson(provider.state, stateAfterUncertain), "the uncertain replay changed no provider state")
  } finally {
    await harness.cleanup()
  }
})

test("the packed host drives all 73 declared tools per alias and all 27 raw mutating routes with exact effects and attempts", { timeout: 300_000 }, async () => {
  const harness = await startHarness()
  try {
    const tools = await harness.toolDomain.list()
    const declared = Object.keys(manifest.methods)
      .filter((method) => method.startsWith("mcp:"))
      .map((method) => method.slice("mcp:".length))
    assert.equal(declared.length, 73)
    for (const alias of ["work", "personal"]) {
      for (const tool of declared) {
        const id = `${accountName("metaview", alias)}_${tool}`
        assert.ok(tools.some((entry) => entry.id === id), `the packed host exposes ${id}`)
      }
    }
    const session = await harness.session(OPEN)
    let index = 0
    const initial = createMetaviewFixtureState()
    const personalInitial = structuredClone((initial["accounts"] as Record<string, unknown>)["personal"])
    for (const tool of declared) {
      const args = METAVIEW_RAW_MUTATION_ARGUMENTS[tool]
      if (args === undefined) continue
      const before = harness.resetState()
      const originalArgs = structuredClone(args)
      const definition = tools.find((entry) => entry.id === `metaview-work_${tool}`)
      assert.ok(definition !== undefined, `the packed host exposes metaview-work_${tool}`)
      const result = await definition.execute(args, {
        ...harness.toolContext(tool, index++),
        sessionID: session,
      })
      const expectedResponse = METAVIEW_EXPECTED_RESPONSES[`mcp:${tool}`]
      assert.ok(expectedResponse !== undefined, `mcp:${tool} has an independent expected response`)
      assert.deepEqual(result.output, expectedResponse, `mcp:${tool} complete raw reply`)
      assert.ok(sameJson(args, originalArgs), `mcp:${tool} mutated its arguments`)
      assertAttempts(harness.provider, [writeSuccess("work", tool, originalArgs, expectedResponse)])
      assert.deepEqual(
        effectProblems(
          harness.provider.effects.map((entry) => entry.effect),
          before,
          harness.provider.state,
          METAVIEW_EXPECTED_EFFECTS[`mcp:${tool}`],
        ),
        [],
        `mcp:${tool} exact effect and state`,
      )
      assert.ok(
        sameJson((harness.provider.state["accounts"] as Record<string, unknown>)["personal"], personalInitial),
        `mcp:${tool} leaked into personal`,
      )
    }

    harness.resetState()
    const listBefore = structuredClone(harness.provider.state)
    const listArgs = {
      conversation_id: "9004",
      action: "list",
      rationale: "List the raw synthetic notes sources without changing them.",
    }
    const listDefinition = tools.find((entry) => entry.id === "metaview-work_manage_notes_sources")
    assert.ok(listDefinition !== undefined)
    const listResult = await listDefinition.execute(listArgs, {
      ...harness.toolContext("manage_notes_sources_list", index++),
      sessionID: session,
    })
    const listResponse = { conversation_id: "9004", action: "list", sources: [] }
    assert.deepEqual(listResult.output, listResponse, "the notes-source list raw reply is exact")
    assertAttempts(harness.provider, [writeSuccess("work", "manage_notes_sources", listArgs, listResponse)])
    assert.equal(harness.provider.effects.length, 0, "the notes-source list recorded an effect")
    assert.ok(sameJson(harness.provider.state, listBefore), "the notes-source list changed state")

    const personalProvider = createMetaviewFixtureProvider((await loadObservedFixture()).observation)
    const personalHarness = await startHarness({ provider: personalProvider, access: "ask-changes", includePermission: false })
    try {
      const personalTools = await personalHarness.toolDomain.list()
      const personalArgs = METAVIEW_RAW_MUTATION_ARGUMENTS["create_job_post_check"]
      assert.ok(personalArgs !== undefined)
      const personalBefore = personalHarness.resetState()
      const workBefore = structuredClone((personalProvider.state["accounts"] as Record<string, unknown>)["work"])
      const personalTool = personalTools.find((entry) => entry.id === "metaview-personal_create_job_post_check")
      assert.ok(personalTool !== undefined)
      const personalSession = await personalHarness.session([
        ...OPEN,
        { action: "metaview-personal_create_job_post_check", resource: "*", effect: "ask" },
      ])
      const personalApprover = answerPermissions(personalHarness.host, personalSession, {
        action: "metaview-personal_create_job_post_check",
        resources: ["*"],
        alias: "personal",
        decision: "once",
        beforeReply: () => assertAttempts(personalProvider, []),
      })
      let personalResult: { readonly output?: unknown }
      try {
        personalResult = await personalTool.execute(personalArgs, {
          ...personalHarness.toolContext("create_job_post_check", 0),
          sessionID: personalSession,
        })
      } finally {
        await personalApprover.stop()
      }
      assert.equal(personalApprover.replied(), 1, "the personal raw write awaited one fresh approval")
      const personalExpectedResponse = METAVIEW_EXPECTED_RESPONSES["mcp:create_job_post_check"]
      assert.deepEqual(personalResult.output, personalExpectedResponse, "personal raw reply")
      assertAttempts(personalProvider, [writeSuccess("personal", "create_job_post_check", personalArgs, personalExpectedResponse)])
      assert.equal(personalProvider.effects.length, 1)
      const personalExpectedEffect = {
        operation: "metaview.create_job_post_check",
        account: "personal",
        target: "Fixture raw job post check",
        state: {
          path: ["accounts", "personal", "jobPostChecks"],
          identity: { title: "Fixture raw job post check" },
          after: {
            id: "check-1",
            title: "Fixture raw job post check",
            prompt: "Check the synthetic fixture job post for examples.",
            check_type: 1,
            request: personalArgs,
          },
        },
      }
      assert.deepEqual(
        effectProblems(
          personalProvider.effects.map((entry) => entry.effect),
          personalBefore,
          personalProvider.state,
          personalExpectedEffect,
        ),
        [],
        "personal raw write complete independent state",
      )
      assert.ok(sameJson((personalProvider.state["accounts"] as Record<string, unknown>)["work"], workBefore), "personal call leaked into work")
    } finally {
      await personalHarness.cleanup()
    }
  } finally {
    await harness.cleanup()
  }
})

test("the packed host validates dynamic account durability, fresh permissions and provider state across reopen", { timeout: 300_000 }, async () => {
  const home = mkdtempSync(join(tmpdir(), "metaview-fixture-account-home-"))
  const directory = mkdtempSync(join(tmpdir(), "metaview-fixture-account-project-"))
  temporaryDirectories.push(home, directory)
  const databasePath = join(home, "opencode.sqlite")
  const provider = createMetaviewFixtureProvider((await loadObservedFixture()).observation)
  const options = { provider, home, directory, databasePath } as const
  const addInput = { alias: "fixturetemp", label: "Fixture temp account" }

  const listAliases = async (harness: HostHarness): Promise<Record<string, unknown>[]> => {
    const listed = await harness.rpc("accounts_list", {}, await harness.session(OPEN))
    assert.equal(listed.ok, true, listed.ok ? "" : `${listed.code}: ${listed.message}`)
    const answer = listed.answer as { readonly accounts?: Record<string, unknown>[] } | undefined
    assert.ok(Array.isArray(answer?.accounts))
    return answer.accounts
  }
  const listedServers = async (harness: HostHarness): Promise<string[]> =>
    (await harness.host.mcp.list({ location: { directory } })).data
      .map((entry) => entry.name)
      .filter((name) => name === "metaview" || name.startsWith("metaview-"))
      .sort()
  const expectNoProviderWork = (harness: HostHarness) => {
    assert.equal(harness.provider.attempts.length, 0, "dynamic account administration made a provider attempt")
    assert.equal(harness.provider.effects.length, 0, "dynamic account administration recorded a provider effect")
  }
  const assertAliasesAndServers = async (
    harness: HostHarness,
    aliases: readonly Record<string, unknown>[],
    servers: readonly string[],
    stored: readonly Record<string, unknown>[],
  ) => {
    assert.deepEqual(persistedDynamicRecords(databasePath), stored, "the complete persisted alias storage")
    assert.deepEqual(await listAliases(harness), aliases, "the complete alias list")
    assert.deepEqual(await listedServers(harness), servers, "the complete relevant server list")
    expectNoProviderWork(harness)
  }
  const askAdd = (row: PermissionRow) => {
    const input = permissionInput(row)
    return input["account"] === "default" && input["alias"] === "fixturetemp" && input["label"] === "Fixture temp account"
  }
  const askRemove = (row: PermissionRow) => {
    const input = permissionInput(row)
    return input["account"] === "default" && input["alias"] === "fixturetemp"
  }

  let first = await startHarness(options)
  let before: Record<string, unknown>[]
  let beforeByAlias: Record<string, Record<string, unknown>>
  let stateBefore: Record<string, unknown>
  let addedAt = ""
  let afterAdd: Record<string, unknown>[] = []
  let storedAfterAdd: Record<string, unknown>[] = []
  const initialServers = ["metaview-personal", "metaview-work"] as const
  const addedServers = ["metaview-fixturetemp", "metaview-personal", "metaview-work"] as const
  try {
    before = await listAliases(first)
    assert.deepEqual(before.map((entry) => entry["account"]).sort(), ["personal", "work"])
    beforeByAlias = Object.fromEntries(before.map((entry) => [String(entry["account"]), structuredClone(entry)]))
    stateBefore = structuredClone(first.provider.state)
    await assertAliasesAndServers(first, before, initialServers, [])

    const declinedAddSession = await first.session([...OPEN, { action: "metaview.accounts_add", resource: "*", effect: "ask" }])
    const addRejecter = answerPermissions(first.host, declinedAddSession, {
      action: "metaview.accounts_add",
      resources: ["default:*"],
      alias: "default",
      decision: "reject",
      aliasCheck: askAdd,
      beforeReply: async () => {
        await assertAliasesAndServers(first, before, initialServers, [])
      },
    })
    let declinedAdd: RpcResult
    try {
      declinedAdd = await first.rpc("accounts_add", addInput, declinedAddSession)
    } finally {
      await addRejecter.stop()
    }
    assert.equal(addRejecter.replied(), 1, "declined add awaited one successful rejection")
    assert.equal(declinedAdd.ok, false)
    assert.equal(declinedAdd.code, "PERMISSION_DENIED")
    assert.ok((declinedAdd.message ?? "").includes("PERMISSION_DENIED: metaview.accounts_add was refused:"))
    assert.ok((declinedAdd.message ?? "").includes(DECLINED_NEXT))
    await assertAliasesAndServers(first, before, initialServers, [])
    assert.ok(sameJson(first.provider.state, stateBefore), "declined accounts_add changed provider state")
  } finally {
    await first.cleanup()
  }

  let second = await startHarness(options)
  try {
    await assertAliasesAndServers(second, before, initialServers, [])
    const addSession = await second.session([...OPEN, { action: "metaview.accounts_add", resource: "*", effect: "ask" }])
    const adder = answerPermissions(second.host, addSession, {
      action: "metaview.accounts_add",
      resources: ["default:*"],
      alias: "default",
      decision: "once",
      aliasCheck: askAdd,
      beforeReply: async () => {
        await assertAliasesAndServers(second, before, initialServers, [])
      },
    })
    let added: RpcResult
    try {
      added = await second.rpc("accounts_add", addInput, addSession)
    } finally {
      await adder.stop()
    }
    assert.equal(adder.replied(), 1, "approved add awaited one successful approval")
    assert.equal(added.ok, true, added.ok ? "" : `${added.code}: ${added.message}`)
    addedAt = String((added.answer as Record<string, unknown>)["addedAt"])
    assert.deepEqual(added.answer, {
      alias: "fixturetemp",
      name: "metaview-fixturetemp",
      addedAt,
      label: "Fixture temp account",
      problems: [],
    })
    afterAdd = await listAliases(second)
    assert.deepEqual(afterAdd.map((entry) => entry["account"]).sort(), ["fixturetemp", "personal", "work"])
    const afterAddByAlias = Object.fromEntries(afterAdd.map((entry) => [String(entry["account"]), entry]))
    assert.deepEqual(afterAddByAlias["work"], beforeByAlias["work"], "work sibling identity changed")
    assert.deepEqual(afterAddByAlias["personal"], beforeByAlias["personal"], "personal sibling identity changed")
    assert.equal(afterAddByAlias["fixturetemp"]?.["server"], "metaview-fixturetemp")
    storedAfterAdd = [{ alias: "fixturetemp", label: "Fixture temp account", addedAt }]
    await assertAliasesAndServers(second, afterAdd, addedServers, storedAfterAdd)
    assert.ok(sameJson(second.provider.state, stateBefore), "accounts_add pretended to change provider state")
  } finally {
    await second.cleanup()
  }

  let third = await startHarness(options)
  try {
    await assertAliasesAndServers(third, afterAdd, addedServers, storedAfterAdd)
    const declinedRemoveSession = await third.session([...OPEN, { action: "metaview.accounts_remove", resource: "*", effect: "ask" }])
    const removeRejecter = answerPermissions(third.host, declinedRemoveSession, {
      action: "metaview.accounts_remove",
      resources: ["default:*"],
      alias: "default",
      decision: "reject",
      aliasCheck: askRemove,
      beforeReply: async () => {
        await assertAliasesAndServers(third, afterAdd, addedServers, storedAfterAdd)
      },
    })
    let declinedRemove: RpcResult
    try {
      declinedRemove = await third.rpc("accounts_remove", { alias: "fixturetemp" }, declinedRemoveSession)
    } finally {
      await removeRejecter.stop()
    }
    assert.equal(removeRejecter.replied(), 1, "declined remove awaited one successful rejection")
    assert.equal(declinedRemove.ok, false)
    assert.equal(declinedRemove.code, "PERMISSION_DENIED")
    assert.ok((declinedRemove.message ?? "").includes("PERMISSION_DENIED: metaview.accounts_remove was refused:"))
    assert.ok((declinedRemove.message ?? "").includes(DECLINED_NEXT))
    await assertAliasesAndServers(third, afterAdd, addedServers, storedAfterAdd)
    assert.ok(sameJson(third.provider.state, stateBefore), "declined accounts_remove changed provider state")
  } finally {
    await third.cleanup()
  }

  let fourth = await startHarness(options)
  try {
    await assertAliasesAndServers(fourth, afterAdd, addedServers, storedAfterAdd)
    const removeSession = await fourth.session([...OPEN, { action: "metaview.accounts_remove", resource: "*", effect: "ask" }])
    const remover = answerPermissions(fourth.host, removeSession, {
      action: "metaview.accounts_remove",
      resources: ["default:*"],
      alias: "default",
      decision: "once",
      aliasCheck: askRemove,
      beforeReply: async () => {
        await assertAliasesAndServers(fourth, afterAdd, addedServers, storedAfterAdd)
      },
    })
    let removed: RpcResult
    try {
      removed = await fourth.rpc("accounts_remove", { alias: "fixturetemp" }, removeSession)
    } finally {
      await remover.stop()
    }
    assert.equal(remover.replied(), 1, "approved remove awaited one successful approval")
    assert.equal(removed.ok, true, removed.ok ? "" : `${removed.code}: ${removed.message}`)
    assert.deepEqual(removed.answer, {
      alias: "fixturetemp",
      name: "metaview-fixturetemp",
      removed: true,
      problems: [],
    })
    await assertAliasesAndServers(fourth, before, initialServers, [])
    assert.ok(sameJson(fourth.provider.state, stateBefore), "accounts_remove pretended to change provider state")

    const refused = await fourth.rpc("accounts_remove", { alias: "work" }, await fourth.session(OPEN))
    assert.equal(refused.ok, false, "removing a static account must refuse")
    assert.equal(refused.code, "INPUT_INVALID")
    await assertAliasesAndServers(fourth, before, initialServers, [])
  } finally {
    await fourth.cleanup()
  }

  const fifth = await startHarness(options)
  try {
    await assertAliasesAndServers(fifth, before, initialServers, [])
    assert.ok(sameJson(fifth.provider.state, stateBefore), "reopening after remove changed provider state")
  } finally {
    await fifth.cleanup()
  }
})

test("the packed host returns exact nonempty conversation pages across restarts with wrong-owner, wrong-alias and final-cursor refusal checks", { timeout: 300_000 }, async () => {
  const provider = createMetaviewFixtureProvider((await loadObservedFixture()).observation)
  const directory = mkdtempSync(join(tmpdir(), "metaview-fixture-cursor-"))
  temporaryDirectories.push(directory)
  const stateBefore = structuredClone(provider.state)
  const SINCE = "2026-11-01T00:00:00.000Z"
  const CURSOR_AFTER_9002 = WORK_EVENTS[1]?.occurred_at
  const CURSOR_AFTER_9004 = WORK_EVENTS[3]?.occurred_at
  assert.equal(typeof CURSOR_AFTER_9002, "string")
  assert.equal(typeof CURSOR_AFTER_9004, "string")
  const reads: ExpectedReadAttempt[] = []
  const first = await startHarness({ provider, directory })
  let cursor = ""
  let cursorAfter = ""
  try {
    const allow = await first.session(OPEN)
    const missing = await first.rpc("events_list", { source: "conversations", since: SINCE }, allow)
    assert.equal(missing.ok, false)
    assert.equal(missing.code, "ACCOUNT_REQUIRED")
    const unknown = await first.rpc("events_list", { account: "nobodyhere", source: "conversations" }, allow)
    assert.equal(unknown.ok, false)
    assert.equal(unknown.code, "ACCOUNT_UNKNOWN")
    assertReadAttempts(provider, reads)
    assert.equal(provider.effects.length, 0)
    assert.ok(sameJson(provider.state, stateBefore))

    const page = await first.rpc(
      "events_list",
      { account: "work", source: "conversations", since: SINCE, limit: 2 },
      allow,
    )
    const pageRecord = assertEventPage(page, { account: "work", events: WORK_EVENTS.slice(0, 2), more: true })
    cursor = pageRecord.cursor
    reads.push({ alias: "work", kind: "owner" }, { alias: "work", kind: "search", anchor: SINCE, asOf: pageRecord.asOf })
    assertReadAttempts(provider, reads)
    assert.equal(provider.effects.length, 0)
    assert.ok(sameJson(provider.state, stateBefore))

    const personalPage = await first.rpc(
      "events_list",
      { account: "personal", source: "conversations", since: SINCE, limit: 10 },
      allow,
    )
    const personalRecord = assertEventPage(personalPage, { account: "personal", events: PERSONAL_EVENTS, more: false })
    reads.push(
      { alias: "personal", kind: "owner" },
      { alias: "personal", kind: "search", anchor: SINCE, asOf: personalRecord.asOf },
    )
    assertReadAttempts(provider, reads)
    assert.equal(provider.effects.length, 0)
    assert.ok(sameJson(provider.state, stateBefore))
  } finally {
    await first.cleanup()
  }

  const second = await startHarness({ provider, directory })
  try {
    const allow = await second.session(OPEN)
    const resumed = await second.rpc(
      "events_list",
      { account: "work", source: "conversations", cursor, limit: 2 },
      allow,
    )
    const resumedRecord = assertEventPage(resumed, { account: "work", events: WORK_EVENTS.slice(2, 4), more: false })
    cursorAfter = resumedRecord.cursor
    assert.notEqual(cursorAfter, cursor, "the two page cursors are distinguishable")
    reads.push(
      { alias: "work", kind: "owner" },
      { alias: "work", kind: "search", anchor: String(CURSOR_AFTER_9002), asOf: resumedRecord.asOf },
    )
    assertReadAttempts(provider, reads)

    const fresh = await second.rpc(
      "events_list",
      { account: "work", source: "conversations", since: SINCE, limit: 10 },
      allow,
    )
    const freshRecord = assertEventPage(fresh, { account: "work", events: WORK_EVENTS, more: false })
    assert.equal(freshRecord.cursor, cursorAfter, "the full page ends at the same final cursor")
    reads.push(
      { alias: "work", kind: "owner" },
      { alias: "work", kind: "search", anchor: SINCE, asOf: freshRecord.asOf },
    )
    assertReadAttempts(provider, reads)

    const wrongAlias = await second.rpc(
      "events_list",
      { account: "personal", source: "conversations", cursor, limit: 2 },
      allow,
    )
    assert.equal(wrongAlias.ok, false)
    assert.equal(wrongAlias.code, "CURSOR_INVALID")
    assert.ok((wrongAlias.message ?? "").includes("the cursor belongs to another plugin, source, account or scope"))
    reads.push({ alias: "personal", kind: "owner" })
    assertReadAttempts(provider, reads)

    const workAccount = (provider.state["accounts"] as Record<string, Record<string, unknown>>)["work"]
    assert.ok(workAccount !== undefined)
    const identity = workAccount["identity"] as Record<string, unknown>
    const originalParticipant = identity["participant_id"]
    identity["participant_id"] = "synthetic-participant-work-other"
    try {
      const wrongOwner = await second.rpc(
        "events_list",
        { account: "work", source: "conversations", cursor, limit: 2 },
        allow,
      )
      assert.equal(wrongOwner.ok, false)
      assert.equal(wrongOwner.code, "CURSOR_INVALID")
      assert.ok((wrongOwner.message ?? "").includes("the cursor belongs to another signed-in owner for this account"))
      reads.push({
        alias: "work",
        kind: "owner",
        output: { ...IDENTITIES.work, participant_id: "synthetic-participant-work-other" },
      })
      assertReadAttempts(provider, reads)
    } finally {
      identity["participant_id"] = originalParticipant
    }
    assert.equal(provider.effects.length, 0, "cursor failures recorded provider effects")
    assert.ok(sameJson(provider.state, stateBefore))
  } finally {
    await second.cleanup()
  }

  const third = await startHarness({ provider, directory })
  try {
    const allow = await third.session(OPEN)
    const finalPage = await third.rpc(
      "events_list",
      { account: "work", source: "conversations", cursor: cursorAfter, limit: 2 },
      allow,
    )
    const finalRecord = assertEventPage(finalPage, { account: "work", events: [], more: false })
    assert.equal(finalRecord.cursor, cursorAfter, "resuming the final cursor after another restart keeps the final cursor")
    reads.push(
      { alias: "work", kind: "owner" },
      { alias: "work", kind: "search", anchor: String(CURSOR_AFTER_9004), asOf: finalRecord.asOf },
    )
    assertReadAttempts(provider, reads)

    const finalWrongAlias = await third.rpc(
      "events_list",
      { account: "personal", source: "conversations", cursor: cursorAfter, limit: 2 },
      allow,
    )
    assert.equal(finalWrongAlias.ok, false)
    assert.equal(finalWrongAlias.code, "CURSOR_INVALID")
    assert.ok((finalWrongAlias.message ?? "").includes("the cursor belongs to another plugin, source, account or scope"))
    reads.push({ alias: "personal", kind: "owner" })
    assertReadAttempts(provider, reads)

    const workAccount = (provider.state["accounts"] as Record<string, Record<string, unknown>>)["work"]
    assert.ok(workAccount !== undefined)
    const identity = workAccount["identity"] as Record<string, unknown>
    const originalParticipant = identity["participant_id"]
    identity["participant_id"] = "synthetic-participant-work-other"
    try {
      const finalWrongOwner = await third.rpc(
        "events_list",
        { account: "work", source: "conversations", cursor: cursorAfter, limit: 2 },
        allow,
      )
      assert.equal(finalWrongOwner.ok, false)
      assert.equal(finalWrongOwner.code, "CURSOR_INVALID")
      assert.ok((finalWrongOwner.message ?? "").includes("the cursor belongs to another signed-in owner for this account"))
      reads.push({
        alias: "work",
        kind: "owner",
        output: { ...IDENTITIES.work, participant_id: "synthetic-participant-work-other" },
      })
      assertReadAttempts(provider, reads)
    } finally {
      identity["participant_id"] = originalParticipant
    }
    assert.equal(provider.effects.length, 0)
    assert.ok(sameJson(provider.state, stateBefore))
  } finally {
    await third.cleanup()
  }
})

test("the packed host exposes raw mutating route declines and approvals through the plugin MCP guard", { timeout: 300_000 }, async () => {
  const harness = await startHarness({ access: "ask-changes", includePermission: false })
  try {
    const tools = await harness.toolDomain.list()
    const initial = createMetaviewFixtureState()
    const personalInitial = structuredClone((initial["accounts"] as Record<string, unknown>)["personal"])
    const selected = Object.keys(METAVIEW_RAW_MUTATION_ARGUMENTS).sort()
    assert.equal(selected.length, 27)
    for (const [index, tool] of selected.entries()) {
      const args = METAVIEW_RAW_MUTATION_ARGUMENTS[tool]
      assert.ok(args, tool)
      const before = harness.resetState()
      const definition = tools.find((entry) => entry.id === `metaview-work_${tool}`)
      assert.ok(definition !== undefined, `the packed host exposes metaview-work_${tool}`)
      const action = `${accountName("metaview", "work")}_${tool}`
      const declineSession = await harness.session([...OPEN, { action, resource: "*", effect: "ask" }])
      const rejecter = answerPermissions(harness.host, declineSession, {
        action,
        resources: ["*"],
        alias: "work",
        decision: "reject",
        beforeReply: () => {
          assertAttempts(harness.provider, [])
        },
      })
      let declineError: unknown
      try {
        await definition.execute(args, { ...harness.toolContext(tool, index * 2), sessionID: declineSession })
      } catch (error) {
        declineError = error
      } finally {
        await rejecter.stop()
      }
      assert.equal(rejecter.replied(), 1, `${tool} decline awaited one successful rejection`)
      const held = declineError as { readonly _tag?: unknown; readonly error?: { readonly _tag?: unknown } } | undefined
      assert.equal(held?._tag, "Tool.Error", `${tool} decline refused as a tool error`)
      assert.equal(held?.error?._tag, "Permission.DeclinedError", `${tool} specific permission denial`)
      assertAttempts(harness.provider, [])
      assert.equal(harness.provider.effects.length, 0, `${tool} decline recorded an effect`)
      assert.ok(sameJson(harness.provider.state, before), `${tool} decline changed state`)

      const approveSession = await harness.session([...OPEN, { action, resource: "*", effect: "ask" }])
      const approver = answerPermissions(harness.host, approveSession, {
        action,
        resources: ["*"],
        alias: "work",
        decision: "once",
        beforeReply: () => {
          assertAttempts(harness.provider, [])
        },
      })
      let approved: { readonly output?: unknown }
      try {
        approved = await definition.execute(args, { ...harness.toolContext(tool, index * 2 + 1), sessionID: approveSession })
      } finally {
        await approver.stop()
      }
      assert.equal(approver.replied(), 1, `${tool} approved ask awaited one successful approval`)
      const expectedResponse = METAVIEW_EXPECTED_RESPONSES[`mcp:${tool}`]
      assert.ok(expectedResponse !== undefined, `mcp:${tool} has an independent expected response`)
      assert.deepEqual(approved.output, expectedResponse, `${tool} complete approved raw reply`)
      assertAttempts(harness.provider, [writeSuccess("work", tool, args, expectedResponse)])
      assert.deepEqual(
        effectProblems(
          harness.provider.effects.map((entry) => entry.effect),
          before,
          harness.provider.state,
          METAVIEW_EXPECTED_EFFECTS[`mcp:${tool}`],
        ),
        [],
        `${tool} approved call exact effect and state`,
      )
      assert.ok(
        sameJson((harness.provider.state["accounts"] as Record<string, unknown>)["personal"], personalInitial),
        `${tool} approved call leaked into personal`,
      )
    }
    harness.resetState()
    const readSession = await harness.session(OPEN)
    const readSince = "2026-11-01T00:00:00.000Z"
    const read = await harness.rpc("events_list", { account: "work", source: "conversations", since: readSince, limit: 1 }, readSession)
    assert.equal(read.ok, true, read.ok ? "" : `${read.code}: ${read.message}`)
    const readAsOf = (read.answer as Record<string, unknown>)["asOf"]
    assert.equal(typeof readAsOf, "string")
    assert.ok(Number.isFinite(Date.parse(String(readAsOf))))
    assertReadAttempts(harness.provider, [
      { alias: "work", kind: "owner" },
      { alias: "work", kind: "search", anchor: readSince, asOf: String(readAsOf) },
    ])
    assert.equal(harness.provider.effects.length, 0, "the read after raw mutations recorded an effect")
  } finally {
    await harness.cleanup()
  }
})

test("the packed host routes a personal action to the personal server and refuses a work-only target on personal", { timeout: 300_000 }, async () => {
  const harness = await startHarness()
  try {
    const allow = await harness.session(OPEN)
    const initial = createMetaviewFixtureState()
    const workInitial = structuredClone((initial["accounts"] as Record<string, unknown>)["work"])
    const personalAccount = (initial["accounts"] as Record<string, Record<string, unknown>>)["personal"]
    assert.ok(personalAccount !== undefined)
    const personalScreen = (personalAccount["screens"] as Record<string, unknown>[]).find((screen) => screen["id"] === "scr-personal")
    assert.ok(personalScreen !== undefined)

    const personalBefore = structuredClone(harness.provider.state)
    const preview = await harness.rpc("plan_screen_outreach", PERSONAL_OUTREACH_INPUT, allow)
    const planId = assertPlanReply(preview, PERSONAL_OUTREACH_PLAN)
    const personalUpdateArgs = {
      screen_id: "scr-personal",
      base_version: 2,
      subject: "Personal synthetic subject",
      rationale: "Update one screening outreach because the signed-in user asked for it.",
    }
    const personalRawResponse = { screen_id: "scr-personal", status: "updated", version: 3 }
    const personalScreenAfter = structuredClone(personalScreen)
    ;(personalScreenAfter["active_version"] as Record<string, unknown>)["version"] = 3
    ;(personalScreenAfter["outreach"] as Record<string, unknown>)["subject"] = "Personal synthetic subject"
    personalScreenAfter["request"] = structuredClone(personalUpdateArgs)
    const personalExpectedEffect = {
      operation: "metaview.update_screen_outreach",
      account: "personal",
      target: "scr-personal",
      state: {
        path: ["accounts", "personal", "screens"],
        identity: { id: "scr-personal" },
        before: structuredClone(personalScreen),
        after: personalScreenAfter,
      },
    }
    assertAttempts(harness.provider, [ownerRead("personal")])
    assert.equal(harness.provider.effects.length, 0)
    assert.ok(sameJson((harness.provider.state["accounts"] as Record<string, unknown>)["work"], workInitial), "personal preview leaked into work")

    const commitSession = await harness.session([...OPEN, { action: "metaview.commit_screen_outreach", resource: "*", effect: "ask" }])
    const committer = answerPermissions(harness.host, commitSession, {
      action: "metaview.commit_screen_outreach",
      resources: ["personal:update_screen_outreach"],
      alias: "personal",
      decision: "once",
      beforeReply: () => assertAttempts(harness.provider, [ownerRead("personal")]),
    })
    let committed: RpcResult
    try {
      committed = await harness.rpc("commit_screen_outreach", { planId }, commitSession)
    } finally {
      await committer.stop()
    }
    assert.equal(committer.replied(), 1, "the personal action commit awaited one fresh approval")
    assertCommitReply(committed, PERSONAL_OUTREACH_COMMIT)
    assertAttempts(harness.provider, [
      ownerRead("personal"),
      ownerRead("personal"),
      writeSuccess("personal", "update_screen_outreach", personalUpdateArgs, personalRawResponse),
    ])
    assert.equal(harness.provider.effects.length, 1)
    assert.deepEqual(
      effectProblems(
        harness.provider.effects.map((entry) => entry.effect),
        personalBefore,
        harness.provider.state,
        personalExpectedEffect,
      ),
      [],
      "personal action commit complete independent state",
    )
    assert.ok(sameJson((harness.provider.state["accounts"] as Record<string, unknown>)["work"], workInitial), "personal action leaked into work")

    const markedState = structuredClone(harness.provider.state)
    const replay = await harness.rpc("commit_screen_outreach", { planId }, allow)
    assertCommitReply(replay, PERSONAL_OUTREACH_COMMIT)
    assert.deepEqual(replay.answer, committed.answer)
    assertAttempts(harness.provider, [
      ownerRead("personal"),
      ownerRead("personal"),
      writeSuccess("personal", "update_screen_outreach", personalUpdateArgs, personalRawResponse),
    ])
    assert.equal(harness.provider.effects.length, 1)
    assert.ok(sameJson(harness.provider.state, markedState))

    harness.provider.effects.splice(0, harness.provider.effects.length)
    const personalBeforeFailure = structuredClone(harness.provider.state)
    const badPlan = await harness.rpc("plan_notes", { account: "personal", conversationId: "9001", template: "conversational" }, allow)
    assert.equal(badPlan.ok, true, badPlan.ok ? "" : `${badPlan.code}: ${badPlan.message}`)
    const badPlanId = planIdOf(badPlan)
    assertAttempts(harness.provider, [
      ownerRead("personal"),
      ownerRead("personal"),
      writeSuccess("personal", "update_screen_outreach", personalUpdateArgs, personalRawResponse),
      ownerRead("personal"),
    ])
    const badCommitSession = await harness.session([...OPEN, { action: "metaview.commit_notes", resource: "*", effect: "ask" }])
    const attemptsBeforeBadCommit = [
      ownerRead("personal"),
      ownerRead("personal"),
      writeSuccess("personal", "update_screen_outreach", personalUpdateArgs, personalRawResponse),
      ownerRead("personal"),
    ]
    const badCommitApprover = answerPermissions(harness.host, badCommitSession, {
      action: "metaview.commit_notes",
      resources: ["personal:generate_notes"],
      alias: "personal",
      decision: "once",
      beforeReply: () => assertAttempts(harness.provider, attemptsBeforeBadCommit),
    })
    let badCommit: RpcResult
    try {
      badCommit = await harness.rpc("commit_notes", { planId: badPlanId }, badCommitSession)
    } finally {
      await badCommitApprover.stop()
    }
    assert.equal(badCommitApprover.replied(), 1, "the failed personal commit still awaited one fresh approval")
    assert.equal(badCommit.ok, false, "a work-only conversation must fail on the personal vendor")
    assert.equal(badCommit.code, "UNAVAILABLE")
    assert.ok((badCommit.message ?? "").includes("UNAVAILABLE: commit_notes was dispatched, but its outcome could not be confirmed:"))
    assert.ok((badCommit.message ?? "").includes("Metaview's generate_notes failed: UNAVAILABLE: no synthetic conversation 9001 for this acco"))
    assert.ok((badCommit.message ?? "").includes("Do not retry automatically. Reconcile the outcome from the provider, then use an authorised status lookup before deciding."))
    assertAttempts(harness.provider, [
      ...attemptsBeforeBadCommit,
      ownerRead("personal"),
      writeFailure(
        "personal",
        "generate_notes",
        {
          conversation_id: "9001",
          template: "conversational",
          rationale: "Write new AI notes because the signed-in user asked for them.",
        },
        "UNAVAILABLE: no synthetic conversation 9001 for this account",
      ),
    ])
    assert.equal(harness.provider.effects.length, 0)
    assert.ok(sameJson(harness.provider.state, personalBeforeFailure), "the failed personal commit changed state")
    assert.ok(sameJson((harness.provider.state["accounts"] as Record<string, unknown>)["work"], workInitial), "the failed personal commit changed work")
  } finally {
    await harness.cleanup()
  }
})
