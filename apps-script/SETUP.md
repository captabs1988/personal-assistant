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

## Edit updates on the owner page (PIN)

1. Apps Script > Project Settings (cog) > Script Properties > Add property: `EDIT_PIN` = a PIN only you know (6 digits or more). Save.
2. Deploy > Manage deployments > pencil > Version: New version > Deploy.
3. Open the owner link. Tap **Edit** at the top right and enter the PIN.
4. Each update now has **Edit** and **Delete**, and there is **+ Add an update**. In Edit you can change the date, time, tag (tap one or type a new one) and the words.
5. Tap **Done** when finished. Five wrong PINs lock editing for 15 minutes. Owners without the PIN can only read.

The app's Owner tab picks up these changes the next time you open it.

## A shorter owner link

The Google link cannot be made shorter by Google. Use a free link shortener such as TinyURL with an alias that is hard to guess (not just "terminalkingston"). Anyone with the short link can read the updates, but only you can edit them (PIN).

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
