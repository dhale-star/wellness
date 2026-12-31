# Changelog

## 1.0.1 (2026-12-31)
- One bottom bar for Wellness and Training, the same in both: Today, Training, History, Settings
- Training can open a page here by its address: `../wellness/#history` and `../wellness/#settings`. Anything else opens Today
- A tap on Training shows at once. "Opening Training…" only appears when it takes longer than half a second
- The title and date stay at the top with a solid background, on every page
- The open phone held upright: every number to tap is at least 44 wide

## 1.0.0 (2026-12-31)
Wellness carries on from Headache Log 1.1.0 (never published) at its own address, with its own storage.
- Restores a Headache Log export completely and keeps the same log id
- Morning check, weekly check-in and a monthly WHO-5; mood in the bedtime check
- The wording, scale and start day of every question are kept in the log
- Keeps a copy of the morning check and weekly check-in for the training tracker (`well_daily_v1`). Nothing else goes in it
- Morning check: "Times woken up", 0 to 5+. It stays in Wellness and is not in the copy for the training tracker
- One home-screen icon for Wellness and Training
- New look, shared with Training and Groceries: one row of answers per question, a progress strip over each check, checks fill the screen, two columns on an open Duo
- Today screen: large buttons for the morning check, the bedtime check and Training, the one that is due first; Headache and Medicine open pages of their own; days with a painkiller in the last 28; what the tracker says about its week (`trk_home_v1`, only read); a backup line
- Morning checks start on Friday 1 January 2027, the weekly check-in with the week of 28 December 2026
- Erasing takes the erased answers back from Training too, and keeps them taken back
- Two copies of the app open at once: a restore checks what is really stored, and a copy left behind by an erase or restore reads everything again
- Yesterday's missed bedtime check stays listed after tonight's is saved
- Taps wait while Training opens, also when it is opened by hand. By hand it gets 20 seconds, then a message
- A restore that the phone stored but reported as failed is recognised, and medicines not yet stored are kept
- A headache's days follow the clock where it happened, also after travelling
- Opens straight into Training while a workout is going on (the session timer runs), wherever you left; no longer after a finished one
