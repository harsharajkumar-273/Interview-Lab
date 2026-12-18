# MAANG Interview Lab

An interview gym that behaves like the real thing: an AI interviewer that probes like a
senior engineer, a hidden test suite that judges your code in **Python, JavaScript, Java and
C++**, and a rubric scorecard with the exact failing cases and a drill plan.

Tests run locally. A live interviewer can send your transcript and code to the configured
model provider. Set `LLM_PROVIDER=mock` for offline practice with test-based feedback.

```bash
npm ci                        # install local UI and test runtime
node src/cli.js doctor        # what is wired up
node src/cli.js list          # 17 rounds across 5 interview types
node src/cli.js serve         # web UI at http://127.0.0.1:7373
```

---

## Amazon-style repository practice

Run `npm ci` with Node 20 or later, then `npm start`. Choose **Repo mocks** or
open [the repository library](http://127.0.0.1:7373/repos.html). These are
original exercises and a practice rubric. Amazon has no affiliation with the lab.

### React, Spring Boot and PostgreSQL

Open the [full-stack library](http://127.0.0.1:7373/repos.html?stack=postgres).
Each mock has a 90-minute practice budget, four incidents, six public checks
and eight hidden checks. Use practice mode for an untimed investigation.

| Repository | First reproduction |
|---|---|
| Merchant settlements | Switch sellers and compare the release amount with sale lines and refunds. |
| Carrier dispatch | Filter by depot, record a handoff and check which parcel changed. |
| Workshop waitlist | Cancel a confirmed booking and compare the roster with the audit trail. |

Use JDK 17, Maven, PostgreSQL server tools (tested on 18) and Chrome.
Put `initdb` and `postgres` on PATH or set `LAB_PG_BIN` to their directory.
The first build uses Maven to cache the JDBC and Spring dependencies.
The lab bundles React locally from `src/ui/main.jsx`.

1. Choose **Launch app**. Expand the request log in the app and compare it
   with **Database** and **Logs**. Each attempt gets a private PostgreSQL
   cluster on a random loopback port under `sessions/_spring/<attempt>/postgres`.
   Your existing PostgreSQL service is left alone.
2. **Rebuild** keeps the rows. **Reset data** archives the cluster in the
   attempt directory and reseeds a fresh one. Use it after changing fixtures.
3. **Run tests** starts a separate cluster and resets its schema per case.
   Browser checks run React in headless Chrome. A case can follow clicks
   with REST calls against the same rows. Adapt a public case in
   `tests/regression.json` and verify the change before submitting.
4. Run `npm run test:postgres` to check the starter, individual defects,
   reference repairs, concurrent submissions, rebuilds and reset. For standalone
   development, follow the README in each `assessments/pg-*/starter`.

### Spring Boot and H2

Open the [Spring Boot library](http://127.0.0.1:7373/repos.html?stack=spring).
These three independent Maven applications add nine defects and 36 checks.

| Mock | Time | What to reproduce |
| --- | --- | --- |
| Returns desk | 60 min | Compare a refund in the browser, its JSON response and the order ledger. |
| Picking console | 60 min | Open two tabs on the same bin. Submit a pick from each before refreshing. |
| Room scheduler | 75 min | Book overlapping and adjacent intervals. Check the resulting calendar and stored times. |

Install JDK 17 and Maven 3.9. The first Java run fetches the shared Spring dependencies
from Maven Central. Set `LAB_JAVA_HOME` for a custom JDK. The macOS runner uses
a restricted local JVM with a separate working directory, limited writes, and
outbound connections disabled. Use trusted practice code and inspect suggested
patches before running. Other platforms require a compatible JDK path and
`LAB_TRUST_LOCAL_JAVA=1` to enable native execution without the macOS restrictions.

1. Choose **Launch app**. The frontend runs against a real Spring server on a
   loopback port. Try the support ticket, then expand **Request log** or open
   **Logs** for server activity. **Open tab** lets you keep the app beside the editor.
2. Choose **Database** to inspect the first 100 rows per table. Each attempt has
   a file-backed H2 database in `sessions/_spring/<attempt>`. **Rebuild** recompiles
   the saved files and keeps the database. **Reset data** moves the previous
   database to a backup and restores seed rows. Use it after schema or seed edits.
   A running preview stops after 30 minutes without lab preview activity or at
   submission. Launch again to resume with the same data.
3. **Run tests** uses a separate in-memory H2 database reset per case. API cases
   issue real HTTP requests. Frontend checks execute the card or label formatter
   in QuickJS. The full page remains available for manual browser verification.
   Add JSON scenarios in `tests/regression.json` with **+ Test**. Use the terminal
   command `app` to build the preview or `invoke` with a scenario input.
4. Run `npm run test:spring` to verify starter failures, independent repairs,
   reference solutions, concurrent requests, database persistence and reset.
   Each `assessments/spring-*/starter` also runs separately with `mvn spring-boot:run`.
   Its `mvn test` suite intentionally starts with two failing API contracts.
   Changes made in the editor belong to the attempt and leave these originals intact.

### JavaScript mocks

Start with **Checkout pricing** for 45 minutes. Follow with **Inventory reservations**
for 60 minutes and **Marketplace storefront** for 75 minutes. The storefront has a
clickable preview. Inventory models concurrent workers as an ordered replay of
requests carrying observed versions. The ten projects contain 30 independent
defects and 126 automated checks.

1. Run the public tests with Cmd/Ctrl + Enter. Expand a failure and compare
   its inputs, expected value and actual output. Use the explorer to trace it.
2. Ask the assistant to explain a path or suggest a small patch. Review each
   suggestion, then apply or reject it. The assistant never writes files directly.
3. Use **+ Test** to adapt a sample in `tests/regression.json`. Enter a new input
   and expected result. Log values with `console.log`. Record the diagnosis
   and how you verified the change in **Notes**.
4. Check **Diff**, rerun tests and submit. Timed mocks keep counting while
   closed. When time runs out the last saved version is locked and graded on
   the next request. Practice mode permits overtime. **History** reopens the
   report, timeline, test evidence, diff and reference repairs.

The terminal supports `help`, `ls`, `cat`, `open`, `grep`, `test`, `test 2`,
`invoke <json>`, `git status`, `git diff` and `clear`. Commands operate on the
attempt snapshot. Code runs in fresh QuickJS WebAssembly contexts with relative
CommonJS imports, bounded memory and execution time. No host shell, network,
package installation or filesystem access is exposed to the mock. The
marketplace uses an in-process HTTP adapter. Existing classic rounds use their
own native-language runners.

### Scoring and privacy

Automated grading awards 35 points for repairs, 20 for preserving behavior,
10 for a new test that fails on the starter and passes on both your code and
the reference, and 5 for submitting a working repair on time. Optional independent
AI review evaluates root cause (15), verification of AI suggestions (10) and
patch quality (5). Scores are practice feedback, with no hiring prediction.

Asking a live assistant sends the practice files, public results and recent
conversation to the configured provider. Requesting review sends your patch,
notes, event history and results. Use `LLM_PROVIDER=mock npm start` to keep
these rounds offline with a basic guide and automatic grading only.

**From GitHub** uses a previously imported project's stored dossier to generate
a separate JavaScript exercise through your configured provider. It can make
two generation attempts. The original repository stays untouched. The lab
checks the reference, starter and individual defects before accepting the new
exercise. Generated contracts still warrant human review. Attempts and generated
exercises live under `sessions/_assessments` and `sessions/_challenges`.
The browser also caches unsaved edits locally for recovery.

Run `npm run test:repos` to check the exercises and runner. Run `npm test` to
include the classic scoring regression test.

## Why this exists

LeetCode-style single-function problems do not look like a MAANG loop. Project rounds give
you a half-built service and a ticket; design rounds give you a blank page and a latency
budget; behavioural rounds give you an interviewer who keeps asking "and then what?". This
lab covers all of it, and grades you the way a hiring committee would — with evidence.

The distinction that matters: **a plausible-looking solution fails here.** The suites assert
statistical properties (hashing uniformity, rollout rates), invariants under 8-thread
concurrency, idempotency, collision safety, and wall-clock budgets. Getting the happy path
right earns you maybe half the cases.

## What is in the box

| Round | Rounds | What it trains |
| --- | --- | --- |
| **Project / domain coding** | 5 | Multi-file services under a real contract: feature flags, rate limiting, comment threads, dedup pipelines, data repair |
| **DSA** | 3 | LRU cache, top-K streaming, sliding-window maximum — graded by tests *and* by a wall clock that catches O(n·k) |
| **System design** | 6 | **Entry level:** parking garage, to-do API, photo upload. **Mid/senior:** URL shortener, home timeline, multi-tenant rate limiter |
| **Behavioral** | 2 | Conflict and ownership; incidents, ambiguity and saying no |
| **AI-assisted debug** | 1 | A shipped regression, failing tests and an AI assistant you must use *deliberately* |

Every round is calibrated by seniority — **entry**, **mid** or **senior** — and the filter in
the UI lets you practise only at your level. The interviewer changes persona, the phase
guidance changes, the rubric weights change (entry weights framing and communication higher,
systems thinking lower), the hint penalty is gentler, and the hire threshold is lower. An
entry-level round is never graded against a staff-engineer bar.

Every classic coding round ships all four languages, with a starter scaffold that compiles and a
reference solution that passes 100% of its own cases in each language
(`node scripts/selftest.js` proves it: 36 reference runs, all green).

## Quickstart

```bash
# 1. provider (optional but recommended - see below)
cp .env.example .env      # then paste a key

# 2. check the environment
node src/cli.js doctor

# 3. pick a round and open a seat
node src/cli.js start feature-flag-service --lang python
```

`start` copies the starter into `sessions/<id>/workspace/`, opens the interview, and prints
the interviewer's opening question. Then either stay in the terminal:

```bash
node src/cli.js chat <session>          # REPL: /test /submit /hint /score /report /phase /quit
node src/cli.js test <session>          # run the visible sample cases (like the UI's Run)
node src/cli.js submit <session>        # full suite + verdict, records a submission
node src/cli.js hint <session>          # next hint (costs score)
node src/cli.js score <session>         # rubric scorecard + report.md
node src/cli.js report <session>        # the saved markdown report
```

…or use the web UI, which is the intended way for coding rounds:

```bash
node src/cli.js serve            # opens http://127.0.0.1:7373
```

The UI is a light, LeetCode-style practice workspace:

- **Problem list** (`#/`) — a table of every problem with status, round, level, case count,
  time budget and your last verdict. Solved rows carry a ✓, attempts a ◔. Filter by round,
  level or **company**, sort any column (title, round, level, cases, time, status) and search
  title, tag or company.
- **Problem page** (`#/p/<task-id>`) — the parts you expect from a judge:
  - left pane: **Description** (the brief the interviewer uses), **Test cases** and
    **Submissions**;
  - right pane: a **syntax-highlighted editor** with line numbers and file tabs, a **Run** /
    **Submit** pair, and the results panel with a verdict bar (cases, weight, wall time, peak
    memory), a Test Results tab and a Console tab — every case row expands to show input,
    expected value, why it failed, its stdout and its duration;
  - a **Review** tab holding the interviewer: opening question, chat, hints and the scorecard.
- **Custom input.** The Test cases tab takes your own case in the same shape as a sample
  (`{ "op", "args" }` for one call, `{ "steps": [...] }` for a sequence) and runs just that.
  Add `"expect"` to check a value, leave it out and the harness hands back the output instead.
- **Submission history.** Every Submit stores the exact code you sent. Click a submission to
  see it highlighted, diffed against the one before it, or load it back into the editor to
  re-run it.
- **Run vs Submit.** *Run* executes only the visible sample cases, prints their stdout and
  never counts as a submission. *Submit* runs the full suite (samples + hidden cases), records
  the attempt (verdict, cases, wall time, peak memory, code), updates the problem's status and
  reports `Accepted` or the first failing case. *Run custom case* executes one case of your
  own. A language switch and *New attempt* each get their own session per problem + language,
  so history stays comparable.

Design and behavioral rounds open a conversation. The debugging round includes the editor and test runner.

Deep links work, so `#/p/lru-cache`, `#/repo/lru-cache` and `#/session/<id>` are shareable and
the back button behaves.

## Your own projects (GitHub import)

The strongest interview material you have is the code you already wrote. Connect GitHub and the
lab turns a repository into a **project deep-dive round**: it reads the repo, prepares questions
from your actual code, and interviews you about it.

```bash
# .env
GITHUB_TOKEN=ghp_...        # read-only `repo` scope; needed for private repos
GITHUB_USER=your-handle     # optional: public-only browsing without a token
GITHUB_INCLUDE_PRIVATE=0    # optional: 1 to list private repos by default
```

Then **＋ Import from GitHub** on the problem list, tick the repositories, and import. Each
import:

1. **Reads the repository** - metadata, directory structure, README, dependency manifests
   (`package.json`, `requirements.txt`, `go.mod`, `pom.xml`, `Dockerfile`, CI workflows…), the
   entry-point source files a senior reviewer would open first, and your recent commit subjects.
   Build output, lockfiles, tests and generated files are skipped; the dossier is capped at 26 KB.
2. **Analyses it with the model** and writes `imports/<id>/spec.md` (the interviewer's brief) and
   `brief.md` (what it will push on), plus two prepared questions per phase - *pitch,
   architecture, hardest problem, scale and failure, craft, reflection*. Questions name real files,
   dependencies and commits. If the model is unavailable the dossier still drives a deterministic
   set of questions, clearly labelled offline.
3. **Appears under "Your projects"** in the problem list. Opening it starts a conversation-only
   session - no editor - where the interviewer has read your code and will not accept a claim the
   dossier contradicts.

Privacy: the token stays in `.env` on your machine and never reaches the model. Only the dossier
excerpts (README, manifests, up to nine source files, commit subjects) are sent to your model
provider for analysis, and the import panel says so before you click. `imports/` is local; delete a
project from the same panel to remove it.

Scorecards for this round read *correctness* as fidelity to your own code: if you describe
behaviour the repository does not contain, or cannot explain a file you wrote, that costs you
points no matter how impressive the project sounds.

## Providers

The interviewer and the scorecard need a model. Everything else — tasks, the test harness,
reports, scoring from test results — works without one.

| Setting | Meaning |
| --- | --- |
| `LLM_PROVIDER` | `gemini` (default), `openai`, `anthropic`, `mistral`, `mock` |
| `GOOGLE_API_KEY` / `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` / `MISTRAL_API_KEY` | the key for the provider |
| `LLM_MODEL`, `LLM_MODEL_FAST`, `LLM_MODEL_STRONG` | override models |

Levels are data, not code: `level` in `task.json` (`entry` / `mid` / `senior`), per-level
weights in `config/default.json → rubric.byLevel`, per-level verdict thresholds and hint
penalties in `interview.levelCalibration`.

Details worth knowing:

- **Fallback chains.** Each tier tries a list of models in order (configured in
  `config/default.json`), skips models that are retired, and degrades to a cheaper model when
  a quota is exhausted. A 429 mid-interview does not end the session.
- **Offline mode.** With no key, the interviewer replies from a deterministic script and
  scoring falls back to test-derived numbers, clearly labelled as offline. Nothing crashes.
- **Call pacing.** Requests are spaced (`llm.minIntervalMs`) so a practice session never
  self-inflicts a rate limit.
- **Scoring retries.** The scorecard is the one call you cannot redo cheaply, so it tries the
  strong tier, then downgrades to the fast tier twice before it admits the model is
  unreachable — and only then falls back to an explicitly unscored card.

## How grading works

Two independent signals, deliberately kept apart:

1. **Tests** — the hidden suite runs in the language you chose, with per-case timeouts and
   streaming results, so a deadlock is reported as a `timeout` on the case that hung rather
   than as a hung session.
2. **Rubric** — six weighted dimensions (problem framing, correctness, code quality, systems
   thinking, testing discipline, communication), each 1–5, scored by a model from the
   transcript *and* your code.

Integrity rule: the model may be **harsher** than the tests on `correctness`, never kinder.
A scorecard cannot claim 5/5 correctness while cases are failing. The verdict
(Strong Hire / Hire / Lean Hire / No Hire) is computed from your weights, not asserted by
the model.

Every report lands in `sessions/<id>/report.md`, alongside the full `transcript.jsonl`.

## Adding your own rounds

`tasks/` is content, not code. Run `node src/cli.js list` and any new directory appears.
The contract — manifest fields, the `dispatch` convention per language, the case DSL
(`call` / `steps` / `concurrency` / `aggregate`), shape assertions, captures and statistical
asserts — is in [TASK_AUTHORING.md](TASK_AUTHORING.md), with
`tasks/project/feature-flag-service/` as the worked example.

Every task must pass its own suite:

```bash
node scripts/selftest.js --task my-task     # reference solutions must pass in all four languages
```

## Layout

```text
src/core/       config, task catalog, session store, multi-language runner
src/llm/        provider adapters (gemini, openai, anthropic, mistral, mock), retries, fallback chains
src/interview/  phase machine, prompts, rubric scoring, report rendering
src/server.js   loopback HTTP API + static UI (no framework)
src/cli.js      the terminal surface
harness/        one generic driver per language + the shared JSON contract
tasks/          the rounds themselves
public/         the web UI (no build step, no CDN)
scripts/        selftest.js (content gate), ghtest.js (GitHub import against a fake API) and
                uismoke.js (headless UI boot against the API:
                problem table, editor, Run/Submit verdicts, case detail, Review tab, accept flow)
```

The drivers are the interesting part: `harness/drivers/{python,js,java,cpp}` each implement
the same case DSL, so one `cases.json` means the same thing in four languages, including
thread barriers for concurrency, statistical assertions for hashing, and dotted-path
captures for multi-step proofs.

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| `offline interviewer` pill | No API key. Add one to `.env`, then `node src/cli.js doctor`. |
| Interviewer replies but scores say "scored offline" | The strong-tier model failed (quota/retired). Check `doctor --probe`; add a model to `llm.fallbacks`. |
| `missing toolchains` | The language you picked is not installed. `python3`, `node`, `javac`+`java`, or `clang++`/`g++`. |
| A case reports `timeout` | Deadlock, infinite loop, or an O(n·k) solution on a big input. That is the grade, not a bug. |
| Java/C++ build fails on your code | Read the compile output in the results panel; it is the raw compiler message. |
| The UI looks wrong after an edit | `node scripts/uismoke.js` boots the real front end against the API and reports what it rendered. |

## Notes

- The HTTP server binds to `127.0.0.1` only and runs your code as your user. It is a
  practice tool, not a sandbox — treat tasks from others as code you would run locally.
- `sessions/` and `.cache/` are local and gitignored.
- Interrupting an interview never loses state: every turn is appended to
  `transcript.jsonl` before the next one starts.
