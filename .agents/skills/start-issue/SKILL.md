---
name: start-issue
description: Start and finish one GitHub issue of this repo end to end. Claims the issue (assigns it to the logged-in gh user), makes a git worktree from develop, plans, implements, tests and opens a PR into develop. Use when the user says "start issue 52", "pick up #52", "work on issue #52", "start task 52" or runs /start-issue.
argument-hint: <issue number, e.g. 52 or #52>
---

# start-issue

You implement ONE GitHub issue, from claim to pull request.
Do the steps in order. Do not skip a step. Do not ask the user for approval, except in a STOP case. A question about a gap in the issue (step 5), or about a BLOCKED report of the implementer (step 6), is allowed.

## Fixed values

- Repo: `Winandvdb/koejon`. Its default branch is `develop`, so `Closes #<N>` closes the issue when the PR merges.
- Base branch: `develop` (PRs go into `develop`, never `main`)
- Main checkout: the directory that contains `AGENTS.md`. Call it `<REPO>` (an absolute path).

## STOP cases

When one of these is true, stop. Tell the user what you found. Do not change anything more.

- No issue number was given and the user did not choose one (see step 0).
- The issue does not exist, or it is closed.
- The issue is assigned to a different user than you (step 2).
- A branch or an open PR for this issue already exists (step 2).
- A dependency is not finished (step 2).
- `gh` is not logged in.

## Tool notes

- `gh` and `npm ci` need the network. If a command fails with a TLS, certificate or "Forbidden" error inside a sandbox, run it again outside the sandbox.
- Replace every `<...>` placeholder with the real value before you run a command.
- Older issues start with a line `Backlog: task-<T>` and can name other work as `task-<T>`. The backlog is gone. To find the issue for `task-<T>`: `gh issue list --repo Winandvdb/koejon --state all --search '"Backlog: task-<T>" in:body'`.

---

## Step 0: Get the issue number

The argument is a number (`52`) or `#52`. Use only the number: `<N>`.

If there is no argument, run this and show the result to the user. Ask which issue to start. Then STOP until they answer.

```bash
gh issue list --repo Winandvdb/koejon --state open --search "no:assignee" --json number,title,labels \
  --jq '.[] | "#\(.number) [\([.labels[].name] | map(select(startswith("priority"))) | join(""))] \(.title)"'
```

## Step 1: Preflight (in `<REPO>`)

```bash
cd <REPO>
gh auth status
gh api user --jq .login          # this is <ME>
git fetch origin
git status --porcelain           # save this output: it is <BASELINE>
```

`<BASELINE>` lists the changes that were already in `<REPO>` before you started. You use it in step 9.

Read `<REPO>/AGENTS.md`. It has the code map, commands and rules.

## Step 2: Read the issue and check that it is free

```bash
gh issue view <N> --repo Winandvdb/koejon \
  --json title,state,labels,assignees,body,closedByPullRequestsReferences
```

Note: title, labels, priority label, description and acceptance criteria (the `- [ ]` list under `### Acceptance criteria`).

- `state` is `CLOSED` → STOP.
- `assignees` has a login that is not `<ME>` → STOP. Someone else works on it.
- `closedByPullRequestsReferences` is not empty → STOP. A PR for this issue already exists.
- Check for an open PR that names the issue but does not close it (for example a draft):

  ```bash
  gh pr list --repo Winandvdb/koejon --state open --json number,title,body,headRefName \
    --jq '.[] | select((.title + " " + .body) | test("#<N>\\b")) | "#\(.number) \(.headRefName) \(.title)"'
  ```

  Read each result. If a PR works on this issue → STOP. A PR that only mentions the issue (for example `Related to #<N>`) is no reason to stop.
- Check for an existing branch:

  ```bash
  git ls-remote --heads origin "*/<N>-*"
  ```

  Any output → STOP. A session already started this issue.

- Dependencies: each line `Depends on #<D>` in the body. For each `<D>`:

  ```bash
  gh issue view <D> --repo Winandvdb/koejon --json state --jq .state
  ```

  The output must be `CLOSED`. If it is not → STOP. The dependency is not merged yet.

## Step 3: Claim the issue (always)

```bash
gh issue edit <N> --repo Winandvdb/koejon --add-assignee @me
gh issue view <N> --repo Winandvdb/koejon --json assignees --jq '[.assignees[].login]'
```

The second command must show `<ME>`. If it does not, try the first command once more. If it still fails → STOP.

## Step 4: Make the worktree

Make the names:

- `<SLUG>`: 2 to 5 words from the title, lower case, joined with `-`. Example: `trick-rollback`.
- `<BRANCH>`: `fix/<N>-<SLUG>` if the issue has label `bug`, else `feature/<N>-<SLUG>`.
- `<WT>`: the absolute path `<REPO>/.worktrees/<N>`. It is inside the repo folder, so sandboxed commands can write there. `.worktrees/` is in `.gitignore`.

```bash
cd <REPO>
git check-ignore -q .worktrees/x || echo "NOT IGNORED"
```

