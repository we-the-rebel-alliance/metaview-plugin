// The account events `status` writes, in the contract's event envelope. A status that changes an account writes its one
// event; a status that repeats writes nothing.
import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"
import { handlersFor } from "../src/handlers/index.ts"
import { version } from "../src/manifest.ts"
import type { ProviderHost } from "../src/provider/client.ts"
import { fakeHost } from "./support/fake-metaview.ts"
import { callFor, runtimeFor } from "./support/handlers.ts"

interface AccountEvent {
  readonly type: string
  readonly source: string
  readonly traceparent?: string
  readonly data: Readonly<Record<string, unknown>>
}

/** The events this test file wrote to the plugin's isolated data directory, in order. */
function accountEvents(): AccountEvent[] {
  const path = join(process.env["XDG_DATA_HOME"] ?? "", "opencode", "plugin-data", "metaview", "events.jsonl")
  return readFileSync(path, "utf8")
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as AccountEvent)
}

/** A host whose two accounts are signed in until `signOut` makes both servers need a sign-in. */
function switchableHost(): { readonly host: ProviderHost; signOut(): void } {
  let current = fakeHost()
  return {
    host: {
      tool: { list: async () => current.tool.list() },
      mcp: { list: async () => current.mcp.list() },
    } as unknown as ProviderHost,
    signOut() {
      current = fakeHost({ serverState: "needs_auth" })
    },
  }
}

test("a changed account writes its one event, and an unchanged status writes none", async () => {
  const switched = switchableHost()
  const status = handlersFor(runtimeFor(undefined, switched.host)).status
  if (status === undefined) throw new Error("the handler table has no status handler")

  await status.run({}, callFor("work"))
  assert.deepEqual(
    accountEvents().map((event) => [event.type, event.data["account"]]),
    [
      ["account.signed_in@1", "work"],
      ["account.signed_in@1", "personal"],
    ],
  )

  await status.run({}, callFor("work"))
  assert.equal(accountEvents().length, 2, "an unchanged status writes no event")

  switched.signOut()
  await status.run({}, callFor("work"))
  const written = accountEvents()
  assert.deepEqual(
    written.map((event) => [event.type, event.data["account"]]),
    [
      ["account.signed_in@1", "work"],
      ["account.signed_in@1", "personal"],
      ["account.signed_out@1", "work"],
      ["account.signed_out@1", "personal"],
    ],
  )
  assert.ok(written.every((event) => event.source === `plugin://metaview/${version}`))
  assert.ok(
    written.every((event) => event.traceparent === callFor("work").traceparent),
    "an account event does not continue the call's trace",
  )
})

test("a server that reconnects writes no second sign-in, and a sign-out after it is still written", async () => {
  let current = fakeHost()
  const host = { tool: { list: async () => current.tool.list() }, mcp: { list: async () => current.mcp.list() } } as unknown as ProviderHost
  const status = handlersFor(runtimeFor(undefined, host)).status
  if (status === undefined) throw new Error("the handler table has no status handler")
  const before = accountEvents().length
  for (const serverState of ["connected", "pending", "connected", "pending", "needs_auth"] as const) {
    current = fakeHost({ serverState })
    await status.run({}, callFor("work"))
  }
  assert.deepEqual(
    accountEvents().slice(before).map((event) => [event.type, event.data["account"]]),
    [
      ["account.signed_in@1", "work"],
      ["account.signed_in@1", "personal"],
      ["account.signed_out@1", "work"],
      ["account.signed_out@1", "personal"],
    ],
  )
})

test("a pending server reports still connecting and writes no account event, and src never points to /connect", async () => {
  const before = accountEvents().length
  const status = handlersFor(runtimeFor(undefined, fakeHost({ serverState: "pending" }))).status
  if (status === undefined) throw new Error("the handler table has no status handler")
  const answer = (await status.run({}, callFor("work"))) as { state: string; nextStep: string | null; accounts: { alias: string; state: string; reason?: string }[] }
  assert.equal(answer.state, "error")
  assert.equal(answer.nextStep, "work: the server is still connecting. Ask again in a few seconds.")
  assert.ok(answer.accounts.every((entry) => entry.state === "error" && entry.reason === "the server is still connecting"))
  assert.equal(accountEvents().length, before, "a pending server writes no account event")

  const probe = handlersFor(runtimeFor(undefined, fakeHost({ serverState: "needs_auth" }))).probe
  if (probe === undefined) throw new Error("the handler table has no probe handler")
  await assert.rejects(
    () => probe.run({}, callFor("work")),
    /NEEDS_SIGN_IN: The metaview-work server needs a sign-in\. Next step: Open \/mcps, choose metaview-work and sign in, or run: opencode mcp auth metaview-work/,
  )

  const walk = (dir: string): string[] => {
    const out: string[] = []
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) out.push(...walk(full))
      else if (entry.name.endsWith(".ts")) out.push(full)
    }
    return out
  }
  for (const file of walk(join(process.cwd(), "src"))) {
    assert.equal(readFileSync(file, "utf8").includes("/connect"), false, `${file} must not point to /connect`)
  }
})
