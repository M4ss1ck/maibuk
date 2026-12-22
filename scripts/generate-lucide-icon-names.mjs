import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { dynamicIconImports } from "lucide-react/dynamic";

const out = join(import.meta.dirname, "../src/features/plugins/lucide-icon-names.json");
const names = Object.keys(dynamicIconImports).sort();
writeFileSync(out, `${JSON.stringify(names, null, 2)}\n`);
console.log(`wrote ${names.length} Lucide icon names to ${out}`);
