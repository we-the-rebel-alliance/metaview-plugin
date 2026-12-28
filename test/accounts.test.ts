import assert from "node:assert/strict"
import { test } from "node:test"
import { accountsOf, createQuietSurface, hasConnectedAccount, resolveAccount, type AccountStorage } from "@we-the-rebel-alliance/plugin-contract/accounts"
import { manifest } from "../src/manifest.ts"
import { registerMcpAccounts, type AccountsContext } from "../src/accounts.ts"

function memoryStorage(): AccountStorage {
  const store = new Map<string, unknown>()
  return {
    get: async (key) => store.get(key),
    set: async (key, value) => {
      store.set(key, structuredClone(value))
    },
  }
}

/** A context with storage and the two transforms, capturing the MCP servers a plugin registers. */
function context() {
  const servers = new Map<string, Record<string, unknown>>()
  let reloads = 0
  const fake: AccountsContext = {
    storage: memoryStorage(),
    integration: {
      transform: async () => {
        throw new Error("the mcp mechanism must not touch the integration transform")
      },
    },
    mcp: {
      transform: async (callback: (editor: unknown) => void) => {
        callback({
          set: (name: string, config: Record<string, unknown>) => void servers.set(name, config),
          remove: (name: string) => void servers.delete(name),
        })
        return { dispose: async () => undefined }
      },
      reload: async () => {
        reloads += 1
      },
    },
  }
  return { fake, servers, getReloads: () => reloads }
}

test("the mcp mechanism registers one Metaview server per alias, named for the account", async () => {
  const { fake, servers } = context()
  const registration = await registerMcpAccounts(fake, manifest, { accounts: { work: {}, personal: {} } })
  assert.equal(registration.mechanism, "mcp")
  assert.deepEqual(registration.accounts.map((account) => account.name), ["metaview-work", "metaview-personal"])
  assert.deepEqual(servers.get("metaview-work"), { type: "remote", url: "https://mcp.metaview.ai/mcp", oauth: {}, timeout: { execution: 120_000 } })
  assert.deepEqual(servers.get("metaview-personal"), { type: "remote", url: "https://mcp.metaview.ai/mcp", oauth: {}, timeout: { execution: 120_000 } })
  assert.deepEqual(registration.problems, [])
  await registration.dispose()
})

test("options.oauth validates clientId and redirectUri, forwards both when present, redirect_uri alone otherwise, and rejects client_secret and fixed ports", async () => {
  const { fake, servers } = context()
  const both = await registerMcpAccounts(fake, manifest, {
    accounts: { work: {} },
    oauth: { clientId: "https://app.example.test/oauth/client.json", redirectUri: "https://app.example.test/connected" },
  })
  assert.deepEqual(servers.get("metaview-work"), {
    type: "remote",
    url: "https://mcp.metaview.ai/mcp",
    oauth: {
      client_id: "https://app.example.test/oauth/client.json",
      redirect_uri: "https://app.example.test/connected",
    },
    timeout: { execution: 120_000 },
  })
  await both.dispose()

  const dcr = await registerMcpAccounts(fake, manifest, {
    accounts: { work: {} },
    oauth: { redirectUri: "https://app.example.test/connected" },
  })
  assert.deepEqual(servers.get("metaview-work"), {
    type: "remote",
    url: "https://mcp.metaview.ai/mcp",
    oauth: { redirect_uri: "https://app.example.test/connected" },
    timeout: { execution: 120_000 },
  })
  await dcr.dispose()

  const absent = await registerMcpAccounts(fake, manifest, {
    accounts: { work: {} },
  })
  assert.deepEqual(servers.get("metaview-work"), {
    type: "remote",
    url: "https://mcp.metaview.ai/mcp",
    oauth: {},
    timeout: { execution: 120_000 },
  })
  await absent.dispose()

  const forbiddenSecretField = ["client", "Secret"].join("")
  await assert.rejects(
    () =>
      registerMcpAccounts(fake, manifest, {
        accounts: { work: {} },
        oauth: { redirectUri: "https://app.example.test/connected", [forbiddenSecretField]: "unused" },
      }),
    /OPTIONS_INVALID:.*clientSecret/,
  )
  await assert.rejects(
    () =>
      registerMcpAccounts(fake, manifest, {
        accounts: { work: {} },
        oauth: { redirectUri: "https://app.example.test:8443/connected" },
      }),
    /OPTIONS_INVALID:.*explicit port/,
  )
})

