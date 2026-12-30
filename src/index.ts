/**
 * The plugin's one entry: `Plugin.define({ id, setup })`, the host gate, Way B dynamic accounts, quiet skills, and one
 * `register` call.
 *
 * `register` wires doors 1 to 3 from `handlers`, resolves accounts, generates the access rules and builds the bus writer
 * from the manifest's declared events. This file never calls `ctx.tool`, `ctx.rpc` or `ctx.permission` itself.
 */
import { Plugin } from "@opencode/plugin"
import { serverOf, toolAction } from "@we-the-rebel-alliance/plugin-contract/access"
import { accountsOf, createQuietSurface, hasConnectedAccount, redactReason, type AccountSignal, type QuietSurface } from "@we-the-rebel-alliance/plugin-contract/accounts"
import { findSource, maxBytesOf } from "@we-the-rebel-alliance/plugin-contract/manifest"
import { assertHost, createMcpActionAllowance, register, type McpActionAllowance } from "@we-the-rebel-alliance/plugin-contract/register"
import { accountDetailsFor, registerMcpAccounts } from "./accounts.ts"
import { handlersFor } from "./handlers/index.ts"
import { manifest, packageName, version } from "./manifest.ts"
import { createPersistedOwners } from "./owner-cache.ts"
import { createProvider, LIST_SOURCE_ID, SOURCE_ID } from "./provider/client.ts"
import { classifyMcpCall, DISCLOSED_TOOLS, withPermissionDisclosure, type PermissionRequestLike } from "./mcp-classify.ts"
import { readSkills, registerSkills } from "./skills.ts"

const ACTION_ROUTES = {
  create_snippet: "metaview.snippet",
  create_ai_field: "metaview.ai-field",
  resolve_job_post_suggestion: "metaview.job-post-suggestion",
  update_screen_plan: "metaview.screen-plan",
  generate_notes: "metaview.notes",
  send_reports_message: "metaview.report-message",
  send_sourcing_message: "metaview.sourcing-search",
  update_screen_outreach: "metaview.screen-outreach",
  give_application_review_candidate_feedback: "metaview.application-review-decide",
} as const

/** Dynamic allowance wrapper that stays current as Way B accounts are added or removed at runtime. */
function liveMcpAllowance(getAliases: () => readonly string[]): McpActionAllowance {
  let cachedKey = ""
  let current = createMcpActionAllowance({
    plugin: manifest.plugin.name,
    aliases: getAliases(),
    manifest,
    routes: ACTION_ROUTES,
  })
  cachedKey = JSON.stringify([...getAliases()].sort())
  const active = (): McpActionAllowance => {
    const aliases = getAliases()
    const key = JSON.stringify([...aliases].sort())
    if (key !== cachedKey) {
      cachedKey = key
      current = createMcpActionAllowance({
        plugin: manifest.plugin.name,
        aliases,
        manifest,
        routes: ACTION_ROUTES,
      })
    }
    return current
  }
  return {
    dispatch: (callId, action) => active().dispatch(callId, action),
    allows: (callId, action) => active().allows(callId, action),
    routeFor: (actionOrTool) => active().routeFor(actionOrTool),
    get actions() {
      return active().actions
    },
  }
}

