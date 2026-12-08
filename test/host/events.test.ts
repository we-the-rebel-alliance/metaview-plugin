/**
 * The RPC door on the real OpenCode 2.4.5 host, for the one output schema with pattern keywords.
 *
 * `events_list` answers `PAGE_SCHEMA`, whose cursor carries `pattern` keywords. Before plugin-contract v0.4.1 the RPC
 * door refused that answer as `rpc.invalid_output`; v0.4.1 attaches the Standard Schema validator and the same call
 * answers a page. A second plugin stands in for Metaview's MCP server, because this test needs a signed-in account and
 * a populated page without a live vendor.
 */
import assert from "node:assert/strict"
import { test } from "node:test"
import { Plugin } from "@opencode/plugin"
import { load, resolve } from "@opencode/plugin/host"
import { OpenCode } from "@opencode/sdk"
import { waitForActivation } from "@we-the-rebel-alliance/plugin-contract/kit"

const root = new URL("../..", import.meta.url).pathname

/** The vendor tool shape `register` adds: the host names it `<namespace>_<tool>`. */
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

/** The host's RPC domain, as `createHost` uses it. */
interface RpcHost {
  readonly sessions: {
    create(input: Record<string, unknown>): Promise<{ readonly id: string }>
    prompt(input: Record<string, unknown>): Promise<unknown>
  }
  readonly plugin: {
    list(input: Record<string, unknown>): Promise<{ readonly data: readonly { readonly id?: string }[] }>
  }
  readonly rpc: {
    call(input: {
      readonly rpcID: string
      readonly method: string
      readonly input: { readonly sessionID: string; readonly input: unknown }
      readonly location: { readonly directory: string }
    }): Promise<{ readonly output?: unknown }>
  }
  close(): Promise<void>
}

const IDENTITY = {
  organization_id: 1,
  workspace_name: "Example Recruiting",
  user_id: 100,
  participant_id: "participant-1",
}

const CONVERSATIONS = [
  {
    id: 9001,
    url: "https://app.metaview.ai/conversations/9001",
    has_transcript: true,
    fields: {
      "default:start_time": [{ value: "2026-11-18T10:15:00.000Z", label: "2026-11-18" }],
      "default:candidate": [{ value: "candidate-9001", label: "Candidate One" }],
      "default:interviewer": [{ value: "user-101", label: "Interviewer One" }],
    },
  },
]

/** A fake Metaview MCP server, as the two tools `events_list` reads. */
const vendor = Plugin.define({
  id: "metaview-work",
  async setup(context) {
    await context.tool.transform((raw) => {
      const editor = raw as ToolEditor
      editor.namespace({ name: "metaview-work", description: "A fake Metaview vendor server" })
      const tool = (name: string, answer: unknown) => ({
        name,
        description: `Fake Metaview ${name}`,
        input: { type: "object" },
        output: { type: "object" },
        options: { namespace: "metaview-work", permission: `metaview-work.${name}`, codemode: true },
        async execute() {
          return { output: answer }
        },
      })
      editor.add(tool("get_user_context", IDENTITY))
      editor.add(tool("search_conversations", { conversations: CONVERSATIONS, total_count: CONVERSATIONS.length, has_more: false }))
    })
  },
})

async function definitionOf() {
  const entry = resolve({ directory: root }).server
  assert.ok(entry !== undefined, "the package has no server entry")
  const module = (await load(entry)) as { readonly default?: Plugin.Plugin }
  const definition = module.default
  assert.ok(definition !== undefined, "the server entry exports no Plugin.define value")
  return definition
}

test("events_list answers over the RPC door on OpenCode 2.4.5, past the page schema's pattern keywords", { timeout: 120_000 }, async () => {
  const definition = await definitionOf()
  // The kit passes a plugin's options through a proxy; the SDK's own config carries no per-plugin options, so this
  // wrapper gives the plugin its one signed-in alias.
  const configured = {
    id: definition.id,
    async setup(context: unknown) {
      const proxy = new Proxy(context as object, {
        get(target, property) {
          if (property === "options") return { accounts: { work: {} } }
          return Reflect.get(target, property)
        },
      })
      return definition.setup(proxy as never)
    },
  }
  const host = (await OpenCode.create({
    plugins: [vendor, configured],
    config: { directory: root },
    app: { name: "opencode", version: "2.4.5" },
    log: { level: "error", emit: () => undefined },
  })) as unknown as RpcHost
  try {
    const session = await host.sessions.create({ location: { directory: root }, agent: "build", permissions: [] })
    await host.sessions.prompt({ sessionID: session.id, text: "activate the plugin", delivery: "queue" }).catch(() => undefined)
    await waitForActivation({
      isActive: async () => {
        const list = await host.plugin.list({ location: { directory: root } }).catch(() => undefined)
        return list?.data.some((entry) => entry.id === "metaview") ?? false
      },
      timeoutMs: 60_000,
    })

    let answer: { readonly output?: unknown }
    try {
      answer = await host.rpc.call({
        rpcID: "metaview",
        method: "events_list",
        input: { sessionID: session.id, input: { source: "conversations", account: "work", since: "2026-11-01T00:00:00.000Z" } },
        location: { directory: root },
      })
    } catch (error) {
      const failure = error as { readonly type?: unknown; readonly data?: { readonly code?: unknown } }
      const code = failure.data?.code ?? failure.type
      assert.notEqual(code, "rpc.invalid_output", `the RPC door refused PAGE_SCHEMA: ${String(code)}`)
      throw error
    }

    const page = answer.output as { readonly source: string; readonly account: string; readonly events: readonly unknown[]; readonly cursor: string }
    assert.equal(page.source, "conversations")
    assert.equal(page.account, "work")
    assert.ok(page.events.length > 0, "the page carries the conversation")
    assert.match(page.cursor, /^[A-Za-z0-9_-]+$/)
  } finally {
    await host.close()
  }
})
