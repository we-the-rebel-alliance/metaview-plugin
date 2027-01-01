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
import { Plugin } from "@opencode/plugin"
import { OpenCode } from "@opencode/sdk"
import type { PermissionRule } from "@we-the-rebel-alliance/plugin-contract/access"
import { accountName } from "@we-the-rebel-alliance/plugin-contract/accounts"
import { waitForActivation } from "@we-the-rebel-alliance/plugin-contract/kit"
import { manifest } from "../../src/manifest.ts"
import {
  createMetaviewFixtureState,
  createMetaviewFixtureProvider,
  METAVIEW_ACTION_INPUTS,
  METAVIEW_ACTION_TOOL_ARGUMENTS,
  METAVIEW_EXPECTED_EFFECTS,
  METAVIEW_RAW_MUTATION_ARGUMENTS,
  type MetaviewFixtureProvider,
} from "../conformance/synthetic-fixture.ts"
import { effectProblems, sameJson } from "../support/synthetic-effects.ts"

const root = realpathSync(fileURLToPath(new URL("../..", import.meta.url)))
const OPEN: readonly PermissionRule[] = [{ action: "*", resource: "*", effect: "allow" }]
const ENV_KEYS = ["HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME"] as const

const temporaryDirectories: string[] = []
after(() => {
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

function isolate(): Isolated {
  const home = mkdtempSync(join(tmpdir(), "metaview-fixture-home-"))
  temporaryDirectories.push(home)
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
} = {}): Promise<HostHarness> {
  const entry = packedEntry()
  const provider = options.provider ?? createMetaviewFixtureProvider()
  const initial = createMetaviewFixtureState()
  const directory = options.directory ?? mkdtempSync(join(tmpdir(), "metaview-fixture-project-"))
  if (options.directory === undefined) temporaryDirectories.push(directory)
  const isolated = isolate()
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

function answerPermissions(host: Host, sessionID: string, decision: "once" | "reject") {
  let replied = 0
  let done = false
  const seen = new Set<string>()
  const permissions = host.permission
  const loop = (async () => {
    while (!done && permissions !== undefined) {
      let listed: unknown
      try {
        listed = await permissions.list({ sessionID })
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 5))
        continue
      }
      const rows = (Array.isArray(listed) ? listed : ((listed as { readonly data?: unknown[] } | undefined)?.data ?? [])) as readonly Record<string, unknown>[]
      for (const row of rows) {
        if (typeof row["id"] !== "string" || seen.has(row.id)) continue
        seen.add(row.id)
        replied += 1
        await permissions.reply({ sessionID, requestID: row.id, decision }).catch(() => undefined)
      }
      if (!done) await new Promise((resolve) => setTimeout(resolve, 5))
    }
  })()
  return {
    replied: () => replied,
    stop: async () => {
      done = true
      await loop.catch(() => undefined)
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
      const preview = await harness.rpc(action.preview, { account: "work", ...input }, allow)
      assert.equal(preview.ok, true, `${action.id} preview: ${preview.ok ? "" : `${preview.code}: ${preview.message}`}`)
      const planId = planIdOf(preview)
      assert.equal(harness.provider.effects.length, 0, `${action.id} preview recorded an effect`)
      assert.ok(sameJson(harness.provider.state, before), `${action.id} preview changed provider state`)
      assert.deepEqual(
        harness.provider.attempts.map((attempt) => [attempt.account, attempt.tool]),
        [["work", "get_user_context"]],
        `${action.id} preview reads only the signed-in owner`,
      )
      assert.ok(harness.provider.attempts.every((attempt) => attempt.ok), `${action.id} preview read succeeded`)

      const askSession = await harness.session([...OPEN, { action: `metaview.${action.commit}`, resource: "*", effect: "ask" }])
      const attemptsBeforeDecline = harness.provider.attempts.length
      const rejecter = answerPermissions(harness.host, askSession, "reject")
      let declined: RpcResult
      try {
        declined = await harness.rpc(action.commit, { planId }, askSession)
      } finally {
        await rejecter.stop()
      }
      assert.equal(declined.ok, false, `${action.id} declined ask must refuse`)
      assert.equal(declined.code, "PERMISSION_DENIED", `${action.id} declined ask code`)
      assert.ok(rejecter.replied() > 0, `${action.id} declined ask prompted`)
      assert.equal(harness.provider.attempts.length, attemptsBeforeDecline, `${action.id} decline made no provider attempt`)
      assert.equal(harness.provider.effects.length, 0, `${action.id} decline recorded an effect`)
      assert.ok(sameJson(harness.provider.state, before), `${action.id} decline changed state`)

      const approver = answerPermissions(harness.host, askSession, "once")
      let committed: RpcResult
      try {
        committed = await harness.rpc(action.commit, { planId }, askSession)
      } finally {
        await approver.stop()
      }
      assert.equal(committed.ok, true, `${action.id} approved commit: ${committed.ok ? "" : `${committed.code}: ${committed.message}`}`)
      assert.ok(approver.replied() > 0, `${action.id} approved ask prompted`)
      const expectedArgs = METAVIEW_ACTION_TOOL_ARGUMENTS[action.commit]
      assert.ok(expectedArgs, action.commit)
      const newAttempts = harness.provider.attempts.slice(attemptsBeforeDecline)
      assert.deepEqual(
        newAttempts.map((attempt) => [attempt.account, attempt.server, attempt.tool]),
        [
          ["work", "metaview-work", "get_user_context"],
          ["work", "metaview-work", String(manifest.methods[action.commit]?.operations?.[0])],
        ],
        `${action.id} commit attempts`,
      )
      assert.deepEqual(newAttempts[1]?.arguments, expectedArgs, `${action.id} exact vendor arguments`)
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
      const attemptsAfterCommit = harness.provider.attempts.length
      const replay = await harness.rpc(action.commit, { planId }, allow)
      assert.equal(replay.ok, true, `${action.id} replay: ${replay.ok ? "" : `${replay.code}: ${replay.message}`}`)
      assert.deepEqual(replay.answer, committed.answer, `${action.id} replay response`)
      assert.equal(harness.provider.attempts.length, attemptsAfterCommit, `${action.id} replay attempted a provider call`)
      assert.equal(harness.provider.effects.length, 1, `${action.id} replay recorded another effect`)
      assert.ok(sameJson(harness.provider.state, afterCommit), `${action.id} replay changed state`)
    }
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
      assert.ok(typeof result.output === "object" && result.output !== null, `mcp:${tool} answered an object`)
      assert.ok(sameJson(args, originalArgs), `mcp:${tool} mutated its arguments`)
      assert.equal(harness.provider.attempts.length, 1, `mcp:${tool} made one vendor attempt`)
      assert.deepEqual(
        harness.provider.attempts[0]?.arguments,
        originalArgs,
        `mcp:${tool} exact vendor arguments`,
      )
      assert.equal(harness.provider.attempts[0]?.account, "work")
      assert.equal(harness.provider.attempts[0]?.server, "metaview-work")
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

    const personalArgs = METAVIEW_RAW_MUTATION_ARGUMENTS["create_job_post_check"]
    assert.ok(personalArgs !== undefined)
    harness.resetState()
    const workBefore = structuredClone((harness.provider.state["accounts"] as Record<string, unknown>)["work"])
    const personalTool = tools.find((entry) => entry.id === "metaview-personal_create_job_post_check")
    assert.ok(personalTool !== undefined)
    const personalResult = await personalTool.execute(personalArgs, {
      ...harness.toolContext("create_job_post_check", index++),
      sessionID: session,
    })
    assert.equal(typeof personalResult.output, "object")
    assert.equal(harness.provider.attempts.length, 1)
    assert.equal(harness.provider.attempts[0]?.account, "personal")
    assert.equal(harness.provider.attempts[0]?.server, "metaview-personal")
    assert.ok(sameJson((harness.provider.state["accounts"] as Record<string, unknown>)["work"], workBefore), "personal call leaked into work")
    assert.equal(harness.provider.effects.length, 1)
    assert.equal(harness.provider.effects[0]?.effect.account, "personal")
  } finally {
    await harness.cleanup()
  }
})

