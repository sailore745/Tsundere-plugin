(() => {
  const { metro, patcher, plugin, ui } = vendetta;
  const { React, ReactNative } = metro.common;
  const { Forms } = ui.components;
  const { FormSection, FormInput, FormSwitchRow } = Forms;

  const MessageActions = metro.findByProps("sendMessage", "receiveMessage");
  let unpatch;

  return {
    onLoad() {
      plugin.storage.apiKey ??= "";
      plugin.storage.enabled ??= true;

      unpatch = patcher.instead("sendMessage", MessageActions, async (args, orig) => {
        const [, msg] = args;
        if (!plugin.storage.enabled || !plugin.storage.apiKey || !msg?.content || msg.content.startsWith("http")) {
          return orig(...args);
        }

        try {
          const res = await fetch("https://groq.com", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${plugin.storage.apiKey.trim()}`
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
          const rewritten = data?.choices?.[0]?.message?.content?.trim();
          if (rewritten) msg.content = rewritten;
        } catch (e) {
          console.error("[TsundereAI]", e);
        }

        return orig(...args);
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
            value: plugin.storage.enabled,
            onValueChange: (v) => {
              plugin.storage.enabled = v;
              forceUpdate();
            }
          }),
          React.createElement(FormInput, {
            title: "Groq API Key",
            placeholder: "gsk_...",
            value: plugin.storage.apiKey,
            onChange: (v) => {
              plugin.storage.apiKey = v;
              forceUpdate();
            }
          })
        )
      );
    }
  };
})();