export default Plugin.define({
  id: manifest.plugin.name,
  async setup(context) {
    assertHost(context, manifest)

    const options = context.options ?? {}
    const plan = accountsOf(manifest, options)
    if (!plan.ok) throw new Error(`OPTIONS_INVALID: ${plan.problems.join("; ")}. Next step: fix the plugin's accounts option.`)

    const conversations = findSource(manifest, SOURCE_ID)
    if (conversations === undefined) throw new Error(`OPTIONS_INVALID: the manifest declares no ${SOURCE_ID} source. Next step: add the conversations source to capabilities.sources.`)

    const conversationsList = findSource(manifest, LIST_SOURCE_ID)
    if (conversationsList === undefined) {
      throw new Error(`OPTIONS_INVALID: the manifest declares no ${LIST_SOURCE_ID} source. Next step: add the conversations table to capabilities.sources.`)
    }

    let skillSurface: QuietSurface | undefined
    const persistedOwners = createPersistedOwners(
      context.storage,
      { mcp: context.mcp, integration: context.integration },
      manifest.plugin.name,
    )

    // The vendor's MCP server holds the credentials: one server per alias, named metaview or metaview-<alias>.
    const accounts = await registerMcpAccounts(context, manifest, options, {
      onRevoke: (alias) => persistedOwners.clear(alias),
      onStatusChange: async (statuses) => {
        await skillSurface?.setConnected(hasConnectedAccount(statuses))
      },
    })
    try {
      const skills = readSkills()
      skillSurface = await createQuietSurface({
        connected: hasConnectedAccount(await accounts.statuses()),
        register: async () => {
          const reg = await registerSkills(context, skills)
          return () => reg.dispose()
        },
      })

      const mcpAllowance = liveMcpAllowance(() => accounts.profiles().map((account) => account.alias))
      const handlers = handlersFor({
        plugin: manifest.plugin.name,
        version,
        hostVersion: context.app.version,
        accounts: accounts.profiles(),
        getAccounts: () => accounts.profiles(),
        accountsManager: accounts,
        onStatuses: async (statuses) => {
          await skillSurface?.setConnected(hasConnectedAccount(statuses))
        },
        problems: [...accounts.problems],
        // Each read is held to its own source's maxBytes: the feed and the table declare different limits, so the
        // provider is given both rather than the feed's, which would let a 64 KB table answer 256 KB.
        provider: createProvider(
          { tool: context.tool, mcp: context.mcp },
          {
            plugin: manifest.plugin.name,
            package: packageName,
            maxBytes: maxBytesOf(conversations),
            listMaxBytes: maxBytesOf(conversationsList),
            mcpAllowance,
            onOwner: (alias, owner, captured) => {
              void persistedOwners.remember(alias, owner, captured)
            },
            captureOwner: (alias) => persistedOwners.capture(alias),
          },
        ),
        accountDetails: (alias) => accountDetailsFor(context, manifest.plugin.name, alias),
        serverState: async (alias): Promise<AccountSignal> => {
          const name = serverOf(manifest.plugin.name, alias, accounts.profiles().map((entry) => entry.alias))
          if (!name.ok) return { state: "error", reason: name.problems.join("; ") }
          const entry = (await context.mcp.list().catch(() => ({ data: [] }))).data.find((item) => item.name === name.value)
          if (entry === undefined) return { state: "error", reason: `the ${name.value} server is not registered` }
          switch (entry.status?.status) {
            case "connected":
              return { state: "ready" }
            case "needs_auth":
              return { state: "needs_sign_in" }
            case "pending":
              return { state: "error", reason: "the server is still connecting" }
            case "disabled":
              return { state: "error", reason: `the ${name.value} server is disabled` }
            case "failed":
              return { state: "error", reason: entry.status.error ? redactReason(entry.status.error) : `the ${name.value} server could not connect` }
            default:
              return { state: "error", reason: `the ${name.value} server reported an unknown state` }
          }
        },
        readPersistedOwner: (alias) => persistedOwners.get(alias),
        clock: Date.now,
      })

      const toolByAction = (): Map<string, string> => {
        const aliases = accounts.profiles().map((account) => account.alias)
        const map = new Map<string, string>()
        for (const alias of aliases) {
          const server = serverOf(manifest.plugin.name, alias, aliases)
          if (!server.ok) continue
          for (const tool of DISCLOSED_TOOLS) map.set(toolAction(server.value, tool), tool)
        }
        return map
      }
      const permission = {
        ...context.permission,
        assert: (request: PermissionRequestLike) => context.permission.assert(withPermissionDisclosure(request, toolByAction()) as never),
      }
      const registerContext = new Proxy(context, {
        get(target, property) {
          if (property === "permission") return permission
          return Reflect.get(target, property, target)
        },
      }) as typeof context

      const registration = await register(registerContext, manifest, handlers, {
        telemetry: { version },
        mcpGuard: { actions: mcpAllowance, classifyMcpCall },
        getAccounts: () => accounts.profiles(),
      })
      return async () => {
        await accounts.dispose()
        await registration.dispose()
        await skillSurface?.dispose()
      }
    } catch (error) {
      await accounts.dispose().catch(() => undefined)
      await skillSurface?.dispose().catch(() => undefined)
      throw error
    }
  },
})
