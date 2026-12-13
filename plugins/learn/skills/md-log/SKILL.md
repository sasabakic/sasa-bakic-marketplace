---
name: md-log
description: Link a markdown note (e.g. in Obsidian) to this session so the lesson is mirrored into it live. Usage - /learn:md-log <path-to-existing-note.md>
argument-hint: <path-to-note.md>
disable-model-invocation: true
---

# Link the lesson log

The user wants this session mirrored into the markdown file: `$ARGUMENTS`

Do exactly this, with no other work:

1. If no path was given, reply `Usage: /learn:md-log <path-to-note.md>` and stop.
2. Resolve the path to an absolute path (relative paths are relative to the current working directory; expand `~`).
3. Check that it exists and is a regular file. If not, reply `File does not exist: <path>` and stop. **Never create the note or any folder for it** — a typo must not scatter files around the vault.
4. Write `.learn/md-log.json` in the current working directory (create the `.learn` folder if needed) with exactly:
   ```json
   { "file": "<absolute path>" }
   ```
5. Reply with one line: `Linked: <absolute path>. This session is backfilled into the note when this reply ends, then mirrored live.`

The plugin's hooks do the mirroring; you never write to the note yourself. Stop with `/learn:md-unlog`.
