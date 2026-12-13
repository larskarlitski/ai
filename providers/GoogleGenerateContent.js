let executeTool = {
  name: "execute",
  description: "Executes a command in a sandboxed environment with the bash shell.",
  parameters: {
    type: "object",
    properties: {
      "command": {
        type: "string",
        description: "The command to execute."
      }
    }
  }
};

async function request(config, systemInstruction, contents) {
  let baseURL = config.baseURL ?? "https://generativelanguage.googleapis.com/v1beta/models";
  let url = new URL(`${baseURL}/${config.model}:generateContent`);
  url.searchParams.set("key", process.env[config.credentialName ?? "GEMINI_API_KEY"]);

  let r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      system_instruction: systemInstruction,
      contents,
      tools: [ { functionDeclarations: [ executeTool ] } ],
      toolConfig: { functionCallingConfig: { mode: "AUTO" } }
    })
  });

  if (!r.ok)
    throw new Error(`Server returned ${r.status}: ${await r.text()}`);

  let response = await r.json();
  if (response.error)
    throw new Error(response.error.message ?? response.error);

  let content = response.candidates?.[0]?.content;
  if (!Array.isArray(content?.parts) || content.parts.length === 0)
    throw new Error("Model returned no content");

  let messages = [], commands = [];
  for (let part of content.parts) {
    if (part.text !== undefined) {
      messages.push(part.text);
    } else if (part.functionCall !== undefined) {
      let { id, args } = part.functionCall;
      commands.push({ id, command: args?.command });
    } else {
      throw new Error("Unknown content part");
    }
  }

  let state = { systemInstruction, contents: [ ...contents, content ] };
  return { messages, commands, state };
}

export async function start(config, instructions, prompt) {
  let systemInstruction;
  if (instructions !== undefined)
    systemInstruction = { parts: [ { text: instructions } ] };

  let contents = prompt.map(text => ({
    role: "user",
    parts: [ { text } ]
  }));

  return await request(config, systemInstruction, contents);
}

export async function turn(config, results, state) {
  let parts = results.map(({ id, result }) => ({
    functionResponse: {
      id,
      name: executeTool.name,
      response: { result: JSON.stringify(result) }
    }
  }));

  let contents = state.contents;
  if (parts.length > 0)
    contents = [ ...contents, { role: "user", parts } ];

  return await request(config, state.systemInstruction, contents);
}
