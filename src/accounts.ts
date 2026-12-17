/**
 * The account wiring for the `mcp` mechanism: one Metaview MCP server per alias, through the contract's `accounts`
 * module, plus per-alias disconnect/revoke cleanup.
 *
 * OpenCode holds the credentials and keys OAuth per MCP server. This module supplies the server config that Metaview's
 * MCP server needs, named `metaview` for `default` and `metaview-<alias>` for every other alias.
 */
import type { Plugin } from "@opencode/plugin"
import { accountName, accountsOf, registerAccounts, type AccountsRegistration } from "@we-the-rebel-alliance/plugin-contract/accounts"
import type { Manifest } from "@we-the-rebel-alliance/plugin-contract/manifest"
import { MCP_URL } from "./provider/client.ts"

/** One server in OpenCode's own MCP list, as `ctx.mcp.list()` answers it. */
interface McpServerInfo {
  readonly name: string
  readonly status: { readonly status: string; readonly error?: string | undefined }
  readonly integrationID?: string | undefined
}

/** The context part registration needs: the two transforms, plus optional event/mcp/integration listeners for revoke cleanup. */
export interface AccountsContext {
  readonly integration: {
    readonly transform: (callback: (editor: unknown) => void) => Promise<unknown>
    readonly connection?: {
      readonly active: (integrationID: string) => Promise<{ readonly type: string; readonly id?: string; readonly label?: string } | undefined>
    }
  }
  readonly mcp: {
    readonly transform: (callback: (editor: unknown) => void) => Promise<unknown>
    readonly list?: () => Promise<{ readonly data: readonly McpServerInfo[] }>
  }
  readonly event?:
    | {
        readonly subscribe: (options: {
          readonly types?: readonly ("integration.updated" | "mcp.status.changed" | "credential.updated" | "credential.switched")[]
          readonly signal?: AbortSignal
        }) => AsyncIterable<unknown>
      }
    | undefined
}

const hostContextIsAccountsContext = (context: Pick<Plugin.Context, "integration" | "mcp" | "event">): AccountsContext => context
void hostContextIsAccountsContext

/** Non-secret per-alias summary returned by `accounts_list`. */
export interface AccountListEntry {
  readonly account: string
  readonly server: string
  readonly integrationID?: string
  readonly credentialID?: string
  readonly label?: string
  readonly active: boolean
}

/** Account registration result with per-alias revoke cleanup and watcher disposal. */
export interface MetaviewAccountsRegistration extends AccountsRegistration {
  revoke(alias: string): Promise<void>
  dispose(): Promise<void>
}

interface RegisterHooks {
  readonly onRevoke?: (alias: string) => void | Promise<void>
}

const WATCHED_EVENTS = ["integration.updated", "mcp.status.changed", "credential.updated", "credential.switched"] as const

/** Read one alias's non-secret connection details without mutating active credentials. */
export async function accountDetailsFor(context: AccountsContext, plugin: string, alias: string): Promise<AccountListEntry> {
  const server = accountName(plugin, alias)
  const entry = (await context.mcp.list?.().catch(() => ({ data: [] })))?.data.find((candidate) => candidate.name === server)
  const integrationID = typeof entry?.integrationID === "string" && entry.integrationID !== "" ? entry.integrationID : undefined
  let credentialID: string | undefined
  let label: string | undefined
  if (integrationID !== undefined && context.integration.connection !== undefined) {
    const activeConn = await context.integration.connection.active(integrationID).catch(() => undefined)
    if (activeConn?.type === "credential") {
      if (typeof activeConn.id === "string" && activeConn.id !== "") credentialID = activeConn.id
      if (typeof activeConn.label === "string" && activeConn.label.trim() !== "") {
        label = activeConn.label.replace(/\p{Cc}+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 200)
      }
    }
  }
  return {
    account: alias,
    server,
    ...(integrationID === undefined ? {} : { integrationID }),
    ...(credentialID === undefined ? {} : { credentialID }),
    ...(label === undefined ? {} : { label }),
    active: entry?.status.status === "connected",
  }
}

/** Register one MCP server per alias, wire per-alias revoke cleanup, and return what was registered. */
export async function registerMcpAccounts(
  context: AccountsContext,
  manifest: Manifest,
  options: Readonly<Record<string, unknown>>,
  hooks: RegisterHooks = {},
): Promise<MetaviewAccountsRegistration> {
  const registration = await registerAccounts(context, {
    manifest,
    options,
    server: () => ({ type: "remote", url: MCP_URL, oauth: {} }),
  })

  const plan = accountsOf(manifest, options)
  const aliases = plan.ok ? plan.value.accounts.map((account) => account.alias) : []
  const lastState = new Map<string, { readonly connected: boolean; readonly credentialID?: string }>()
  const serverToAlias = new Map<string, string>(aliases.map((alias) => [accountName(manifest.plugin.name, alias), alias]))

  const revoke = async (alias: string): Promise<void> => {
    if (!aliases.includes(alias)) return
    lastState.delete(alias)
    await hooks.onRevoke?.(alias)
  }

  const checkAlias = async (alias: string): Promise<void> => {
    if (context.mcp.list === undefined) return
    const name = accountName(manifest.plugin.name, alias)
    const entry = (await context.mcp.list().catch(() => undefined))?.data.find((item) => item.name === name)
    if (entry === undefined) return
    const connected = entry.status.status === "connected"
    let credentialID: string | undefined
    if (entry.integrationID !== undefined && context.integration.connection !== undefined) {
      const active = await context.integration.connection.active(entry.integrationID).catch(() => undefined)
      if (active?.type === "credential" && typeof active.id === "string" && active.id !== "") {
        credentialID = active.id
      }
    }
    const previous = lastState.get(alias)
    lastState.set(alias, { connected, ...(credentialID === undefined ? {} : { credentialID }) })
    if (previous === undefined) return
    const disconnected = previous.connected && (entry.status.status === "needs_auth" || !connected)
    const credentialDropped = previous.credentialID !== undefined && credentialID === undefined
    const credentialReplaced = previous.credentialID !== undefined && credentialID !== undefined && previous.credentialID !== credentialID
    if (disconnected || credentialDropped || credentialReplaced) {
      await hooks.onRevoke?.(alias)
    }
  }

  const stopped = new AbortController()
  let watchTask: Promise<void> | undefined
  const subscribe = context.event?.subscribe
  if (subscribe !== undefined && context.mcp.list !== undefined && aliases.length > 0) {
    watchTask = (async () => {
      try {
        for (const alias of aliases) {
          if (stopped.signal.aborted) break
          await checkAlias(alias).catch(() => undefined)
        }
        for await (const event of subscribe({ types: [...WATCHED_EVENTS], signal: stopped.signal })) {
          if (stopped.signal.aborted) break
          const fired = event as { readonly type?: string; readonly data?: { readonly server?: string } }
          if (fired.type === "mcp.status.changed" && fired.data?.server !== undefined) {
            const alias = serverToAlias.get(fired.data.server)
            if (alias !== undefined) await checkAlias(alias).catch(() => undefined)
            continue
          }
          for (const alias of aliases) {
            if (stopped.signal.aborted) break
            await checkAlias(alias).catch(() => undefined)
          }
        }
      } catch {
        // Subscription errors never break plugin lifecycle.
      }
    })()
  }

  return {
    ...registration,
    revoke,
    async dispose() {
      stopped.abort()
      await watchTask?.catch(() => undefined)
    },
  }
}
