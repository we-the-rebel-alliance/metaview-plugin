/**
 * The account wiring for the `mcp` mechanism: one Metaview MCP server per alias, through the contract's `accounts`
 * module, Way B runtime dynamic accounts, `options.oauth` validation, and per-alias disconnect/revoke cleanup.
 *
 * OpenCode holds the credentials and keys OAuth per MCP server. This module supplies the server config that Metaview's
 * MCP server needs, named `metaview` for `default` and `metaview-<alias>` for every other alias.
 */
import type { Plugin } from "@opencode/plugin"
import {
  accountName,
  createDynamicAccountsManager,
  oauthClientOptions,
  openCodeOAuthConfig,
  type AccountProfile,
  type AccountsRegistration,
  type AccountStatus,
  type AccountStorage,
  type DynamicAccountsManager,
} from "@we-the-rebel-alliance/plugin-contract/accounts"
import type { Manifest } from "@we-the-rebel-alliance/plugin-contract/manifest"
import { MCP_URL } from "./provider/client.ts"

/** One server in OpenCode's own MCP list, as `ctx.mcp.list()` answers it. */
interface McpServerInfo {
  readonly name: string
  readonly status?: { readonly status: string; readonly error?: string | undefined } | undefined
  readonly integrationID?: string | undefined
}

