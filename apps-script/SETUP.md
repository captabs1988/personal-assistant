# Owner page, AI wording, device sync and Google Drive backup: setup

## Already set up before? Update in 3 minutes

1. Open your Apps Script project. Delete all the code, paste the new [Code.gs](Code.gs) and click **Save**.
2. **Deploy > Manage deployments > pencil (Edit) > Version: New version > Deploy.** The links stay the same.
3. Add your AI key (below), then run **testAI** once and allow the new permission.
4. In the app tap **Menu > Test**. It should say "AI wording is on".

## AI wording (Claude or OpenAI)

1. Buy API credit and make a key: Claude at platform.claude.com (Billing, then API keys), or OpenAI at platform.openai.com.
2. In Apps Script click the **cog (Project Settings) > Script Properties > Add script property**:
   - Property `ANTHROPIC_KEY`, value: your Claude key (starts `sk-ant-`), or
   - Property `OPENAI_KEY`, value: your OpenAI key (starts `sk-`).
3. Click **Save script properties**.
4. In the editor pick **testAI** and click **Run**. Allow the permission to "connect to an external service". The log shows a tidied example.

The key stays inside your Google script. It is never in the app or on GitHub.

## Post and edit on the owner page (password)

1. Apps Script > Project Settings (cog) > Script Properties: `EDIT_PIN` = the password. Save. The password is only kept there, never in this repo.
2. Deploy > Manage deployments > pencil > Version: New version > Deploy.
3. Open the owner link. **Post an update** is at the top. Enter the password once.
   - **Tap to talk**: say one update or several. With an AI key set, the wording is tidied and split for you.
   - Or type, or paste from ChatGPT. Each line is one update. It understands `Tag | update`, `Tag: update`, bullets, numbers, headings and tables. A date and time at the start of a line are kept.
   - Check the list. Tap a tag to change it, or x to remove one. Then tap **Post**. **Undo** takes the last post down.
   - **For another day** posts with an earlier date and time.
4. **Edit** at the top right (same password) puts Edit and Delete on every update. Tap **Done** when finished.

Five wrong passwords lock posting and editing for 15 minutes. Without the password people can only read. To change it, edit `EDIT_PIN`. No new deploy is needed for that.

The app's Owner tab picks up these changes the next time you open it.

## A shorter owner link

The Google link cannot be made shorter by Google. Use a free link shortener such as TinyURL with an alias that is hard to guess (not just "terminalkingston"). Anyone with the short link can read the updates, but only people with the password can post or edit.

## Use it on your phone, iPad and laptop

1. On the device you have been using: **Menu > Owner page and Google Drive backup > tick "Sync this device"**.
2. Tap **Copy link for my other devices** and send it to yourself (not to anyone else, it holds your key).
3. Open that link on the iPad or laptop. It connects and loads your lists by itself.
4. Changes sync within a few seconds. Use one device at a time. If two change at once, the one you are using wins and the other copy is kept in the menu.

## First time ever

1. Open **sheets.new** on a computer. Name the sheet `PA Owner Briefings`.
2. **Extensions > Apps Script.** Delete everything, paste [Code.gs](Code.gs), click **Save**.
3. Pick **setup**, click **Run**, allow the permissions ("Advanced > Go to project" if Google warns you). Copy the **WRITE KEY** from the log, or from cog > Script Properties > WRITE_KEY.
4. **Deploy > New deployment > cog > Web app.** Execute as: **Me**. Who has access: **Anyone** (not "Anyone with Google account"). Deploy and copy the link ending in `/exec`.
5. In the app: **Menu > Owner page and Google Drive backup.** Paste the link and the key, tap **Test**.
6. Tap **Copy owner link** and send it to the owner.

## Good to know

- The owner page shows only the updates. Tags across the top, date, day and time of day on the left (a "Date and time" button on phones). It refreshes itself every minute and marks new updates.
- The owner never sees your app, tasks, recordings or the Google Sheet.
- If the owner link is shared by mistake, run **newOwnerLink**. The old link stops working.
- Backups land in the "Personal Assistant Backups" Drive folder. The newest 120 files are kept. The sync file `PA-sync.json` is kept separately.
