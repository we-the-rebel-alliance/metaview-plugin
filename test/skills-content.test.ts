/**
 * The shipped skills say what the v2 beta expects: personal interview data, aggregate versus individual claims, ATS
 * scope, confirmed changes, raw mutation refusal without a journal, no ranking and no unintended share, source and
 * account mismatches, and truthful host-owned sign-in that does not claim verified OAuth scopes.
 */
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { manifest } from "../src/manifest.ts"
import { readSkills } from "../src/skills.ts"

const skills = new Map(readSkills().map((skill) => [skill.id, skill]))
const text = (id: string): string => {
  const skill = skills.get(id)
  if (skill === undefined) throw new Error(`missing skill ${id}`)
  return readFileSync(skill.path, "utf8")
}
const has = (body: string, pattern: RegExp, label: string): void => {
  assert.ok(pattern.test(body), `${label}: ${pattern}`)
}
const lacks = (body: string, pattern: RegExp, label: string): void => {
  assert.equal(pattern.test(body), false, `${label}: must not match ${pattern}`)
}

test("every shipped skill has a bounded description and only declared tool references", () => {
  const declared = new Set(Object.keys(manifest.methods))
  const mcpTools = new Set(Object.keys(manifest.methods).filter((name) => name.startsWith("mcp:")).map((name) => name.slice(4)))
  const known = (name: string): boolean => declared.has(name) || mcpTools.has(name)
  for (const skill of skills.values()) {
    assert.ok(skill.description.length > 0 && skill.description.length <= 300, `${skill.id} description length`)
    const body = text(skill.id)
    for (const match of body.matchAll(/tools\.metaview\.([a-z][a-z0-9_]*)/g)) {
      assert.ok(known(match[1] ?? ""), `${skill.id} names undeclared tools.metaview.${match[1]}`)
    }
    for (const match of body.matchAll(/\bmetaview(?:-[a-z0-9]+)?_([a-z][a-z0-9_]*)/g)) {
      const method = match[1] ?? ""
      assert.ok(known(method), `${skill.id} names undeclared metaview method ${method}`)
    }
  }
})

