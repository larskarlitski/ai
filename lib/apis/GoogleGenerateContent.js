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

function systemInstructionObject(content) {
  return {
    parts: [ { text: content } ]
  };
}

function userMessageObject(content) {
  return {
    role: "user",
    parts: [ { text: content } ]
  };
}

function parseResponseContent(content) {
  let messages = [], toolCalls = [];

  for (let part of content.parts) {
    if (part.text !== undefined) {
      messages.push(part.text);
    } else if (part.functionCall !== undefined) {
      let { id, args } = part.functionCall;
      toolCalls.push({ id, command: args?.command });
    } else {
      throw new Error("Unknown content part");
    }
  }

  return { message: messages.join("\n"), toolCalls };
}

export class Session {
  #url;

  #systemInstruction;
  #contents;

  constructor(model, baseURL, credentialName) {
    baseURL = baseURL ?? "https://generativelanguage.googleapis.com/v1beta/models";
    this.#url = new URL(`${baseURL}/${model}:generateContent`);
    this.#url.searchParams.set("key", process.env[credentialName ?? "GEMINI_API_KEY"]);
  }

  async start(instructions, prompt) {
    if (instructions !== undefined)
      this.#systemInstruction = systemInstructionObject(instructions);
    this.#contents = prompt.map(userMessageObject);

    return this.#request();
  }

  async turn(toolResults) {
    let parts = toolResults.map(({ id, result }) => ({
      functionResponse: {
        id,
        name: executeTool.name,
        response: { result: JSON.stringify(result) }
      }
    }));

    if (parts.length > 0)
      this.#contents.push({ role: "user", parts });

    return this.#request();
  }

  async #request() {
    let r = await fetch(this.#url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: this.#systemInstruction,
        contents: this.#contents,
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

    this.#contents.push(content);

    return parseResponseContent(content);
  }
}
