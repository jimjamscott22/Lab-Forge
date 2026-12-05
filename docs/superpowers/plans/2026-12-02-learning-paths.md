# Learning Paths Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship ordered learning paths, with progress derived from attempts, so a learner can "complete a path". That is the remaining half of the Milestone 2 acceptance check; attempt history covered the "retry" half.

**Architecture:**
- **Content and seeding.** Paths are bundled content, like challenges: JSON files under `src-tauri/content/paths/`, seeded by `(slug, version)` into two new tables.
- **Steps point at challenge slugs.** A path step references a challenge by **slug**, not by row id, so shipping a new challenge version never breaks a path.
- **Progress is computed, never stored.** A step counts as done when any attempt on any version of its challenge is completed. No new progress tables means nothing to drift or migrate.
- **UI.** A new Paths view lists each path, and the selected path shows its steps in order with a status for each.
- **Content.** Adds a second beginner exercise so the first path has two steps.

**Tech Stack:** Tauri 2, Rust + SQLx (SQLite, migrations), React 19 + TypeScript, Vitest + Testing Library.

**Spec:** `docs/ROADMAP.md`, Milestone 2:
- deliverable: "ordered learning paths"
- acceptance: "complete a path and retry an exercise with its previous attempt intact"
- includes: "`tools` and `learning_paths` (+ ordered steps) tables … more bundled content"

`docs/LabForge-Desktop-Design-Report.docx`, data model: "Tool and learning path — Later content records hold official references, related exercises, and explicitly ordered challenge IDs." Rules that must keep holding are in `docs/ARCHITECTURE.md` and `docs/SECURITY.md`.

**Out of scope:** the `tools` table and Tool Explorer get their own plan. They share no code with paths, and each produces working software on its own.

## Global Constraints

- **Content is versioned like challenges.** Seed by `(slug, version)`, never edit a seeded version in place, and authors bump `version` when they change a file. The library shows only the newest version of each slug.
- **Slugs and keys:** 1–64 chars, `[a-z0-9-]`, checked by `is_valid_key` in Rust and by a `CHECK` in SQL.
- **New schema goes in a new migration, `0002_learning_paths.sql`.** `0001_init.sql` is never edited. Every reference has an explicit `ON DELETE`.
- **Each layer keeps its own job:** commands stay thin, rules live in `services`, and SQL lives in `repositories` as string literals.
- **Every new command touches five places:** `COMMAND_NAMES`, `lib.rs`, `build.rs`, `capabilities/default.json` and `src/api/client.ts`.
- **Errors use the existing variants.** An unknown path is `AppError::NotFound("Learning path")`. Bad bundled content is `AppError::Content(..)`, which fails startup loudly, the same way bad challenges do.
- **Paths do not lock steps.** The order is a recommendation: every step can be started at any time, and the UI marks the first unfinished step "Next up". Milestone 2 asks for *ordered* paths, not gated ones; gating is the prerequisites feature, which is not scheduled.
- **UI rules:** no inline `style` attributes. Button `aria-label`s name the step's challenge, following the Dashboard and History pattern.
- **Bundled content is safe.** It uses fictional hosts on private addresses and the `.test` domain (SECURITY.md), and stays defensive and diagnostic: no attack steps.

## Review Focus

1. **A path step's challenge gets a new version.** The step keeps working, starts the newest version, and still counts as done if the learner completed the old version. — Task 3 `path_progress_counts_a_completed_older_version`.
2. **A path that names a challenge that does not exist** stops seeding with a `Content` error naming the path and the slug. It must not seed a broken path silently. — Task 2 `seeding_rejects_a_path_with_an_unknown_challenge`.
3. **Retrying a step that is already done** keeps the step and the path complete while the new attempt is in progress. — Task 3 `a_retry_does_not_undo_path_progress`.
4. **A stale or unknown path id** returns `not_found`, and the view shows the message with Try again, not a blank pane. — Task 3 `unknown_path_is_not_found`, Task 4 `shows the error when a path cannot load`.
5. **A step that already has an open attempt** offers Resume instead of hitting the "already in progress" conflict. This includes a completed step that is being retried, where Review must open the completed attempt, not the open retry. — Task 4 `offers Resume for a step with an open attempt` and `offers Resume, not Start again, for a completed step with an open retry`.

---

### Task 1: Second bundled exercise — TCP handshake and a refused port