/** The context part registration needs: storage, both transforms with optional reload, and optional listeners. */
export interface AccountsContext {
  readonly storage: AccountStorage
  readonly integration: {
    readonly transform: (callback: (editor: unknown) => void) => Promise<unknown>
    readonly reload?: () => Promise<unknown>
    readonly connection?: {
      readonly active: (integrationID: string) => Promise<{ readonly type: string; readonly id?: string; readonly label?: string } | undefined>
    }
  }
  readonly mcp: {
    readonly transform: (callback: (editor: unknown) => void) => Promise<unknown>
    readonly reload?: () => Promise<unknown>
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

const hostContextIsAccountsContext = (context: Pick<Plugin.Context, "storage" | "integration" | "mcp" | "event">): AccountsContext => context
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

/** Account registration result with Way B dynamic accounts, per-alias revoke cleanup and watcher disposal. */
export interface MetaviewAccountsRegistration extends AccountsRegistration, DynamicAccountsManager {
  readonly statuses: () => Promise<readonly Pick<AccountStatus, "alias" | "state">[]>
  revoke(alias: string): Promise<void>
  dispose(): Promise<void>
}

interface RegisterHooks {
  readonly onRevoke?: (alias: string) => void | Promise<void>
  readonly onStatusChange?: (statuses: readonly Pick<AccountStatus, "alias" | "state">[]) => void | Promise<void>
}

const WATCHED_EVENTS = ["integration.updated", "mcp.status.changed", "credential.updated", "credential.switched"] as const

/** Read one alias's non-secret connection details without mutating active credentials. */
export async function accountDetailsFor(context: Pick<AccountsContext, "integration" | "mcp">, plugin: string, alias: string): Promise<AccountListEntry> {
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
    active: entry?.status?.status === "connected",
  }
}

/**
 * Validate `options.oauth` and return the OpenCode MCP `oauth` config (no env vars, no client_secret, no fixed port).
 *
 * Forwards the full validated value (including `clientId` when provided) so the provider reads client metadata from the document.
 */
export function resolveOAuthConfig(options: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> {
  const checked = oauthClientOptions(options)
  if (!checked.ok) {
    throw new Error(`OPTIONS_INVALID: ${checked.problems.join("; ")}. Next step: fix options.oauth.`)
  }
  return checked.value === undefined
    ? {}
    : (openCodeOAuthConfig(checked.value) as unknown as Readonly<Record<string, unknown>>)
}

/** Hard execution deadline in milliseconds for each vendor MCP tool call. */
const EXECUTION_TIMEOUT_MS = 120_000

/** Register one MCP server per static or dynamic alias, wire revoke cleanup and return the live manager. */
export async function registerMcpAccounts(
  context: AccountsContext,
  manifest: Manifest,
  options: Readonly<Record<string, unknown>>,
  hooks: RegisterHooks = {},
): Promise<MetaviewAccountsRegistration> {
  const oauth = resolveOAuthConfig(options)
  const manager = createDynamicAccountsManager(context, {
    manifest,
    options,
    server: (_account, _name) => ({ type: "remote", url: MCP_URL, oauth, timeout: { execution: EXECUTION_TIMEOUT_MS } }),
  })
  const registration = await manager.sync()

  const lastState = new Map<string, { readonly connected: boolean; readonly credentialID?: string }>()
  const currentAliases = (): string[] => manager.profiles().map((account) => account.alias)
  const serverToAlias = (): Map<string, string> => new Map(currentAliases().map((alias) => [accountName(manifest.plugin.name, alias), alias]))

  const statuses = async (): Promise<readonly Pick<AccountStatus, "alias" | "state">[]> => {
    const profiles = manager.profiles()
    if (context.mcp.list === undefined) return profiles.map((profile) => ({ alias: profile.alias, state: "needs_sign_in" as const }))
    const listed = (await context.mcp.list().catch(() => ({ data: [] }))).data
    return profiles.map((profile) => {
      const server = accountName(manifest.plugin.name, profile.alias)
      const entry = listed.find((item) => item.name === server)
      return {
        alias: profile.alias,
        state: entry?.status?.status === "connected" ? ("ready" as const) : ("needs_sign_in" as const),
      }
    })
  }

  const notifyStatuses = async (): Promise<void> => {
    if (hooks.onStatusChange === undefined) return
    await hooks.onStatusChange(await statuses())
  }

  const revoke = async (alias: string): Promise<void> => {
    if (!currentAliases().includes(alias)) return
    lastState.delete(alias)
    await hooks.onRevoke?.(alias)
  }

  const checkAlias = async (alias: string): Promise<void> => {
    if (context.mcp.list === undefined) return
    const name = accountName(manifest.plugin.name, alias)
    const entry = (await context.mcp.list().catch(() => undefined))?.data.find((item) => item.name === name)
    if (entry === undefined) return
    const connected = entry.status?.status === "connected"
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
    const disconnected = previous.connected && (entry.status?.status === "needs_auth" || !connected)
    const credentialDropped = previous.credentialID !== undefined && credentialID === undefined
    const credentialReplaced = previous.credentialID !== undefined && credentialID !== undefined && previous.credentialID !== credentialID
    if (disconnected || credentialDropped || credentialReplaced) {
      await hooks.onRevoke?.(alias)
    }
  }

  const stopped = new AbortController()
  let watchTask: Promise<void> | undefined
  const subscribe = context.event?.subscribe
  if (subscribe !== undefined && context.mcp.list !== undefined) {
    watchTask = (async () => {
      try {
        for (const alias of currentAliases()) {
          if (stopped.signal.aborted) break
          await checkAlias(alias).catch(() => undefined)
        }
        for await (const event of subscribe({ types: [...WATCHED_EVENTS], signal: stopped.signal })) {
          if (stopped.signal.aborted) break
          const fired = event as { readonly type?: string; readonly data?: { readonly server?: string } }
          if (fired.type === "mcp.status.changed" && fired.data?.server !== undefined) {
            const alias = serverToAlias().get(fired.data.server)
            if (alias !== undefined) await checkAlias(alias).catch(() => undefined)
          } else {
            for (const alias of currentAliases()) {
              if (stopped.signal.aborted) break
              await checkAlias(alias).catch(() => undefined)
            }
          }
          await notifyStatuses().catch(() => undefined)
        }
      } catch {
        // Subscription errors never break plugin lifecycle.
      }
    })()
  }

  return {
    ...registration,
    add: async (input) => {
      const result = await manager.add(input)
      if (result.ok) await notifyStatuses().catch(() => undefined)
      return result
    },
    remove: async (input) => {
      const result = await manager.remove(input)
      if (result.ok) {
        lastState.delete(result.value.alias)
        await hooks.onRevoke?.(result.value.alias)
        await notifyStatuses().catch(() => undefined)
      }
      return result
    },
    list: () => manager.list(),
    profiles: (): readonly AccountProfile[] => manager.profiles(),
    sync: async () => {
      const synced = await manager.sync()
      await notifyStatuses().catch(() => undefined)
      return synced
    },
    statuses,
    revoke,
    async dispose() {
      stopped.abort()
      await watchTask?.catch(() => undefined)
    },
  }
}
