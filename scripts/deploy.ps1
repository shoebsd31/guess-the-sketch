<#
.SYNOPSIS
    Deploys Guess the Sketch to Azure Static Web Apps and installs it in Microsoft Teams.

.DESCRIPTION
    One script for the whole flow. It is safe to run again after code changes:
      1. Checks Node.js 26 and installs Azure CLI / Microsoft 365 Agents Toolkit CLI if missing (asks first)
      2. Signs in to Azure (browser) and picks the subscription
      3. Creates the resource group and the Static Web App (Free) if they don't exist yet
      4. Installs dependencies, runs the unit tests and builds the site
      5. Uploads the site and checks that it is online
      6. Builds the Teams app package (teams\build\guess-the-sketch.zip)
      7. Installs the app in Teams for you, but only when the package changed since the last install

    Settings from the last run are remembered in teams\.deploy-state.json (not committed).

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\scripts\deploy.ps1
    First deploy with the default names. Asks for the developer name shown in Teams.

.EXAMPLE
    .\scripts\deploy.ps1 -Developer "Contoso" -Location eastus2
    Deploy to another region, with the developer name given up front.

.EXAMPLE
    .\scripts\deploy.ps1 -SkipTeamsInstall
    Only update the website and build the zip (e.g. when you upload the app in the Teams admin center).
