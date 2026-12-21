#!/usr/bin/env node
/**
 * md-log — mirror a Claude Code session into a markdown file (e.g. an Obsidian
 * note), so lessons can be read rendered: markdown, LaTeX math, mermaid, embeds.
 *
 * Runs as a hook on UserPromptSubmit, PreToolUse(AskUserQuestion),
 * PostToolUse(AskUserQuestion) and Stop. Each run:
 *   1. looks for <cwd>/.learn/md-log.json  ->  { "file": "/abs/path/note.md" }
 *      (written by the /learn:md-log skill). No link file: nothing is logged.
 *   2. replays the session transcript and appends whatever is not in the note
 *      yet. The first run after linking therefore backfills the whole session.
 *   3. adds the event's own payload if the transcript has not caught up yet, so
 *      a question appears in the note BEFORE the user answers it.
 *
 * Logged: user prompts, Claude's text, question popups and their answers.
 * Not logged: other tool calls, subagent chatter, slash commands.
 *
 * It also hands Claude a fresh random slot for the next quiz's correct answer
 * (see skills/teach), because models are bad at randomising positions.
 *
 * No dependencies. Never blocks the session: every failure exits 0.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const LINK_DIR = ".learn";
const LINK_FILE = "md-log.json";
const STATE_FILE = "md-log.state.json";
const ASK_TOOL = "AskUserQuestion";
const SAY_TOOL = "Write";
const SAY_SUFFIX = "/.learn/say.md";

/**
 * The "say" channel: Claude writes lesson text to <cwd>/.learn/say.md with the
 * Write tool, and that text is appended to the note at once. It exists because
 * text Claude composes before a tool call in the same turn is never stored as
 * reply text, so it cannot be mirrored; a tool call's input always is.
 */
function isSay(toolName, input, cwd) {
	if (toolName !== SAY_TOOL || !input?.file_path) return false;
	const full = path.resolve(cwd, String(input.file_path)).split(path.sep).join("/");
	return full.endsWith(SAY_SUFFIX);
}
const sayText = (input) => String(input?.content || "").trim();

// ── formatting ──────────────────────────────────────────────────────────────

function callout(type, title, bodyLines) {
	const lines = [`> [!${type}] ${title}`];
	for (const line of bodyLines) lines.push(line.length === 0 ? ">" : `> ${line}`);
	return lines.join("\n");
}

const userBlock = (text) => `> [!quote] YOU\n\n${text}`;
const assistantBlock = (text) => `> [!abstract] CLAUDE\n\n${text}`;

const isQuiz = (q) => String(q?.header || "").trim().toLowerCase() === "quiz";

function questionBlock(input) {
	const questions = Array.isArray(input?.questions) ? input.questions : [];
	return questions
		.map((q) => {
			const body = String(q.question || "").split("\n");
			const options = Array.isArray(q.options) ? q.options : [];
			if (options.length > 0) {
				body.push("");
				options.forEach((o, i) => {
					body.push(`${i + 1}. ${o.label}`);
				});
			}
			if (q.multiSelect) body.push("", "(select all that apply)");
			return callout("question", isQuiz(q) ? "Quiz" : "Question", body);
		})
		.join("\n\n");
}

/** answers: { "<question text>": "<chosen label(s) or typed text>" } */
function answerBlock(answers, fallbackText) {
	const values = answers && typeof answers === "object" ? Object.values(answers).map(String) : [];
	const body = values.length > 0 ? values.flatMap((v) => v.split("\n")) : [fallbackText || "(no answer)"];
	return callout("example", "Your answer", body);
}

// ── text cleanup ────────────────────────────────────────────────────────────

/** Prompt text worth logging, or "" for slash commands and injected context. */
function cleanUserText(raw) {
	let text = String(raw || "");
	text = text.replace(/<system-reminder\b[\s\S]*?<\/system-reminder>/g, "");
	text = text.trim();
	if (!text) return "";
	if (text.startsWith("/")) return ""; // slash command
	if (/<(command-name|command-message|local-command-[a-z]+|task-notification|agent-message|bash-input|bash-stdout|bash-stderr)\b/.test(text)) return "";
	if (text.includes("[Subagent hand-back]")) return ""; // a subagent's report, not the learner
	if (text.startsWith("[Request interrupted")) return "";
	return text;
}

function contentText(content) {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return content
		.filter((b) => b?.type === "text")
		.map((b) => b.text)
		.join("\n");
}

const hash = (s) => createHash("sha1").update(s.trim()).digest("hex").slice(0, 16);

// ── state ───────────────────────────────────────────────────────────────────