test("Way B dynamic accounts add, persist, reload and remove one alias without touching siblings", async () => {
  const { fake, servers, getReloads } = context()
  const revoked: string[] = []
  const reg = await registerMcpAccounts(
    fake,
    manifest,
    { accounts: { work: {} } },
    { onRevoke: (alias) => void revoked.push(alias) },
  )
  const initialReloads = getReloads()
  const added = await reg.add({ label: "Second Recruiting Workspace", ownerId: "metaview:owner-2" })
  assert.equal(added.ok, true)
  if (!added.ok) return
  assert.match(added.value.alias, /^a[0-9a-f]{12}$/)
  assert.equal(servers.has("metaview-work"), true)
  assert.equal(servers.has(added.value.name), true)
  assert.deepEqual(reg.profiles().map((profile) => profile.alias), ["work", added.value.alias])
  assert.ok(getReloads() > initialReloads)

  const staticRemove = await reg.remove({ alias: "work" })
  assert.equal(staticRemove.ok, false)
  if (!staticRemove.ok) assert.equal(staticRemove.code, "ACCOUNT_STATIC")

  const removed = await reg.remove({ alias: added.value.alias })
  assert.equal(removed.ok, true)
  assert.equal(servers.has("metaview-work"), true)
  assert.equal(servers.has(added.value.name), false)
  assert.deepEqual(reg.profiles().map((profile) => profile.alias), ["work"])
  assert.deepEqual(revoked, [added.value.alias])
  await reg.dispose()
})

test("with no accounts option the plugin has one default server", async () => {
  const { fake, servers } = context()
  const registration = await registerMcpAccounts(fake, manifest, {})
  assert.deepEqual(registration.accounts.map((account) => account.name), ["metaview"])
  assert.deepEqual(servers.get("metaview"), { type: "remote", url: "https://mcp.metaview.ai/mcp", oauth: {}, timeout: { execution: 120_000 } })
  await registration.dispose()
})

test("registers, resolves and revokes default, work and personal independently", async () => {
  const { fake, servers } = context()
  const revoked: string[] = []
  const options = { accounts: { default: {}, work: {}, personal: {} } }
  const registration = await registerMcpAccounts(fake, manifest, options, {
    onRevoke: (alias) => {
      revoked.push(alias)
    },
  })
  assert.deepEqual([...servers.keys()], ["metaview", "metaview-work", "metaview-personal"])
  const plan = accountsOf(manifest, options)
  assert.equal(plan.ok, true)
  if (plan.ok) {
    assert.deepEqual(resolveAccount(plan.value.accounts, { account: "default" }), { ok: true, alias: "default" })
    assert.deepEqual(resolveAccount(plan.value.accounts, { account: "work" }), { ok: true, alias: "work" })
    assert.deepEqual(resolveAccount(plan.value.accounts, { account: "personal" }), { ok: true, alias: "personal" })
  }
  await registration.revoke("work")
  await registration.revoke("unknown")
  assert.deepEqual(revoked, ["work"])
  await registration.dispose()
})

