// The account events `status` writes, in the contract's event envelope. A status that changes an account writes its one
// event; a status that repeats writes nothing.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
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