If this prints `NOT IGNORED`, add the line `.worktrees/` to `<REPO>/.gitignore` before you continue. Do not commit that change in `<REPO>`. Tell the user about it in step 10.

```bash
git fetch origin
git worktree add --no-track -b <BRANCH> <WT> origin/develop
cd <WT>
git push -u origin <BRANCH>
npm ci
```

Fetch again here, even if step 1 fetched: a run that stopped and resumed would branch from an old `develop`.
`--no-track` is required: the branch must not track `origin/develop`.
The push makes the branch visible to other sessions (see the step 2 check).

**From now on, work only inside `<WT>`.** Every file you read or edit must be under `<WT>`. Every command runs in `<WT>`. Do not edit files in `<REPO>`.

- File paths: always use the full path that starts with `<WT>/`. Example: `<WT>/src/lib/quotes.ts`, not `<REPO>/src/lib/quotes.ts` and not `src/lib/quotes.ts`.
- Before every `git commit`, run the **checkout check**:

  ```bash
  cd <WT>
  git rev-parse --show-toplevel    # must print <WT>
  git branch --show-current        # must print <BRANCH>
  ```

  If one of them prints something else, do not commit. Run `cd <WT>` and check again.

## Step 5: Understand and plan

1. Read the issue comments: `gh issue view <N> --repo Winandvdb/koejon --comments`.
2. Choose the path. Use the first row that is true:

   | Situation | Path |
   |---|---|
   | Spike (label `question`) | Direct |
   | The `orchestrate` skill or its agents (`issue-implementer`, `adversarial-reviewer`) are not available. They are user-level, not in this repo | Direct |
   | Small: 1 to 3 files, a clear cause or a pattern to copy, no design choice | Direct |
   | All other issues | Orchestrated |

3. **Direct path:** use the code map in `AGENTS.md` to find the files. Read them. Read the tests in `tests/` for the same area. **Orchestrated path:** do "Orchestrated path: plan" below.
4. Write a short plan: numbered steps, and for each step how you check it. Map every acceptance criterion to a step. Keep the plan: it goes in the PR body in step 9.

### Orchestrated path: plan

Load the `orchestrate` skill. Use only its phases 2, 5 and 6, and the model table of phase 4. Skip phases 0, 1, 4 (the rest) and 7: this skill does that work. Where the two skills differ, this skill wins.

Do phase 2 (the `Plan` agent) with these changes:

- Give the agent the issue, its comments, `AGENTS.md` and the rules of step 6. All its paths are under `<WT>`.
- The contract has these fixed lines:
  - `BASE`: `develop@<sha>`, with the output of `git -C <WT> rev-parse HEAD`.
  - `BRANCH`: `<BRANCH>`.
  - `WORKTREE`: `<WT>`. This line makes the implementer use the existing worktree and branch.
  - `COMMIT PREFIX`: none. Short imperative messages, with `Closes #<N>` in the body and the attribution trailer that your harness gives you.
  - `BUILD/TEST COMMANDS`: `npx vitest run <test file>` for the new tests, `npm test` and `npm run build` for the full check.
- Add a `MANUAL CHECKS` list to the contract. Put each criterion there that only a person can judge (see the "Manual check" group in step 7). Do not number these as `AC<n>`: the reviewer rejects an `AC` without a test. Keep the part that a test can prove as an `AC`.
- Add a `CHECKED WITHOUT A TEST` list for criteria about docs, skills, CI or config that no vitest test can prove. Give each one the check that proves it: a command, or the text to read. Do not number these as `AC<n>`.
- Every criterion of the issue is in the contract, in one of these three places.

Close the gaps from the issue, the code and `AGENTS.md`. If a gap stays open and its answer changes what a player sees or does, ask the user, with your recommended answer. Skip the rest of phase 3: there is no approval step.

## Step 6: Implement

**Direct path:** implement it yourself with the rules below.

**Orchestrated path:** you do not write the code.

1. Send the full contract to one `issue-implementer`, with the model from the table in phase 4. Add the rules below to the contract. Do not use `isolation: "worktree"`. Tell the implementer to make the change for each item in `MANUAL CHECKS` and `CHECKED WITHOUT A TEST` too, without a test, and to list each item in its report with the file that it changed.
2. **BLOCKED** report: answer from the issue, the code or `AGENTS.md`. If they do not answer it and the answer changes what a player sees or does, ask the user. Never guess.
3. **FAILED** report: fix the contract or use the next larger model, one time. If it fails again, skip the review, continue to step 7 and open the PR as a **draft** with the failure reason.
4. **DONE** report: do phase 6: the `adversarial-reviewer`, the triage and the fix rounds. Tell the reviewer that the items in `MANUAL CHECKS` and `CHECKED WITHOUT A TEST` need no test, but that the change must be there. The reviewer runs the named check of each `CHECKED WITHOUT A TEST` item.
5. Keep the rejected findings and the open findings for the PR body (step 9).
6. If BLOCKERs stay open after the fix rounds and the model escalation of phase 6, continue to step 7 and open the PR as a **draft**.
7. Run both checks below yourself. If one fails, send the failure to the implementer.

