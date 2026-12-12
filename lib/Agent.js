import fs from "node:fs/promises";

async function readdir(path) {
  try {
    return await fs.readdir(path);
  } catch (error) {
    if (error.code === "ENOENT")
      return [];
    throw error;
  }
}

export async function load(directory) {
  let config = JSON.parse(
    await fs.readFile(`${directory}/config.json`, "utf8")
  );

  let agent = {
    directory,
    model: config.model,
    api: config.api,
    baseURL: (typeof config.baseURL === "string"
      ? config.baseURL.replace(/\/+$/, "")
      : undefined
    ),
    credentialName: config.credentialName
  }

  try {
    agent.instructions = await fs.readFile(`${directory}/instructions.md`, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT")
      throw error;
  }

  return agent;
}