test("the packed host validates dynamic account host state, complete alias lists and sibling identities without a provider call", { timeout: 300_000 }, async () => {
  const harness = await startHarness()
  try {
    const allow = await harness.session(OPEN)
    const listAliases = async (): Promise<Record<string, unknown>[]> => {
      const listed = await harness.rpc("accounts_list", {}, allow)
      assert.equal(listed.ok, true, listed.ok ? "" : `${listed.code}: ${listed.message}`)
      const answer = listed.answer as { readonly accounts?: Record<string, unknown>[] } | undefined
      assert.ok(Array.isArray(answer?.accounts))
      return answer.accounts
    }
    const listedServers = async (): Promise<string[]> =>
      (await harness.host.mcp.list({ location: { directory: harness.directory } })).data
        .map((entry) => entry.name)
        .filter((name) => name === "metaview" || name.startsWith("metaview-"))
        .sort()
    const before = await listAliases()
    assert.deepEqual(
      before.map((entry) => entry["account"]).sort(),
      ["personal", "work"],
    )
    assert.deepEqual(await listedServers(), ["metaview-personal", "metaview-work"])
    const beforeByAlias = Object.fromEntries(before.map((entry) => [String(entry["account"]), structuredClone(entry)]))
    const stateBefore = structuredClone(harness.provider.state)
    const attemptsBefore = harness.provider.attempts.length
    const effectsBefore = harness.provider.effects.length

    const added = await harness.rpc("accounts_add", { alias: "fixturetemp", label: "Fixture temp account" }, allow)
    assert.equal(added.ok, true, added.ok ? "" : `${added.code}: ${added.message}`)
    assert.deepEqual(added.answer, {
      alias: "fixturetemp",
      name: "metaview-fixturetemp",
      addedAt: (added.answer as Record<string, unknown>)["addedAt"],
      label: "Fixture temp account",
      problems: [],
    })
    const afterAdd = await listAliases()
    assert.deepEqual(
      afterAdd.map((entry) => entry["account"]).sort(),
      ["fixturetemp", "personal", "work"],
    )
    const afterAddByAlias = Object.fromEntries(afterAdd.map((entry) => [String(entry["account"]), entry]))
    assert.deepEqual(afterAddByAlias["work"], beforeByAlias["work"], "work sibling identity changed")
    assert.deepEqual(afterAddByAlias["personal"], beforeByAlias["personal"], "personal sibling identity changed")
    assert.equal(afterAddByAlias["fixturetemp"]?.["server"], "metaview-fixturetemp")
    assert.deepEqual(await listedServers(), ["metaview-fixturetemp", "metaview-personal", "metaview-work"])
    assert.ok(harness.provider.attempts.length === attemptsBefore, "accounts_add made a provider attempt")
    assert.ok(harness.provider.effects.length === effectsBefore, "accounts_add recorded a provider effect")
    assert.ok(sameJson(harness.provider.state, stateBefore), "accounts_add pretended to change provider state")

    const removed = await harness.rpc("accounts_remove", { alias: "fixturetemp" }, allow)
    assert.equal(removed.ok, true, removed.ok ? "" : `${removed.code}: ${removed.message}`)
    assert.deepEqual(removed.answer, {
      alias: "fixturetemp",
      name: "metaview-fixturetemp",
      removed: true,
      problems: [],
    })
    const afterRemove = await listAliases()
    assert.deepEqual(afterRemove, before, "the complete alias list did not return to its original value")
    assert.deepEqual(await listedServers(), ["metaview-personal", "metaview-work"])
    assert.ok(harness.provider.attempts.length === attemptsBefore, "accounts_remove made a provider attempt")
    assert.ok(harness.provider.effects.length === effectsBefore, "accounts_remove recorded a provider effect")
    assert.ok(sameJson(harness.provider.state, stateBefore), "accounts_remove pretended to change provider state")

    const refused = await harness.rpc("accounts_remove", { alias: "work" }, allow)
    assert.equal(refused.ok, false, "removing a static account must refuse")
    assert.equal(refused.code, "INPUT_INVALID")
    assert.deepEqual(await listAliases(), before, "a refused account removal changed the alias list")
    assert.ok(harness.provider.attempts.length === attemptsBefore, "a refused account removal made a provider attempt")
  } finally {
    await harness.cleanup()
  }
})

