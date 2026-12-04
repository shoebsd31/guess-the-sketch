# Repository settings (maintainer checklist)

The repository files (workflows, `CODEOWNERS`, `CONTRIBUTING.md`, `SECURITY.md`, Dependabot) are only half of the setup.
The other half lives in GitHub's settings and must be done by an admin in the browser.
Do the steps in this order. Each one is a few clicks.

## 1. Make `master` the default branch
**Settings → General → Default branch** → select the switch icon → choose `master` → **Update**.

Contributors' pull requests then target `master` automatically.

## 2. Protect `master` with a ruleset
**Settings → Rules → Rulesets → New ruleset → New branch ruleset**

| Field | Value |
|---|---|
| Ruleset name | `Protect master` |
| Enforcement status | **Active** |
| Bypass list | **Add bypass → Repository admin**, then set it to **For pull requests only**. You can merge your own PRs without an approval, but you still can't push directly. |
| Target branches | **Add target → Include default branch** (and/or **Include by pattern** `master`) |

Under **Rules**, turn on:
- [x] **Restrict deletions**
- [x] **Block force pushes**
- [x] **Require a pull request before merging**
  - Required approvals: **1**
  - [x] Dismiss stale pull request approvals when new commits are pushed
  - [x] Require review from Code Owners
  - [x] Require conversation resolution before merging
- [x] **Require status checks to pass**
  - [x] Require branches to be up to date before merging
  - **Add checks** → `build-and-test`. It's listed once the CI workflow has run at least once; pushing any branch or opening a PR runs it.

Select **Create**.

## 3. Keep the deployment token in a protected environment
The Azure deployment token lets anyone who holds it replace your live site, so it should only be usable by the deploy job on `master`.

1. **Create the environment:** **Settings → Environments → New environment** → name it `production` → **Configure environment**.
   - **Deployment branches and tags** → **Selected branches and tags** → **Add deployment branch or tag rule** → `master`.
   - Leave **Required reviewers** off. Merges deploy automatically.
2. **Rotate the token.** In the [Azure portal](https://portal.azure.com), open your Static Web App → **Overview** → **Manage deployment token** → **Reset token**, then copy the new token.
   Resetting invalidates the old token, including the copy Azure stored in GitHub when you connected the repo.
3. **Add it to the environment:** **Settings → Environments → production → Environment secrets → Add environment secret**
   - Name: `AZURE_STATIC_WEB_APPS_API_TOKEN`
   - Value: the new token
4. **Delete the old repository secret:** **Settings → Secrets and variables → Actions → Repository secrets** → delete `AZURE_STATIC_WEB_APPS_API_TOKEN_ICY_STONE_0215EB810`.
5. **Check it works:** **Actions → Deploy to Azure Static Web Apps → Run workflow** (branch `master`). The run shows a **production** deployment and finishes green.

Never paste the token into issues, PRs, chat, code or the README. If it leaks, reset it again (step 2).

## 4. Lock down GitHub Actions
**Settings → Actions → General**

| Setting | Value | Why |
|---|---|---|
| Fork pull request workflows from outside collaborators | **Require approval for all external contributors** | You see a contributor's PR before any workflow runs for it |
| Workflow permissions | **Read repository contents and packages permissions** | Workflows get a read-only token by default |
| Allow GitHub Actions to create and approve pull requests | **Off** | A workflow can't approve its own changes |

Pull requests from forks never receive secrets (the `pull_request` event), and the deploy workflow only runs for pushes to `master` in this repository.
Never switch the CI workflow to `pull_request_target`.

## 5. Turn on the free security features
**Settings → Advanced Security** (called **Code security** on some accounts), then enable:
- [x] **Private vulnerability reporting.** `SECURITY.md` points reporters here.
- [x] **Dependency graph**, **Dependabot alerts** and **Dependabot security updates**
- [x] **Secret scanning** and **Push protection**. Pushes that contain a token are blocked.

## 6. Invite contributors safely
- Contributors **fork** the repo and open PRs. They don't need write access.
- Only give **Write** access to people you trust to review others' code. Nobody else should get **Admin**.
- In **Settings → General → Features**, keep **Issues** on. Turn on **Discussions** if you want a place for ideas and questions.
