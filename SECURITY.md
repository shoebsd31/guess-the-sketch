# Security policy

## Reporting a vulnerability
**Please don't report security problems in public issues, discussions or pull requests.**

Report them privately through GitHub: open the repository's **Security** tab and select **Report a vulnerability**.
Please include the steps to reproduce, what an attacker could do, and the affected version or commit.

You can expect an acknowledgement within a few days. Please give us reasonable time to fix the issue before disclosing it publicly.

## Supported versions
Only the latest version on `master` (the deployed site) receives security fixes.

## Scope
In scope:
- this repository's code, GitHub Actions workflows and Teams app manifest
- the deployed site's configuration (`public/staticwebapp.config.json`)

Known and accepted (see `docs/PLAN.md`, "Known limitations"): the game has no server, so a player who inspects their own network traffic in a meeting could cheat. That's not treated as a vulnerability.