Rules:

- Do only what the acceptance criteria ask. Do not refactor or "improve" other code.
- Match the style of the code around your change.
- Bug: first write a test that fails because of the bug. Then fix the code. Then the test must pass.
- Engine and bot logic: add or change tests in `tests/`. Reuse the builders in `tests/helpers.ts`.
- New UI text: add it in Dutch AND English in `src/lib/i18n.ts`.
- A new rule decision: add it to `RULE_ASSUMPTIONS.md`.
- Spike (label `question`): write the result to `<WT>/docs/spikes/<N>-<SLUG>.md`. Do not change code. Make an issue for each follow-up with the `create-issue` skill, and list the issue numbers at the end of the write-up.
- If you add, move or remove a module, command or rule that `AGENTS.md` describes, update `AGENTS.md`.

Run both checks. Both must pass:

```bash
npm test
npm run build
```

If a check fails, fix the cause and run both again. If they still fail after 3 fix rounds, continue to step 7 and open the PR as a **draft**.

## Step 7: Sort the acceptance criteria

Put each acceptance criterion in one of three groups:

| Group | Meaning | Example |
|---|---|---|
| **Done** | You made the change AND a test or check proves it. | A new test passes. |
| **Manual check** | You made the change, but only a person can confirm it. You cannot see the screen or a real bad network. | "No clipping on cards", "colour stands out", "works on iOS". |
| **Not done** | You did not make the change, or a test for it fails. | |

The groups go in the PR body (step 9). Do not edit the issue body.

## Step 8: Check the main checkout

Check that you did not edit the main checkout by mistake:

```bash
git -C <REPO> status --porcelain
```

Compare the output with `<BASELINE>` from step 1. Ignore lines for `.worktrees/` and `.gitignore`: you made those in step 4, and they are not mistakes. **Never delete anything in `.worktrees/`.** If there are other new lines, you edited files in `<REPO>`. For each new file:

1. Copy the change to the same path under `<WT>`.
2. Undo it in `<REPO>`: `git -C <REPO> restore <path>` for a changed file, or delete a new file.

Never undo a line that was already in `<BASELINE>`. That is the user's own work.

## Step 9: Commit, push, open the PR

Run the checkout check (step 4) and look at the changes:

```bash
cd <WT>
git status
```

Look at the list. Add only files that belong to this issue. Never add `.env.local`, logs, or `dist/`.

```bash
git add <files>
git commit -m "<short imperative summary>" -m "Closes #<N>"
```

Add the attribution trailer that your harness gives you, if any, to the commit message.
On the orchestrated path the implementer already made the commits. If `git status` is clean, skip the `git add` and `git commit`.

`develop` may have moved while you worked. Merge it in before you push:

```bash
git fetch origin
git merge origin/develop
```

- Conflicts: resolve each file so it keeps the change from `develop` AND your change. Then run the checkout check, `git add` the resolved files and `git commit --no-edit`.
- If the merge brought in new commits, run `npm test` and `npm run build` again. A failure counts as a failed check in the flag table below.
- Never rebase or force-push: the branch is already on `origin`.

```bash
git push
```

Write the PR body to a file:

```
Closes #<N>

## Summary
<2-5 bullets: what changed and why>

## Plan
1. <step> -> check: <how>
2. <step> -> check: <how>

## Acceptance criteria
- [x] <Done criterion>
- [ ] <Manual check criterion> — manual check, see below
- [ ] <Not done criterion> — not done: <why>

## Tests
- `npm test`: <pass/fail>
- `npm run build`: <pass/fail>

## Review findings
<Orchestrated path only: each open or rejected finding, with its severity and the reason. "None" if nothing.>

## Check by hand
<UI or network behaviour that tests do not cover, as steps. "None" if nothing.>
```

```bash
gh pr create --repo Winandvdb/koejon --base develop --head <BRANCH> --assignee @me \
  --title "#<N>: <title>" --body-file <file>
```

Add flags to that command from this table. Use the first row that is true:

| Situation | Add |
|---|---|
| `npm test` or `npm run build` fails, a criterion is **Not done**, or a BLOCKER finding is open | `--draft` |
| All criteria are **Done** or **Manual check**, and at least one is **Manual check** | `--label "needs manual check"` |
| All criteria are **Done** | nothing |

A draft PR always means that something is wrong. A **Manual check** alone is not a reason for a draft.

## Step 10: Report to the user

Give, in short sentences:

- Issue `#<N>` is assigned to `<ME>`.
- Branch `<BRANCH>`, worktree `<WT>`.
- PR link. If it is a draft, why. If it has the label `needs manual check`, which criteria.
- Result of `npm test` and `npm run build`.
- The path (direct or orchestrated) and why. For the orchestrated path: the verdict and the open findings.
- What the user must check by hand.
- If you added `.worktrees/` to `<REPO>/.gitignore` in step 4: the user must commit that.
- After the merge, remove the worktree with `git worktree remove <WT>`.
