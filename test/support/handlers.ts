/** The handlers, driven through their real entry, with the fake Metaview server and a fixed clock. */
import "./data.ts"
import { accountsOf } from "@we-the-rebel-alliance/plugin-contract/accounts"
import type { Bus } from "@we-the-rebel-alliance/plugin-contract/bus"
import type { MethodCall } from "@we-the-rebel-alliance/plugin-contract/register"
import { manifest, packageName, version } from "../../src/manifest.ts"
import { handlersFor, type HandlerRuntime } from "../../src/handlers/index.ts"
import { createProvider, type ProviderCall, type ProviderHost } from "../../src/provider/client.ts"
import { fakeHost, type FakeCall, type FakeOptions, NOW } from "./fake-metaview.ts"

export { NOW }

/** The options the fixture and the T1 host use: two aliases. */
const OPTIONS = { accounts: { work: {}, personal: {} } } as const

/** The bus every call writes to, recording each event it is given. */
export interface RecordedBus extends Bus {
  readonly events: { readonly event: string; readonly data: Readonly<Record<string, unknown>> }[]
}

/** A bus that records every nudge, in order. */
export function recordingBus(events: { event: string; data: Readonly<Record<string, unknown>> }[] = []): RecordedBus {
  return {
    name: "metaview",
    events,
    emit: async (event, data) => {
      events.push({ event, data: data as Readonly<Record<string, unknown>> })
      return { ok: true }
    },
  }
}

/** A runtime with the real manifest, the fake provider and a fixed clock. */
export function runtimeFor(options: Readonly<Record<string, unknown>> = OPTIONS, host: ProviderHost = fakeHost(), overrides: Partial<HandlerRuntime> = {}): HandlerRuntime {
  const plan = accountsOf(manifest, options)
  if (!plan.ok) throw new Error(plan.problems.join("; "))
  return {
    plugin: manifest.plugin.name,
    version,
    hostVersion: "2.6.4",
    accounts: plan.value.accounts,
    problems: [],
    provider: createProvider(host, { plugin: manifest.plugin.name, package: packageName }),
    clock: () => NOW,
    ...overrides,
  }
}

/** A runtime whose fake server answers the given `FakeOptions`. */
export function runtimeWith(hostOptions: FakeOptions, options: Readonly<Record<string, unknown>> = OPTIONS, overrides: Partial<HandlerRuntime> = {}): HandlerRuntime {
  return runtimeFor(options, fakeHost(hostOptions), overrides)
}

/** The call context a handler sees, as `register` builds it. */
export function callFor(account: string, overrides: Partial<MethodCall> = {}): MethodCall {
  return {
    sessionID: "ses_test",
    agent: "build",
    messageID: "msg_test",
    id: "call_test",
    signal: new AbortController().signal,
    progress: async () => undefined,
    account,
    door: "tool",
    traceparent: "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01",
    bus: recordingBus(),
    unguardedAgents: async () => ({ ok: true, agents: [] }),
    ...overrides,
  }
}

/** A caller for the provider's own tests, with the same fields a handler passes. */
export function providerCall(): ProviderCall {
  const call = callFor("work")
  return {
    sessionID: call.sessionID,
    agent: call.agent,
    messageID: call.messageID,
    id: call.id,
    signal: call.signal,
    progress: call.progress,
  }
}

/** Every method the handler table registers, by name. */
export type MethodName = keyof ReturnType<typeof handlersFor>

/** Run one handler with an account and the input `register` would pass. */
export async function run(runtime: HandlerRuntime, method: MethodName, input: Readonly<Record<string, unknown>>, account = "work", call: Partial<MethodCall> = {}): Promise<unknown> {
  const handler = handlersFor(runtime)[method]
  if (handler === undefined) throw new Error(`the handler table has no ${method} handler`)
  return handler.run(input, callFor(account, call))
}

/** The calls the fake server received, from one runtime's own host. */
export function callsOf(host: ProviderHost): readonly FakeCall[] {
  return (host as unknown as { readonly calls?: readonly FakeCall[] }).calls ?? []
}