#>
[CmdletBinding()]
param(
    # Azure resource group to create or reuse.
    [string]$ResourceGroup = "rg-guess-the-sketch",

    # Name of the Static Web App resource.
    [string]$AppName = "guess-the-sketch",

    # Azure region. Static Web Apps is only offered in these regions.
    [ValidateSet("westeurope", "eastus2", "centralus", "westus2", "eastasia")]
    [string]$Location = "westeurope",

    # Azure subscription name or ID. Default: your current az subscription.
    [string]$Subscription,

    # Developer / company name shown on the app in Teams. Asked once, then remembered.
    [string]$Developer,

    # Only build the Teams zip, don't install it into Teams.
    [switch]$SkipTeamsInstall,

    # Re-install the Teams app even if the package hasn't changed.
    [switch]$ForceTeamsInstall,

    # Skip the unit tests before deploying.
    [switch]$SkipTests,

    # Answer "yes" to all questions (tool installs). Useful for unattended runs.
    [switch]$Yes
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"   # makes Invoke-WebRequest much faster on Windows PowerShell 5.1

$RepoRoot   = Split-Path -Parent $PSScriptRoot
$StateFile  = Join-Path $RepoRoot "teams\.deploy-state.json"
$ZipPath    = Join-Path $RepoRoot "teams\build\guess-the-sketch.zip"
$Manifest   = Join-Path $RepoRoot "teams\build\manifest.json"
$SwaCli     = "@azure/static-web-apps-cli@2"
$AtkPackage = "@microsoft/m365agentstoolkit-cli"
$script:StepNo = 0
$script:TotalSteps = 7

# ----------------------------- helpers -----------------------------

function Write-Step([string]$Text) {
    $script:StepNo++
    Write-Host ""
    Write-Host ("[{0}/{1}] {2}" -f $script:StepNo, $script:TotalSteps, $Text) -ForegroundColor Cyan
}
function Write-Ok([string]$Text)   { Write-Host "  [OK] $Text" -ForegroundColor Green }
function Write-Info([string]$Text) { Write-Host "  $Text" -ForegroundColor Gray }
function Write-Warn([string]$Text) { Write-Host "  [!] $Text" -ForegroundColor Yellow }

function Stop-Deploy([string]$Message, [string]$Fix) {
    Write-Host ""
    Write-Host "[X] $Message" -ForegroundColor Red
    if ($Fix) { Write-Host "    How to fix: $Fix" -ForegroundColor Yellow }
    exit 1
}

# Runs a native command (az, npm, node, atk ...) and fails loudly on a non-zero exit code.
# Native commands don't throw in PowerShell, and on Windows PowerShell 5.1 their stderr output
# would be turned into errors when $ErrorActionPreference is "Stop", so it's relaxed here.
function Invoke-Native {
    param(
        [Parameter(Mandatory)] [string]$Command,
        [string[]]$Arguments = @(),
        [switch]$Capture,      # return stdout as a trimmed string (stderr hidden)
        [switch]$Quiet,        # hide all output
        [switch]$AllowFail,    # don't stop on failure; check $script:LastExit
        [string]$Fix
    )
    $previous = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    $output = $null
    try {
        if ($Capture)   { $output = & $Command @Arguments 2>$null }
        elseif ($Quiet) { & $Command @Arguments *> $null }
        else            { & $Command @Arguments }
        $script:LastExit = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $previous
    }
    if ($script:LastExit -ne 0 -and -not $AllowFail) {
        Stop-Deploy "'$Command $($Arguments -join ' ')' failed (exit code $($script:LastExit))." $Fix
    }
    if ($Capture) { return (($output | Out-String).Trim()) }
}

function Test-Command([string]$Name) { [bool](Get-Command $Name -ErrorAction SilentlyContinue) }

function Confirm-Action([string]$Question) {
    if ($Yes) { return $true }
    $answer = Read-Host "  $Question [Y/n]"
    return ($answer -eq "" -or $answer -match '^(y|yes)$')
}

# Picks up PATH changes made by an installer without opening a new window.
function Update-SessionPath {
    $machine = [Environment]::GetEnvironmentVariable("Path", "Machine")
    $user    = [Environment]::GetEnvironmentVariable("Path", "User")
    $env:Path = (@($machine, $user, $env:Path) | Where-Object { $_ }) -join [IO.Path]::PathSeparator
    $npmPrefix = Invoke-Native npm @("prefix", "-g") -Capture -AllowFail
    if ($npmPrefix) {
        $env:Path = "$npmPrefix" + [IO.Path]::PathSeparator + (Join-Path $npmPrefix "bin") + [IO.Path]::PathSeparator + $env:Path
    }
}

function Read-State {
    if (Test-Path $StateFile) {
        try { return (Get-Content $StateFile -Raw | ConvertFrom-Json) } catch { Write-Warn "Ignoring unreadable $StateFile" }
    }
    return $null
}
function Get-StateValue($State, [string]$Name) {
    if ($State -and ($State.PSObject.Properties.Name -contains $Name)) { return $State.$Name }
    return $null
}
function Save-State([hashtable]$Values) {
    $Values | ConvertTo-Json | Set-Content -Path $StateFile -Encoding UTF8
}

# ----------------------------- start -----------------------------

Set-Location $RepoRoot
Write-Host "Guess the Sketch: deploy to Azure + Teams" -ForegroundColor White
Write-Info "Project:        $RepoRoot"
Write-Info "Resource group: $ResourceGroup   Static Web App: $AppName   Region: $Location"

$state = Read-State
if (-not $Developer) { $Developer = Get-StateValue $state "developer" }
if (-not $Developer) {
    $Developer = Read-Host "  Developer/company name to show in Teams (Enter = '$env:USERNAME')"
    if (-not $Developer) { $Developer = $env:USERNAME }
    if (-not $Developer) { $Developer = "Guess the Sketch" }
}

# 1 - tools
Write-Step "Checking tools"

if (-not (Test-Command node)) {
    Stop-Deploy "Node.js is not installed." "Install Node.js 26 (nvm install 26, or the installer from https://nodejs.org) and open a new PowerShell window."
}
$nodeVersion = Invoke-Native node @("-v") -Capture
if ([int]($nodeVersion.TrimStart("v").Split(".")[0]) -lt 26) {
    Stop-Deploy "Node.js $nodeVersion is too old; this project needs Node.js 26." "Run 'nvm install 26' and 'nvm use 26' (as Administrator), then run this script again."
}
Write-Ok "Node.js $nodeVersion"

function Install-Tool([string]$Label, [scriptblock]$Install, [string]$CommandName, [string]$ManualFix) {
    if (Test-Command $CommandName) { Write-Ok "$Label found"; return }
    Write-Warn "$Label is not installed."
    if (-not (Confirm-Action "Install $Label now?")) { Stop-Deploy "$Label is required." $ManualFix }
    & $Install
    Update-SessionPath
    if (-not (Test-Command $CommandName)) {
        Stop-Deploy "$Label was installed but this window can't find it yet." "Close PowerShell, open a new window and run the script again."
    }
    Write-Ok "$Label installed"
}

Install-Tool "Azure CLI" {
    if (-not (Test-Command winget)) {
        Stop-Deploy "winget is not available to install the Azure CLI." "Install it from https://aka.ms/installazurecliwindows, then run this script again."
    }
    Invoke-Native winget @("install", "--id", "Microsoft.AzureCLI", "-e", "--accept-source-agreements", "--accept-package-agreements")
} "az" "winget install --id Microsoft.AzureCLI -e"

if (-not $SkipTeamsInstall) {
    Install-Tool "Microsoft 365 Agents Toolkit CLI (atk)" {
        Invoke-Native npm @("install", "-g", $AtkPackage)
    } "atk" "npm install -g $AtkPackage"
}

# 2 - Azure sign-in
Write-Step "Signing in to Azure"
Invoke-Native az @("account", "show", "-o", "none") -Quiet -AllowFail
if ($script:LastExit -ne 0) {
    Write-Info "A browser window will open to sign in..."
    Invoke-Native az @("login", "-o", "none") -Fix "Make sure you can sign in at https://portal.azure.com, then try again."
}
if ($Subscription) {
    Invoke-Native az @("account", "set", "--subscription", $Subscription) -Fix "Run 'az account list -o table' to see the subscriptions you can use."
}
$subName = Invoke-Native az @("account", "show", "--query", "name", "-o", "tsv") -Capture
Write-Ok "Subscription: $subName"
Write-Info "(Use -Subscription '<name or id>' to deploy to a different one.)"

$webProvider = Invoke-Native az @("provider", "show", "-n", "Microsoft.Web", "--query", "registrationState", "-o", "tsv") -Capture -AllowFail
if ($webProvider -ne "Registered") {
    Write-Info "Registering the Microsoft.Web provider on this subscription (one time, about a minute)..."
    Invoke-Native az @("provider", "register", "-n", "Microsoft.Web", "--wait") -Quiet -Fix "Ask a subscription owner to register the Microsoft.Web resource provider."
}

# 3 - Azure resources
Write-Step "Creating Azure resources (skipped if they already exist)"
$rgExists = Invoke-Native az @("group", "exists", "-n", $ResourceGroup) -Capture
if ($rgExists -eq "true") {
    Write-Ok "Resource group '$ResourceGroup' already exists"
} else {
    Invoke-Native az @("group", "create", "-n", $ResourceGroup, "-l", $Location, "-o", "none") -Quiet
    Write-Ok "Created resource group '$ResourceGroup'"
}

$site = Invoke-Native az @("staticwebapp", "show", "-n", $AppName, "-g", $ResourceGroup, "--query", "defaultHostname", "-o", "tsv") -Capture -AllowFail
if ($script:LastExit -eq 0 -and $site) {
    Write-Ok "Static Web App '$AppName' already exists"
} else {
    Invoke-Native az @("staticwebapp", "create", "-n", $AppName, "-g", $ResourceGroup, "-l", $Location, "--sku", "Free", "-o", "none") -Quiet `
        -Fix "If the name is taken, run again with -AppName <another-name>."
    $site = Invoke-Native az @("staticwebapp", "show", "-n", $AppName, "-g", $ResourceGroup, "--query", "defaultHostname", "-o", "tsv") -Capture
    Write-Ok "Created Static Web App '$AppName' (Free plan)"
}
Write-Info "Site: https://$site"

# 4 - build
Write-Step "Installing dependencies, testing and building"
Invoke-Native npm @("ci", "--no-audit", "--no-fund") -Fix "Close any running 'npm start' or dev server, then try again."
if ($SkipTests) {
    Write-Warn "Unit tests skipped (-SkipTests)"
} else {
    Invoke-Native npm @("test") -Fix "Fix the failing tests, or run with -SkipTests to deploy anyway."
}
Invoke-Native npm @("run", "build")
Write-Ok "Production build ready in dist\"

# 5 - upload
Write-Step "Uploading the website to Azure"
$env:SWA_CLI_DEPLOYMENT_TOKEN = Invoke-Native az @("staticwebapp", "secrets", "list", "-n", $AppName, "-g", $ResourceGroup, "--query", "properties.apiKey", "-o", "tsv") -Capture
try {
    Invoke-Native npx @("--yes", "--package", $SwaCli, "swa", "deploy", "dist", "--env", "production") `
        -Fix "Check your internet connection or company proxy, then run the script again."
} finally {
    Remove-Item Env:SWA_CLI_DEPLOYMENT_TOKEN -ErrorAction SilentlyContinue   # never leave the token behind
}

Write-Info "Checking that the site is online..."
$online = $false
for ($try = 1; $try -le 12 -and -not $online; $try++) {
    try {
        $response = Invoke-WebRequest -Uri "https://$site/?check=$(Get-Random)" -UseBasicParsing -TimeoutSec 15
        if ($response.StatusCode -eq 200 -and $response.Content -match 'id="root"') { $online = $true; break }
    } catch { }
    Start-Sleep -Seconds 5
}
if ($online) {
    $csp = "$($response.Headers['Content-Security-Policy'])"
    Write-Ok "https://$site is online"
    if ($csp -notmatch "teams\.microsoft\.com") {
        Write-Warn "The Teams embedding header isn't visible yet. It can take a few minutes to apply; if Teams shows a blank page later, run this script again."
    }
} else {
    Write-Warn "The site didn't answer yet. New sites can take a few minutes; open https://$site in a browser to check."
}

# 6 - Teams package
Write-Step "Building the Teams app package"
Invoke-Native node @("scripts/package-teams.mjs", "--host", $site, "--developer", $Developer)
$manifestHash = (Get-FileHash -Path $Manifest -Algorithm SHA256).Hash

$titleId = Get-StateValue $state "teamsTitleId"
$appId   = Get-StateValue $state "teamsAppId"
$installedHash = Get-StateValue $state "manifestHash"
$teamsStatus = ""

# 7 - Teams install
Write-Step "Installing the app in Teams"
if ($SkipTeamsInstall) {
    $teamsStatus = "not installed (-SkipTeamsInstall): upload $ZipPath in Teams or the Teams admin center"
    Write-Warn "Skipped. Upload the zip yourself: Teams > Apps > Manage your apps > Upload an app."
} elseif ($titleId -and $installedHash -eq $manifestHash -and -not $ForceTeamsInstall) {
    $teamsStatus = "already up to date (only the website changed)"
    Write-Ok "The Teams package hasn't changed since the last install, so there's nothing to do."
    Write-Info "Players get the new version of the game the next time they open the app."
    Write-Info "(Use -ForceTeamsInstall to install it again anyway.)"
} else {
    # When signed in, this lists the account (an e-mail address); otherwise it prints a login hint.
    $account = Invoke-Native atk @("auth", "list", "m365", "-i", "false") -Capture -AllowFail
    if ("$account" -notmatch "@") {
        Write-Info "A browser window will open to sign in to Microsoft 365 (use your work account)..."
        Invoke-Native atk @("auth", "login", "m365") -Fix "Sign in with the Microsoft 365 work account you use in Teams."
    }

    if ($titleId) {
        Write-Info "Removing the previous version ($titleId) so the update replaces it..."
        Invoke-Native atk @("uninstall", "-i", "false", "--mode", "title-id", "--title-id", $titleId) -Quiet -AllowFail
    }

    $previous = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $installLines = @()
        & atk install --file-path $ZipPath --scope Personal 2>&1 | ForEach-Object {
            $line = "$_"
            Write-Host "  $line"
            $installLines += $line
        }
        $installExit = $LASTEXITCODE
        $installOutput = $installLines -join "`n"
    } finally {
        $ErrorActionPreference = $previous
    }
    if ($installExit -ne 0) {
        Stop-Deploy "Installing the app in Teams failed." ("Custom app upload may be turned off for your account. In the Teams admin center, go to Teams apps > Setup policies " +
            "and turn on 'Upload custom apps', or upload $ZipPath in Teams apps > Manage apps. Then run this script again.")
    }
    if ($installOutput -match '(U_[0-9a-fA-F-]{36})') { $titleId = $Matches[1] }
    if ($installOutput -match 'AppId\W*([0-9a-fA-F-]{36})') { $appId = $Matches[1] }
    $installedHash = $manifestHash
    $teamsStatus = "installed for you (Title ID: $titleId)"
    Write-Ok "Guess the Sketch is installed in Teams"
}

