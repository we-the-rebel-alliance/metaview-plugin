# Recorded evidence

- `live-tools.json` is the tool list OpenCode showed for Metaview's MCP server on 2026-12-21: 73 tools, their input
  schemas and their public descriptions. It is evidence for the manifest's pass-through `mcp:` rows, not a test matrix.
  The six referral and Reports tools the capture adds (`get_report`, `send_reports_message`, `list_referral_candidates`,
  `list_referral_searches`, `request_referrals`, `start_referral_search`) carry the live catalogue's own signature, with
  no input schema inferred.
- `provenance.json` records that capture, including its capture host. It is evidence, not a support claim: the plugin
  supports `>=2.5.1 <2.7.0` and tests 2.6.4 (T1 in `plugin-kit check`).

The tool list is the vendor's own metadata and does not depend on the host version. The recorded capture host is kept in
`provenance.json` so the evidence is not mistaken for a 2.6.4 run.

The conformance fixture the kit replays is `../../fixtures/conformance.json`, recorded from the deterministic fake
Metaview server with two synthetic aliases (`work`, `personal`). `npm run fixtures` rebuilds it.
