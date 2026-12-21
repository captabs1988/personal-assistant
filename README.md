# Personal Assistant

A rough and tough, one-thumb app for a busy office day. Talk, keep the good bits, run the day in 20 minute blocks.

## Three tabs

**Record**
- Tap the red button, talk, tap again to stop. Each recording lands under the mic with the time.
- Tap a recording to edit it.
- Push it to **Briefings** (the default), **To do**, or **Both**.
- Keeps the last 100 recordings. The oldest drops off when a new one comes in.

**To do**
- Paste bullet points, a numbered list or table rows into "Paste a list or table". Each line becomes a 20 min task.
- Write "30 min" or "1h" in a line to set its length. Tap the length on a card to cycle 10, 20, 30, 45, 60.
- Tap **Start**: the first task goes on the clock and every task gets a time slot in order.
- **Done** early or **+10 min** and every later slot shifts to fit.
- Beeps and vibrates when a slot runs out (while the app is open; the screen stays on while running).
- Unfinished tasks carry over to the next day, marked "From" the day they came from.

**Briefings**
- Numbered list with the date it was recorded and an optional deadline (days left, or days late in red).
- Sort by deadline, copy as a WhatsApp list, or send a briefing to To do from its edit sheet.

## Card buttons

- **To do** cards: Skip, Done, Priority. The running task: Skip, +10 min, Done.
- **Briefings** cards: Skip, Done, Today (moves it into To do), Priority.
- **Priority** moves a card to the top (just under the running task) and marks it red. Tap again to remove the mark.
- **Skip** drops a card into the Skipped section at the bottom. From there: Back to today (or Back to list), or Archive.
- The **Archive** button (box icon, top right) opens everything archived. Restore it, send it to Today, or delete it for good.

## VIP later

- **VIP later** on any To do or Briefings card parks an important task you cannot do yet in a gold "VIP, postponed" section below the list.
- From there: Back to today (or Back to list), Today, or Done. VIP tasks are never archived by accident.

## Daily container

- Tap **+ Daily** on any To do or Briefings card to drop it into today's container. **Daily** in the To do and Briefings bars opens it.
- **Add finished to dos** pulls in everything you ticked off today.
- **Copy with briefing prompt** copies a ready prompt plus your notes, with each one marked done, open or postponed. Paste it into ChatGPT or Claude, then paste the answer into the Owner tab to publish it.
- Past days are kept (last 40) and can be picked from the dropdown.

## Backup file

- **Download backup file** saves everything (To do, Briefings, recordings, archive, daily containers) as one `.json` file.
- **Upload backup file** loads it back after data loss or on a new phone. Undo is offered straight after.
- Found at the bottom of To do and in Menu > Backup. Google Drive backups use the same format, so they can be uploaded too.

## Live owner updates

- On any recording tap **Owner**. AI (Claude or OpenAI, a few pence a month) turns it into a clear professional update with a tag, and it goes live on the owner page within seconds. Undo is offered straight away.
- The owner page refreshes itself every minute. Tags across the top; date, day and time of day on the left; new updates marked.

## Phone, iPad and laptop

- Menu > tick **Sync this device**, then **Copy link for my other devices** and open it on the iPad or laptop. All devices show the same lists.

## Task list file

- **Download task list (Excel)** saves every task with its status (Priority, Open, VIP postponed, Skipped, Done, Archived). Edit it in Excel or Google Sheets if you like, then **Upload file** to load it back. Tasks are matched by ID, so nothing is duplicated.

## Owner tab

- Build a daily briefing for the owner: add points with a tag (Plumbing, Kayana, Waste management, anything), paste points from another AI as `Tag | point` (for an earlier day: `24 Nov | 20:53 | Tag | point`, and the point keeps that date and time), or use **Send to owner** when editing a Briefings card.
- **Publish to owner** sends the points to a private owner page hosted by Google. The owner can filter by month, date (dropdown or calendar) and tag, and search.
- The owner never sees the rest of the app.
- Sent points can be edited (republished) or removed from the owner page.
- With a password (`EDIT_PIN` in Script Properties) people can post straight on the owner page: talk, type or paste one update or many. They can also edit and delete. See [apps-script/SETUP.md](apps-script/SETUP.md).
- The app also backs itself up to Google Drive every day you open it.
- Setup: [apps-script/SETUP.md](apps-script/SETUP.md).

## Gestures (To do and Briefings)

- Tap a card to edit text, colour, tag, length or deadline.
- Swipe right = done. Swipe left = delete. Both can be undone.
- Hold a card (or the dotted handle) and slide to move it up or down.

## Using it

1. Open the GitHub Pages link in Safari on your iPhone.
2. Tap Share, then Add to Home Screen.
3. Recording needs Siri and Dictation switched on. If the red button cannot record, it opens a blank note so you can use the keyboard mic.

## Good to know

- Saved in the browser on one device. Menu, Copy backup now and then.
- No server, no login, no running costs. One `index.html` file.
