# Deploy to Azure Static Web Apps

Guess the Sketch is a static site. Real-time sync runs through **Live Share**, which Microsoft
hosts inside Teams meetings, so you don't need a server, database or Azure Fluid Relay.
The **Free** plan of Azure Static Web Apps (SWA) is enough.

## Option A: One script (Windows PowerShell)

`scripts/deploy.ps1` does everything from your PC. In PowerShell, from the project folder:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\deploy.ps1
```

| Step | What it does |
|---|---|
| 1. Tools | Checks Node.js 26. Installs the **Azure CLI** (winget) and the **Microsoft 365 Agents Toolkit CLI** (`atk`, npm) if they're missing, after asking you. |
| 2. Sign in | Opens the browser to sign in to Azure (only if you aren't signed in already). |
| 3. Azure resources | Creates the resource group and a **Free** Static Web App, or reuses them if they exist. |
| 4. Build | `npm ci`, unit tests, production build. |
| 5. Upload | Uploads `dist/` with the Static Web Apps CLI, then checks that the site is online. The deployment token is fetched automatically and never saved. |
| 6. Teams package | Builds `teams/build/guess-the-sketch.zip` with your site's address. |
| 7. Teams install | Installs the app for you in Teams (signs in to Microsoft 365 the first time). Skipped when only the website changed, because players get the new version automatically. |

**Run it again after every code change.** It reuses everything and only uploads the new build.
Your choices are remembered in `teams/.deploy-state.json` (not committed).

| Option | Use it to |
|---|---|
| `-Developer "Contoso"` | Set the developer name shown in Teams (otherwise asked once) |
| `-Location eastus2` | Pick the region: `westeurope` (default), `eastus2`, `centralus`, `westus2`, `eastasia` |
| `-ResourceGroup <name>` / `-AppName <name>` | Use other resource names (defaults: `rg-guess-the-sketch`, `guess-the-sketch`) |
| `-Subscription "<name or id>"` | Deploy to a specific Azure subscription |
| `-SkipTeamsInstall` | Only build the zip, e.g. to upload it in the Teams admin center for everyone |
| `-ForceTeamsInstall` | Reinstall the Teams app even if the package didn't change |
| `-SkipTests` | Deploy without running the unit tests |
| `-Yes` | Don't ask before installing missing tools |

Your colleagues need the app too: send them the zip (they run `atk install --file-path guess-the-sketch.zip`),
or upload it once for everyone in the Teams admin center (see [SETUP-TEAMS.md](SETUP-TEAMS.md)).

## Option B: GitHub Actions

1. In the [Azure portal](https://portal.azure.com), create a **Static Web App**:
   - **Plan type:** Free
   - **Deployment source:** *Other* (the workflow in this repo does the build)
2. Open the new resource and select **Manage deployment token**, then copy the token.
3. In GitHub, store the token as an **environment secret** of a `production` environment that only `master` can use:
   **Settings → Environments → production → Environment secrets**, with the name `AZURE_STATIC_WEB_APPS_API_TOKEN`.
   [REPO-SETTINGS.md](REPO-SETTINGS.md#3-keep-the-deployment-token-in-a-protected-environment) has the exact steps.
4. Push to `master` (or run the **Deploy to Azure Static Web Apps** workflow manually).
   The workflow in `.github/workflows/azure-static-web-apps.yml` runs the tests, builds and uploads `dist/`.
5. Note the site URL shown on the resource's **Overview** page, e.g. `https://gentle-sea-0a1b2c3.azurestaticapps.net`.

> **Connected the repo with Deployment source: GitHub instead?** Azure then commits its own
> `azure-static-web-apps-<name>.yml` workflow and a secret `AZURE_STATIC_WEB_APPS_API_TOKEN_<NAME>`.
> Azure's workflow fails here, because its Oryx builder doesn't support Node 26. Delete that file and
> keep this repo's workflow. Azure's secret is a *repository* secret, so move the token into the `production`
> environment as described in [REPO-SETTINGS.md](REPO-SETTINGS.md#3-keep-the-deployment-token-in-a-protected-environment).
> Until you do, the workflow falls back to `AZURE_STATIC_WEB_APPS_API_TOKEN_ICY_STONE_0215EB810`.

## Option C: Azure CLI (manual deploy)

```bash
az login
az group create -n rg-guess-the-sketch -l westeurope
az staticwebapp create -n guess-the-sketch -g rg-guess-the-sketch -l westeurope --sku Free
TOKEN=$(az staticwebapp secrets list -n guess-the-sketch -g rg-guess-the-sketch --query properties.apiKey -o tsv)

npm ci && npm run build
npx @azure/static-web-apps-cli deploy ./dist --deployment-token "$TOKEN" --env production
```

## What's already configured

`public/staticwebapp.config.json` (copied into `dist/`) handles the following:
- an SPA fallback to `index.html`
- a `Content-Security-Policy: frame-ancestors …` header, so the app may be embedded in Teams, Outlook and the Microsoft 365 web clients
- long-term caching for hashed assets and `no-cache` for `index.html`

## Custom domain (optional)

Under **Custom domains** in the SWA resource, add your domain, for example `sketch.contoso.com`.
Then use that hostname when packaging the Teams app.

## Next step

Package the Teams app with your hostname: see [SETUP-TEAMS.md](SETUP-TEAMS.md).
