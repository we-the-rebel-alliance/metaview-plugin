/**
 * The plugin's one entry: `Plugin.define({ id, setup })`, the host gate, the accounts, and one `register` call.
 *
 * `register` wires doors 1 to 3 from `handlers`, resolves accounts, generates the access rules and builds the bus writer
 * from the manifest's declared events. This file never calls `ctx.tool`, `ctx.rpc` or `ctx.permission` itself.
 */
import { Plugin } from "@opencode/plugin"
import { serverOf, toolAction } from "@we-the-rebel-alliance/plugin-contract/access"
import { accountsOf } from "@we-the-rebel-alliance/plugin-contract/accounts"
import { findSource, maxBytesOf } from "@we-the-rebel-alliance/plugin-contract/manifest"
import { assertHost, createMcpActionAllowance, register } from "@we-the-rebel-alliance/plugin-contract/register"
import { accountDetailsFor, registerMcpAccounts } from "./accounts.ts"
import { handlersFor } from "./handlers/index.ts"
import { manifest, packageName, version } from "./manifest.ts"
import { createProvider, LIST_SOURCE_ID, SOURCE_ID } from "./provider/client.ts"
import { classifyMcpCall, DISCLOSED_TOOLS, withPermissionDisclosure, type PermissionRequestLike } from "./mcp-classify.ts"
import { readSkills, registerSkills } from "./skills.ts"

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

    // The vendor's MCP server holds the credentials: one server per alias, named metaview or metaview-<alias>.
    const accounts = await registerMcpAccounts(context, manifest, options)
    const skills = readSkills()
    const skillRegistration = await registerSkills(context, skills)

    const mcpAllowance = createMcpActionAllowance({
      plugin: manifest.plugin.name,
      aliases: plan.value.accounts.map((account) => account.alias),
      manifest,
      routes: {
        create_snippet: "metaview.snippet",
        create_ai_field: "metaview.ai-field",
        resolve_job_post_suggestion: "metaview.job-post-suggestion",
        update_screen_plan: "metaview.screen-plan",
        generate_notes: "metaview.notes",
        send_reports_message: "metaview.report-message",
        send_sourcing_message: "metaview.sourcing-search",
      },
    })
    const handlers = handlersFor({
      plugin: manifest.plugin.name,
      version,
      hostVersion: context.app.version,
      accounts: plan.value.accounts,
      problems: [...accounts.problems],
      // Each read is held to its own source's maxBytes: the feed and the table declare different limits, so the
      // provider is given both rather than the feed's, which would let a 64 KB table answer 256 KB.
      provider: createProvider(
        { tool: context.tool, mcp: context.mcp },
        { plugin: manifest.plugin.name, package: packageName, maxBytes: maxBytesOf(conversations), listMaxBytes: maxBytesOf(conversationsList), mcpAllowance },
      ),
      accountDetails: (alias) => accountDetailsFor(context, manifest.plugin.name, alias),
      clock: Date.now,
    })

    const aliases = plan.value.accounts.map((account) => account.alias)
    const toolByAction = new Map<string, string>()
    for (const alias of aliases) {
      const server = serverOf(manifest.plugin.name, alias, aliases)
      if (!server.ok) continue
      for (const tool of DISCLOSED_TOOLS) toolByAction.set(toolAction(server.value, tool), tool)
    }
    const permission = {
      ...context.permission,
      assert: (request: PermissionRequestLike) => context.permission.assert(withPermissionDisclosure(request, toolByAction) as never),
    }
    const registerContext = new Proxy(context, {
      get(target, property) {
        if (property === "permission") return permission
        return Reflect.get(target, property, target)
      },
    }) as typeof context

    const registration = await register(registerContext, manifest, handlers, { telemetry: { version }, mcpGuard: { actions: mcpAllowance, classifyMcpCall } })
    return async () => {
      await accounts.dispose()
      await registration.dispose()
      await skillRegistration.dispose().catch(() => undefined)
    }
  },
})