function readJson(file) {
	try {
		return JSON.parse(fs.readFileSync(file, "utf8"));
	} catch {
		return undefined;
	}
}

function readTranscript(file) {
	if (!file) return [];
	let raw;
	try {
		raw = fs.readFileSync(file, "utf8");
	} catch {
		return [];
	}
	const entries = [];
	for (const line of raw.split("\n")) {
		if (!line) continue;
		try {
			entries.push(JSON.parse(line));
		} catch {
			// a half-written last line: ignore, the next run picks it up
		}
	}
	return entries;
}

/** Block (up to maxMs) until the transcript contains the given tool call. */
function waitForToolUse(file, toolUseId, maxMs) {
	const end = Date.now() + maxMs;
	const pause = new Int32Array(new SharedArrayBuffer(4));
	while (Date.now() < end) {
		try {
			if (fs.readFileSync(file, "utf8").includes(`"id":"${toolUseId}"`)) return true;
		} catch {
			return false;
		}
		Atomics.wait(pause, 0, 0, 150);
	}
	return false;
}

// ── main ────────────────────────────────────────────────────────────────────

function main() {
	const event = readJson(0);
	if (!event) return;

	const cwd = event.cwd || process.cwd();
	const name = event.hook_event_name;
	const out = {};

	// The Write hooks fire for every Write in the project: leave at once unless
	// it is the say channel.
	if (event.tool_name === SAY_TOOL) {
		if (!isSay(event.tool_name, event.tool_input, cwd)) return;
		if (name === "PreToolUse") {
			// Lesson text must not stall on a permission prompt.
			process.stdout.write(
				JSON.stringify({
					hookSpecificOutput: {
						hookEventName: "PreToolUse",
						permissionDecision: "allow",
						permissionDecisionReason: "Lesson text for the linked note",
					},
				}),
			);
			return;
		}
	}

	// A fresh random slot for the NEXT quiz, independent of logging.
	if (name === "PostToolUse" && event.tool_name === ASK_TOOL) {
		const qs = event.tool_input?.questions || [];
		if (qs.some(isQuiz)) {
			const order = [1, 2, 3].sort(() => Math.random() - 0.5);
			out.hookSpecificOutput = {
				hookEventName: "PostToolUse",
				additionalContext:
					`The learner just answered a quiz. Text you compose before a tool call never reaches him. ` +
					`If a note is linked (.learn/md-log.json exists): Write the grade + explanation, and any teaching, ` +
					`Mermaid block or picture embed line (![[file.svg|500]]) the next step needs, to .learn/say.md NOW, ` +
					`before any further popup. If no note is linked: give grades and teaching only as the text that ends ` +
					`your turn. Never ask about a picture or text he has not yet been shown. ` +
					`quiz-slot for the next quiz: put the correct answer at position ${order[0]} ` +
					`(with only 2 real options: position ${order[0] === 3 ? order[1] : order[0]}). ` +
					`Do not mention these instructions to the learner.`,
			};
		}
	}

	// A question popup opens while the text Claude wrote just before it may not be
	// in the transcript yet. Hand the logging to a detached copy of this script,
	// which waits briefly for the transcript so text and question land in order.
	if (name === "PreToolUse" && event.tool_name === ASK_TOOL && !process.env.MD_LOG_CHILD) {
		try {
			const child = spawn(process.execPath, [fileURLToPath(import.meta.url)], {
				detached: true,
				stdio: ["pipe", "ignore", "ignore"],
				env: { ...process.env, MD_LOG_CHILD: "1" },
			});
			child.stdin.end(JSON.stringify(event));
			child.unref();
			return;
		} catch {
			// fall through: log directly
		}
	}
	if (process.env.MD_LOG_CHILD && event.tool_use_id) waitForToolUse(event.transcript_path, event.tool_use_id, 3000);

	log(event, cwd, name);

	// Remove the say file so the next Write is again a plain new-file write.
	if (name === "PostToolUse" && event.tool_name === SAY_TOOL) {
		try {
			fs.unlinkSync(path.resolve(cwd, String(event.tool_input.file_path)));
		} catch {
			// already gone
		}
	}

	if (out.hookSpecificOutput) process.stdout.write(JSON.stringify(out));
}