**Files:**
- Create: `src-tauri/content/tcp-handshake-refused.json`
- Modify: `src-tauri/src/content/mod.rs` (`BUNDLED_FILES`)
- Modify: `src-tauri/src/services/challenges.rs` and `src-tauri/src/services/attempts.rs` tests (stop assuming a single bundled challenge)

**Interfaces:**
- Produces: bundled challenge slug `tcp-handshake-refused`, version 1. Task 2's path content references it.

**Content, pinned:**
- **Challenge fields:**
  - `title` "Read a TCP handshake and a refused connection"
  - `difficulty` `beginner`
- **Steps, in order:**
  - `identify-handshake` (task): find the three packets that open the connection to port 443.
  - `find-refusal` (task): find the attempt to port 8080 and the host's reply.
  - `refusal-check` (check): exactly one correct choice, explained below.
  - `write-finding` (note)
- **Evidence:** one `packet_summary`, `evidenceKey` `tcp-capture`, client `10.20.0.15` and server `10.20.0.30` (named `lab-web.example.test` in the objectives). Packets, in this order:
  1. SYN to :443
  2. SYN, ACK back
  3. ACK
  4. a TLS Client Hello
  5. SYN to :8080
  6. RST, ACK back from :8080
- **The check:** the correct choice is "Packet 6 answers the SYN to port 8080 with RST, ACK", and it is listed **first**, as in `dns-timeout-retry.json`. The `finish` helper in the attempts tests picks `choices[0]`, and Task 3 relies on it. The three wrong choices each get an explanation, matching the style of `dns-timeout-retry.json`.
- Write the prose in the same voice and length as `dns-timeout-retry.json`, and give every step at least one hint.

- [ ] **Step 1: Write the failing tests.** In `services/challenges.rs` tests:
  - Change `seeding_twice_does_not_duplicate` to expect `2`, then `0`.
  - Add `bundled_content_includes_the_tcp_exercise`: load `content::bundled_challenges()` and assert one has slug `tcp-handshake-refused`, 4 steps with kinds `[Task, Task, Check, Note]`, and exactly one correct choice.
- [ ] **Step 2: Run `cd src-tauri && cargo test bundled_content seeding_twice`.** Expected: FAIL, because only one challenge is bundled.
- [ ] **Step 3: Add the JSON file and register it in `BUNDLED_FILES`.** The existing `bundled_content_parses_and_validates` now validates it too.
- [ ] **Step 4: Fix tests that pick `list(..)[0]`.** Add a test helper `async fn bundled_id(pool: &SqlitePool, slug: &str) -> i64` in `services/challenges.rs` tests (make it `pub(crate)` under `#[cfg(test)]` so `attempts.rs` tests can use it). Then:
  - In `attempts.rs`, `setup()` returns `bundled_id(pool, "dns-timeout-retry")`.
  - `new_bundled_version_keeps_the_definition_saved_attempts_use` asserts on the DNS entry by slug instead of index 0, and expects `library.len() == 2`.
- [ ] **Step 5: Run `cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test`.** Expected: all pass.
- [ ] **Step 6: Commit** `feat: add TCP handshake exercise`.

---

### Task 2: Path schema, content and seeding

**Files:**
- Create: `src-tauri/migrations/0002_learning_paths.sql`
- Create: `src-tauri/content/paths/network-troubleshooting-basics.json`
- Create: `src-tauri/src/models/path.rs`, `src-tauri/src/repositories/paths.rs`, `src-tauri/src/services/paths.rs`
- Modify: `src-tauri/src/models/mod.rs`, `repositories/mod.rs`, `services/mod.rs`, `content/mod.rs`, `lib.rs` (call the seeder at startup), `database/mod.rs` test (expected tables)

**Schema** (`0002_learning_paths.sql`):

```sql
CREATE TABLE learning_paths (
    id         INTEGER PRIMARY KEY,
    slug       TEXT    NOT NULL CHECK (length(slug) BETWEEN 1 AND 64 AND slug NOT GLOB '*[^a-z0-9-]*'),
    version    INTEGER NOT NULL CHECK (version >= 1),
    title      TEXT    NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
    summary    TEXT    NOT NULL CHECK (length(summary) BETWEEN 1 AND 500),
    created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (slug, version)
);
-- Steps point at a challenge *slug* so new challenge versions never break a path.
-- No FK: challenges are unique by (slug, version), not slug; seeding validates the slug.
CREATE TABLE learning_path_steps (
    path_id        INTEGER NOT NULL REFERENCES learning_paths (id) ON DELETE CASCADE,
    position       INTEGER NOT NULL CHECK (position >= 1),
    challenge_slug TEXT    NOT NULL CHECK (length(challenge_slug) BETWEEN 1 AND 64 AND challenge_slug NOT GLOB '*[^a-z0-9-]*'),
    PRIMARY KEY (path_id, position),
    UNIQUE (path_id, challenge_slug)
) WITHOUT ROWID;
```