Save-State @{
    resourceGroup = $ResourceGroup
    appName       = $AppName
    location      = $Location
    site          = $site
    developer     = $Developer
    teamsTitleId  = $titleId
    teamsAppId    = $appId
    manifestHash  = $installedHash
    lastDeploy    = (Get-Date).ToString("s")
}

# ----------------------------- summary -----------------------------
Write-Host ""
Write-Host "Done!" -ForegroundColor Green
Write-Host "  Website:      https://$site"
Write-Host "  Teams zip:    $ZipPath"
Write-Host "  Teams app:    $teamsStatus"
Write-Host ""
Write-Host "Play it:" -ForegroundColor White
Write-Host "  1. Start a Teams meeting and invite your colleagues."
Write-Host "  2. Select Apps (+), choose 'Guess the Sketch', then Save."
Write-Host "  3. Everyone opens it from the meeting toolbar; the host selects Start game."
Write-Host "     Tip: select 'Share to stage' for the big-screen view."
Write-Host ""
Write-Host "Colleagues need the app too: send them the zip (they run 'atk install --file-path <zip>')," -ForegroundColor Gray
Write-Host "or upload it once for everyone in the Teams admin center (Teams apps > Manage apps > Upload new app)." -ForegroundColor Gray
Write-Host "After code changes, just run this script again." -ForegroundColor Gray
