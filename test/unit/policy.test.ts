// Contract v0.8.3 uses allow-by-default permissions under `access: "all"`: every non-denied method runs without a
// forced prompt, `ask-changes` asks for every mutating method, `read-only` denies every mutating method, and explicit
// user OpenCode rules and manifest `effect: "deny"` still apply. The manifest keeps `effect: "ask"` declarations on the
// sensitive raw tools, paid-effect reads, action commits and account writes; under grants those declarations are
// explicit-confirmation requirements, and the access level and class decide the generated rules.
import assert from "node:assert/strict"
import { test } from "node:test"
import { ACCESS_LEVELS, aliasesFrom, effectFor, evaluate, isMutatingMethod, rulesFor, serverOf, toolAction, type AccessLevel } from "@we-the-rebel-alliance/plugin-contract/access"
import { manifest } from "../../src/manifest.ts"
import { classifyMcpCall } from "../../src/mcp-classify.ts"

const OPTIONS = { accounts: { work: {}, personal: {} } }
const aliases = aliasesFrom(OPTIONS)

const RAW_MUTATIONS = [
  "create_ai_field",
  "create_job_post_check",
  "create_snippet",
  "enrich_candidate_contacts",
  "generate_notes",
  "give_application_review_candidate_feedback",
  "give_sourcing_feedback",
  "manage_candidate_sequence",
  "manage_note_template",
  "manage_notes_sources",
  "manage_sequence",
  "manage_sourcing_knowledge",
  "post_sourcing_candidates_to_ats",
  "request_referrals",
  "resolve_job_post_suggestion",
  "restore_application_review_icp",
  "run_job_post_checks",
  "send_job_post_message",
  "send_reports_message",
  "send_sourcing_message",
  "start_referral_search",
  "submit_feedback",
  "update_application_review_icp",
  "update_application_review_rules",
  "update_screen_outreach",
  "update_screen_plan",
  "upsert_job_post_template",
] as const

const TYPED_TOOLS = [
  "create_ai_field",
  "create_snippet",
  "generate_notes",
  "give_application_review_candidate_feedback",
  "resolve_job_post_suggestion",
  "send_reports_message",
  "send_sourcing_message",
  "update_screen_outreach",
  "update_screen_plan",
] as const

const GUARDED_TOOLS = TYPED_TOOLS

const rawMutations = Object.entries(manifest.methods)
  .filter(([name, item]) => name.startsWith("mcp:") && item.class !== "read")
  .map(([name]) => name.slice("mcp:".length))
  .sort()

/** The action OpenCode gives a pass-through tool on one alias, as `toolAction` builds it. */
function actionFor(alias: string, tool: string): string {
  const server = serverOf(manifest.plugin.name, alias, aliases)
  if (!server.ok) throw new Error(`${alias}: ${server.problems.join("; ")}`)
  return toolAction(server.value, tool)
}

const PAID_EFFECT_READS = ["search_conversations", "group_conversations", "get_chart_data"] as const

const strictClass = (cls: string): boolean => ["send", "share", "delete", "admin", "export"].includes(cls)

/** The allow-by-default expectation for one method under one access level. */
function expectedEffect(item: Parameters<typeof isMutatingMethod>[0], level: AccessLevel): "allow" | "ask" | "deny" {
  if (!isMutatingMethod(item)) return "allow"
  return level === "all" ? "allow" : level === "ask-changes" ? "ask" : "deny"
}

test("every raw MCP mutation keeps its declared effect: guarded or strict calls ask, passive reads stay open", () => {
  assert.deepEqual(rawMutations, [...RAW_MUTATIONS].sort())
  for (const tool of RAW_MUTATIONS) {
    const item = manifest.methods[`mcp:${tool}`]
    const expected = (GUARDED_TOOLS as readonly string[]).includes(tool) || strictClass(item?.class ?? "") ? "ask" : undefined
    assert.equal(item?.effect, expected, `${tool} is ${expected}`)
    assert.notEqual(item?.class, "read", `${tool} is a mutation`)
  }
  for (const [name, item] of Object.entries(manifest.methods)) {
    if (!name.startsWith("mcp:") || item.class !== "read") continue
    const tool = name.slice("mcp:".length)
    assert.equal(item.class, "read", `${name} stays a read`)
    if ((PAID_EFFECT_READS as readonly string[]).includes(tool)) {
      assert.equal(item.effect, "ask", `${name} declares its paid-effect ask`)
    } else {
      assert.equal(item.effect, undefined, `${name} is a passive stored-data or metadata read`)
    }
  }
  // Credit-spending and immediate-reranking raw mutation tools stay classified; the classifier no longer narrows the
  // allow-by-default access table, and the access level decides prompts.
  for (const tool of [
    "enrich_candidate_contacts",
    "manage_notes_sources",
    "run_job_post_checks",
    "give_sourcing_feedback",
    "update_screen_outreach",
    "update_application_review_icp",
    "restore_application_review_icp",
  ]) {
    assert.deepEqual(classifyMcpCall(tool), { class: manifest.methods[`mcp:${tool}`]?.class, forced: true }, `${tool} is classified`)
  }
  assert.equal(manifest.methods["mcp:update_application_review_rules"]?.class, "admin", "workspace-wide rules are admin")
  assert.equal(manifest.methods["mcp:update_application_review_rules"]?.effect, "ask", "workspace-wide rules declare an ask")
  for (const tool of ["create_job_post_check", "upsert_job_post_template"]) {
    assert.equal(classifyMcpCall(tool), undefined, `${tool} is an ordinary write`)
  }
})

