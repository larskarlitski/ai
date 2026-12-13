async function request(config, input, state) {
  let key = process.env[config.credentialName ?? "OPENAI_API_KEY"];

  let baseURL = config.baseURL ?? "https://api.openai.com/v1";

  let r = await fetch(`${baseURL}/responses`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${key}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: config.model,
      tools: [
        {
          type: "function",
          name: "execute",
          description: "Executes a command in a sandboxed environment with the bash shell.",
          parameters: {
            type: "object",
            properties: {
              "command": { type: "string", description: "The command to execute." }
            }
          }
        }
      ],
      previous_response_id: state,
      input
    })
  });

  if (!r.ok)
    throw new Error(`Server returned ${r.status}: ${await r.text()}`);

  let response = await r.json();
  if (response.error)
    throw new Error(response.error.message ?? response.error);
  if (response.status !== "completed")
    throw new Error(`Model returned status ${response.status}`);

  let messages = [], commands = [];
  for (let item of response.output) {
    switch (item.type) {
      case "message":
        messages.push(item.content.map(c => c.text ?? c.refusal ?? "").join("\n"));
        break;
      case "reasoning":
        for (let { text } of item.summary ?? [])
          messages.push(text);
        break;
      case "function_call":
        commands.push({ id: item.call_id, command: JSON.parse(item.arguments).command });
        break;
      default:
        throw new Error(`Unsupported output type: ${item.type}`);
    }
  }

  return { messages, commands, state: response.id };
}

export async function start(config, instructions, prompt) {
  let input = [];
  if (instructions !== undefined)
    input.push({ role: "system", content: instructions });
  for (let message of prompt)
    input.push({ role: "user", content: message });

  return await request(config, input);
}

export async function turn(config, results, state) {
  let input = results.map(({ id, result }) => ({
    type: "function_call_output",
    call_id: id,
    output: JSON.stringify(result)
  }));

  return await request(config, input, state);
}
