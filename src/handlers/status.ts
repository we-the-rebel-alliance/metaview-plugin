/**
 * `status`: what a person and an app read before anything else. It carries no content and no credential.
 *
 * `statusAnswer` from the contract assembles the whole answer: the manifest's name and host range, the installed
 * version, the running host, one entry per alias, the account problems setup recorded and what the call's
 * `unguardedAgents()` answered. A failed agent list is one more problem inside `statusAnswer`, so this handler has no
 * try/catch and keeps no state between `register` and the call, apart from the account recorder's last state per alias.
 *
 * Every status list goes to the contract's account recorder, so an account that signs in, signs out or needs a sign-in
 * writes its one event in the contract's event envelope. The recorder is built once per registration, so a state that
 * has not changed writes nothing.
 */
import { accountStatuses, createAccountTelemetry, redactReason, STATUS_SCHEMA, statusAnswer, type AccountSignal } from "@we-the-rebel-alliance/plugin-contract/accounts"
import type { MethodHandler } from "@we-the-rebel-alliance/plugin-contract/register"
import { manifest } from "../manifest.ts"
import { EMPTY } from "./shared.ts"
import type { HandlerRuntime } from "./index.ts"

/** The code of a refusal, without importing the class at run time. */
function codeOf(error: unknown): string | undefined {
  const code = typeof error === "object" && error !== null ? (error as { code?: unknown }).code : undefined
  return typeof code === "string" ? code : undefined
}

function reasonOf(error: unknown): string {
  return redactReason(error instanceof Error ? error.message : String(error))
}

/** `status`: the plugin's identity, host, state, one entry per alias, unguarded agents and a next step. */
export function statusHandler(runtime: HandlerRuntime): MethodHandler {
  const accountEvents = createAccountTelemetry(manifest, { version: runtime.version })
  return {
    description: "Read the plugin's version, OpenCode host, account states and any next step. It reads no conversation.",
    input: EMPTY,
    output: STATUS_SCHEMA,
    async run(_input, call) {
      const signals: Record<string, AccountSignal> = {}
      const pending = new Set<string>()
      const accounts = runtime.getAccounts?.() ?? runtime.accounts
      for (const account of accounts) {
        try {
          const identity = await runtime.provider.identity(account.alias, call)
          signals[account.alias] = { state: "ready", owner: identity.owner }
        } catch (error) {
          if (codeOf(error) === "NEEDS_SIGN_IN") {
            signals[account.alias] = { state: "needs_sign_in" }
          } else if (codeOf(error) === "PERMISSION_DENIED" && runtime.serverState !== undefined) {
            const live = await runtime.serverState(account.alias)
            if (live.state === "ready") {
              const owner = await runtime.readPersistedOwner?.(account.alias)
              signals[account.alias] = owner === undefined ? { state: "ready" } : { state: "ready", owner }
            } else if (live.state === "error" && live.reason === "the server is still connecting") {
              pending.add(account.alias)
              signals[account.alias] = live
            } else {
              signals[account.alias] = live
            }
          } else {
            const raw = error instanceof Error ? error.message : String(error)
            if (/is still connecting/i.test(raw)) {
              pending.add(account.alias)
              signals[account.alias] = { state: "error", reason: "the server is still connecting" }
            } else {
              signals[account.alias] = { state: "error", reason: reasonOf(error) }
            }
          }
        }
      }
      const statuses = accountStatuses(accounts, signals)
      await runtime.onStatuses?.(statuses)
      accountEvents.record(
        statuses.filter((status) => !pending.has(status.alias)),
        {
          traceparent: call.traceparent,
          ...(call.tracestate === undefined ? {} : { tracestate: call.tracestate }),
        },
      )
      return statusAnswer({
        manifest,
        version: runtime.version,
        hostVersion: runtime.hostVersion,
        accounts: statuses,
        problems: [...runtime.problems, ...[...pending].map((alias) => `${alias}: the server is still connecting. Ask again in a few seconds.`)],
        unguardedAgents: await call.unguardedAgents(),
      })
    },
  }
}