test("the nine typed commits are plans, non-read commits and declare effect ask against guarded raw tools", () => {
  const commitOps = manifest.actions.flatMap((action) => manifest.methods[action.commit]?.operations ?? [])
  assert.equal(commitOps.length, 9)
  assert.deepEqual(commitOps.sort(), [...TYPED_TOOLS].sort())
  for (const action of manifest.actions) {
    assert.equal(manifest.methods[action.preview]?.class, "read", `${action.preview} is a read`)
    assert.equal(manifest.methods[action.preview]?.plans, true, `${action.preview} plans`)
    assert.equal(manifest.methods[action.preview]?.effect, undefined, `${action.preview} is not narrowed`)
    assert.equal(manifest.methods[action.commit]?.commits, action.preview, `${action.commit} commits its plan`)
    assert.equal(manifest.methods[action.commit]?.effect, "ask", `${action.commit} declares an ask`)
    assert.notEqual(manifest.methods[action.commit]?.class, "read", `${action.commit} is not a read`)
    for (const operation of manifest.methods[action.commit]?.operations ?? []) {
      const expected = (GUARDED_TOOLS as readonly string[]).includes(operation) ? "ask" : undefined
      assert.equal(manifest.methods[`mcp:${operation}`]?.effect, expected, `${operation} is ${expected} as a raw pass-through`)
    }
  }
  for (const [name, item] of Object.entries(manifest.methods)) {
    if (name.startsWith("mcp:")) continue
    if (item.commits === undefined && name !== "accounts_add" && name !== "accounts_remove") {
      assert.equal(item.effect, undefined, `${name} has no narrowing`)
    }
    if (name === "accounts_add" || name === "accounts_remove") {
      assert.equal(item.class, "admin", `${name} is admin`)
      assert.equal(item.effect, "ask", `${name} declares an ask`)
    }
  }
})

test("allow-by-default holds for every method at all, ask-changes and read-only", () => {
  for (const level of ACCESS_LEVELS) {
    const rules = rulesFor(manifest, level, aliases)
    for (const [method, item] of Object.entries(manifest.methods)) {
      const expected = expectedEffect(item, level)
      if (method.startsWith("mcp:")) {
        const tool = method.slice("mcp:".length)
        for (const alias of aliases) {
          assert.equal(evaluate(rules, actionFor(alias, tool)), expected, `${method} on ${alias} at ${level}`)
        }
      } else {
        assert.equal(evaluate(rules, `${manifest.plugin.name}.${method}`), expected, `${method} at ${level}`)
      }
    }
    for (const action of manifest.actions) {
      const preview = manifest.methods[action.preview]
      const commit = manifest.methods[action.commit]
      assert.ok(preview !== undefined && commit !== undefined)
      assert.equal(evaluate(rules, `${manifest.plugin.name}.${action.preview}`), "allow", `${action.preview} is a read at ${level}`)
      assert.equal(evaluate(rules, `${manifest.plugin.name}.${action.commit}`), expectedEffect(commit, level), `${action.commit} at ${level}`)
    }
  }
})

test("explicit user ask and deny rules and manifest effect deny still apply under access all", () => {
  const rules = rulesFor(manifest, "all", aliases)
  const commit = `${manifest.plugin.name}.commit_notes`
  const rawTool = actionFor("work", "update_screen_outreach")
  const paidRead = actionFor("work", "search_conversations")
  for (const action of [commit, rawTool, paidRead]) {
    assert.equal(evaluate(rules, action), "allow", `${action} allows by default`)
    assert.equal(evaluate([...rules, { action, resource: "*", effect: "ask" }], action), "ask", `${action} follows a user ask rule`)
    assert.equal(evaluate([...rules, { action, resource: "*", effect: "deny" }], action), "deny", `${action} follows a user deny rule`)
  }
  for (const level of ACCESS_LEVELS) {
    assert.equal(effectFor({ class: "write", effect: "deny" }, level), "deny", `effect deny holds at ${level}`)
    assert.equal(effectFor({ class: "read", effect: "deny", commits: "plan_x" }, level), "deny", `class read with deny holds at ${level}`)
  }
})

test("named non-action raw mutations follow the allow-by-default table at every level", () => {
  const strictTools = [
    "post_sourcing_candidates_to_ats",
    "give_application_review_candidate_feedback",
    "manage_candidate_sequence",
    "update_screen_outreach",
    "manage_sequence",
    "request_referrals",
    "start_referral_search",
    "submit_feedback",
  ]
  const writeTools = ["enrich_candidate_contacts", "create_job_post_check", "upsert_job_post_template"]
  for (const level of ACCESS_LEVELS) {
    const rules = rulesFor(manifest, level, aliases)
    for (const alias of aliases) {
      for (const tool of strictTools) {
        const expected = level === "read-only" ? "deny" : level === "ask-changes" ? "ask" : "allow"
        assert.equal(evaluate(rules, actionFor(alias, tool)), expected, `${tool} at ${level}`)
      }
      for (const tool of writeTools) {
        const expected = level === "read-only" ? "deny" : level === "ask-changes" ? "ask" : "allow"
        assert.equal(evaluate(rules, actionFor(alias, tool)), expected, `${tool} at ${level}`)
      }
      for (const tool of GUARDED_TOOLS) {
        const expected = level === "read-only" ? "deny" : level === "ask-changes" ? "ask" : "allow"
        assert.equal(evaluate(rules, actionFor(alias, tool)), expected, `${tool} at ${level}`)
      }
      for (const tool of ["group_conversations", "get_chart_data", "search_conversations"]) {
        assert.equal(evaluate(rules, actionFor(alias, tool)), "allow", `${tool} is a read at ${level}`)
      }
    }
  }
})
