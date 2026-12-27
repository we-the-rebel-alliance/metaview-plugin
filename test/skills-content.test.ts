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
  has(metaview, /Only the seven typed writes in `metaview-write` can change\s+Metaview/, "seven journaled changes")
  has(metaview, /Raw Metaview mutation tools still have no execution journal or\s+duplicate protection/, "no raw journal")
  has(metaview, /Every other raw\s+mutation works by class/, "class policy")
  has(metaview, /The\s+vendor's own tool asks every time; the action shows more before you decide/, "action-backed raw tools ask")
  has(metaview, /post_sourcing_candidates_to_ats/, "ATS post named")
  has(metaview, /start_referral_search` and\s+`request_referrals` are send calls that ask every time/, "referral mutations ask")
  has(metaview, /Prefer the typed action\s+over the vendor's own tool, and never work around a refusal/, "prefer typed action")
  has(metaview, /status` names an agent whose own rules\s+override the generated rules/, "generated rule scope in metaview skill")
  has(metaview, /GRANT_INVALID/, "absent grant wiring in metaview skill")
  has(metaview, /CURSOR_INVALID/, "missing cursor anchor in metaview skill")

  const write = text("metaview-write")
  has(write, /Only seven journaled changes/, "journaled write section")
  has(write, /no execution journal or duplicate protection/, "no raw journal in write skill")
  has(write, /Every other raw mutation\s+works by class/, "class policy in write skill")
  has(write, /Prefer the typed plan and commit for its action/, "typed path preferred")
  has(write, /execution\.sqlite/, "persisted execution journal in write skill")
  has(write, /GRANT_INVALID/, "absent grant wiring in write skill")
  has(write, /each commit\s+method carries `effect: "ask"`/, "commits are host-asked")
  has(write, /post_sourcing_candidates_to_ats`, `manage_candidate_sequence`, `manage_sequence` and\s+`update_screen_outreach` work by class/, "ATS and outreach ask by class")
  has(write, /give_application_review_candidate_feedback`, `update_application_review_icp`,/s, "application review changes class-based")
  has(write, /run_job_post_checks`, `send_job_post_message`,/s, "job post mutations class-based")
  has(write, /update_screen_outreach` is a send call that asks every time/, "screening outreach asks")
  has(write, /reject_at_deadline: true` rejects candidates automatically at their deadline/, "deadline auto-reject warning")
  has(write, /REJECT can move the candidate's ATS stage and send a rejection email, and it cannot be undone/, "ATS reject email warning")
  has(write, /update_application_review_rules` is class `admin`/, "rules are admin")
  has(write, /get_enrichment_status\(\{ candidate_ids, rationale \}\)/, "enrichment status step before spending")
  has(write, /vendor's own `create_snippet` asks every time, and the action shows more\s+before you decide/i, "raw public link asks")
  has(write, /raw `submit_feedback` tool is a send call that asks every time/i, "submit_feedback asks")
})

test("the write skill requires confirmation, scoped screening, safe outreach and explicit public sharing", () => {
  const body = text("metaview-write")
  has(body, /A preview plans; it never executes/, "preview is not execution")
  has(body, /Commit that exact `planId` only after they explicitly confirm/, "explicit confirmation")
  has(body, /The host also\s+asks on each/, "host asks each commit")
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
  has(metaview, /`search_conversations`, `group_conversations` and `get_chart_data` rows carry\s+`effect: "ask"`/, "paid evaluation reads ask")
  has(metaview, /never convert credits to dollars/, "credits never converted to dollars")
  has(metaview, /unknown paid price and commit after a fresh forced ask with\s+`metadata: \{ required: true, input \}`/, "paid writes ask freshly with unknown price")
  has(metaview, /credit-spending tools `enrich_candidate_contacts`,/, "credit-spending raw mutations classified")
  has(metaview, /`update_screen_outreach` ask every time/, "credit-spending screening asks")

  const write = text("metaview-write")
  has(write, /commit asks freshly with `metadata: \{ required: true, input \}` and no saved\s+answer before dispatch/, "paid commit fresh ask")
  has(write, /changing only `companyContext` is free, does not re-score, and stays available/, "free company context path")
  has(write, /`enrich_candidate_contacts`\s+\(recorded at 3 credits per net-new email or 10 per net-new phone\), `manage_notes_sources`, `run_job_post_checks`,/, "credit-spending raw mutations classified")
  has(write, /credits are never converted to dollars/i, "credits never converted to dollars")

  const brief = text("metaview-candidate-brief")
  has(brief, /`commit_notes` asks freshly\s+with an unknown price before dispatch/, "notes fresh ask in candidate brief")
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
