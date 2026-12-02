/** biome-ignore-all lint/complexity/useLiteralKeys: <i like it> */
import Settings from "./settings.jsx";
import { cmdDisplays, sendTextMessage as sendText, makeDefaults } from "../../common/index.js";
import { findByProps } from "@vendetta/metro";
import { before } from "@vendetta/patcher";
import { storage } from "@vendetta/plugin";
import { commands } from "@vendetta";

const patches = [];

const DEFAULT_SYSTEM_PROMPT =
	"Rewrite the user's message in a classic tsundere tone: act reluctant, slightly flustered, or dismissive at first ('Hmph, it's not like I wanted to reply or anything...', 'B-baka!'), while still clearly conveying the original meaning. Keep it concise and natural for chat. Output ONLY the rewritten message.";

const DEFAULT_STORAGE = {
	stats: {
		global_counter: 0,
		history: [],
	},
	settings: {
		api: {
			base_url: "https://api.openai.com/v1",
			api_key: "",
			model: "gpt-4o-mini",
			system_prompt: DEFAULT_SYSTEM_PROMPT,
			temperature: 0.85,
			timeout_ms: 8000,
		},
		convert_messages: true,
		defaults: {
			send: true,
		},
	},
};

async function rewriteTsundere(text: string): Promise<string> {
	const trimmed = text?.trim();
	if (!trimmed) return text;

	const apiCfg = storage?.["settings"]?.["api"] ?? DEFAULT_STORAGE.settings.api;
	const apiKey = (apiCfg.api_key ?? "").trim();
	if (!apiKey) {
		return text;
	}

	const baseUrl = (apiCfg.base_url || DEFAULT_STORAGE.settings.api.base_url).replace(/\/+$/, "");
	const model = apiCfg.model || DEFAULT_STORAGE.settings.api.model;
	const systemPrompt = apiCfg.system_prompt || DEFAULT_SYSTEM_PROMPT;
	const temperature = typeof apiCfg.temperature === "number" ? apiCfg.temperature : 0.85;
	const timeoutMs = typeof apiCfg.timeout_ms === "number" ? apiCfg.timeout_ms : 8000;

	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);

	try {
		const res = await fetch(`${baseUrl}/chat/completions`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Authorization: `Bearer ${apiKey}`,
			},
			body: JSON.stringify({
				model,
				temperature,
				messages: [
					{ role: "system", content: systemPrompt },
					{ role: "user", content: trimmed },
				],
			}),
			signal: controller.signal,
		});

		if (!res.ok) {
			throw new Error(`API HTTP ${res.status}`);
		}

		const data = await res.json();
		const rewritten = data?.choices?.[0]?.message?.content?.trim();
		return rewritten || text;
	} catch (err) {
		console.warn("[tsundereAI] Rewrite failed, keeping original text:", err);
		return text;
	} finally {
		clearTimeout(timer);
	}
}

function recordHistory(input: string, output: string) {
	const stats = storage?.["stats"];
	if (!stats) return;

	stats.global_counter = (stats.global_counter ?? 0) + 1;
	if (!Array.isArray(stats.history)) stats.history = [];

	stats.history.unshift({
		timestamp: Date.now(),
		input,
		output,
	});

	if (stats.history.length > 25) {
		stats.history.length = 25;
	}
}

export default {
	settings: Settings,
	onUnload() {
		for (const unpatch of patches) {
			try {
				unpatch();
			} catch {
				// ignore cleanup errors on unload
			}
		}
		patches.length = 0;
	},
	onLoad() {
		makeDefaults(vendetta.plugin.storage, DEFAULT_STORAGE);

		patches.push(
			commands.registerCommand(
				cmdDisplays({
					type: 1,
					applicationId: "-1",
					inputType: 1,
					name: "tsundere",
					description: "Rewrite text in a tsundere tone using AI",
					options: [
						{
							type: 3,
							required: true,
							name: "input",
							description: "Text to rewrite",
						},
						{
							type: 5,
							required: false,
							name: "send",
							description: `Send rewritten text to chat (default: ${storage["settings"]["defaults"]["send"]})`,
						},
					],
					execute: async (rawArgs) => {
						try {
							const args = new Map(rawArgs.map((o) => [o.name, o]));
							const input = String(args.get("input")?.value ?? "");
							const ephemeral = !(args.get("send")?.value ?? storage["settings"]["defaults"]["send"]);

							const output = await rewriteTsundere(input);
							recordHistory(input, output);

							sendText("currentChannel", output, ephemeral);
						} catch (e: any) {
							console.error(e);
							alert(`Error running /tsundere:\n${e?.stack ?? e}`);
						}
					},
				}),
			),
		);

		const Messages = findByProps("sendMessage", "receiveMessage");
		if (Messages?.sendMessage) {
			let isRewriting = false;

			patches.push(
				before("sendMessage", Messages, (args) => {
					const msg = args?.[1];
					if (!msg || typeof msg.content !== "string") return;
					if (!storage["settings"]["convert_messages"]) return;
					if (msg._command_output || msg._tsundere_processed) return;
					if (isRewriting) return;

					const originalContent = msg.content;
					if (!originalContent.trim()) return;

					// Cancel immediate raw send and re-dispatch once rewritten
					msg._tsundere_processed = true;
					isRewriting = true;

					const channelId = args[0];
					const extraArgs = args.slice(2);

					void (async () => {
						try {
							const rewritten = await rewriteTsundere(originalContent);
							recordHistory(originalContent, rewritten);
							msg.content = rewritten;
							Messages.sendMessage(channelId, msg, ...extraArgs);
						} finally {
							isRewriting = false;
						}
					})();

					return false;
				}),
			);
		}
	},
};