**Content file shape** (camelCase, `deny_unknown_fields`):
`{ "slug": "network-troubleshooting-basics", "version": 1, "title": "Network troubleshooting basics", "summary": "…", "challenges": ["dns-timeout-retry", "tcp-handshake-refused"] }`

**Interfaces:**
- Consumes: `services::validation::is_valid_key`, the `repositories::challenges` pattern, and the Task 1 slug.
- Produces:
  - `models::path::BundledPath { slug: String, version: i64, title: String, summary: String, challenges: Vec<String> }` (Deserialize).
  - `content::bundled_paths() -> AppResult<Vec<BundledPath>>`, a separate `BUNDLED_PATH_FILES` list.
  - `services::paths::validate_path(path: &BundledPath, known_slugs: &[String]) -> AppResult<()>`. Rules:
    - the path's own slug is valid and its `version >= 1`
    - title is 1–120 chars and summary is 1–500 (trimmed)
    - it lists 1–`MAX_PATH_STEPS` (= 20) challenges
    - every listed slug is valid, unique within the path, and present in `known_slugs`

    Failures are `AppError::Content(format!("path {slug}: {reason}"))`.
  - `services::paths::seed_bundled(pool: &SqlitePool) -> AppResult<usize>`: same shape as `services::challenges::seed_bundled`. Positions are 1-based, in file order. `known_slugs` is every distinct `challenges.slug`. It must run after challenge seeding, so `lib.rs` calls it right after `services::challenges::seed_bundled`.
  - `repositories::paths::{find_id(conn, slug, version) -> AppResult<Option<i64>>, insert(conn, path: &BundledPath) -> AppResult<i64>}`. `insert` writes the path row and its step rows.

- [ ] **Step 1: Write the failing tests** in `services/paths.rs` (use `fresh()`, then `challenges::seed_bundled` first):
  - `bundled_paths_parse_and_validate`: every bundled path passes `validate_path` against the bundled challenge slugs.
  - `seeding_paths_twice_does_not_duplicate`: returns `1`, then `0`. Then `SELECT challenge_slug FROM learning_path_steps ORDER BY position` returns `["dns-timeout-retry", "tcp-handshake-refused"]`.
  - `seeding_rejects_a_path_with_an_unknown_challenge`: `validate_path` with `challenges: ["no-such-exercise"]` returns `Err(AppError::Content(m))`, and `m` contains both `network-troubleshooting-basics` and `no-such-exercise`.
  - `validate_path_rejects_empty_and_duplicate_steps`: empty `challenges`, and `["dns-timeout-retry", "dns-timeout-retry"]`, each return `Content`.

  In `database/mod.rs`, add `learning_paths` and `learning_path_steps` to the expected tables.
- [ ] **Step 2: Run `cargo test paths fresh_database`.** Expected: compile errors or FAIL (missing module and tables).
- [ ] **Step 3: Implement** the migration, the model, `bundled_paths`, the repository functions, `validate_path` and `seed_bundled` as described above. Then wire `seed_bundled` into `lib.rs` after challenge seeding.
- [ ] **Step 4: Run `cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test`.** Expected: all pass, including `reopening_an_existing_database_is_a_no_op`.
- [ ] **Step 5: Commit** `feat: add learning path schema, content and seeding`.

---

### Task 3: Path progress and the `list_paths` / `get_path` commands

**Files:**
- Modify: `src-tauri/src/models/path.rs`, `repositories/paths.rs`, `services/paths.rs`, `commands/mod.rs`, `lib.rs`, `build.rs`, `capabilities/default.json`

