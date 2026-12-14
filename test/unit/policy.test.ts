// Decision 0060, phase 0: `submit_feedback` is the one pass-through tool that may never run silently. Its manifest
// method carries `effect: "ask"`, which the contract only ever narrows with, so `rulesFor` keeps the level's `allow` at
// `access: "all"` and turns it into `ask`, and `evaluate` is what OpenCode's permission engine answers for the tool.
// This test proves the emitted rule and the evaluated effect for every alias, and that no other tool becomes an ask.
import assert from "node:assert/strict"
import { test } from "node:test"
import { ACCESS_LEVELS, aliasesFrom, evaluate, rulesFor, serverOf, toolAction } from "@we-the-rebel-alliance/plugin-contract/access"
import { manifest } from "../../src/manifest.ts"

const OPTIONS = { accounts: { work: {}, personal: {} } }
const aliases = aliasesFrom(OPTIONS)

/** The action OpenCode gives a pass-through tool on one alias, as `toolAction` builds it. */
function actionFor(alias: string): string {
  const server = serverOf(manifest.plugin.name, alias, aliases)
  if (!server.ok) throw new Error(`${alias}: ${server.problems.join("; ")}`)
  return toolAction(server.value, "submit_feedback")
}

test("submit_feedback is the one method narrowed to ask, and it stays a send", () => {
  const narrowed = Object.entries(manifest.methods).filter(([, item]) => item.effect !== undefined)
  assert.deepEqual(
    narrowed.map(([method, item]) => [method, item.effect]),
    [["mcp:submit_feedback", "ask"]],
  )
  assert.equal(manifest.methods["mcp:submit_feedback"]?.class, "send")
})

test("the emitted rules ask for submit_feedback at access all, on every alias", () => {
  const rules = rulesFor(manifest, "all", aliases)
  for (const alias of aliases) {
    const action = actionFor(alias)
    const rule = rules.find((held) => held.action === action && held.resource === "*")
    assert.ok(rule !== undefined, `${action} has no rule`)
    assert.equal(rule.effect, "ask", `${action} is ${rule.effect} at access all`)
  }
  assert.equal(actionFor("work"), "metaview-work_submit_feedback")
  assert.equal(actionFor("personal"), "metaview-personal_submit_feedback")
})

test("evaluating submit_feedback at access all answers ask, so the call cannot run without approval", () => {
  const rules = rulesFor(manifest, "all", aliases)
  for (const alias of aliases) {
    assert.equal(evaluate(rules, actionFor(alias)), "ask", `${alias}: the call can run silently`)
  }
  // The default rule for a pass-through tool keeps the level's own answer, so the ask is the manifest's, not a leak.
  const sent = toolAction("metaview-work", "send_job_post_message")
  assert.equal(evaluate(rules, sent), "allow")
})

test("the narrowing holds at every access level and never loosens a level", () => {
  assert.deepEqual([...ACCESS_LEVELS], ["all", "ask-changes", "read-only"])
  const expected = { all: "ask", "ask-changes": "ask", "read-only": "deny" } as const
  for (const level of ACCESS_LEVELS) {
    const rules = rulesFor(manifest, level, aliases)
    for (const alias of aliases) {
      assert.equal(evaluate(rules, actionFor(alias)), expected[level], `${alias} at ${level}`)
    }
  }
})
