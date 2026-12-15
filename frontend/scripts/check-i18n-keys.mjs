// Fails when ky.json, ru.json and en.json don't have the same set of keys: a key missing in one
// language shows up to users as a raw "documents.something" string (criterion 48 of specs/documents.md).
// Run by `npm run lint`, so CI checks it on every push.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const localesDir = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "i18n", "locales");
const languages = ["ky", "ru", "en"];

function flatten(value, prefix = "") {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return [prefix];
  return Object.entries(value).flatMap(([key, child]) => flatten(child, prefix ? `${prefix}.${key}` : key));
}

const keys = Object.fromEntries(
  languages.map((lang) => [lang, new Set(flatten(JSON.parse(readFileSync(join(localesDir, `${lang}.json`), "utf8"))))]),
);
const all = new Set(languages.flatMap((lang) => [...keys[lang]]));

let problems = 0;
for (const lang of languages) {
  const missing = [...all].filter((key) => !keys[lang].has(key)).sort();
  for (const key of missing) {
    console.error(`i18n: ${lang}.json has no "${key}"`);
    problems += 1;
  }
}
if (problems > 0) {
  console.error(`i18n: ${problems} missing key(s) — add them to every language file.`);
  process.exit(1);
}
console.log(`i18n: ${all.size} keys, the same in ${languages.join(", ")}`);