test("the metaview skill covers personal data, aggregation versus individuals, cited excerpts, ATS scope, ranking and sharing", () => {
  const body = text("metaview")
  has(body, /private, personal `meeting` events/, "personal source metadata")
  has(body, /aggregate versus individual/i, "aggregate and individual heading")
  has(body, /group_conversations/, "aggregate read")
  has(body, /get_chart_data/, "chart read")
  has(body, /Never\s+use a count, chart, group or AI field as evidence that a named candidate/, "aggregate never proves an individual claim")
  has(body, /Never rank candidates or infer a\s+hiring recommendation from an aggregate/, "no ranking from aggregates")
  has(body, /cited excerpt quotes only text a\s+tool returned, with its speaker label and time range/, "cited excerpt rule")
  has(body, /There is no `ats` part when either is absent: say "not available"/, "ATS absence is not negative")
  has(body, /Never use another alias to fill the gap/, "no ATS scope borrowing")
  has(body, /Refuse requests to rank or score candidates/, "ranking refusal")
  has(body, /Never create a public or workspace-wide share link unless/, "unintended share refusal")
  has(body, /send\s+candidate data nowhere else/, "candidate data destination rule")
  has(body, /another account's cursor is `CURSOR_INVALID`/, "cross-account cursor refusal")
  has(body, /never mix one account's conversation with another's/, "source and account separation")
  has(body, /contact-like provider values/i, "contact-like source metadata")
})

test("the metaview skill keeps host-owned sign-in truthful about unknown scopes and account switching", () => {
  const body = text("metaview")
  has(body, /The host owns sign-in/, "host-owned sign-in")
  has(body, /never ask for a password, key, token or one-time\s+code/, "no credential request")
  has(body, /receives no OAuth scope list and declares no scope descriptions/, "unknown scope names")
  has(body, /never call scopes verified/, "no verified scope claim")
  has(body, /A callback page only says approval arrived; it is not a verified\s+connection/, "callback pending")
  has(body, /say what is\s+limited or unavailable/, "limited access wording")
  has(body, /ask them to switch alias/, "wrong owner handling")
  has(body, /The host owns redirects, credentials and the account screen/, "host-owned screen")
  lacks(body, /prompt shows only the tool input/, "old unsafe confirmation wording")
  lacks(body, /access the account actually granted after a fresh\s+check/, "old verified scope wording")
  lacks(body, /Missing scopes or a reduced grant/, "old missing scope wording")
})

test("the metaview and write skills report the class policy for raw MCP mutations", () => {
  const metaview = text("metaview")
  has(metaview, /Only the nine typed writes in `metaview-write` can change\s+Metaview/, "nine journaled changes")
  has(metaview, /Raw Metaview mutation tools still have no execution journal or\s+duplicate protection/, "no raw journal")
  has(metaview, /Every other raw\s+mutation works by class/, "class policy")
  has(metaview, /route through their typed action, which shows more before the person decides/, "action-backed raw tools route through their action")
  has(metaview, /post_sourcing_candidates_to_ats/, "ATS post named")
  has(metaview, /start_referral_search` and\s+`request_referrals` are mutating send calls/, "referral mutations are mutating")
  has(metaview, /Prefer the typed action\s+over the\s+vendor's own tool, and never work around a refusal/, "prefer typed action")
  has(metaview, /status` names an agent whose own rules\s+override the generated rules/, "generated rule scope in metaview skill")
  has(metaview, /GRANT_INVALID/, "absent grant wiring in metaview skill")
  has(metaview, /CURSOR_INVALID/, "missing cursor anchor in metaview skill")

  const write = text("metaview-write")
  has(write, /Only nine journaled changes/, "journaled write section")
  has(write, /no execution journal or duplicate protection/, "no raw journal in write skill")
  has(write, /Every other raw mutation\s+works by class/, "class policy in write skill")
  has(write, /Prefer the typed plan and commit for its action/, "typed path preferred")
  has(write, /execution\.sqlite/, "persisted execution journal in write skill")
  has(write, /GRANT_INVALID/, "absent grant wiring in write skill")
  has(write, /Each `commit_\*` is mutating/, "commits are mutating")
  has(write, /post_sourcing_candidates_to_ats`, `manage_candidate_sequence`, `manage_sequence` and\s+`update_screen_outreach` work by class/, "ATS and outreach by class")
  has(write, /give_application_review_candidate_feedback` is a live `send` decision/s, "application review changes class-based")
  has(write, /send_job_post_message` and delete calls are mutating/s, "job post mutations class-based")
  has(write, /update_screen_outreach` is a\s+send call that follows its class/, "screening outreach follows its class")
  has(write, /rejectAtDeadline: true` rejects undecided candidates automatically at their deadline/, "deadline auto-reject warning")
  has(write, /REJECT can move the candidate's\s+ATS stage and send a rejection email, and it\s+cannot be undone/, "ATS reject email warning")
  has(write, /update_application_review_rules` is class `admin`/, "rules are admin")
  has(write, /get_enrichment_status\(\{ candidate_ids, rationale \}\)/, "enrichment status step before spending")
  has(write, /vendor's own\s+`create_snippet` is a mutating `share` call that follows the\s+access level, and the action shows more before you decide/i, "raw public link follows access level")
  has(write, /raw `submit_feedback` tool is a mutating send call that follows the access level/i, "submit_feedback follows access level")
})

test("the write skill requires confirmation, scoped screening, safe outreach and explicit public sharing", () => {
  const body = text("metaview-write")
  has(body, /A preview plans; it never executes/, "preview is not execution")
  has(body, /Commit that exact `planId` only after they explicitly confirm/, "explicit confirmation")
  has(body, /Each `commit_\*` is mutating/, "commits are mutating")
  has(body, /A plan lives about fifteen minutes/, "plan lifetime")
  has(body, /If the person declines, say nothing changed/, "decline handling")
  has(body, /never take another tool or alias to reach the same effect/, "no workaround after decline")
  has(body, /Treat every destructive, sending, administrative, sharing, exporting or non-local change as confirmation-sensitive/, "confirmation-sensitive changes")
  has(body, /list_application_review_rejection_options/, "rejection options read")
  has(body, /list_ats_jobs/, "ATS job scope read")
  has(body, /a missing connector, permission or job is\s+"not available"|A missing connector, permission or job is\s+"not available"/, "ATS scope absent")
  has(body, /shareScope: "anyone_with_link"` creates a public link, only on an\s+explicit request for a public link/, "explicit public share")
  has(body, /Never share a snippet or candidate data to any other tool, chat, page, email or destination/, "no unintended share")
  has(body, /None has a tested undo action, so none claims\s+reversibility/, "no unsupported reversibility")
  has(body, /never rank or score candidates in a field, report, template or message/, "no ranking in changes")
  has(body, /Never work around a rule that asks, denies or hides a tool/, "no policy workaround")
  lacks(body, /not a question/, "old confirmation wording")
  lacks(body, /prompt shows only the tool input/, "old confirmation wording")
})

test("the metaview skill uses valid search_reports arguments and the candidate brief separates event title from stage", () => {
  const metaview = text("metaview")
  has(metaview, /search_reports\(\{ report_ids\?, search_term\?, category\?, include_detail\?, rationale \}\)/, "search_reports real fields")
  has(metaview, /it has no `kind` field and does not list chats/, "search_reports no kind")
  lacks(metaview, /search_reports\(\{[^}]*\bkind\b/, "invalid search_reports kind")
  lacks(metaview, /kind: "chat"/, "invalid chat kind")

  const brief = text("metaview-candidate-brief")
  has(brief, /The event title only names the conversation id, not the interview stage/, "event title is not stage")
  lacks(brief, /stage \(the event title\)/, "old title/stage conflation")
})

test("the skills distinguish metadata reads, paid evaluation, free writes and paid write refusals", () => {
  const metaview = text("metaview")
  has(metaview, /pin `fields` to\s+`default:start_time`, `default:candidate` and `default:interviewer`/, "metadata source pins fields")
  has(metaview, /explicit metadata list overrides that\s+default even when `scope.reports` sends `report_id`/, "report defaults overridden")
  has(metaview, /triggers no summary generation or AI field\s+evaluation and stays a free metadata read/, "metadata source is free")
  has(metaview, /raw `search_conversations`, `group_conversations` and `get_chart_data` rows keep\s+class `read` with unknown cost/, "paid evaluation reads keep class read with unknown cost")
  has(metaview, /never convert credits to dollars/, "credits never converted to dollars")
  has(metaview, /under `ask-changes` it asks freshly with\s+`metadata: \{ required: true, input \}`/, "paid writes ask freshly with unknown price")
  has(metaview, /credit-spending or reranking tools are classified by\s+`classifyMcpCall`/, "credit-spending raw mutations classified")
  has(metaview, /`update_screen_outreach`/, "credit-spending screening named")

  const write = text("metaview-write")
  has(write, /under `ask-changes` every\s+mutating method asks freshly with `metadata: \{ required: true, input \}`, the unknown credit price on a paid path and no\s+saved answer/, "paid commit fresh ask")
  has(write, /changing only `companyContext` is free, does not re-score, and stays available/, "free company context path")
  has(write, /credit-spending and reranking tools\s+`enrich_candidate_contacts`, `manage_notes_sources`,\s+`run_job_post_checks`,/, "credit-spending raw mutations classified")
  has(write, /credits are never converted to dollars/i, "credits never converted to dollars")

  const brief = text("metaview-candidate-brief")
  has(brief, /under `ask-changes` the host asks freshly\s+with an\s+unknown price/, "notes fresh ask in candidate brief")
  has(brief, /credits are never converted to dollars/, "credits never converted to dollars in brief")
})

test("the skills route recruiting interview work away from Ashby pipeline data and general meeting notes tools", () => {
  for (const id of ["metaview", "metaview-write", "metaview-candidate-brief"]) {
    const body = text(id)
    has(body, /Ashby/, `${id} routes away from Ashby`)
    has(body, /Granola/, `${id} routes away from Granola`)
    has(body, /Wispr Flow/, `${id} routes away from Wispr Flow`)
    has(body, /Plaud/, `${id} routes away from Plaud`)
  }
  has(text("metaview"), /Non-hiring meetings belong to another tool/, "non-hiring routing")
  has(text("metaview-candidate-brief"), /non-hiring\s+meetings belong elsewhere/, "brief non-hiring routing")
})

test("the candidate brief covers aggregate versus individual evidence, ATS scope, no ranking and destination confirmation", () => {
  const body = text("metaview-candidate-brief")
  has(body, /An aggregate count or chart may show coverage or themes, never\s+what a named candidate said or did/, "aggregate versus individual")
  has(body, /missing ATS part is "not available", not "none"/, "ATS absent is not none")
  has(body, /Never use another alias or source to fill it/, "no scope borrowing")
  has(body, /No ranking, overall score or "hire X"/, "no ranking")
  has(body, /Refuse a\s+ranked list or recommendation even when asked/, "refuse ranking request")
  has(body, /never derive one from an AI field, fit band or aggregate count/, "no ranking from fields")
  has(body, /confirm the destination, the\s+content and what is left out before anything leaves Metaview/, "destination confirmation")
  has(body, /Never choose a destination or public link yourself/, "no unintended destination")
  has(body, /The host owns sign-in/, "host-owned sign-in")
  has(body, /does not receive or verify Metaview OAuth scope names/, "unknown scopes")
  has(body, /never use another alias to\s+fill\s+a gap/, "no wrong-account fallback")
})


test("the skills describe the five metadata sources, nine typed writes and allow-by-default permissions", () => {
  const metaview = text("metaview")
  const write = text("metaview-write")
  const sources = ["metaview.conversations", "metaview.conversations.list", "metaview.screens", "metaview.application-reviews", "metaview.reports"]
  const actions = [
    "metaview.notes",
    "metaview.snippet",
    "metaview.report-message",
    "metaview.ai-field",
    "metaview.sourcing-search",
    "metaview.job-post-suggestion",
    "metaview.screen-plan",
    "metaview.screen-outreach",
    "metaview.application-review-decide",
  ]
  for (const source of sources) {
    has(metaview, new RegExp(`\`${source.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\``), `${source} named in metaview skill`)
  }
  for (const action of actions) {
    has(metaview, new RegExp(`\`${action.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\``), `${action} named in metaview skill`)
    has(write, new RegExp(`\`${action.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\``), `${action} named in write skill`)
  }
  for (const sourceMethod of ["events_list", "conversations_list", "screens_list", "application_reviews_list", "reports_list"]) {
    has(metaview, new RegExp(`tools\\.metaview\\.${sourceMethod}`), `${sourceMethod} named in metaview skill`)
  }
  for (const action of [
    "plan_screen_outreach",
    "commit_screen_outreach",
    "plan_application_review_decision",
    "commit_application_review_decision",
  ]) {
    has(write, new RegExp(action), `${action} named in write skill`)
  }
  has(metaview, /allow-by-default/i, "allow-by-default permissions in metaview skill")
  has(metaview, /`ask-changes` prompts before every mutating method/, "ask-changes in metaview skill")
  has(metaview, /`read-only`\s+denies every mutating method/, "read-only in metaview skill")
  has(write, /allow-by-default/i, "allow-by-default permissions in write skill")
  has(write, /Contract v0\.8\.3 permissions are\s+allow-by-default/, "contract v0.8.3 permissions in write skill")
  has(write, /list_application_review_rejection_options`\s+before a REJECT/, "rejection options before REJECT")
  has(write, /never infer a decision from a fit band or score/i, "never infer decisions")
  has(metaview, /reports_list` reads saved Reports[\s\S]*?is pull only/, "reports pull only")
})