test("disconnecting one alias via event stream revokes only that alias and updates quiet surface", async () => {
  const servers = new Map<string, unknown>()
  const states: Record<"default" | "work" | "personal", "connected" | "needs_auth"> = {
    default: "connected",
    work: "connected",
    personal: "connected",
  }
  const activeCreds: Record<string, { type: "credential"; id: string; label: string } | undefined> = {
    mcp_default: { type: "credential", id: "cred_default", label: "Default User" },
    mcp_work: { type: "credential", id: "cred_work", label: "Work User" },
    mcp_personal: { type: "credential", id: "cred_personal", label: "Personal User" },
  }
  let emitEvent: ((event: unknown) => void) | undefined
  let closeEvents: (() => void) | undefined
  const fake: AccountsContext = {
    storage: memoryStorage(),
    integration: {
      transform: async () => undefined,
      connection: {
        active: async (integrationID) => activeCreds[integrationID],
      },
    },
    mcp: {
      transform: async (callback) => {
        callback({ set: (name: string, config: unknown) => void servers.set(name, config), remove: (name: string) => void servers.delete(name) })
        return { dispose: async () => undefined }
      },
      list: async () => ({
        data: [
          { name: "metaview", status: { status: states.default }, integrationID: "mcp_default" },
          { name: "metaview-work", status: { status: states.work }, integrationID: "mcp_work" },
          { name: "metaview-personal", status: { status: states.personal }, integrationID: "mcp_personal" },
        ],
      }),
    },
    event: {
      subscribe: ({ signal }) => ({
        async *[Symbol.asyncIterator]() {
          while (signal?.aborted !== true) {
            const next = await new Promise<unknown | undefined>((resolve) => {
              emitEvent = resolve
              closeEvents = () => resolve(undefined)
              signal?.addEventListener("abort", () => resolve(undefined), { once: true })
            })
            if (next === undefined) break
            yield next
          }
        },
      }),
    },
  }

  let registrations = 0
  let disposals = 0
  const surface = await createQuietSurface({
    connected: false,
    register: async () => {
      registrations += 1
      return () => {
        disposals += 1
      }
    },
  })
  const revoked: string[] = []
  const reg = await registerMcpAccounts(
    fake,
    manifest,
    { accounts: { default: {}, work: {}, personal: {} } },
    {
      onRevoke: (alias) => {
        revoked.push(alias)
      },
      onStatusChange: (statuses) => surface.setConnected(hasConnectedAccount(statuses)),
    },
  )
  await new Promise((resolve) => setTimeout(resolve, 10))
  states.work = "needs_auth"
  activeCreds.mcp_work = undefined
  emitEvent?.({ type: "mcp.status.changed", data: { server: "metaview-work" } })
  await new Promise((resolve) => setTimeout(resolve, 10))
  assert.equal(registrations, 1)
  assert.equal(surface.active, true)

  states.default = "needs_auth"
  states.personal = "needs_auth"
  emitEvent?.({ type: "mcp.status.changed", data: { server: "metaview" } })
  await new Promise((resolve) => setTimeout(resolve, 10))
  emitEvent?.({ type: "mcp.status.changed", data: { server: "metaview-personal" } })
  await new Promise((resolve) => setTimeout(resolve, 10))
  assert.equal(disposals, 1)
  assert.equal(surface.active, false)

  closeEvents?.()
  await reg.dispose()
  await surface.dispose()

  assert.deepEqual(revoked, ["work", "default", "personal"])
})

test("replacing the credential behind one alias revokes only that alias", async () => {
  const activeCreds: Record<string, { type: "credential"; id: string; label: string } | undefined> = {
    mcp_work: { type: "credential", id: "cred_work_1", label: "Synthetic Work One" },
    mcp_personal: { type: "credential", id: "cred_personal_1", label: "Synthetic Personal One" },
  }
  let emitEvent: ((event: unknown) => void) | undefined
  let closeEvents: (() => void) | undefined
  const fake: AccountsContext = {
    storage: memoryStorage(),
    integration: { transform: async () => undefined, connection: { active: async (integrationID) => activeCreds[integrationID] } },
    mcp: {
      transform: async () => ({ dispose: async () => undefined }),
      list: async () => ({
        data: [
          { name: "metaview-work", status: { status: "connected" }, integrationID: "mcp_work" },
          { name: "metaview-personal", status: { status: "connected" }, integrationID: "mcp_personal" },
        ],
      }),
    },
    event: {
      subscribe: ({ signal }) => ({
        async *[Symbol.asyncIterator]() {
          while (signal?.aborted !== true) {
            const next = await new Promise<unknown | undefined>((resolve) => {
              emitEvent = resolve
              closeEvents = () => resolve(undefined)
              signal?.addEventListener("abort", () => resolve(undefined), { once: true })
            })
            if (next === undefined) break
            yield next
          }
        },
      }),
    },
  }
  const revoked: string[] = []
  const reg = await registerMcpAccounts(fake, manifest, { accounts: { work: {}, personal: {} } }, { onRevoke: (alias) => void revoked.push(alias) })
  await new Promise((resolve) => setTimeout(resolve, 10))
  activeCreds.mcp_work = { type: "credential", id: "cred_work_2", label: "Synthetic Work Two" }
  emitEvent?.({ type: "credential.switched", data: { server: "metaview-work" } })
  await new Promise((resolve) => setTimeout(resolve, 10))
  closeEvents?.()
  await reg.dispose()
  assert.deepEqual(revoked, ["work"], "only the replaced alias is revoked")
})

test("a bad alias is reported and registers no server", async () => {
  const { fake, servers } = context()
  const registration = await registerMcpAccounts(fake, manifest, { accounts: { Work: {} } })
  assert.ok(registration.problems.length > 0)
  assert.equal(servers.size, 0)
  await registration.dispose()
})
