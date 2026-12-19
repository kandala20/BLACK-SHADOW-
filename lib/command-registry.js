export const registry = {};
export let categoryOrder = [];
export let commandCount = 0;

export function replaceCommandRegistry(commands, categories) {
  for (const name of Object.keys(registry)) delete registry[name];
  Object.assign(registry, commands);
  categoryOrder = categories;
  commandCount = Object.keys(registry).length;
}
