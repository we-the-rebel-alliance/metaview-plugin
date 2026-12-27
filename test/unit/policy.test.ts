// Raw MCP mutations have no plan journal or duplicate protection in this plugin. The seven action-backed vendor tools
// carry `effect: "ask"` in the manifest: the vendor's own tool asks every time, `read-only` still refuses it, and a
// commit with its fresh inner call id asks once. The seven typed actions show more before you decide, and the contract's
// plan journal accepts each plan once and replays a completed result.
import assert from "node:assert/strict"
import { test } from "node:test"
import { ACCESS_LEVELS, aliasesFrom, evaluate, rulesFor, serverOf, toolAction } from "@we-the-rebel-alliance/plugin-contract/access"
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
  "resolve_job_post_suggestion",
  "send_reports_message",
  "send_sourcing_message",
  "update_screen_plan",
] as const

const GUARDED_TOOLS = ["create_ai_field", "create_snippet", "generate_notes", "resolve_job_post_suggestion", "send_reports_message", "send_sourcing_message", "update_screen_plan"] as const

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

test("every raw MCP mutation works by class, paid-effect reads ask, and passive reads stay open", () => {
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
      assert.equal(item.effect, "ask", `${name} asks because summaries or AI fields can spend credits`)
    } else {
      assert.equal(item.effect, undefined, `${name} is a passive stored-data or metadata read`)
    }
  }
  // Credit-spending and immediate-reranking raw mutation tools ask every time through the per-call classifier, never silently under a rule.
  for (const tool of [
    "enrich_candidate_contacts",
    "manage_notes_sources",
    "run_job_post_checks",
    "give_sourcing_feedback",
    "update_screen_outreach",
    "update_application_review_icp",
    "restore_application_review_icp",
  ]) {
    assert.deepEqual(classifyMcpCall(tool), { class: manifest.methods[`mcp:${tool}`]?.class, forced: true }, `${tool} is forced`)
  }
  assert.equal(manifest.methods["mcp:update_application_review_rules"]?.class, "admin", "workspace-wide rules are admin")
  assert.equal(manifest.methods["mcp:update_application_review_rules"]?.effect, "ask", "workspace-wide rules ask every time")
  for (const tool of ["create_job_post_check", "upsert_job_post_template"]) {
    assert.equal(classifyMcpCall(tool), undefined, `${tool} is an ordinary write`)
  }
})

test("the seven typed commits are host-asked plans and their raw vendor tools are hook-guarded or class-based", () => {
  const commitOps = manifest.actions.flatMap((action) => manifest.methods[action.commit]?.operations ?? [])
  assert.equal(commitOps.length, 7)
  assert.deepEqual(commitOps.sort(), [...TYPED_TOOLS].sort())
  for (const action of manifest.actions) {
    assert.equal(manifest.methods[action.preview]?.class, "read", `${action.preview} is a read`)
    assert.equal(manifest.methods[action.preview]?.plans, true, `${action.preview} plans`)
    assert.equal(manifest.methods[action.preview]?.effect, undefined, `${action.preview} is not narrowed`)
    assert.equal(manifest.methods[action.commit]?.commits, action.preview, `${action.commit} commits its plan`)
    assert.equal(manifest.methods[action.commit]?.effect, "ask", `${action.commit} asks the host before dispatch`)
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
      assert.equal(item.effect, "ask", `${name} asks on every route`)
    }
  }
})

test("at every access level the host asks for a typed commit and raw mutations follow their classes", () => {
  for (const level of ACCESS_LEVELS) {
    const rules = rulesFor(manifest, level, aliases)
    for (const alias of aliases) {
      for (const tool of RAW_MUTATIONS) {
        const item = manifest.methods[`mcp:${tool}`]!
        const action = actionFor(alias, tool)
        const guarded = (GUARDED_TOOLS as readonly string[]).includes(tool)
        const strict = strictClass(item.class)
        const expected = level === "read-only" ? "deny" : level === "ask-changes" ? "ask" : guarded || strict ? "ask" : "allow"
        const rule = rules.find((held) => held.action === action && held.resource === "*")
        assert.equal(rule?.effect, expected, `${action} is ${expected} at ${level}`)
        assert.equal(evaluate(rules, action), expected, `${tool} is ${expected} at ${level}`)
      }
      for (const action of manifest.actions) {
        const commit = `${manifest.plugin.name}.${action.commit}`
        const expected = level === "read-only" ? "deny" : "ask"
        assert.equal(evaluate(rules, commit), expected, `${action.commit} at ${level}`)
        assert.equal(evaluate(rules, `${manifest.plugin.name}.${action.preview}`), "allow", `${action.preview} is a read at ${level}`)
      }
      for (const tool of ["fetch_candidates", "get_platform_credits", "get_report", "list_fields", "search_snippets"]) {
        assert.equal(evaluate(rules, actionFor(alias, tool)), "allow", `${tool} is a passive read`)
      }
      for (const tool of ["group_conversations", "get_chart_data", "search_conversations"]) {
        assert.equal(evaluate(rules, actionFor(alias, tool)), "ask", `${tool} asks before a possible paid evaluation`)
      }
    }
  }
})

test("named non-action raw mutations follow their classes, and guards ask until read-only", () => {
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
        const effect = level === "read-only" ? "deny" : "ask"
        assert.equal(evaluate(rules, actionFor(alias, tool)), effect, `${tool} at ${level}`)
      }
      for (const tool of writeTools) {
        const effect = level === "read-only" ? "deny" : level === "ask-changes" ? "ask" : "allow"
        assert.equal(evaluate(rules, actionFor(alias, tool)), effect, `${tool} at ${level}`)
      }
      for (const tool of GUARDED_TOOLS) {
        const effect = level === "read-only" ? "deny" : "ask"
        assert.equal(evaluate(rules, actionFor(alias, tool)), effect, `${tool} at ${level}`)
      }
    }
  }
})

test("the class rules hold at every access level and never loosen a level", () => {
  assert.deepEqual([...ACCESS_LEVELS], ["all", "ask-changes", "read-only"])
  for (const level of ACCESS_LEVELS) {
    const rules = rulesFor(manifest, level, aliases)
    for (const alias of aliases) {
      for (const tool of RAW_MUTATIONS) {
        const item = manifest.methods[`mcp:${tool}`]!
        const guarded = (GUARDED_TOOLS as readonly string[]).includes(tool)
        const strict = strictClass(item.class)
        const expected = level === "read-only" ? "deny" : level === "ask-changes" ? "ask" : guarded || strict ? "ask" : "allow"
        assert.equal(evaluate(rules, actionFor(alias, tool)), expected, `${tool} at ${level}`)
      }
    }
  }
})
