import assert from "node:assert/strict"
import test from "node:test"
import { createPersistedOwners } from "../src/owner-cache.ts"

function memoryStorage() {
  const map = new Map<string, unknown>()
  let failGet = false
  return {
    setFailGet(value: boolean) {
      failGet = value
    },
    get: async (key: string) => {
      if (failGet) throw new Error("transient read failure")
      return map.get(key)
    },
    set: async (key: string, value: unknown) => {
      map.set(key, structuredClone(value))
    },
  }
}

function hostWith(credByAlias: Record<string, string | undefined>) {
  return {
    mcp: {
      list: async () => ({
        data: Object.keys(credByAlias).map((alias) => ({
          name: alias === "default" ? "metaview" : `metaview-${alias}`,
          integrationID: `int_${alias}`,
        })),
      }),
    },
    integration: {
      connection: {
        active: async (id: string) => {
          const alias = id.replace(/^int_/, "")
          const cred = credByAlias[alias]
          return cred === undefined ? undefined : { type: "credential", id: cred }
        },
      },
    },
  }
}

test("persisted owners survive restart only for the matching credentialID and clear on revoke", async () => {
  const storage = memoryStorage()
  const owner = { id: "metaview:part_123", label: "Example Recruiting" }

  const before = createPersistedOwners(storage, hostWith({ default: "cred_1" }), "metaview")
  await before.remember("default", owner, await before.capture("default"))

  const sameCred = createPersistedOwners(storage, hostWith({ default: "cred_1" }), "metaview")
  assert.deepEqual(await sameCred.get("default"), owner)

  const swappedCred = createPersistedOwners(storage, hostWith({ default: "cred_2" }), "metaview")
  assert.equal(await swappedCred.get("default"), undefined)

  const noCred = createPersistedOwners(storage, hostWith({ default: undefined }), "metaview")
  assert.equal(await noCred.get("default"), undefined)

  await sameCred.remember("default", { id: "mailto:alice@example.test", label: "alice" }, await sameCred.capture("default"))
  assert.deepEqual(await sameCred.get("default"), owner)

  await sameCred.clear("default")
  assert.equal(await sameCred.get("default"), undefined)
})

test("refuses to persist an in-flight owner after a credential switch or revoke", async () => {
  const storage = memoryStorage()
  const creds: Record<string, string | undefined> = { work: "cred_alice" }
  const owners = createPersistedOwners(storage, hostWith(creds), "metaview")

  const capturedAlice = await owners.capture("work")
  creds.work = "cred_bob"
  await owners.clear("work")
  await owners.remember("work", { id: "metaview:alice", label: "Alice Org" }, capturedAlice)
  assert.equal(await owners.get("work"), undefined)

  const capturedBob = await owners.capture("work")
  creds.work = "cred_carol"
  await owners.remember("work", { id: "metaview:bob", label: "Bob Org" }, capturedBob)
  assert.equal(await owners.get("work"), undefined)
})

test("preserves sibling aliases when storage.get fails transiently and ignores reserved keys", async () => {
  const storage = memoryStorage()
  const creds: Record<string, string | undefined> = { work: "cred_work", personal: "cred_personal" }
  const owners = createPersistedOwners(storage, hostWith(creds), "metaview")

  await owners.remember("work", { id: "metaview:w1", label: "Work Org" }, await owners.capture("work"))
  await owners.remember("personal", { id: "metaview:p1", label: "Personal Org" }, await owners.capture("personal"))

  storage.setFailGet(true)
  await owners.remember("work", { id: "metaview:w2", label: "Work Org 2" }, await owners.capture("work"))
  await owners.clear("work")
  storage.setFailGet(false)

  assert.deepEqual(await owners.get("work"), { id: "metaview:w1", label: "Work Org" })
  assert.deepEqual(await owners.get("personal"), { id: "metaview:p1", label: "Personal Org" })

  await owners.remember("__proto__", { id: "metaview:bad", label: "Bad" }, { credentialID: "cred_x", epoch: 0 })
  assert.equal(await owners.get("__proto__"), undefined)
})
