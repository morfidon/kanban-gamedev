import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, dirname, basename } from "node:path";
export function reviewers() {
  const root =
    process.env.GAME_AGENTS ||
    join(dirname(process.argv[1]), "../../../ai-agent-gamedev");
  const map = new Map();
  function scan(dir, group) {
    if (!existsSync(dir)) return;
    for (const file of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, file.name);
      if (file.isDirectory()) scan(path, group);
      if (
        file.isFile() &&
        file.name.endsWith(".md") &&
        !/^readme/i.test(file.name)
      ) {
        const id = group + "/" + basename(file.name, ".md");
        map.set(id, path);
      }
    }
  }
  scan(join(root, "agents"), "Agent");
  scan(join(root, "workflows"), "Workflow");
  return map;
}
export function brief(id) {
  if (!id) return "";
  const catalog = reviewers();
  const file = catalog.get(id);
  if (!file) throw Error("Brak wybranego recenzenta. Sprawdź GAME_AGENTS.");
  let text = readFileSync(file, "utf8");
  if (id.startsWith("Workflow/"))
    for (const [key, path] of catalog) {
      if (key.startsWith("Agent/") && text.includes(basename(path, ".md")))
        text += "\n" + readFileSync(path, "utf8");
    }
  return (
    "Audyt tylko do odczytu. Nie edytuj gry. Prześledź zachowanie w bieżącym projekcie i raportuj tylko uzasadnione problemy.\n" +
    text
  );
}
