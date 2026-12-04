# Set up the Teams app

> **On Windows?** `scripts/deploy.ps1` does sections 1 and 2 for you (and the Azure deployment).
> See [DEPLOY-AZURE.md](DEPLOY-AZURE.md#option-a-one-script-windows-powershell).

## 1. Build the app package

Use the hostname of your deployed site (see [DEPLOY-AZURE.md](DEPLOY-AZURE.md)):

```bash
npm run package:teams -- --host gentle-sea-0a1b2c3.azurestaticapps.net --developer "Contoso"
```

This creates `teams/build/guess-the-sketch.zip`, which contains `manifest.json`, `color.png` and `outline.png`.
The generated app ID is saved in `teams/.app-id`. Keep it, so that later updates replace the
same app instead of creating a new one. You can also pass `--id <guid>`.

What the manifest declares (`teams/manifest.template.json`):

| Setting | Why |
|---|---|
| `configurableTabs.context`: `meetingSidePanel`, `meetingStage`, `meetingChatTab`, `meetingDetailsTab` | Lets the app run in the meeting side panel and be shared to the stage |
| RSC `LiveShareSession.ReadWrite.Chat` / `.Group` | Needed by Live Share to sync the game in meetings (private and channel meetings) |
| RSC `MeetingStage.Write.Chat` / `ChannelMeetingStage.Write.Group` | Needed for **Share to stage** |
| `validDomains` | Your hosting domain |
| `manifestVersion` 1.25 + `supportsChannelFeatures: tier1` | Required by Teams for new uploads (support for shared and private channels). The game doesn't depend on channel membership or files, so tier 1 needs no other changes. |

## 2. Upload the app

**For yourself (sideloading):** in Teams, go to **Apps → Manage your apps → Upload an app → Upload a custom app**,
then select the zip.

**For your whole organization (admin):** in the [Teams admin center](https://admin.teams.microsoft.com),
go to **Teams apps → Manage apps → Upload new app**, then select the zip. After that, allow it in your
app permission policy (and optionally pin it with an app setup policy).

If uploading is greyed out, an admin needs to enable **Upload custom apps** in
**Teams apps → Setup policies** (or org-wide app settings).

## 3. Play in a meeting

1. Open or join a Teams meeting (scheduled or *Meet now*). The app must be added to the meeting.
2. Select **Apps** (+) in the meeting toolbar, search for **Guess the Sketch**, add it and select **Save**.
3. The app opens in the **side panel**. You can play there, but for the best experience
   select **Share to stage** (the button in the app, or the Teams share-to-stage icon) so the whole meeting plays on the big screen.
4. Everyone who opens the app joins the lobby automatically with their Teams name. The first person
   to open it is the host. The host chooses the settings and selects **Start game**.

Tips:
- The game does not restrict by meeting role, so attendees and guests can normally play too (subject to your tenant's meeting app policies).
- If the host leaves, another player becomes host automatically (immediately if they close the app, up to ~20 s if their connection drops).
- The game state is shared per meeting and resets when everyone closes the app.

## Test inside Teams before deploying (optional)

You can run the dev server locally and expose it through an HTTPS tunnel:

```bash
npm run dev                                         # app on :3000 (Teams uses its own relay: no tinylicious needed)
devtunnel host -p 3000 --allow-anonymous            # or: ngrok http 3000
npm run package:teams -- --host <tunnel-host>       # e.g. abc123-3000.euw.devtunnels.ms
```

Then upload the resulting zip as described above. Remember to repackage it with your real hostname later.

## Troubleshooting

| Symptom | Fix |
|---|---|
| "Couldn't connect" in a meeting | Make sure the app was opened **inside a meeting** (side panel or stage), not as a personal app. Check the RSC permissions are in the manifest. |
| App shows a blank page | The hostname in the package must exactly match the deployed site. Check `validDomains` and that the site loads in a browser. |
| Can't share to stage | Only presenters and organizers can share. Use the side-panel button or the Teams share icon. |
| Upload error: *include `supportsChannelFeatures=tier1`* | You're using a package built before this fix. Pull the latest code and run `npm run package:teams` again. |
| Players see different screens after an update | Ask everyone to close and reopen the app so all clients run the same version. |
