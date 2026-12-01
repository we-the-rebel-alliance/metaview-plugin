// Every test run gets its own data root, so the plugin's event log never reaches the machine's real one. The contract's
// account recorder and `register` both write to `$XDG_DATA_HOME/opencode/plugin-data/<name>/events.jsonl` unless the
// host gives a path, and the tests read the account events back from there.
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const data = mkdtempSync(join(tmpdir(), "metaview-plugin-data-"))
process.env["XDG_DATA_HOME"] = data
process.once("exit", () => rmSync(data, { recursive: true, force: true }))
