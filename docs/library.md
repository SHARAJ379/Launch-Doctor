# Using it as a library (experimental)

Part of the [Launch Doctor](../README.md) documentation.


The package can also be imported. This API is **experimental**: the names and signatures below keep working through 0.5.0, and any change after that is announced in the changelog first.

```ts
import { runDoctor, renderReport, renderFixes } from 'launch-doctor';

const report = await runDoctor('./my-app', { offline: true });
console.log(report.grade, report.counts);
process.stdout.write(renderReport(report));
```

- `runDoctor(folder, options)` returns the same report as `--json`. The options include `offline`, `only`, `skip`, `onlyFiles`, `configFrom`, `history`, `baseline`, `maxFiles` and `maxBytes`.
- `renderReport(report)`, `renderFixes(report)` (the text of `LAUNCH_FIXES.md`), `renderPrComment(...)`, `postPrFeedback(...)` and `prContextFromEnv(...)` are the renderers the CLI and the GitHub Action use.
- `ProjectContext`, `CHECKS`, `CATEGORY_IDS()` and `isInlineIgnored()` give lower-level access, and the report types are exported too.
