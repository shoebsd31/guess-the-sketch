# Deploy to Azure Static Web Apps

Guess the Sketch is a static site. Real-time sync runs through **Live Share**, which Microsoft
hosts inside Teams meetings, so you don't need a server, database or Azure Fluid Relay.
The **Free** plan of Azure Static Web Apps (SWA) is enough.

## Option A: GitHub Actions (recommended)

1. In the [Azure portal](https://portal.azure.com), create a **Static Web App**:
   - **Plan type:** Free
   - **Deployment source:** *Other* (the workflow in this repo does the build)
2. Open the new resource and select **Manage deployment token**, then copy the token.
3. In GitHub, go to **Settings → Secrets and variables → Actions → New repository secret**:
   - Name: `AZURE_STATIC_WEB_APPS_API_TOKEN`
   - Value: the token
4. Push to `master` (or run the **Deploy to Azure Static Web Apps** workflow manually).
   The workflow in `.github/workflows/azure-static-web-apps.yml` runs the tests, builds and uploads `dist/`.
5. Note the site URL shown on the resource's **Overview** page, e.g. `https://gentle-sea-0a1b2c3.azurestaticapps.net`.

## Option B: Azure CLI (manual deploy)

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
