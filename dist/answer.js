import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
// @we-the-rebel-alliance/metaview-plugin 0.0.11. Built by scripts/build.mjs; do not edit.

// src/answer.ts
var plain = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var UNAVAILABLE = "Transcript evidence unavailable:";
var MAX_LINK_CHARS = 2048;
function unavailable(reason, detail) {
  return { status: "unavailable", reason, text: `${UNAVAILABLE} ${detail}` };
}
function safeLink(value) {
  if (typeof value !== "string") return void 0;
  const raw = value.trim();
  if (raw === "" || raw.length > MAX_LINK_CHARS) return void 0;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.hostname !== "app.metaview.ai" || url.username !== "" || url.password !== "" || url.port !== "") {
      return void 0;
    }
    if (!/^\/conversations\/[A-Za-z0-9._-]+\/?$/.test(url.pathname)) return void 0;
    return `https://app.metaview.ai${url.pathname.replace(/\/$/, "")}`;
  } catch {
    return void 0;
  }
}
var TRANSCRIPT_LINE = /^(.+) @(\d+:\d{2}-\d+:\d{2}): ([\s\S]+)$/;
function parseLines(row) {
  const fields = plain(row["fields"]) ? row["fields"] : void 0;
  if (fields === void 0) return [];
  const entries = fields["default:transcript"];
  if (!Array.isArray(entries)) return [];
  const conversationKey = typeof row["id"] === "string" || typeof row["id"] === "number" ? String(row["id"]) : "";
  const lines = [];
  for (const entry of entries) {
    if (!plain(entry) || typeof entry["value"] !== "string") continue;
    for (const rawLine of entry["value"].split(/\r?\n/)) {
      if (rawLine === "") continue;
      const match = TRANSCRIPT_LINE.exec(rawLine);
      if (match === null) continue;
      const speaker = match[1];
      const range = match[2];
      const quote = match[3];
      if (speaker === void 0 || range === void 0 || quote === void 0) continue;
      lines.push({ row, conversationKey, speaker, range, quote });
    }
  }
  return lines;
}
function selector(value) {
  if (value === void 0) return void 0;
  if (typeof value !== "string" || value === "") return false;
  return value;
}
function renderExcerpt(excerpt) {
  return `${excerpt.speaker} @${excerpt.range}: "${excerpt.quote}"
${excerpt.link}`;
}
function renderTranscriptAnswer(request) {
  if (!plain(request) || !plain(request.response) || !Array.isArray(request.response["conversations"])) {
    return unavailable("input", "pass one Metaview search_conversations answer object and an exact transcript selection.");
  }
  const conversationId = request.conversationId === void 0 ? void 0 : typeof request.conversationId === "string" || typeof request.conversationId === "number" ? String(request.conversationId) : false;
  if (conversationId === false || conversationId === "") {
    return unavailable("input", "pass a conversation as a non-empty string or number, or omit it.");
  }
  const speaker = selector(request.speaker);
  const range = selector(request.range);
  const quote = selector(request.quote);
  if (speaker === false || range === false || quote === false) {
    return unavailable("input", "pass exact non-empty strings for speaker, time range and quote, or omit them.");
  }
  if (conversationId === void 0 && speaker === void 0 && range === void 0 && quote === void 0) {
    return unavailable("input", "pass an exact quote, speaker, time range or conversation to select transcript evidence.");
  }
  const rows = request.response["conversations"].filter(plain);
  let candidates = rows;
  if (conversationId !== void 0) {
    candidates = rows.filter((row) => (typeof row["id"] === "string" || typeof row["id"] === "number" ? String(row["id"]) : "") === conversationId);
    if (candidates.length === 0) return unavailable("missing", "no conversation in this answer matches the requested selection.");
    if (candidates.length > 1) return unavailable("ambiguous", "more than one conversation row matches the requested selection.");
  }
  const availableRows = candidates.filter((row) => row["has_transcript"] === true);
  const parsed = [];
  for (const row of availableRows) parsed.push(...parseLines(row));
  if (parsed.length === 0) {
    return unavailable(
      "missing",
      conversationId === void 0 ? "no captured transcript is available in this answer." : "no captured transcript is available for the selected conversation."
    );
  }
  const matches = parsed.filter(
    (line) => (conversationId === void 0 || line.conversationKey === conversationId) && (speaker === void 0 || line.speaker === speaker) && (range === void 0 || line.range === range) && (quote === void 0 || line.quote === quote)
  );
  if (matches.length === 0) {
    return unavailable("missing", "no transcript line matches the exact requested evidence.");
  }
  if (matches.length > 1) {
    const distinctConversations = new Set(matches.map((line) => line.conversationKey));
    if (!(conversationId !== void 0 && speaker === void 0 && range === void 0 && quote === void 0) || distinctConversations.size > 1) {
      return unavailable("ambiguous", "multiple transcript lines match; provide a speaker, time range or conversation to disambiguate.");
    }
  }
  const excerpts = [];
  for (const line of matches) {
    const link = safeLink(line.row["url"]);
    if (link === void 0) return unavailable("unsafe-link", "the returned link is not a safe Metaview app link.");
    excerpts.push({ speaker: line.speaker, range: line.range, quote: line.quote, link });
  }
  return { status: "available", text: excerpts.map(renderExcerpt).join("\n\n"), excerpts };
}
export {
  renderTranscriptAnswer
};
