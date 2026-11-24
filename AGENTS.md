# Building this web artifact

This directory is a web artifact — a TypeScript space: a React client in
`client/`, server actions in `server/src/actions.ts`, the schema in
`server/src/schema.ts`, and Drizzle SQL migrations in `drizzle/` (see
`space.json` for its runtime and slug).

Work directly in this repository using local development tools to edit,
audit, test, and build the project. The main assistant may perform this work;
web-artifact tools and a builder subagent are not required.

Do not hand-edit the generated bundle under
`~/workspace/ts-spaces/<slug>/.space-build/`. A local build does not by itself
publish the artifact.

## This artifact's data

This artifact's data lives in `~/workspace/ts-spaces/<slug>/app.db`, managed by
the app. If you are the main agent, follow your own Artifacts instructions for
reading and changing a web artifact's records. Do not run sqlite or scripts
against `~/workspace/ts-spaces/<slug>/app.db`.
