---
name: md-unlog
description: Stop mirroring this session into the linked markdown note. Usage - /learn:md-unlog
disable-model-invocation: true
---

# Unlink the lesson log

Do exactly this, with no other work:

1. If `.learn/md-log.json` does not exist in the current working directory, reply `No file linked.` and stop.
2. Read it to learn the linked path, then delete `.learn/md-log.json` and, if present, `.learn/md-log.state.json`. Do not touch the note itself.
3. Reply with one line: `Unlinked: <path>`.