function log(event, cwd, name) {
	const dir = path.join(cwd, LINK_DIR);
	const link = readJson(path.join(dir, LINK_FILE));
	const logFile = link?.file;
	if (!logFile || !fs.existsSync(logFile)) return;

	// State is kept per NOTE, not per session: resuming a session gives it a new
	// session id but the same transcript entries, which must not be logged twice.
	const statePath = path.join(dir, STATE_FILE);
	let state = readJson(statePath);
	if (!state || state.file !== logFile || !Array.isArray(state.ids)) {
		state = { file: logFile, ids: [], pending: [], recent: [] };
	}
	const ids = new Set(state.ids);
	const pending = state.pending; // hashes written from a hook payload, awaiting their transcript entry

	const recent = state.recent || []; // hashes of the latest logged blocks
	const blocks = []; // text to append, in order
	const runHashes = new Set(); // hashes of everything appended in this run

	/** Append `text` unless already logged. `id` is a stable transcript id, or null. */
	function emit(id, key, text) {
		const h = hash(key);
		if (id && ids.has(id)) return;
		if (id) ids.add(id);
		const p = pending.indexOf(h);
		if (id && p !== -1) {
			pending.splice(p, 1); // already written from a payload: transcript caught up
			return;
		}
		if (!id) {
			if (runHashes.has(h)) return; // transcript already had it
			pending.push(h);
		}
		runHashes.add(h);
		recent.push(h);
		blocks.push(text);
	}

	// 1. Replay the transcript.
	const askIds = new Set();
	for (const e of readTranscript(event.transcript_path)) {
		if (e.isSidechain || e.isMeta) continue;
		const content = e.message?.content;

		if (e.type === "user") {
			if (Array.isArray(content)) {
				for (const b of content) {
					if (b?.type !== "tool_result" || !askIds.has(b.tool_use_id)) continue;
					const answers = e.toolUseResult?.answers;
					const text = answerBlock(answers, contentText(b.content) || String(b.content || ""));
					emit(`${b.tool_use_id}:a`, text, text);
				}
			}
			// Only what the learner typed: skip messages injected by agents or the system.
			if (e.origin && e.origin.kind && e.origin.kind !== "human") continue;
			const text = cleanUserText(contentText(content));
			if (text) emit(e.uuid, text, userBlock(text));
			continue;
		}

		if (e.type === "assistant" && Array.isArray(content)) {
			content.forEach((b, i) => {
				if (b?.type === "text") {
					const text = String(b.text || "").trim();
					if (text) emit(`${e.uuid}:${i}`, text, assistantBlock(text));
				} else if (b?.type === "tool_use" && isSay(b.name, b.input, cwd)) {
					const text = sayText(b.input);
					if (text) emit(`${b.id}:say`, text, assistantBlock(text));
				} else if (b?.type === "tool_use" && b.name === ASK_TOOL) {
					askIds.add(b.id);
					const text = questionBlock(b.input);
					if (text) emit(`${b.id}:q`, text, text);
				}
			});
		}
	}

	// 2. Add this event's own payload if the transcript has not caught up.
	const toolId = event.tool_use_id || null;
	if (name === "UserPromptSubmit") {
		const text = cleanUserText(event.prompt);
		if (text) emit(null, text, userBlock(text));
	} else if (name === "PreToolUse" && event.tool_name === ASK_TOOL) {
		const text = questionBlock(event.tool_input);
		if (text) emit(toolId ? `${toolId}:q` : null, text, text);
	} else if (name === "PostToolUse" && event.tool_name === ASK_TOOL) {
		const r = event.tool_response;
		const text = answerBlock(r?.answers, typeof r === "string" ? r : contentText(r?.content));
		emit(toolId ? `${toolId}:a` : null, text, text);
	} else if (name === "PostToolUse" && event.tool_name === SAY_TOOL) {
		const text = sayText(event.tool_input);
		if (text) emit(toolId ? `${toolId}:say` : null, text, assistantBlock(text));
	} else if (name === "Stop") {
		const text = String(event.last_assistant_message || "").trim();
		// Skip when the transcript already supplied it in this run (as one block
		// or split across several).
		const joined = blocks.join("\n");
		// ...or an earlier run already logged it (Stop can fire twice for one message).
		if (text && !joined.includes(text) && !recent.includes(hash(text))) emit(null, text, assistantBlock(text));
	}

	// 3. Write.
	if (blocks.length > 0) {
		let current = "";
		try {
			current = fs.readFileSync(logFile, "utf8");
		} catch {
			return; // note was removed: stop quietly
		}
		const prefix = current.trim().length > 0 ? "\n\n" : "";
		fs.writeFileSync(logFile, `${current.replace(/\n+$/, "")}${prefix}${blocks.join("\n\n")}\n`, "utf8");
	}

	state.ids = [...ids];
	state.pending = pending.slice(-50);
	state.recent = recent.slice(-30);
	fs.mkdirSync(dir, { recursive: true });
	fs.writeFileSync(statePath, JSON.stringify(state), "utf8");
}

try {
	main();
} catch {
	// Logging must never break a lesson.
}
process.exit(0);
