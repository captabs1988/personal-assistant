# Personal Assistant

A rough and tough, one-thumb app for a busy office day. Talk, keep the good bits, run the day in 20 minute blocks.

## Two tabs

**Record**, one page from top to bottom:

1. Tap the red button and talk, or tap **Paste from ChatGPT**. Lines like `Date | #Tag | text`, tables and bullet points become one draft each.
2. **Drafts**: only you see these. Edit the words, tag, date and time. Add up to 6 photos or videos. **To do** moves it to your tasks instead.
3. **Final** (right side of a draft): the owners see it, with its photos. Spoken and plain pasted words are tidied by AI on the way. Lines in your own format go exactly as written.
4. Below, **Final** lists what the owners see. **Edit** opens it as a draft again while the owners keep the old words. **Take back** removes it from the owners and puts it back in your drafts.

Photos and videos need link 1 of Kingston Headquarters on the phone (they go through its script).

**To do**, or **Both**.
- Keeps the last 100 recordings. The oldest drops off when a new one comes in.

**To do**
- Paste bullet points, a numbered list or table rows into "Paste a list or table". Each line becomes a 20 min task.
- Write "30 min" or "1h" in a line to set its length. Tap the length on a card to cycle 10, 20, 30, 45, 60.
- Tap **Start**: the first task goes on the clock and every task gets a time slot in order.
- **Done** early or **+10 min** and every later slot shifts to fit.
- Beeps and vibrates when a slot runs out (while the app is open; the screen stays on while running).
- Unfinished tasks carry over to the next day, marked "From" the day they came from.

## Card buttons

- **To do** cards: Skip, Done, Priority. The running task: Skip, +10 min, Done.
- **Priority** moves a card to the top (just under the running task) and marks it red. Tap again to remove the mark.
- **Skip** drops a card into the Skipped section at the bottom. From there: Back to today (or Back to list), or Archive.
- The **Archive** button (box icon, top right) opens everything archived. Restore it, send it to Today, or delete it for good.

## VIP later

- **VIP later** on any To do card parks an important task you cannot do yet in a gold "VIP, postponed" section below the list.
- From there: Back to today (or Back to list), Today, or Done. VIP tasks are never archived by accident.

## Daily container

- Tap **+ Daily** on any To do card to drop it into today's container. **Daily** in the To do bar opens it.
- **Add finished to dos** pulls in everything you ticked off today.
- **Copy with briefing prompt** copies a ready prompt plus your notes, with each one marked done, open or postponed. Paste it into ChatGPT or Claude, then tap Paste from ChatGPT on the Record page.
- Past days are kept (last 40) and can be picked from the dropdown.

## Backup file

- **Download backup file** saves everything (To do, drafts, archive, daily containers) as one `.json` file.
- **Upload backup file** loads it back after data loss or on a new phone. Undo is offered straight after.
- Found at the bottom of To do and in Menu > Backup. Google Drive backups use the same format, so they can be uploaded too.

## The owners' page

- The older owner page (hosted by Google) refreshes itself every minute and shows the words, not the photos. Photos and videos show on the Owner page of Kingston Headquarters.
- With a password (`EDIT_PIN` in Script Properties) people can post straight on the older owner page. See [apps-script/SETUP.md](apps-script/SETUP.md).

## Phone, iPad and laptop

- Menu > tick **Sync this device**, then **Copy link for my other devices** and open it on the iPad or laptop. All devices show the same lists.

## Task list file

- **Download task list (Excel)** saves every task with its status (Priority, Open, VIP postponed, Skipped, Done, Archived). Edit it in Excel or Google Sheets if you like, then **Upload file** to load it back. Tasks are matched by ID, so nothing is duplicated.

## Gestures (To do)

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
