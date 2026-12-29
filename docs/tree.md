# reference-data-mcp-server - Directory Structure

Generated on: 2026-12-29 17:36:36

```text
reference-data-mcp-server/
├── .claude-plugin/
│   └── plugin.json
├── .codex-plugin/
│   ├── mcp.json
│   └── plugin.json
├── .github/
│   ├── ISSUE_TEMPLATE/
│   │   ├── bug_report.yml
│   │   ├── config.yml
│   │   └── feature_request.yml
│   ├── workflows/
│   │   └── codeql.yml
│   ├── CODE_OF_CONDUCT.md
│   ├── CONTRIBUTING.md
│   ├── FUNDING.yml
│   └── SECURITY.md
├── .vscode/
│   ├── extensions.json
│   └── settings.json
├── changelog/
│   ├── 0.1.x/
│   ├── 0.2.x/
│   ├── 0.3.x/
│   ├── 0.4.x/
│   ├── 0.5.x/
│   ├── 0.6.x/
│   └── template.md
├── docs/
│   ├── design.md
│   └── idea.md
├── framework-skills/
│   ├── add-app-tool/
│   │   └── SKILL.md
│   ├── add-prompt/
│   │   └── SKILL.md
│   ├── add-resource/
│   │   └── SKILL.md
│   ├── add-service/
│   │   └── SKILL.md
│   ├── add-skill/
│   │   └── SKILL.md
│   ├── add-test/
│   │   └── SKILL.md
│   ├── add-tool/
│   │   └── SKILL.md
│   ├── api-auth/
│   │   └── SKILL.md
│   ├── api-canvas/
│   │   └── SKILL.md
│   ├── api-config/
│   │   └── SKILL.md
│   ├── api-context/
│   │   └── SKILL.md
│   ├── api-errors/
│   │   └── SKILL.md
│   ├── api-linter/
│   │   └── SKILL.md
│   ├── api-mirror/
│   │   └── SKILL.md
│   ├── api-services/
│   │   ├── references/
│   │   │   ├── graph.md
│   │   │   ├── llm.md
│   │   │   └── speech.md
│   │   └── SKILL.md
│   ├── api-telemetry/
│   │   └── SKILL.md
│   ├── api-testing/
│   │   └── SKILL.md
│   ├── api-utils/
│   │   ├── references/
│   │   │   ├── formatting.md
│   │   │   ├── parsing.md
│   │   │   └── security.md
│   │   └── SKILL.md
│   ├── api-workers/
│   │   └── SKILL.md
│   ├── code-simplifier/
│   │   └── SKILL.md
│   ├── design-mcp-server/
│   │   └── SKILL.md
│   ├── field-test/
│   │   └── SKILL.md
│   ├── git-wrapup/
│   │   └── SKILL.md
│   ├── maintenance/
│   │   └── SKILL.md
│   ├── orchestrations/
│   │   ├── workflows/
│   │   │   ├── field-test-fix.md
│   │   │   ├── fix-wrapup-release.md
│   │   │   ├── greenfield-build.md
│   │   │   └── maintenance-release.md
│   │   └── SKILL.md
│   ├── polish-docs-meta/
│   │   ├── references/
│   │   │   ├── agent-protocol.md
│   │   │   ├── package-meta.md
│   │   │   ├── readme.md
│   │   │   └── server-json.md
│   │   └── SKILL.md
│   ├── release-and-publish/
│   │   └── SKILL.md
│   ├── release-pr-review/
│   │   └── SKILL.md
│   ├── report-issue-framework/
│   │   └── SKILL.md
│   ├── report-issue-local/
│   │   └── SKILL.md
│   ├── security-pass/
│   │   └── SKILL.md
│   ├── setup/
│   │   └── SKILL.md
│   ├── techniques/
│   │   ├── references/
│   │   │   └── outline-on-overflow.md
│   │   └── SKILL.md
│   └── tool-defs-analysis/
│       └── SKILL.md
├── scripts/
│   ├── build-changelog.ts
│   ├── build.ts
│   ├── check-dependency-specifiers.ts
│   ├── check-docs-sync.ts
│   ├── check-framework-antipatterns.ts
│   ├── check-skill-versions.ts
│   ├── check-skills-sync.ts
│   ├── clean-mcpb.ts
│   ├── clean.ts
│   ├── data-generation.ts
│   ├── devcheck.ts
│   ├── generate-constants.ts
│   ├── generate-countries.ts
│   ├── generate-mime.ts
│   ├── generate-periodic-table.ts
│   ├── generate-timezone-cities.ts
│   ├── generate-timezone-rules.ts
│   ├── generate-unicode-data.ts
│   ├── install-otel.ts
│   ├── lint-mcp.ts
│   ├── lint-packaging.ts
│   ├── list-skills.ts
│   ├── release-github.ts
│   └── tree.ts
├── skills/
│   └── reference-data-guide/
│       └── SKILL.md
├── src/
│   ├── data/
│   │   ├── unicode/
│   │   │   ├── confusables.ts
│   │   │   ├── names.ts
│   │   │   ├── normalization.ts
│   │   │   └── properties.ts
│   │   ├── codata-2022.ts
│   │   ├── countries.ts
│   │   ├── geonames-cities.ts
│   │   ├── http-status-codes.ts
│   │   ├── media-types.ts
│   │   ├── periodic-table.ts
│   │   ├── physical-constants.ts
│   │   └── timezone-rules.ts
│   ├── mcp-server/
│   │   ├── prompts/
│   │   │   └── definitions/
│   │   ├── resources/
│   │   │   └── definitions/
│   │   │       ├── ref-countries.resource.ts
│   │   │       ├── ref-elements.resource.ts
│   │   │       └── ref-timezones.resource.ts
│   │   └── tools/
│   │       └── definitions/
│   │           ├── ref-constant-lookup.tool.ts
│   │           ├── ref-element-lookup.tool.ts
│   │           ├── ref-element-search.tool.ts
│   │           ├── ref-geo-lookup.tool.ts
│   │           ├── ref-geo-search.tool.ts
│   │           ├── ref-http-status.tool.ts
│   │           ├── ref-mime-type.tool.ts
│   │           ├── ref-timezone-convert.tool.ts
│   │           ├── ref-timezone-lookup.tool.ts
│   │           ├── ref-unicode-lookup.tool.ts
│   │           └── ref-unit-convert.tool.ts
│   ├── services/
│   │   ├── constants/
│   │   │   └── constants-service.ts
│   │   ├── elements/
│   │   │   ├── element-schema.ts
│   │   │   ├── elements-service.ts
│   │   │   └── types.ts
│   │   ├── geo/
│   │   │   ├── country-schema.ts
│   │   │   ├── geo-service.ts
│   │   │   └── types.ts
│   │   ├── http-status/
│   │   │   └── http-status-service.ts
│   │   ├── mime/
│   │   │   └── mime-service.ts
│   │   ├── timezone/
│   │   │   ├── timezone-resolver.ts
│   │   │   ├── timezone-rules.ts
│   │   │   ├── timezone-schema.ts
│   │   │   ├── timezone-service.ts
│   │   │   └── types.ts
│   │   ├── unicode/
│   │   │   ├── display-escape.ts
│   │   │   ├── grapheme-clusters.ts
│   │   │   ├── name-search.ts
│   │   │   ├── safe-normalize.ts
│   │   │   ├── types.ts
│   │   │   ├── unicode-service.ts
│   │   │   └── unicode-tables.ts
│   │   ├── units/
│   │   │   ├── unit-catalog.ts
│   │   │   └── units-service.ts
│   │   └── package-version.ts
│   ├── types/
│   │   └── convert-units.d.ts
│   └── index.ts
├── tests/
│   ├── fixtures/
│   │   └── unicode/
│   │       └── GraphemeBreakTest-18.0.0.txt
│   ├── prompts/
│   ├── resources/
│   │   ├── read-resource.ts
│   │   ├── ref-countries.resource.test.ts
│   │   ├── ref-elements.resource.test.ts
│   │   └── ref-timezones.resource.test.ts
│   ├── scripts/
│   │   └── mcpb-runtime.test.ts
│   ├── security/
│   │   └── injection-and-edge-cases.test.ts
│   ├── services/
│   │   ├── unicode/
│   │   │   ├── display-escape.test.ts
│   │   │   ├── grapheme-clusters.test.ts
│   │   │   ├── safe-normalize.test.ts
│   │   │   ├── unicode-service.test.ts
│   │   │   └── unicode-tables.test.ts
│   │   └── package-version.test.ts
│   ├── tools/
│   │   ├── caller-display.test.ts
│   │   ├── enrichment-markdown.test.ts
│   │   ├── ref-constant-lookup.tool.test.ts
│   │   ├── ref-element-lookup.tool.test.ts
│   │   ├── ref-element-search.tool.test.ts
│   │   ├── ref-geo-lookup.tool.test.ts
│   │   ├── ref-geo-search.tool.test.ts
│   │   ├── ref-http-status.tool.test.ts
│   │   ├── ref-mime-type.tool.test.ts
│   │   ├── ref-timezone-convert.tool.test.ts
│   │   ├── ref-timezone-lookup.tool.test.ts
│   │   ├── ref-unicode-lookup.tool.test.ts
│   │   └── ref-unit-convert.tool.test.ts
│   ├── index.test.ts
│   └── test-helpers.ts
├── .dockerignore
├── .env.example
├── .gitattributes
├── .gitignore
├── .mcpbignore
├── AGENTS.md
├── biome.json
├── bun.lock
├── bunfig.toml
├── CHANGELOG.md
├── CITATION.cff
├── CLAUDE.md
├── devcheck.config.json
├── Dockerfile
├── LICENSE
├── manifest.json
├── mcp.json
├── NOTICE
├── package.json
├── plugin.json
├── README.md
├── server.json
├── tsconfig.build.json
├── tsconfig.json
├── tsconfig.scripts.json
└── vitest.config.ts
```

_Note: This tree excludes files and directories matched by .gitignore and default patterns._
