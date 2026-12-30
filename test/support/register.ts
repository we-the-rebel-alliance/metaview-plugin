/**
 * The smallest host the contract's `register` needs, and the `act` door over it.
 *
 * A preview runs through the register's own RPC entry, which validates the input, mints the plan and answers the
 * preview fields; a commit runs the same entry with the planId the preview answered and the host-signed action grant.
 * The permission gate allows everything, so the test is about the contract's wiring, never the host's policy. The
 * generated key pair below wires the contract's grant verifier for tests only: the production entry ships no grant key.
 */
import type { ActHost } from "@we-the-rebel-alliance/plugin-contract/act"
import type { AgentLike, PermissionRule } from "@we-the-rebel-alliance/plugin-contract/access"
import { signGrant } from "@we-the-rebel-alliance/plugin-contract/grant"
import { manifestHash } from "@we-the-rebel-alliance/plugin-contract/manifest"
import { register, type RegisterContext, type Registration } from "@we-the-rebel-alliance/plugin-contract/register"
import { handlersFor, type HandlerRuntime } from "../../src/handlers/index.ts"
import { manifest, packageName, version } from "../../src/manifest.ts"

/** The fixed clock the recorded grants are stamped with. */
export const GRANT_NOW = 1_800_000_000
/** The consumer every grant in the tests is issued to. */
export const CONSUMER = "consumer:test"
/** The key id the tests' own key pair uses. */
export const KID = "host_test"

/** One RPC handler, as `installRpc` registers it. */
type RpcHandler = (
  input: unknown,
  context: {
    readonly signal: AbortSignal
    error(type: "failed", message: string, data: { readonly code: string; readonly next: string }): unknown
  },
) => Promise<unknown>

/** The installed package, as `act` names it. */
export const installed = { package: packageName, version, directory: process.cwd(), manifest, hash: manifestHash(manifest) }

/** The action a method's capability names, as the register computes it for a grant. */
export function capabilityOf(method: string): string {
  return `${manifest.plugin.name}.${method}`
}

/**
 * The grant one commit carries: a real Ed25519 signature over the action, the account, the manifest and the planId,
 * as a host issues one. A read or an unverified door never reaches the signature.
 */
export function grantToken(
  key: Parameters<typeof signGrant>[0]["key"],
  action: string,
  method: string,
  planId: string,
  account: string,
  jti: string,
): string {
  return signGrant({
    key,
    kid: KID,
    audience: packageName,
    consumer: CONSUMER,
    capability: capabilityOf(method),
    account,
    act: action,
    manifest: installed.hash,
    input: { planId },
    iat: GRANT_NOW,
    exp: GRANT_NOW + 60,
    jti,
    cfm: true,
  })
}

/** A registered plugin door, the `act` host over it, and the bus events its commits emitted. */
export interface Door {
  readonly host: ActHost
  readonly events: string[]
  /** The plan a preview answered, by planId, so a test can commit it without a second preview. */
  dispose(): Promise<void>
}

/** A test-controlled answer for the permission gate: absent decline leaves every ask allowed. */
export interface DoorAsk {
  decline?: boolean
  /** The plugin's `access` option; absent is `all`, the allow-by-default level. */
  access?: "all" | "ask-changes" | "read-only"
  /** When present, every permission assertion is recorded here. */
  asks?: unknown[]
}

/** Register the plugin's real handlers over `runtime`, with the given public key and a store that spends each jti once. */
export async function doorFor(runtime: HandlerRuntime, publicKey: string, ask: DoorAsk = {}): Promise<Door> {
  const permissions: PermissionRule[] = [{ action: "*", resource: "*", effect: "allow" }]
  const agents: AgentLike[] = [{ id: "build", permissions }]
  const sessions = new Map<string, { agent: string; permissions: readonly PermissionRule[] }>()
  const events: string[] = []
  const spent = new Set<string>()
  let handlers: Readonly<Record<string, RpcHandler>> | undefined
  let opened = 0

  const context = {
    options: { access: ask.access ?? "all", accounts: { work: {}, personal: {} } },
    agent: {
      list: async () => ({ data: agents }),
      get: async (input: { readonly agentID: string }) => ({ data: { permissions: agents.find((agent) => agent.id === input.agentID)?.permissions ?? [] } }),
      transform: async (callback: (editor: { list(): readonly AgentLike[]; update(id: string, update: (agent: { permissions: PermissionRule[] }) => void): void }) => void) => {
        callback({ list: () => agents, update: (_id, update) => update({ permissions }) })
        return { dispose: async () => undefined }
      },
    },
    session: {
      get: async (input: { readonly sessionID: string }) => {
        const held = sessions.get(input.sessionID)
        if (held === undefined) throw new Error(`no session ${input.sessionID}`)
        return held
      },
    },
    permission: {
      assert: async (input: unknown) => {
        ask.asks?.push(input)
        if (ask.decline === true) throw new Error("declined by the synthetic host")
      },
      hook: async () => ({ dispose: async () => undefined }),
      list: async () => [],
      reply: async () => undefined,
    },
    tool: {
      transform: async (callback: (editor: { list(): readonly unknown[]; update(id: string, change: (tool: unknown) => void): void; namespace(input: unknown): void; add(input: unknown): void }) => void) => {
        callback({ list: () => [], update: () => undefined, namespace: () => undefined, add: () => undefined })
        return { dispose: async () => undefined }
      },
    },
    rpc: {
      register: async (_definition: unknown, registered: Readonly<Record<string, RpcHandler>>) => {
        handlers = registered
        return { events: { emit: async (name: string) => void events.push(name) }, dispose: async () => undefined }
      },
    },
  } as unknown as RegisterContext

  /** The register's own RPC entry: its envelope is `{ sessionID, input }`, plus a commit's grant and consumer. */
  const call = async (method: string, envelope: Readonly<Record<string, unknown>>): Promise<unknown> => {
    const handler = handlers?.[method]
    if (handler === undefined) throw new Error(`the register has no ${method}`)
    const answer = await handler(envelope, { signal: new AbortController().signal, error: (_type, message, data) => Object.assign(new Error(message), { data }) })
    // The register answers a host refusal through `rpc.error`, which the real host throws; this door throws it too.
    if (answer instanceof Error) throw answer
    return answer
  }

  const open = (rules: readonly PermissionRule[]) => {
    const sessionID = `ses_act_${opened++}`
    sessions.set(sessionID, { agent: "build", permissions: rules })
    return { sessionID, close: async () => void sessions.delete(sessionID) }
  }

  const host: ActHost = {
    openSession: async ({ rules }) => open(rules),
    status: async () => ({ accounts: [{ alias: "work" }, { alias: "personal" }] }),
    // A commit's host-signed grant is the host's own proof: this door passes it to the register, which verifies it.
    call: async (request) =>
      call(request.method, {
        sessionID: request.sessionID,
        input: request.input,
        ...(request.grant === undefined ? {} : { grant: request.grant }),
        ...(request.consumer === undefined ? {} : { consumer: request.consumer }),
        ...(request.traceparent === undefined ? {} : { traceparent: request.traceparent }),
        ...(request.tracestate === undefined ? {} : { tracestate: request.tracestate }),
      }),
  }

  const registration: Registration = await register(context, manifest, handlersFor(runtime), {
    grant: {
      keys: { keys: { [KID]: publicKey } },
      audience: packageName,
      now: () => GRANT_NOW,
      store: {
        consume: async (claims) => {
          if (spent.has(claims.jti)) return false
          spent.add(claims.jti)
          return true
        },
      },
    },
  })

  return { host, events, dispose: () => registration.dispose() }
}