**Interfaces:**
- Consumes: Task 2's tables and seeder, `models::challenge::{Difficulty, AttemptStatus}`.
- Produces (all `Serialize`, `rename_all = "camelCase"`):
  - `PathStepStatus` enum, values `not_started | in_progress | completed`, serialized `snake_case`.
  - `PathStep`:
    - `position: i64`, `challenge_slug: String`
    - `challenge_id: i64`: the **newest** version's id
    - `challenge_title: String`, `difficulty: Difficulty`
    - `status: PathStepStatus`
    - `open_attempt_id: Option<i64>`: the `in_progress` attempt on any version of the slug, if one exists
    - `last_completed_attempt_id: Option<i64>`: the most recently completed attempt on any version of the slug

    Keep these two separate from `status`. A completed step can also have an open retry, and the UI must offer Resume for it, not Review or Start again.
  - `PathSummary { id, slug, title, summary, steps_total: i64, steps_completed: i64 }`
  - `PathDetail { id, slug, title, summary, steps: Vec<PathStep>, completed: bool, next_position: Option<i64> }`
  - `services::paths::list(pool) -> AppResult<Vec<PathSummary>>`: newest version of each path slug, ordered by title.
  - `services::paths::get(pool, path_id: i64) -> AppResult<PathDetail>`, which returns `NotFound("Learning path")` for an unknown id.
  - Commands `list_paths()` and `get_path(path_id: i64)`, plus permissions `allow-list-paths` and `allow-get-path`.

**Step status rule** (one query in `repositories::paths::steps_with_progress`, per step slug):
- `completed`: any attempt on any version of the slug has `status = 'completed'`.
- `in_progress`: otherwise, an `in_progress` attempt exists.
- `not_started`: otherwise.

`completed` on the detail is true when every step is `completed`. `next_position` is the first step that is not `completed`, or `None`.

- [ ] **Step 1: Write the failing tests** in `services/paths.rs` (seed challenges, then paths; drive attempts with `services::attempts` and the `finish` approach from its tests; lift `finish` into a `pub(crate)` `#[cfg(test)]` helper in `attempts.rs`):
  - `new_path_has_no_progress`: `get` shows 2 steps `[NotStarted, NotStarted]`, `completed == false` and `next_position == Some(1)`. `list` shows `steps_completed == 0` and `steps_total == 2`.
  - `completing_every_step_completes_the_path`: start and finish both challenges. `get` then shows both steps `Completed`, `completed == true` and `next_position == None`, and `list` shows `steps_completed == 2`.
  - `an_open_attempt_marks_the_step_in_progress`: start step 2's challenge without finishing it. Step 2 is `InProgress`, `open_attempt_id` is that attempt, `last_completed_attempt_id` is `None`, and `next_position == Some(1)`.
  - `a_retry_does_not_undo_path_progress`: finish step 1, then start it again. Step 1 is still `Completed`. Its `open_attempt_id` is the new attempt, and its `last_completed_attempt_id` is the first one.
  - `path_progress_counts_a_completed_older_version`: finish DNS v1, then insert DNS v2 the way `new_bundled_version_keeps_the_definition_saved_attempts_use` does. Step 1 is `Completed`, and its `challenge_id` is the v2 id.
  - `unknown_path_is_not_found`: `get(pool, 9_999)` returns `Err(AppError::NotFound("Learning path"))`.
- [ ] **Step 2: Run `cargo test services::paths`.** Expected: compile errors (`get` / `list` are missing).
- [ ] **Step 3: Implement** the models, `steps_with_progress`, `list` and `get`.
- [ ] **Step 4: Register the commands.** Add the names to `COMMAND_NAMES` first and watch `commands_are_registered_manifested_and_granted_consistently` fail. Then add them to `lib.rs`, `build.rs` and `capabilities/default.json`.
- [ ] **Step 5: Run `cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test`.** Expected: all pass.
- [ ] **Step 6: Commit** `feat: add learning path progress and commands`.

---

### Task 4: Paths view, nav and docs

