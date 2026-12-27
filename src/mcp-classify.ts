/**
 * Per-call classification and prompt disclosure for Metaview's pass-through mutation tools.
 *
 * Enriching candidate contacts spends workspace credits, screening admission and outreach spends credits, adding or
 * removing note sources triggers a full paid notes regeneration, requesting sourcing refinement asks the paid sourcing
 * agent to work, and updating or restoring an application review ICP reranks every admitted candidate at once. These
 * raw tools are not declared spend actions, so each is classified as forced: the shared MCP guard asks freshly for
 * every call instead of letting an allow rule run it silently.
 */
type MethodClass = "read" | "write" | "send" | "share" | "delete" | "admin" | "export"

const FORCED_CLASSES: Readonly<Record<string, MethodClass>> = {
  enrich_candidate_contacts: "write",
  manage_notes_sources: "write",
  give_sourcing_feedback: "write",
  run_job_post_checks: "write",
  update_screen_outreach: "send",
  update_application_review_icp: "write",
  restore_application_review_icp: "write",
}

/** Classify one forced raw tool so a rule alone never runs it silently. */
export function classifyMcpCall(toolName: string): { readonly class: MethodClass; readonly forced: true } | undefined {
  const cls = FORCED_CLASSES[toolName]
  return cls === undefined ? undefined : { class: cls, forced: true }
}

/** One forced-confirmation request as the MCP guard builds it. Only its action and metadata are read. */
export interface PermissionRequestLike {
  readonly action?: unknown
  readonly metadata?: unknown
  readonly [key: string]: unknown
}

const plain = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value)

/** The raw tools whose confirmation question carries an upfront warning or vendor price line. */
export const DISCLOSED_TOOLS: readonly string[] = [
  "give_application_review_candidate_feedback",
  "update_screen_outreach",
  "manage_candidate_sequence",
  "post_sourcing_candidates_to_ats",
  "request_referrals",
  "manage_sequence",
  "update_application_review_rules",
  "update_application_review_icp",
  "restore_application_review_icp",
  "enrich_candidate_contacts",
]

function disclosureFor(toolName: string, input: Record<string, unknown>): Readonly<Record<string, string>> | undefined {
  switch (toolName) {
    case "give_application_review_candidate_feedback":
      return {
        warning:
          input.decision === "REJECT"
            ? "REJECT is a live decision, not a draft: it syncs to the connected ATS (if any), can move the candidate's ATS stage and send a rejection email, and cannot be undone."
            : "Live decision, not a draft: syncs to the connected ATS (if any); a REJECT can move the candidate's ATS stage and send a rejection email, and cannot be undone.",
      }
    case "update_screen_outreach":
      return {
        warning:
          input.reject_at_deadline === true
            ? "reject_at_deadline is true: candidates are rejected automatically at their deadline and synced to the ATS (cannot be undone). Updates every unsent invitation and reminder; screening admission spends credits."
            : `Applies at once to every unsent invitation and reminder (deadlines already sent stay); screening admission spends credits.${input.reject_at_deadline === false ? "" : " If reject_at_deadline is set to true, candidates are rejected automatically at their deadline and synced to the ATS."}`,
      }
    case "manage_candidate_sequence":
      return { warning: "Changes candidate outreach (adds candidates to email, LinkedIn, SMS or WhatsApp outreach, or pauses, cancels or removes them)." }
    case "post_sourcing_candidates_to_ats":
      return { warning: "Posts candidates to the connected ATS; cannot be undone from Metaview." }
    case "request_referrals":
      return { warning: "Emails each chosen candidate's connection to ask for a referral (unless the search uses manual requests)." }
    case "manage_sequence":
      return {
        warning:
          input.set_enabled === true
            ? "set_enabled is true: restarts outreach to everyone enrolled. Updating steps is a full replace and permanently deletes omitted steps."
            : `Creates, updates, duplicates or deletes a sequence; updating steps is a full replace and permanently deletes omitted steps.${input.set_enabled === false ? "" : " If set_enabled is true, outreach restarts to everyone enrolled."}`,
      }
    case "update_application_review_rules":
      return {
        warning:
          input.rules === ""
            ? "Clears all workspace-wide Application Review evaluation rules (admin only, full replace)."
            : "Full replace of workspace-wide Application Review evaluation rules (admin only; empty string clears all rules).",
      }
    case "update_application_review_icp":
      return { warning: "Replaces the active ICP immediately and reranks every admitted candidate (no credits)." }
    case "restore_application_review_icp":
      return { warning: "Restores a prior ICP immediately and reranks every admitted candidate (no credits)." }
    case "enrich_candidate_contacts": {
      const kind = input.enrichment_type
      const cost =
        kind === "phone"
          ? "10 credits per net-new phone number found (may yield multiple per candidate; sourced candidates may be free on shared credits)"
          : kind === "email" || kind === "work_email"
            ? "3 credits per net-new email found (may yield multiple per candidate; sourced candidates may be free on shared credits)"
            : "3 credits per net-new email or 10 credits per net-new phone number found (sourced candidates may be free on shared credits)"
      return { cost }
    }
    default:
      return undefined
  }
}

/**
 * Put the warning or vendor price line first in a forced confirmation request for one of Metaview's disclosed raw
 * tools, overwriting any caller-supplied value for the same key. Every other request field stays untouched.
 */
export function withPermissionDisclosure(request: PermissionRequestLike, toolByAction: ReadonlyMap<string, string>): PermissionRequestLike {
  if (typeof request.action !== "string") return request
  const toolName = toolByAction.get(request.action)
  if (toolName === undefined || !plain(request.metadata)) return request
  const input = plain(request.metadata.input) ? request.metadata.input : {}
  const disclosure = disclosureFor(toolName, input)
  if (disclosure === undefined) return request
  const rest: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(input)) {
    if (!Object.hasOwn(disclosure, key)) rest[key] = value
  }
  return {
    ...request,
    metadata: {
      ...request.metadata,
      required: true,
      input: { ...disclosure, ...rest },
    },
  }
}
