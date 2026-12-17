/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "domain-not-channels-ai-notifications",
      severity: "error",
      comment:
        "patients, appointments, and drafts stay independent of channels, ai, and notifications.",
      from: {
        path: "(^|/)apps/api/src/modules/(patients|appointments|drafts)/",
      },
      to: {
        path: "(^|/)(apps/api/src/modules/(channels|ai|notifications)|packages/(channels|ai))/",
      },
    },
    {
      name: "web-workspace-boundary",
      severity: "error",
      comment:
        "Doctor dashboard and /tg import only @shifoai/api-client, @shifoai/schemas, and @shifoai/ui.",
      from: {
        path: "(^|/)apps/web/(app|lib|components)/",
      },
      to: {
        path: "(^|/)packages/(db|channels|ai|crypto|config)/",
      },
    },
    {
      name: "web-not-backend-apps",
      severity: "error",
      from: { path: "(^|/)apps/web/" },
      to: { path: "(^|/)apps/(api|worker)/" },
    },
    {
      name: "api-not-other-apps",
      severity: "error",
      from: { path: "(^|/)apps/api/" },
      to: { path: "(^|/)apps/(web|worker)/" },
    },
    {
      name: "worker-not-other-apps",
      severity: "error",
      from: { path: "(^|/)apps/worker/" },
      to: { path: "(^|/)apps/(web|api)/" },
    },
    {
      name: "db-does-not-import-workspace-packages",
      severity: "error",
      from: { path: "(^|/)packages/db/src/" },
      to: {
        path: "(^|/)packages/(schemas|ui|api-client|channels|ai|crypto|config)/",
      },
    },
    {
      name: "ui-stays-presentational",
      severity: "error",
      from: { path: "(^|/)packages/ui/" },
      to: {
        path: "(^|/)packages/(db|schemas|api-client|channels|ai|crypto)/",
      },
    },
    {
      name: "schemas-stay-framework-free",
      severity: "error",
      from: { path: "(^|/)packages/schemas/" },
      to: { path: "(^|/)packages/(?!schemas/)" },
    },
    {
      name: "no-class-validator",
      severity: "error",
      comment: "Validate with Zod in @shifoai/schemas, not class-validator.",
      from: { path: "(^|/)(apps|packages)/" },
      to: { path: "(^|/)(class-validator|class-transformer)(/|$)" },
    },
    {
      name: "no-unresolved",
      severity: "error",
      from: { path: "(^|/)(apps|packages)/" },
      to: {
        couldNotResolve: true,
        pathNot: "\\.(css|scss)$",
      },
    },
  ],
  options: {
    doNotFollow: {
      path: "node_modules",
    },
    exclude: {
      path: "(^|/)(node_modules|dist|\\.next|coverage|src/generated)(/|$)|(^|/)(eslint\\.config\\.mjs|vitest\\.config\\.ts|prisma7\\.config\\.ts)$",
    },
    tsPreCompilationDeps: true,
    tsConfig: {
      fileName: "tsconfig.depcruise.json",
    },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "types", "default"],
      mainFields: ["module", "main"],
    },
  },
};
