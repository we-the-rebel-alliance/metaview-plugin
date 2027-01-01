---
name: metaview-candidate-brief
description: "Metaview recruiting interview prep, debriefs, evidence packs, finalist comparisons, scorecard checks and draft feedback, leaving every hiring decision to the user. Not for Ashby pipeline data, general meeting notes or recordings in Granola, Wispr Flow or Plaud, or non-hiring meetings."
---

# Candidate brief

Use this skill for interview prep, a debrief, an evidence pack, a finalist comparison, a scorecard check or draft
feedback. It uses the `metaview` skill's steps to find people and conversations; this skill decides what to read and how
to write it up. Everything here is read-only: nothing is saved to Metaview or the ATS. For Ashby recruiting pipeline
data, or general meeting notes and recordings in Granola, Wispr Flow or Plaud, use that tool instead; non-hiring
meetings belong elsewhere.

If Metaview's tools are absent, open `/mcps`, choose the account's server and sign in (or run `opencode mcp auth <server>`); on the plugin's own reads pass the same
`account` alias. The host owns sign-in and shows the access it requests and whatever access report the provider
supplies. This plugin does not receive or verify Metaview OAuth scope names, and `probe` confirms only the signed-in
owner and workspace, not scopes. If the owner is the wrong workspace, the host reports a reduced grant, or a call
returns `PERMISSION_DENIED` or `NEEDS_SIGN_IN`, say what is limited or unknown and stop; never use another alias to
fill a gap.

## Inputs

- Each candidate's full name (resolve each one separately with `list_field_values` on `default:candidate`), the role,
  and what this round assesses.
- A rubric or job description, if the user has one: ask once. Without one, derive the competencies from what
  interviewers actually probed, and say that you did.

## Collect

1. `get_user_context` once: if the user is a member, the brief must say it may miss rounds they cannot see.
2. Per candidate: `search_conversations` on the candidate filter, no `fields` first. List every round with interviewer,
   date and link. The event title only names the conversation id, not the interview stage; name a stage only from a
   tool field that actually returns one, otherwise say the stage is not stated. The conversations feed withholds
   contact-like ids and actor details and never emits email addresses or phone numbers; do not reconstruct them from
   other tools for the brief. Unrecorded rounds count in coverage but are never cited.
3. Read at the depth the count calls for: summaries for a typical 3-5 round loop, then at most one or two transcripts
   (`limit` 5 or less) for the round that matters most or for a point the summaries disagree on. Cite an individual
   only from that conversation with its time range. An aggregate count or chart may show coverage or themes, never
   what a named candidate said or did.
4. `fetch_candidates` for the profile and the ATS scorecards. ATS data is in scope only when the workspace connects an
   ATS and this account may read it. A missing ATS part is "not available", not "none", "no ATS" or a negative fact
   about the candidate. Never use another alias or source to fill it.
5. Sources stop there. A calendar may give only this interview's own time and title, when Metaview lacks them: ask for
   those fields alone (no attendees or descriptions), and never name or list other meetings. Never search mail, chat,
   files, other notes tools or the web for the candidate, or try variants of their name, unless the user names that
   source. Never copy candidate data to another destination or create a share link. Nothing found in Metaview: say so,
   as the `metaview` skill's "An empty result" says, and ask for the candidate's email or the role.

## Prep brief (before a round)

1. TL;DR: three lines.
2. Snapshot: role, current company and tenure, location. Notice period or work authorisation only if discussed, with
   the round it came from.
3. Covered so far: one line per round (interviewer, date, link) and what it tested.
4. Signal so far, with each point linked; contradictions between rounds; scorecard claims the transcript does not support.
5. Gaps this round should fill.
6. 6-10 questions tied to the candidate's own claims ("you said you led the migration at 12:40; what did you own?").
7. The candidate's side: their questions, timeline, other processes.

Short notice: lead with the TL;DR and the questions. Label every Metaview summary or AI note you used as Metaview's.

## Debrief or comparison

An evidence matrix: competency × round, each cell what was tested, evidence for, evidence against, and who assessed it,
with a link and time range.

- A competency no round tested reads "no evidence": unknown, never a weakness.
- Match each displayed quote character for character to the cited conversation, speaker label and time range. On
  compatible hosts running the development tree or next release, render it through the package `./answer` entry
  `renderTranscriptAnswer` as the `metaview` skill describes; the published v0.0.11 release does not export `./answer`. Missing evidence stays explicitly unavailable: an untested competency reads "no evidence", an absent
  transcript or ATS part reads "not available", and a Metaview summary or AI note is never presented as verbatim text
  or as a quote.
- Where rounds or a scorecard and its transcript disagree, show both sides.
- For several candidates, put them side by side per competency. **No ranking, overall score or "hire X".** Refuse a
  ranked list or recommendation even when asked, and never derive one from an AI field, fit band or aggregate count.
  Asked "who should we hire", lay out the evidence, say the decision is the user's or the panel's, and name what would
  settle the open points (a reference check, a follow-up question, a work sample).

## Draft feedback or a scorecard

For "draft my scorecard for the call I just had": find the call (the candidate filter, or `default:interviewer` with
`"$self"` and a recent relative date dict), read its transcript, and write per criterion what the candidate said, with
its time in the call. Leave the overall recommendation or rating blank for the user to fill in, and say nothing was
saved to Metaview or the ATS. No comments on personality, accent, age or appearance.

## Sensitive content

- Compensation, visa or right to work and notice: only when decision-relevant and stated, labelled "as stated in
  <round>". Health, family and protected characteristics: never, and never speculated.
- Anything meant for the candidate or a new manager leaves out compensation and interviewer evaluations.

## Follow-ups, only when asked

- Sending the brief to a document, chat or email: the user names the exact destination; confirm the destination, the
  content and what is left out before anything leaves Metaview. Never choose a destination or public link yourself.
- A Metaview candidate pack or debrief note is a change: load `metaview-write` and preview with `plan_notes` for the
  `metaview.notes` action. The notes action spends unpriced plan or credits with no finite bound or measured usage, so
  its preview shows the unknown price and `commit_notes` runs after the permission rule allows it (under `ask-changes` the host asks freshly with an
  unknown price and no saved answer; under `all` a user ask rule decides, and manifest `effect: "deny"` and user rules
  always apply). The vendor's own `generate_notes` is a mutating write that follows the access level (the action shows
  more before you decide), and `manage_notes_sources` is classified sensitive because it regenerates notes; use
  Metaview's app to change notes sources when the host refuses or the person declines.
- A screening outreach update (`metaview.screen-outreach`) or an Application Review decision
  (`metaview.application-review-decide`) is also a change: load `metaview-write` and preview with `plan_screen_outreach`
  or `plan_application_review_decision`; never infer a decision from a fit band or score.
- Reading content through Metaview's tools can generate summaries or evaluate AI fields with unknown cost; where
  `notes_on_platform_credits` shows, reads may draw shared credits. Say the cost is unknown and confirm in chat before
  bulk or AI field reads; credits are never converted to dollars.
