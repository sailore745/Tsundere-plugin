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
      plugin.storage.lastStatus ??= "Ready";

      unpatch = patcher.instead("sendMessage", MessageActions, (args, orig) => {
        const msg = args?.[1];
        if (!plugin.storage.enabled || !msg?.content || msg.content.startsWith("http")) {
          return orig(...args);
        }

        const key = String(plugin.storage.apiKey || "").trim();
        if (!key) {
          plugin.storage.lastStatus = "Error: Gemini API key is empty!";
          return orig(...args);
        }

        return (async () => {
          try {
            plugin.storage.lastStatus = "Sending to Gemini...";
            const url = `https://googleapis.com{encodeURIComponent(key)}`;
            const res = await fetch(url, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                systemInstruction: {
                  parts: [
                    {
                      text: "Rewrite the user's message in a classic anime tsundere style (flustered, proud, defensive, secretly caring, occasional 'hmph' or 'b-baka'). Keep the original meaning. Output ONLY the rewritten message."
                    }
                  ]
                },
                contents: [
                  {
                    role: "user",
                    parts: [{ text: msg.content }]
                  }
                ],
                generationConfig: {
                  maxOutputTokens: 150,
                  temperature: 0.8
                }
              })
            });

            const rawText = await res.text();
            if (!rawText) {
              plugin.storage.lastStatus = `HTTP ${res.status}: Empty response`;
              return orig(...args);
            }

            const data = JSON.parse(rawText);
            if (!res.ok) {
              plugin.storage.lastStatus = `API ${res.status}: ${data?.error?.message || rawText.slice(0, 80)}`;
              return orig(...args);
            }

            const rewritten = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
            if (rewritten) {
              msg.content = rewritten;
              plugin.storage.lastStatus = "Success! Message converted.";
            } else {
              plugin.storage.lastStatus = "Error: Empty reply from Gemini.";
            }
          } catch (e) {
            plugin.storage.lastStatus = `Error: ${e?.message || e}`;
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
            title: "Gemini API Key",
            placeholder: "AIza...",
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
