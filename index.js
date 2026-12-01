(() => {
  const { metro, patcher, plugin, ui } = vendetta;
  const { React, ReactNative } = metro.common;
  const { Forms } = ui.components;
  const { FormSection, FormInput, FormSwitchRow, FormRow } = Forms;

  const MessageActions = metro.findByProps("sendMessage", "receiveMessage");
  let unpatch;

  return {
    onLoad() {
      plugin.storage.apiKey ??= "";
      plugin.storage.enabled ??= true;
      plugin.storage.lastStatus ??= "Ready (no messages sent yet)";

      unpatch = patcher.instead("sendMessage", MessageActions, (args, orig) => {
        const msg = args?.[1];
        if (!plugin.storage.enabled || !msg?.content || msg.content.startsWith("http")) {
          return orig(...args);
        }

        const key = String(plugin.storage.apiKey || "").trim();
        if (!key) {
          plugin.storage.lastStatus = "Error: API key is empty!";
          return orig(...args);
        }

        return (async () => {
          try {
            plugin.storage.lastStatus = "Sending to Groq...";
            const res = await fetch("https://groq.com", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${key}`
              },
              body: JSON.stringify({
                model: "llama-3.1-8b-instant",
                messages: [
                  {
                    role: "system",
                    content: "Rewrite the user's message in a classic anime tsundere style (flustered, proud, defensive, secretly caring, occasional 'hmph' or 'b-baka'). Keep the original meaning. Output ONLY the rewritten message."
                  },
                  { role: "user", content: msg.content }
                ],
                max_tokens: 150,
                temperature: 0.8
              })
            });

            const data = await res.json();
            if (!res.ok) {
              plugin.storage.lastStatus = `API Error ${res.status}: ${data?.error?.message || "Unknown"}`;
              return orig(...args);
            }

            const rewritten = data?.choices?.[0]?.message?.content?.trim();
            if (rewritten) {
              msg.content = rewritten;
              plugin.storage.lastStatus = "Success! Last message converted.";
            } else {
              plugin.storage.lastStatus = "Error: Empty reply from Groq.";
            }
          } catch (e) {
            plugin.storage.lastStatus = `Fetch Error: ${e?.message || e}`;
          }

          return orig(...args);
        })();
      });
    },

    onUnload() {
      if (unpatch) unpatch();
    },

    settings: () => {
      const [, forceUpdate] = React.useReducer((x) => x + 1, 0);
      return React.createElement(
        ReactNative.ScrollView,
        null,
        React.createElement(
          FormSection,
          { title: "TsundereAI Settings" },
          React.createElement(FormSwitchRow, {
            label: "Enable Tsundere Mode",
            value: Boolean(plugin.storage.enabled),
            onValueChange: (v) => {
              plugin.storage.enabled = v;
              forceUpdate();
            }
          }),
          React.createElement(FormInput, {
            title: "Groq API Key",
            placeholder: "gsk_...",
            value: String(plugin.storage.apiKey || ""),
            onChange: (v) => {
              const val = typeof v === "string" ? v : v?.nativeEvent?.text ?? "";
              plugin.storage.apiKey = val;
              forceUpdate();
            }
          }),
          React.createElement(FormRow, {
            label: "Status",
            subLabel: String(plugin.storage.lastStatus || "Idle")
          })
        )
      );
    }
  };
})();