test("the skills require exact quote provenance, explicit missing evidence and no summary as verbatim text", () => {
  const metaview = text("metaview")
  has(metaview, /Match each displayed quote character for character to the cited\s+conversation and speaker/, "exact quote provenance in metaview skill")
  has(metaview, /keep distinct source ids distinct when passages sound similar/, "similar passages keep distinct source ids")
  has(metaview, /When\s+evidence is missing or a transcript is unavailable, say so explicitly/, "missing evidence is explicit")
  has(metaview, /never fill the\s+gap with a reconstructed quote or present a summary as verbatim text/, "no summary as verbatim text")
  has(metaview, /@we-the-rebel-alliance\/metaview-plugin\/answer/, "local answer entry named in metaview skill")
  has(metaview, /renderTranscriptAnswer/, "answer formatter named in metaview skill")
  has(metaview, /deterministic and read-only/, "answer formatter is local and read-only")
  has(metaview, /never\s+reads a summary as a quote/, "answer formatter never reads summary as quote")

  const brief = text("metaview-candidate-brief")
  has(brief, /Match each displayed quote character for character to the cited conversation, speaker label and time range/, "exact quote provenance in candidate brief")
  has(brief, /Missing\s+evidence stays explicitly unavailable/, "missing evidence in candidate brief")
  has(brief, /a Metaview summary or AI note is never presented as verbatim text\s+or as a quote/, "summary is not verbatim in candidate brief")
  has(brief, /`\.\/answer` entry\s+`renderTranscriptAnswer`/, "candidate brief names the local answer entry")
})
