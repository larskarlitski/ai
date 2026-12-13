let executeTool = {
  name: "execute",
  description: "Executes a command in a sandboxed environment with the bash shell.",
  input_schema: {
    type: "object",
    properties: {
      "command": {
        type: "string",
        description: "The command to execute."
      }
    }
  }
};

async function request(config, instructions, history) {
  let { model, baseURL, credentialName } = config;
  let [ url, headers, body ] = config.api === "anthropic-vertex"
    ? vertexAPI(model, baseURL, credentialName)
    : messagesAPI(model, baseURL, credentialName);

  let r = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify({
      system: instructions,
      messages: history,
      tools: [ executeTool ],
      ...body
    })
  });

  if (!r.ok)
    throw new Error(`Server returned ${r.status}: ${await r.text()}`);

  let response = await r.json();
  if (response.error)
    throw new Error(response.error.message ?? response.error);

  let messages = [], commands = [];
  for (let block of response.content) {
    switch (block.type) {
      case "text":
        messages.push(block.text);
        break;

      case "thinking":
        if (block.thinking)
          messages.push(block.thinking);
        break;

      case "tool_use":
        commands.push({ id: block.id, command: block.input.command });
        break;

      default:
        throw new Error(`Unknown content block: ${block.type}`);
    }
  }

  let state = {
    instructions,
    history: [ ...history, { role: "assistant", content: response.content } ]
  };
  return { messages, commands, state };
}

function messagesAPI(model, baseURL, credentialName) {
  let url = baseURL !== undefined ? `${baseURL}/messages` : "https://api.anthropic.com/v1/messages";

  let headers = {
    "content-type": "application/json",
    "x-api-key": process.env[credentialName ?? "ANTHROPIC_API_KEY"],
    "anthropic-version": "2023-06-01"
  };

  let body = {
    cache_control: { type: "ephemeral" },
    max_tokens: 4096,
    model
  };

  return [ url, headers, body ];
}

function vertexAPI(model, baseURL, credentialName) {
  let url = `${baseURL}/${model}:streamRawPredict`;

  let key = process.env[credentialName];
  let headers = {
    "content-type": "application/json",
    "authorization": `Bearer ${key}`
  };

  let body = {
    cache_control: { type: "ephemeral" },
    max_tokens: 4096,
    anthropic_version: "vertex-2023-10-16"
  };

  return [ url, headers, body ];
}

export async function start(config, instructions, prompt) {
  let history = prompt.map(content => ({ role: "user", content }));

  return await request(config, instructions, history);
}

export async function turn(config, results, state) {
  let toolResults = results.map(({ id, result }) => ({
    role: "user",
    content: [ { type: "tool_result", tool_use_id: id, content: result } ]
  }));

  return await request(config, state.instructions, [ ...state.history, ...toolResults ]);
}
