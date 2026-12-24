const DOMAIN = '^apps/api/src/(modules/[^/]+|shared)/domain/';
const NOT_SPEC = '[.]spec[.]ts$';
const NPM = [
  'npm',
  'npm-dev',
  'npm-optional',
  'npm-peer',
  'npm-bundled',
  'npm-no-pkg',
  'npm-unknown',
];

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    { name: 'no-circular', severity: 'error', from: {}, to: { circular: true } },
    {
      name: 'domain-no-packages',
      comment: 'INV-1: domain may import only luxon and the zero-dependency contracts enums.',
      severity: 'error',
      from: { path: DOMAIN, pathNot: NOT_SPEC },
      to: {
        dependencyTypes: NPM,
        pathNot: [
          'node_modules/luxon($|/)',
          '(node_modules/@maintainly/contracts|packages/contracts)/dist/enums',
        ],
      },
    },
    {
      name: 'domain-no-io-core-modules',
      severity: 'error',
      from: { path: DOMAIN, pathNot: NOT_SPEC },
      to: {
        dependencyTypes: ['core'],
        path: '^(node:)?(fs|fs/promises|http|https|net|dns|tls|child_process|worker_threads)$',
      },
    },
    {
      name: 'domain-no-outward-layers',
      severity: 'error',
      from: { path: DOMAIN },
      to: {
        path: [
          '^apps/api/src/modules/[^/]+/(application|infrastructure|presentation)/',
          '^apps/api/src/shared/(application|infrastructure)/',
          '^apps/api/src/generated/',
        ],
      },
    },
    {
      name: 'application-no-outward-layers',
      severity: 'error',
      from: { path: '^apps/api/src/(modules/[^/]+|shared)/application/' },
      to: {
        path: [
          '^apps/api/src/modules/[^/]+/(infrastructure|presentation)/',
          '^apps/api/src/shared/infrastructure/',
          '^apps/api/src/generated/',
          'node_modules/(@prisma|prisma|pg|@aws-sdk|nodemailer|ioredis|bullmq|express|passport|passport-jwt|@node-rs)($|/)',
        ],
      },
    },
    {
      name: 'presentation-no-infrastructure',
      comment: 'Module files (*.module.ts) sit outside the layers and are the composition root.',
      severity: 'error',
      from: { path: '^apps/api/src/modules/[^/]+/presentation/' },
      to: { path: ['^apps/api/src/modules/[^/]+/infrastructure/', '^apps/api/src/generated/'] },
    },
    {
      name: 'no-cross-module-internals',
      severity: 'error',
      from: { path: '^apps/api/src/modules/([^/]+)/' },
      to: {
        path: '^apps/api/src/modules/([^/]+)/(infrastructure|presentation)/',
        pathNot: '^apps/api/src/modules/$1/',
      },
    },
    {
      name: 'generated-client-only-in-infrastructure',
      severity: 'error',
      from: { path: '^apps/api/src/', pathNot: ['/infrastructure/', '^apps/api/src/generated/'] },
      to: { path: '^apps/api/src/generated/' },
    },
  ],
  options: {
    tsConfig: { fileName: 'apps/api/tsconfig.json' },
    tsPreCompilationDeps: true,
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '^apps/api/src/generated/' },
  },
};