test("the packed host returns two nonempty conversation pages across restart with wrong-owner and wrong-alias refusals", { timeout: 300_000 }, async () => {
  const provider = createMetaviewFixtureProvider()
  const directory = mkdtempSync(join(tmpdir(), "metaview-fixture-cursor-"))
  temporaryDirectories.push(directory)
  const first = await startHarness({ provider, directory })
  let cursor = ""
  let cursorAfter = ""
  const firstIds: string[] = []
  const pagesIds: string[] = []
  try {
    const allow = await first.session(OPEN)
    const missing = await first.rpc("events_list", { source: "conversations", since: "2026-11-01T00:00:00.000Z" }, allow)
    assert.equal(missing.ok, false)
    assert.equal(missing.code, "ACCOUNT_REQUIRED")
    const unknown = await first.rpc("events_list", { account: "nobodyhere", source: "conversations" }, allow)
    assert.equal(unknown.ok, false)
    assert.equal(unknown.code, "ACCOUNT_UNKNOWN")

    const stateBefore = structuredClone(provider.state)
    const page = await first.rpc(
      "events_list",
      { account: "work", source: "conversations", since: "2026-11-01T00:00:00.000Z", limit: 2 },
      allow,
    )
    assert.equal(page.ok, true, page.ok ? "" : `${page.code}: ${page.message}`)
    const answer = page.answer as { readonly events?: readonly { readonly external_id: string; readonly account: string }[]; readonly cursor?: string; readonly more?: boolean }
    const events = answer.events ?? []
    assert.equal(events.length, 2, "the first conversation page is nonempty")
    assert.deepEqual(events.map((event) => event.external_id), ["9001", "9002"])
    assert.ok(events.every((event) => event.account === "work"))
    assert.equal(answer.more, true)
    assert.equal(typeof answer.cursor, "string")
    cursor = String(answer.cursor)
    assert.ok(cursor.length > 0)
    firstIds.push(...events.map((event) => event.external_id))
    assert.ok(sameJson(provider.state, stateBefore), "the cursor read changed provider state")
    assert.equal(provider.effects.length, 0)
    assert.deepEqual(
      provider.attempts.map((attempt) => attempt.account),
      ["work", "work"],
      "the work page read only the work vendor",
    )
    const personalPage = await first.rpc(
      "events_list",
      { account: "personal", source: "conversations", since: "2026-11-01T00:00:00.000Z", limit: 10 },
      allow,
    )
    assert.equal(personalPage.ok, true, personalPage.ok ? "" : `${personalPage.code}: ${personalPage.message}`)
    const personalEvents = ((personalPage.answer as { readonly events?: readonly { readonly external_id: string; readonly account: string }[] }).events ?? [])
    assert.deepEqual(personalEvents.map((event) => event.external_id), ["9101", "9102"])
    assert.ok(personalEvents.every((event) => event.account === "personal"))
    assert.ok(provider.attempts.slice(-2).every((attempt) => attempt.account === "personal"))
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
    assert.equal(resumed.ok, true, resumed.ok ? "" : `${resumed.code}: ${resumed.message}`)
    const answer = resumed.answer as { readonly events?: readonly { readonly external_id: string; readonly account: string }[]; readonly cursor?: string; readonly more?: boolean }
    const events = answer.events ?? []
    assert.equal(events.length, 2, "the resumed conversation page is nonempty")
    assert.deepEqual(events.map((event) => event.external_id), ["9003", "9004"])
    assert.ok(events.every((event) => event.account === "work"))
    assert.equal(answer.more, false)
    assert.equal(typeof answer.cursor, "string")
    cursorAfter = String(answer.cursor)
    assert.ok(cursorAfter.length > 0)
    assert.notEqual(cursorAfter, cursor, "the two page cursors are distinguishable")
    pagesIds.push(...events.map((event) => event.external_id))
    assert.deepEqual([...firstIds, ...pagesIds].sort(), ["9001", "9002", "9003", "9004"])
    assert.equal(new Set([...firstIds, ...pagesIds]).size, 4, "no conversation id is lost across pages")

    const fresh = await second.rpc(
      "events_list",
      { account: "work", source: "conversations", since: "2026-11-01T00:00:00.000Z", limit: 10 },
      allow,
    )
    assert.equal(fresh.ok, true, fresh.ok ? "" : `${fresh.code}: ${fresh.message}`)
    const freshIds = ((fresh.answer as { readonly events?: readonly { readonly external_id: string }[] }).events ?? []).map((event) => event.external_id)
    assert.deepEqual(freshIds, ["9001", "9002", "9003", "9004"])

    const wrongAlias = await second.rpc(
      "events_list",
      { account: "personal", source: "conversations", cursor, limit: 2 },
      allow,
    )
    assert.equal(wrongAlias.ok, false)
    assert.equal(wrongAlias.code, "CURSOR_INVALID")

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
    } finally {
      identity["participant_id"] = originalParticipant
    }
    assert.equal(provider.effects.length, 0, "cursor failures recorded provider effects")
  } finally {
    await second.cleanup()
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
      const askSession = await harness.session([...OPEN, { action, resource: "*", effect: "ask" }])
      const rejecter = answerPermissions(harness.host, askSession, "reject")
      let declined = false
      try {
        await definition.execute(args, { ...harness.toolContext(tool, index * 2), sessionID: askSession })
      } catch {
        declined = true
      } finally {
        await rejecter.stop()
      }
      assert.equal(declined, true, `${tool} decline must refuse`)
      assert.ok(rejecter.replied() > 0, `${tool} decline prompted`)
      assert.equal(harness.provider.attempts.length, 0, `${tool} decline made a provider attempt`)
      assert.equal(harness.provider.effects.length, 0, `${tool} decline recorded an effect`)
      assert.ok(sameJson(harness.provider.state, before), `${tool} decline changed state`)

      const approver = answerPermissions(harness.host, askSession, "once")
      try {
        await definition.execute(args, { ...harness.toolContext(tool, index * 2 + 1), sessionID: askSession })
      } finally {
        await approver.stop()
      }
      assert.ok(approver.replied() > 0, `${tool} approved ask prompted`)
      assert.equal(harness.provider.attempts.length, 1, `${tool} approved call made one provider attempt`)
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
    const read = await harness.rpc("events_list", { account: "work", source: "conversations", since: "2026-11-01T00:00:00.000Z", limit: 1 }, readSession)
    assert.equal(read.ok, true, read.ok ? "" : `${read.code}: ${read.message}`)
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
    const input = { screenId: "scr-personal", baseVersion: 2, subject: "Personal synthetic subject" }
    const preview = await harness.rpc("plan_screen_outreach", { account: "personal", ...input }, allow)
    assert.equal(preview.ok, true, preview.ok ? "" : `${preview.code}: ${preview.message}`)
    const planId = planIdOf(preview)
    assert.deepEqual(
      harness.provider.attempts.map((attempt) => [attempt.account, attempt.server, attempt.tool]),
      [["personal", "metaview-personal", "get_user_context"]],
    )
    assert.equal(harness.provider.effects.length, 0)
    const committed = await harness.rpc("commit_screen_outreach", { planId }, allow)
    assert.equal(committed.ok, true, committed.ok ? "" : `${committed.code}: ${committed.message}`)
    assert.deepEqual(
      harness.provider.attempts.map((attempt) => [attempt.account, attempt.server, attempt.tool]),
      [
        ["personal", "metaview-personal", "get_user_context"],
        ["personal", "metaview-personal", "get_user_context"],
        ["personal", "metaview-personal", "update_screen_outreach"],
      ],
    )
    assert.deepEqual(harness.provider.attempts[2]?.arguments, {
      screen_id: "scr-personal",
      base_version: 2,
      subject: "Personal synthetic subject",
      rationale: "Update one screening outreach because the signed-in user asked for it.",
    })
    assert.equal(harness.provider.effects.length, 1)
    assert.deepEqual(harness.provider.effects[0]?.effect.operation, "metaview.update_screen_outreach")
    assert.equal(harness.provider.effects[0]?.effect.account, "personal")
    assert.equal(harness.provider.effects[0]?.effect.target, "scr-personal")
    const personalAfter = (harness.provider.state["accounts"] as Record<string, Record<string, unknown>>)["personal"]
    assert.ok(personalAfter !== undefined)
    const updated = (personalAfter["screens"] as Record<string, unknown>[]).find((screen) => screen["id"] === "scr-personal")
    assert.ok(updated !== undefined)
    assert.equal((updated["active_version"] as Record<string, unknown>)["version"], 3)
    assert.equal((updated["outreach"] as Record<string, unknown>)["subject"], "Personal synthetic subject")
    assert.ok(sameJson((harness.provider.state["accounts"] as Record<string, unknown>)["work"], workInitial), "personal action leaked into work")

    const markedState = structuredClone(harness.provider.state)
    const markedAttempts = harness.provider.attempts.length
    const replay = await harness.rpc("commit_screen_outreach", { planId }, allow)
    assert.equal(replay.ok, true, replay.ok ? "" : `${replay.code}: ${replay.message}`)
    assert.deepEqual(replay.answer, committed.answer)
    assert.equal(harness.provider.attempts.length, markedAttempts)
    assert.equal(harness.provider.effects.length, 1)
    assert.ok(sameJson(harness.provider.state, markedState))

    harness.provider.effects.splice(0, harness.provider.effects.length)
    const personalBeforeFailure = structuredClone(harness.provider.state)
    const badPlan = await harness.rpc("plan_notes", { account: "personal", conversationId: "9001", template: "conversational" }, allow)
    assert.equal(badPlan.ok, true, badPlan.ok ? "" : `${badPlan.code}: ${badPlan.message}`)
    const badCommit = await harness.rpc("commit_notes", { planId: planIdOf(badPlan) }, allow)
    assert.equal(badCommit.ok, false, "a work-only conversation must fail on the personal vendor")
    assert.equal(badCommit.code, "UNAVAILABLE")
    assert.equal(harness.provider.effects.length, 0)
    assert.ok(sameJson(harness.provider.state, personalBeforeFailure), "the failed personal commit changed state")
  } finally {
    await harness.cleanup()
  }
})