**Files:**
- Modify: `src/api/types.ts`, `src/api/client.ts`, `src/api/client.test.ts`, `src/test/fixtures.ts`, `src/App.tsx`
- Create: `src/views/Paths.tsx`, `src/views/Paths.test.tsx`
- Modify: `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, `README.md`

**Interfaces:**
- Consumes: the `list_paths` and `get_path` commands (Task 3). The TS types mirror the Rust ones: `PathStepStatus`, `PathStep`, `PathSummary` and `PathDetail`.
- Produces:
  - `api.listPaths(): Promise<PathSummary[]>`
  - `api.getPath(pathId: number): Promise<PathDetail>`
  - fixtures `pathSummary(over?)` and `pathDetail(over?)`
  - `Route` gains `{ name: "paths"; pathId?: number }`
  - nav item "Paths", placed after "Challenges"
  - `export function Paths({ pathId, navigate }: { pathId?: number; navigate: (route: Route) => void })`

**View behavior:**
- **The list.** Each path shows its title, summary, and "N of M steps done".
- **Opening a path.** Selecting one navigates to `{ name: "paths", pathId }`. The view is keyed by `pathId`, like History, so it never shows the previous path while loading.
- **The detail.** Shows the steps as an ordered list (`<ol>`), each with:
  - its challenge title and difficulty
  - a status in text: "Not started", "In progress" or "Done"
  - "Next up" on the `nextPosition` step
- **Step actions.** These follow the attempt ids, not `status`:
  - If `openAttemptId` is set: **Resume** navigates to it. There is no Start or Start again, because the backend allows only one open attempt per challenge.
  - Otherwise: **Start** (`not_started`) or **Start again** (`completed`) calls `api.startAttempt(challengeId)`, then navigates to the new attempt.
  - If `lastCompletedAttemptId` is set: **Review** navigates to it.
  - A start error shows in a `role="alert"` next to that step.
- **Completed paths.** Show the heading "Path complete".

- [ ] **Step 1: Write the failing tests.** In `client.test.ts`: `listPaths and getPath send the right commands` (`["list_paths", {}]`, `["get_path", { pathId: 2 }]`). In `Paths.test.tsx` (mock `api` as History.test does):
  - `lists paths with progress and opens one`: shows "1 of 2 steps done", and clicking the path's button navigates to `{ name: "paths", pathId: 1 }`.
  - `shows ordered steps with status text and Next up`: the detail has steps `[completed, not_started]`. Two `listitem`s inside the `list`, in order, with "Done" and "Not started", and "Next up" inside the second.
  - `starts the next step and opens the attempt`: **Start** on step 2 calls `startAttempt(2)` and navigates to `{ name: "attempt", attemptId: 30 }`.
  - `offers Resume for a step with an open attempt`: an `in_progress` step with `openAttemptId: 12`. **Resume** navigates to attempt 12, and `startAttempt` is not called.
  - `offers Resume, not Start again, for a completed step with an open retry`: a `completed` step with `openAttemptId: 14` and `lastCompletedAttemptId: 9`. It shows **Resume**, which goes to attempt 14, and **Review**, which goes to attempt 9. **Start again** is absent.
  - `announces a completed path`: `completed: true` shows the heading "Path complete", with no "Next up".
  - `shows the error when a path cannot load`: queue `getPath.mockRejectedValueOnce` twice (persistent `mockRejectedValue` trips Vitest 5; see the attempt-history ledger). The alert shows the message, and **Try again** reloads.
- [ ] **Step 2: Run `pnpm test src/views/Paths.test.tsx src/api/client.test.ts`.** Expected: FAIL, because `./Paths` can't be resolved.
- [ ] **Step 3: Implement** the types, client, fixtures, `Paths.tsx`, the route and the nav entry. Reuse `difficultyLabel` from `src/lib/format.ts` and the secondary-button classes from `History.tsx`.
- [ ] **Step 4: Update the docs.**
  - ARCHITECTURE: add the data model lines for `learning_paths` 1--* `learning_path_steps (position, challenge_slug)`. Add the rule "path progress is derived from attempts, never stored". Add `list_paths` and `get_path` to the IPC list. The shell becomes five views.
  - ROADMAP M2 "Delivered": learning paths, plus the TCP exercise.
  - README: drop "one bundled exercise" from the status line, and add a "Try the path check" list: open **Paths**, finish both exercises, and see "Path complete".
- [ ] **Step 5: Run `pnpm typecheck && pnpm test && pnpm build && (cd src-tauri && cargo test)`.** Expected: all pass.
- [ ] **Step 6: Manual acceptance in the native app.** Run `LABFORGE_DATA_DIR=/tmp/labforge-paths pnpm tauri dev`. Open **Paths**, finish both exercises from the path, quit and relaunch. Expected: the path still shows "Path complete" and 2 of 2. If no desktop session is available, record that in the ledger as a ruling and tell the user.
- [ ] **Step 7: Commit** `feat: add learning paths view`.
