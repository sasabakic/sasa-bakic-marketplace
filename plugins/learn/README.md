# learn

An AI learning system for Claude Code, packaged as a plugin. Ported from
[amosblomqvist/learn](https://github.com/amosblomqvist/learn), a configuration for the
pi coding agent, shown in [How I Use AI to Learn Things](https://www.youtube.com/watch?v=kzcI5F4tGiU).
The teaching philosophy and the skill text are the original author's.

## What's in it

- `skills/teach/` — the philosophy and the process (probe → plan → teach), plus the quiz protocol
- `skills/visualize/` — adds a minimal diagram when an idea is clearer as a picture
- `skills/md-log/`, `skills/md-unlog/` — link / unlink a markdown note that mirrors the session
- `agents/researcher.md` — web research subagent used to verify facts before they are taught
- `agents/svg-maker.md` — draws geometric pictures as SVG and checks them by looking at a preview
- `hooks/hooks.json` + `scripts/md-log.mjs` — the lesson log itself

## Install

From the marketplace this plugin lives in:

```
/plugin marketplace add <path-or-github-repo-of-the-marketplace>
/plugin install learn@sasa-bakic-marketplace
```

After editing the plugin: `/plugin marketplace update sasa-bakic-marketplace`.

## Use

1. Open Claude Code in your learning folder — ideally your Obsidian vault or a folder inside it.
2. Create an empty note, then link it: `/learn:md-log path/to/note.md`
3. Ask to be taught something. Read the lesson in Obsidian; answer the popups in the terminal.
4. `/learn:md-unlog` stops the mirroring.

The note receives your prompts, Claude's text, and each question with your answer. Markdown,
LaTeX math (`$…$`), Mermaid diagrams and `![[…]]` embeds all render in Obsidian.

## How it differs from the pi original

| pi | Here |
|---|---|
| `quiz` tool with its own popup | A protocol on the built-in question popup: 2–3 options plus "I don't know"; "Other" is the note field; Claude grades in its next message |
| `ask_user_question` extension | The built-in `AskUserQuestion` tool |
| `md-log` extension | Hooks + `scripts/md-log.mjs` |
| Mermaid rendered to PNG by a maker subagent | Mermaid written inline; Obsidian draws it |
| SVG rendered to PNG with `rsvg-convert` | SVG saved as `.svg`; preview check through macOS Quick Look (`qlmanage`) |

## Requirements

- Claude Code, with Node.js on the PATH (for the lesson log hook)
- macOS for the SVG preview check (`qlmanage`); elsewhere the picture is checked from its source only
- Obsidian, or any viewer that renders markdown, to read the note

## Files it creates in your learning folder

- `.learn/md-log.json` and `.learn/md-log.state.json` — which note is linked, and what is already logged
- `viz/` — saved SVG pictures

## Notes

The teaching skill is written for one learner. Edit `skills/teach/SKILL.md` to fit how you learn best.
