---
description: Deletes trash older than 90 days from temp/trash without asking. If nobody has missed it in three months it can go. Safe to run daily. Anything younger stays unless the operator approves.
---

# Trash Cleanup

The one place the agent deletes without asking, and only from `temp/trash/`, only what has sat there
more than 90 days.

## Steps

1. **List the folders in `temp/trash/`.** Each is named for the day its contents were thrown away
   (`YYYY-MM-DD`).
2. **Pick the ones more than 90 days old.** Go by the date in the folder name, not the dates on the
   files inside. If none are old enough, stop here.
3. **Delete exactly those folders**, each by its full path. Never use a wildcard.
4. **Check** that they are gone and that every younger folder is still there.
5. **Report** in one or two lines: which folders were deleted and what is still in the trash.

Rules:
- Skip anything in the trash that is not a folder named with a date, and mention it in the report.
- Skip any folder that is a link to somewhere else.
- Emptying younger trash needs the operator's explicit approval each time, as its own request.
- Never delete anything outside `temp/trash/`.
