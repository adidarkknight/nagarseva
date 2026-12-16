import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const messagesDir = path.resolve(__dirname, "../messages");
const locales = ["en", "hi", "mr", "ta", "te", "bn", "gu", "pa"];

function flattenKeys(obj, prefix = "") {
  const result = new Map();
  for (const [key, value] of Object.entries(obj)) {
    if (key === "_reviewed") continue;
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      for (const [k, v] of flattenKeys(value, fullKey)) {
        result.set(k, v);
      }
    } else {
      result.set(fullKey, value);
    }
  }
  return result;
}

const enPath = path.join(messagesDir, "en.json");
const enData = JSON.parse(fs.readFileSync(enPath, "utf8"));
const enKeys = flattenKeys(enData);

let hasErrors = false;
for (const locale of locales) {
  const filePath = path.join(messagesDir, `${locale}.json`);
  if (!fs.existsSync(filePath)) {
    console.error(`[FAIL] Missing locale file: ${filePath}`);
    hasErrors = true;
    continue;
  }
  const data = JSON.parse(fs.readFileSync(filePath, "utf8"));
  const localeKeys = flattenKeys(data);

  for (const key of enKeys.keys()) {
    if (!localeKeys.has(key)) {
      console.error(`[FAIL] ${locale}.json is missing key: ${key}`);
      hasErrors = true;
    } else {
      const val = localeKeys.get(key);
      if (typeof val !== "string" || val.trim().length === 0) {
        console.error(`[FAIL] ${locale}.json has empty/non-string value for key: ${key}`);
        hasErrors = true;
      }
    }
  }

  for (const key of localeKeys.keys()) {
    if (!enKeys.has(key)) {
      console.error(`[FAIL] ${locale}.json has extra key not in en.json: ${key}`);
      hasErrors = true;
    }
  }
}

if (hasErrors) {
  process.exit(1);
}
console.log(`[OK] i18n parity check passed across all ${locales.length} locales (${enKeys.size} keys each).`);
