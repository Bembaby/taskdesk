// Writes docs/setup-flow.md and web/setupflow.cases.json (the phone apps' cases) from the setup wizard's data
// (web/setupflow.ts flowMarkdown, casesJson). web/setupflow.test.ts fails when either is stale.
// Usage: node scripts/setup-flow-doc.mjs
import { writeFileSync } from 'node:fs';
import { casesJson, flowMarkdown } from '../web/setupflow.ts';

writeFileSync(new URL('../docs/setup-flow.md', import.meta.url), flowMarkdown());
writeFileSync(new URL('../web/setupflow.cases.json', import.meta.url), casesJson());
console.log('wrote docs/setup-flow.md and web/setupflow.cases.json');
