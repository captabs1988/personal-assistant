# Owner page and Google Drive backup: setup

About 5 minutes, once. You need a Google account. After this:

- The owner gets a private link that shows only the briefings, filtered by date, month and tag.
- The app backs itself up to a "Personal Assistant Backups" folder in your Google Drive every day you open it.
- Every night Google also saves a copy of the owner briefings to the same folder.

## Steps

1. Open **sheets.new** on a computer. Name the sheet `PA Owner Briefings`.
2. Click **Extensions > Apps Script**. Delete everything in the editor.
3. Open [Code.gs](Code.gs), copy all of it, paste it into the editor and click **Save**.
4. In the function list at the top pick **setup**, then click **Run**. Allow the permissions it asks for. If you see "Google hasn't verified this app", click **Advanced > Go to project**. It is your own script.
5. Open **Execution log** and copy the **WRITE KEY**.
6. Click **Deploy > New deployment**, then the cog, then **Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Click **Deploy** and copy the **Web app** link.
7. In the Personal Assistant app (the GitHub version), open **Menu > Owner page and Google Drive backup**. Paste the link and the write key, then tap **Test**.
8. Tap **Copy owner link** and send it to the owner.

## Good to know

- The owner link opens a page hosted by Google. It never shows your app, tasks or recordings.
- Google shows a small line at the top saying the page was made by another user. That is normal.
- The owner refreshes the page to see new points.
- If the owner link gets shared by mistake, run **newOwnerLink** in Apps Script. The old link stops working and the log shows the new one.
- If you change Code.gs later, use **Deploy > Manage deployments > Edit > New version**, so the link stays the same.
- Backups are files named `PA-backup-YYYY-MM-DD.json` and `Owner-briefings-YYYY-MM-DD.json`. The newest 120 are kept.
- To restore, open a backup file, copy everything, and paste it into **Menu > Backup > Restore from paste**.
