# Maintainly Story 1.1: Step-by-Step Implementation Guide

change-me-access-secret-min-32-charschange-me-access-secret-min-32-charsfeat: add Maintainly UX design documentation and product requirements draft

- Created a new UX design document for Maintainly, outlining system UX design principles, visual identity, information architecture, component patterns, interaction guidelines, key system flows, and artifacts.
- Added a draft Product Requirements Document (PRD) for Maintainly detailing the project overview, user roles, functional and non-functional requirements, technical stack, architecture decisions, domain model, and a two-week implementation plan.
- Introduced a draft Prisma schema defining models for users, work orders, locations, assets, and other related entities, along with their relationships and constraints.Companion to story-monorepo-bootstrap-cookie-auth-and-user-management-plan.md | Written December 21, 2026 | Versions checked against current documentation on that date

## 1. How to use this guide

The phases follow the story’s task list, with one reorder: the dependency-cruiser rules and the CI workflow come near the end (Phase 8), because they cannot pass until the API code exists. Each phase finishes with a “Done when” check tied to the story’s requirement IDs. Plan on about two focused working days, which matches Days 1 and 2 of the build plan.

I only had the story file. I have not seen DESIGN.md, EXPERIENCE.md, the arch spine, contract.yaml, or the mockups. Wherever this guide says “match the design” or “match the contract”, open those files and treat them as the source of truth over anything written here.

## 2. What changed since the plan was written (read first)

| Tool | Current state (December 2026) | What it means for this story |
| --- | --- | --- |
| pnpm | 12.x is stable (a Rust rewrite). pnpm 11 is still maintained. | Install with `npx get-pnpm`. Corepack is no longer needed (this replaces the Corepack advice I gave you earlier in chat). Settings live in pnpm-workspace.yaml, not .npmrc. |
| pnpm build scripts | Dependency install scripts are blocked until you approve them with `allowBuilds`. | The first `pnpm install` can fail with ERR\_PNPM\_IGNORED\_BUILDS until you approve packages (Phase 2, step 6). |
| Node.js | You have 24.18.0. | Fine. The Nest CLI generators need 24.15 or newer. Use Node 24 in CI. |
| Turborepo | 2.11 | Declare the package manager with `devEngines.packageManager`. Tasks go under `tasks` in turbo.json. |
| NestJS | 12.x | `nest new` asks for CommonJS or ESM. Use CommonJS, which uses Jest as the story expects. Zod validation is built in, so skip nestjs-zod. Needs TypeScript 6. New projects ship with oxlint; we swap it for ESLint to match the story. |
| Prisma | This story needs Prisma ORM 7. Plain `npm install prisma` and `npx prisma` now install Prisma 8, a release candidate whose CLI does not read schema.prisma. | Pin `prisma@7` and always run it through the workspace (`pnpm exec prisma`), never bare `npx prisma`. |
| Next.js | 16.x | middleware.ts is now proxy.ts. `cookies()` is async. `next lint` is gone, so run ESLint directly. |
| shadcn/ui | `shadcn@latest init`, built for Tailwind v4 | Run it inside apps/web. No packages/ui. |
| PostgreSQL | 19 was released on November 19, 2026. | Use the 18 image: mature, and one month more settled than 19. |
| SeaweedFS | `weed server -s3` runs everything in one container and exposes an unauthenticated /healthz. | Matches the story’s healthcheck requirement. |
| dependency-cruiser | 16.x | Rules use from/to/pathNot with capture groups. |
| GitHub Actions | actions/checkout v6. The official pnpm/setup action installs pnpm and Node in one step. | Used in the CI file in Phase 8. |

### Deviations from the story’s Code Map

These are small changes I recommend. Record them in the story’s “Plan Change Log” section.

1. **Enums as const objects.** The story says plain TypeScript enums. Prisma’s generated enums are string literal unions, and a TypeScript `enum` is not assignable to a literal union, which causes friction in mappers. Use `as const` objects with a derived union type instead. They are still plain TypeScript with zero dependencies.
2. **Auth guards live in presentation.** The story puts JwtStrategy and RolesGuard in infrastructure/, but controllers must use them, which breaks the rule “presentation never imports infrastructure”. Put JwtStrategy, JwtAuthGuard, RolesGuard, @Roles() and @Public() in presentation/.
3. **Module files at the module root.** `identity.module.ts` sits in `modules/identity/`, not inside a layer. It is the composition root and the only file allowed to import from all four layers.
4. **Asset.serialNumber becomes unique.** The seed must upsert assets without duplicates, and the draft schema has no unique column for them.
5. **Prisma 7 schema blocks.** The generator becomes `prisma-client` with an output path and CJS module format, the datasource loses its url (it moves to prisma.config.ts), and a driver adapter is required.
6. **Validation uses Nest’s built-in StandardSchemaValidationPipe.** No nestjs-zod and no class-validator. This replaces the nestjs-zod suggestion from my earlier stack proposal.
7. **Phase order.** CI and dependency-cruiser come after the API exists.

## 3. Phase 1: Machine setup (about 30 minutes)

1. **Check Node.** Run `node --version`. It should print v24.18.0.
2. **Install pnpm 12.**

```bash
npx get-pnpm
```

Open a new terminal and run `pnpm --version`. It should print 12.x. If you get “command not found” or an older version, run `which pnpm`: a leftover npm-installed pnpm earlier on your PATH can shadow the new one. Remove it and retry. Do not use sudo, because pnpm 12 refuses global commands under sudo.

3. **Check the container engine.** Run `podman --version` and `podman compose version` (or `docker compose version`). `podman compose` needs a compose provider installed. The compose file below relies on `depends_on` with `condition: service_healthy`. If your provider ignores it, see Troubleshooting in section 12.
4. **Create `.gitignore`** at the repo root:

```gitignore
node_modules/
dist/
.next/
.turbo/
.env
.env.local
**/src/generated/
coverage/
*.log
```

Done when: `pnpm --version` prints 12.x and your compose command works.

## 4. Phase 2: Monorepo skeleton (Task 1, about 1 hour)

1. **Create the folders.**

```bash
mkdir -p apps packages/config packages/contracts infra/seaweedfs tools
```

2. **Root package.json.** Set the pnpm version to the exact output of `pnpm --version`.

```json
{
  "name": "maintainly",
  "private": true,
  "devEngines": {
    "packageManager": { "name": "pnpm", "version": "12.x.y" }
  },
  "scripts": {
    "dev": "turbo run dev",
    "build": "turbo run build",
    "lint": "turbo run lint",
    "typecheck": "turbo run typecheck",
    "test": "turbo run test",
    "depcruise": "depcruise apps/api/src --config .dependency-cruiser.cjs",
    "depcruise:selftest": "node tools/depcruise-selftest.mjs",
    "check:web-storage": "node tools/check-web-storage.mjs",
    "db:migrate": "pnpm --filter @maintainly/api db:migrate",
    "db:seed": "pnpm --filter @maintainly/api db:seed"
  }
}
```

3. **pnpm-workspace.yaml.**

```yaml
packages:
  - apps/*
  - packages/*

# Dependency build scripts are blocked by default. Approve only what the
# install error names and you recognize (see step 6).
allowBuilds: {}
```

4. **turbo.json.**

```json
{
  "tasks": {
    "db:generate": { "cache": false, "outputs": ["src/generated/**"] },
    "build": {
      "dependsOn": ["^build", "db:generate"],
      "outputs": ["dist/**", ".next/**", "!.next/cache/**"]
    },
    "dev": { "cache": false, "persistent": true, "dependsOn": ["^build", "db:generate"] },
    "lint": { "dependsOn": ["^build", "db:generate"] },
    "typecheck": { "dependsOn": ["^build", "db:generate"] },
    "test": { "dependsOn": ["^build", "db:generate"] }
  }
}
```

The `db:generate` task exists only in the API package, so Turborepo skips it elsewhere. It makes sure the generated Prisma client exists before anything compiles or tests.

5. **packages/config.** Create these files.

`packages/config/package.json`:

```json
{
  "name": "@maintainly/config",
  "version": "0.0.0",
  "private": true,
  "exports": {
    "./tsconfig.base.json": "./tsconfig.base.json",
    "./eslint/base": "./eslint/base.mjs",
    "./prettier": "./prettier.config.mjs"
  }
}
```

`packages/config/tsconfig.base.json`:

```json
{
  "compilerOptions": {
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "target": "ES2022",
    "skipLibCheck": true,
    "esModuleInterop": true,
    "forceConsistentCasingInFileNames": true,
    "isolatedModules": true
  }
}
```

`packages/config/eslint/base.mjs`:

```js
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default [
  { ignores: ['**/dist/**', '**/.next/**', '**/generated/**', '**/coverage/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
];
```

`packages/config/prettier.config.mjs`:

```js
export default { singleQuote: true, trailingComma: 'all', printWidth: 100 };
```

At the repo root, add `prettier.config.mjs` containing `export { default } from '@maintainly/config/prettier';`.

6. **Install root tooling and approve builds.**

```bash
pnpm add -D --ignore-workspace-root-check turbo typescript@~6.0.3 prettier dependency-cruiser eslint @eslint/js typescript-eslint
pnpm install
```

If pnpm reports ERR\_PNPM\_IGNORED\_BUILDS, it also adds the named packages to `allowBuilds` in pnpm-workspace.yaml with a placeholder value. Open the file and set each to `true` only if you recognize it as a legitimate native build (esbuild, sharp, unrs-resolver, and the Prisma engines are typical). Set unknown ones to `false`. Then run `pnpm install` again. Do not turn off the check. Keep TypeScript on 6.0.x: TypeScript 7 (the native compiler) is out, but typescript-eslint 8.x currently declares support only for versions below 6.1, and Nest 12 targets TypeScript 6. After installing, run \`pnpm peers check\`, which should report no issues.

A second pnpm 11+ default to know about: freshly published package versions may be held back for a short period (`minimumReleaseAge`). If an install cannot find a brand-new version, wait rather than disabling it.

Done when: `pnpm install` exits 0 and `pnpm exec turbo --version` prints a 2.x version.

## 5. Phase 3: Local infrastructure (Task 2, E01-REQ-01, about 1 hour)

1. **Create `.env.example`** at the repo root (commit this file, never `.env`), then copy it to `.env`:

```bash
# Postgres
POSTGRES_USER=maintainly
POSTGRES_PASSWORD=maintainly_dev_password
POSTGRES_DB=maintainly
DATABASE_URL=postgresql://maintainly:maintainly_dev_password@localhost:5432/maintainly

# Redis
REDIS_URL=redis://localhost:6379

# S3 (SeaweedFS). Keys must match infra/seaweedfs/s3.json
S3_ENDPOINT=http://localhost:8333
S3_REGION=us-east-1
S3_BUCKET=maintainly
S3_ACCESS_KEY=maintainly
S3_SECRET_KEY=maintainly_dev_secret

# SMTP (Mailpit)
SMTP_HOST=localhost
SMTP_PORT=1025
SMTP_FROM=no-reply@maintainly.local

# API
API_PORT=3001
JWT_ACCESS_SECRET=replace-me-with-output-of-openssl-rand-base64-48
JWT_ACCESS_TTL=15m
REFRESH_TTL_DAYS=7

# Seed accounts (development only)
SEED_DEFAULT_PASSWORD=ChangeMe-Dev-Only-123
```

In `.env`, replace the JWT secret with the output of `openssl rand -base64 48`.

2. **Create `infra/seaweedfs/s3.json`** (development credentials only):

```json
{
  "identities": [
    {
      "name": "maintainly-dev",
      "credentials": [
        { "accessKey": "maintainly", "secretKey": "maintainly_dev_secret" }
      ],
      "actions": ["Admin", "Read", "Write", "List", "Tagging"]
    }
  ]
}
```

3. **Create `docker-compose.yml`.**

```yaml
name: maintainly

services:
  postgres:
    image: postgres:18-alpine
    environment:
      POSTGRES_USER: ${POSTGRES_USER}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
      POSTGRES_DB: ${POSTGRES_DB}
    ports: ["127.0.0.1:5432:5432"]
    volumes: ["postgres-data:/var/lib/postgresql"]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U $${POSTGRES_USER} -d $${POSTGRES_DB}"]
      interval: 5s
      timeout: 3s
      retries: 15

  redis:
    image: redis:8-alpine
    ports: ["127.0.0.1:6379:6379"]
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 5s
      timeout: 3s
      retries: 15

  seaweedfs:
    image: chrislusf/seaweedfs:4.53
    command: server -s3 -dir=/data -ip.bind=0.0.0.0 -s3.config=/etc/seaweedfs/s3.json
    ports: ["127.0.0.1:8333:8333"]
    volumes:
      - seaweedfs-data:/data
      - ./infra/seaweedfs/s3.json:/etc/seaweedfs/s3.json:ro
    healthcheck:
      test: ["CMD-SHELL", "wget -qO- http://localhost:8333/healthz >/dev/null 2>&1 || exit 1"]
      interval: 5s
      timeout: 3s
      retries: 20

  seaweedfs-init:
    image: amazon/aws-cli:latest
    depends_on:
      seaweedfs:
        condition: service_healthy
    environment:
      AWS_ACCESS_KEY_ID: ${S3_ACCESS_KEY}
      AWS_SECRET_ACCESS_KEY: ${S3_SECRET_KEY}
      AWS_DEFAULT_REGION: ${S3_REGION}
    entrypoint: ["/bin/sh", "-c"]
    command: ["aws --endpoint-url http://seaweedfs:8333 s3 mb s3://${S3_BUCKET} || true"]
    restart: "no"

  mailpit:
    image: axllent/mailpit:latest
    ports: ["127.0.0.1:1025:1025", "127.0.0.1:8025:8025"]
    healthcheck:
      test: ["CMD", "/mailpit", "readyz"]
      interval: 5s
      timeout: 3s
      retries: 15

volumes:
  postgres-data:
  seaweedfs-data:
```

Things to verify rather than trust:

- **SeaweedFS tag.** 4.53 is a tag I saw in a current project. Check Docker Hub for the newest 4.x tag and pin that. The `weed server -s3` command and the /healthz endpoint come from current SeaweedFS usage.
- **Postgres 18 volume path.** Version 18 images expect the volume mounted at `/var/lib/postgresql` (not `/var/lib/postgresql/data`). If Postgres refuses to start, check the image’s Docker Hub notes.
- **Mailpit healthcheck.** Confirm `docker compose exec mailpit /mailpit readyz` works. If not, use `wget -qO- http://localhost:8025/livez` instead.

4. **Start and check.**

```bash
docker compose up -d
docker compose ps
```

Postgres, Redis, SeaweedFS, and Mailpit should all show healthy, and `seaweedfs-init` should exit with code 0. Open http://localhost:8025 to see the Mailpit inbox.

Done when: all four services are healthy and the `maintainly` bucket exists (E01-REQ-01, infrastructure half).

## 6. Phase 4: The contracts package (Task 3, about 45 minutes)

`packages/contracts` is the source of truth shared by the API and the web app. It has two entry points: `enums` (zero dependencies, safe for domain code) and the root (enums plus Zod schemas).

1. **`packages/contracts/package.json`:**

```json
{
  "name": "@maintainly/contracts",
  "version": "0.0.0",
  "private": true,
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": { "types": "./dist/index.d.ts", "default": "./dist/index.js" },
    "./enums": { "types": "./dist/enums.d.ts", "default": "./dist/enums.js" }
  },
  "scripts": {
    "build": "tsc -p tsconfig.build.json",
    "dev": "tsc -p tsconfig.build.json --watch",
    "typecheck": "tsc --noEmit",
    "lint": "eslint src"
  }
}
```

Then run `pnpm --filter @maintainly/contracts add zod`.

2. **`tsconfig.json`** (editors and typecheck) and **`tsconfig.build.json`**:

```json
{
  "extends": "@maintainly/config/tsconfig.base.json",
  "compilerOptions": { "module": "nodenext", "noEmit": true },
  "include": ["src"]
}
```

```json
{
  "extends": "./tsconfig.json",
  "compilerOptions": { "noEmit": false, "outDir": "dist", "rootDir": "src", "declaration": true },
  "include": ["src"]
}
```

Both files go in packages/contracts/, next to its package.json (not in the packages/ folder itself). For the extends line to resolve, add the shared config package by running: pnpm --filter @maintainly/contracts add -D @maintainly/config --workspace. The lint script also needs an eslint.config.mjs in this package, the same two-line file shown for the API in Phase 5. Because the package has no `"type": "module"`, TypeScript emits CommonJS. That is deliberate: Jest, Nest (CommonJS mode), and Next.js can all consume it without ESM interop trouble.

3. **`src/enums.ts`.** Add one const object per enum in the schema (Role, LocationType, AssetStatus, Priority, WorkOrderStatus, WorkOrderSource, CalendarKind, IntervalUnit, NotificationType). The first one shows the pattern:

```ts
export const Role = {
  REQUESTER: 'REQUESTER',
  MANAGER: 'MANAGER',
  TECHNICIAN: 'TECHNICIAN',
  ADMIN: 'ADMIN',
} as const;
export type Role = (typeof Role)[keyof typeof Role];
```

4. **`src/auth.ts` and `src/users.ts`.** These are Zod schemas plus inferred types. Start from this shape, then reconcile field by field with contract.yaml:

```ts
import { z } from 'zod';
import { Role } from './enums';

export const roleSchema = z.enum(Role);

export const loginRequestSchema = z.object({
  email: z.email(),
  password: z.string().min(1),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const userSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  name: z.string(),
  role: roleSchema,
  active: z.boolean(),
});
export type UserDto = z.infer<typeof userSchema>;

export const createUserRequestSchema = z.object({
  email: z.email(),
  name: z.string().min(1).max(100),
  role: roleSchema,
  password: z.string().min(8).max(128),
});
export const updateUserRequestSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  role: roleSchema.optional(),
  active: z.boolean().optional(),
});
```

5. **`src/index.ts`** re-exports everything: `export * from './enums'; export * from './auth'; export * from './users';`
6. **Build it:** `pnpm --filter @maintainly/contracts build`.

Done when: `packages/contracts/dist` contains `index.js` and `enums.js`, and the Zod schemas match contract.yaml.

## 7. Phase 5: API scaffold, Prisma 7, and the seed (Task 4, E01-REQ-02, about 2 hours)

1. **Scaffold NestJS 12 in CommonJS mode.**

```bash
cd apps
pnpm dlx @nestjs/cli@latest new api --type cjs --package-manager pnpm --skip-git --no-observe --skip-skills
cd ..
```

`--type cjs` selects CommonJS with Jest. `--no-observe` and `--skip-skills` skip the optional telemetry package and the coding-agent skill files. Then set the package name (the leading @ is required and easy to miss: it must read @maintainly/api, not maintainly/api) in `apps/api/package.json` to `@maintainly/api`, run `pnpm install` at the root, and delete the generated `app.controller.ts`, `app.controller.spec.ts`, and `app.service.ts` once the new modules exist.

In `src/main.ts`, bind to localhost. The API is only called by the Next.js server (the BFF), so it needs no CORS configuration:

```ts
await app.listen(Number(process.env.API_PORT ?? 3001), '127.0.0.1');
```

2. **Swap oxlint for ESLint.** Remove the oxlint dependency and its config file, then add `apps/api/eslint.config.mjs`:

```js
import base from '@maintainly/config/eslint/base';

export default [...base];
```

In `apps/api/package.json`, set `"lint": "eslint src test"` and `"typecheck": "tsc --noEmit"`. Add the workspace packages and make the tsconfig extend the shared base (keep the options Nest generated):

```bash
pnpm --filter @maintainly/api add @maintainly/contracts --workspace
pnpm --filter @maintainly/api add -D @maintainly/config --workspace
```

3. **Install dependencies.**

```bash
pnpm --filter @maintainly/api add @nestjs/config @nestjs/jwt @nestjs/passport passport passport-jwt nestjs-pino pino pino-http zod @prisma/client@7 @prisma/adapter-pg pg @aws-sdk/client-s3 nodemailer @node-rs/argon2
pnpm --filter @maintainly/api add -D prisma@7 dotenv tsx @types/passport-jwt @types/nodemailer @types/pg pino-pretty aws-sdk-client-mock
```

Before running these, check that \`pnpm ls -r --depth -1\` lists @maintainly/api. If a pnpm --filter command finishes in a few milliseconds and changes nothing (“Done in 5ms”), the filter matched no project, usually because apps/api/package.json is still named api. Rename it first, or use the path filter --filter ./apps/api, which does not depend on the name. Watch the peer-dependency warnings. Nest 12 is new, so if a package such as `@nestjs/passport` or `nestjs-pino` only declares support for Nest 11, check that package’s latest release notes before forcing the install.

4. **Set up the Prisma 7 schema.** Copy the draft and edit it:

```bash
mkdir -p apps/api/prisma
cp schema.prisma apps/api/prisma/schema.prisma
```

Replace the generator and datasource blocks at the top of `apps/api/prisma/schema.prisma` with:

```prisma
generator client {
  provider     = "prisma-client"
  output       = "../src/generated/prisma"
  moduleFormat = "cjs"
}

datasource db {
  provider = "postgresql"
}
```

Then change `serialNumber String?` on `Asset` to `serialNumber String? @unique`.

5. **Create `apps/api/prisma.config.ts`.** The connection URL now lives here, not in the schema:

```ts
import { config } from 'dotenv';
import { defineConfig, env } from 'prisma/config';

config({ path: '../../.env' });

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'tsx prisma/seed.ts' },
  datasource: { url: env('DATABASE_URL') },
});
```

Projects created by the Prisma 7.10+ `init` use the name `prisma7.config.ts`. Prisma 7 still reads `prisma.config.ts`, so either name works. Use one, never both.

6. **Add scripts** to `apps/api/package.json`:

```json
"db:generate": "prisma generate",
"db:migrate": "prisma migrate dev",
"db:deploy": "prisma migrate deploy",
"db:seed": "tsx prisma/seed.ts"
```

7. **Validate, generate, and migrate.** Always call Prisma through the workspace:

```bash
docker compose up -d
pnpm --filter @maintainly/api exec prisma validate
pnpm --filter @maintainly/api db:generate
pnpm --filter @maintainly/api exec prisma migrate dev --name init
```

If `prisma --version` (via `pnpm --filter @maintainly/api exec prisma --version`) reports 8.x, the wrong major version got installed. Reinstall with `prisma@7`.

8. **Write the seed** at `apps/api/prisma/seed.ts`. Every write is an upsert on a unique column (email, code, name, serialNumber), which is what makes it safe to run twice:

```ts
import { config } from 'dotenv';
import { PrismaPg } from '@prisma/adapter-pg';
import { hash } from '@node-rs/argon2';
import { Role, LocationType } from '@maintainly/contracts/enums';
import { PrismaClient } from '../src/generated/prisma/client';

config({ path: '../../.env' });

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

async function main() {
  const password = process.env.SEED_DEFAULT_PASSWORD;
  if (!password) throw new Error('SEED_DEFAULT_PASSWORD is not set');
  const passwordHash = await hash(password);

  const users = [
    { email: 'admin@maintainly.local', name: 'Demo Admin', role: Role.ADMIN },
    { email: 'manager@maintainly.local', name: 'Demo Manager', role: Role.MANAGER },
    { email: 'tech@maintainly.local', name: 'Demo Technician', role: Role.TECHNICIAN },
    { email: 'requester@maintainly.local', name: 'Demo Requester', role: Role.REQUESTER },
  ];
  for (const u of users) {
    await prisma.user.upsert({
      where: { email: u.email },
      update: { name: u.name, role: u.role },
      create: { ...u, passwordHash },
    });
  }

  const site = await prisma.location.upsert({
    where: { code: 'HQ' },
    update: {},
    create: { code: 'HQ', name: 'Headquarters Campus', type: LocationType.SITE },
  });
  const tower = await prisma.location.upsert({
    where: { code: 'HQ-A' },
    update: {},
    create: { code: 'HQ-A', name: 'Tower A', type: LocationType.BUILDING, parentId: site.id },
  });
  // ...continue the same pattern for a floor and a room under the tower.

  // Asset types and categories: upsert by name (Electrical, Plumbing, HVAC, General).
  // Assets: upsert by serialNumber, each attached to a location and an asset type.
}

main().finally(() => prisma.$disconnect());
```

The `update` branch for users deliberately leaves the password alone, so re-running the seed never resets a password someone changed.

9. **Run it twice and compare counts.**

```bash
pnpm db:seed
pnpm db:seed
docker compose exec postgres psql -U maintainly -d maintainly -c 'select (select count(*) from "User") as users, (select count(*) from "Location") as locations, (select count(*) from "Asset") as assets;'
```

Done when: validate passes, the migration is applied, and the counts are identical after the second seed run (E01-REQ-02).

## 8. Phase 6: Shared kernel (Task 5, E01-REQ-04, INV-2, about 2 hours)

Target layout under `apps/api/src/shared/`:

```
domain/           clock.port.ts, file-storage.port.ts, email-sender.port.ts, errors.ts
infrastructure/   prisma.service.ts, system-clock.ts, s3-file-storage.ts,
                  smtp-email-sender.ts, env.ts, domain-exception.filter.ts
shared.module.ts  global module that provides all of the above
```

1. **Ports as abstract classes.** Abstract classes work as Nest injection tokens, so the domain-side file stays pure TypeScript with no framework import:

```ts
// clock.port.tsdocs/Maintainly Story 1.1 Implementation Guide.md
export abstract class Clock {
  abstract now(): Date;
}

// file-storage.port.ts
export abstract class FileStorage {
  abstract putObject(input: { key: string; body: Buffer; contentType: string }): Promise<void>;
  abstract getObject(key: string): Promise<{ body: Buffer; contentType?: string }>;
  abstract deleteObject(key: string): Promise<void>;
}

// email-sender.port.ts
export abstract class EmailSender {
  abstract send(input: { to: string; subject: string; text: string; html?: string }): Promise<void>;
}
```

2. **Errors.** In `errors.ts`, define a base `DomainError` with a `kind` field (`not_found`, `conflict`, `unauthorized`, `forbidden`, `validation`) and no HTTP knowledge, plus `StorageError` and `EmailDeliveryError` for the typed adapter errors the story asks for. The exception filter (step 6) maps `kind` to an HTTP status.
3. **Adapters.**

```typescript
// system-clock.ts
@Injectable()
export class SystemClock extends Clock {
  now() { return new Date(); }
}this.client = new S3Client({
  endpoint: config.get('S3_ENDPOINT', { infer: true }),
  region: config.get('S3_REGION', { infer: true }),
  forcePathStyle: true,
  credentials: {
    accessKeyId: config.get('S3_ACCESS_KEY', { infer: true }),
    secretAccessKey: config.get('S3_SECRET_KEY', { infer: true }),
  },
});
```

`S3FileStorage` builds its client with `forcePathStyle: true`, which is what lets the same code talk to SeaweedFS, Garage, or AWS S3 by changing only the environment variables:

```ts
this.client = new S3Client({
  endpoint: config.get('S3_ENDPOINT', { infer: true }),
  region: config.get('S3_REGION', { infer: true }),
  forcePathStyle: true,
  credentials: {
    accessKeyId: config.get('S3_ACCESS_KEY', { infer: true }),
    secretAccessKey: config.get('S3_SECRET_KEY', { infer: true }),
  },
});
```

Wrap every SDK call in try/catch and rethrow `StorageError`. `SmtpEmailSender` uses `nodemailer.createTransport({ host, port, secure: false })`. Accept the transporter through the constructor (with the real one as the default provider) so unit tests can pass a fake.

4. **Environment validation.** In `env.ts`, one Zod schema for everything the API reads:

```ts
import { z } from 'zod';

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().default(3001),
  DATABASE_URL: z.url(),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_ACCESS_TTL: z.string().default('15m'),
  REFRESH_TTL_DAYS: z.coerce.number().int().positive().default(7),
  S3_ENDPOINT: z.url(),
  S3_REGION: z.string(),
  S3_BUCKET: z.string(),
  S3_ACCESS_KEY: z.string(),
  S3_SECRET_KEY: z.string(),
  SMTP_HOST: z.string(),
  SMTP_PORT: z.coerce.number().int(),
  SMTP_FROM: z.string(),
});
export type Env = z.infer<typeof envSchema>;
```

Register it so the app refuses to boot with a bad environment:

```ts
ConfigModule.forRoot({
  isGlobal: true,
  envFilePath: ['../../.env'],
  validate: (raw) => envSchema.parse(raw),
});
```

Inject `ConfigService<Env, true>` everywhere for typed access.

5. **PrismaService** wraps the generated client with the pg driver adapter, which Prisma 7 requires:

```ts
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(config: ConfigService<Env, true>) {
    super({
      adapter: new PrismaPg({ connectionString: config.get('DATABASE_URL', { infer: true }) }),
    });
  }
  async onModuleDestroy() { await this.$disconnect(); }
}
```

Import `PrismaClient` from `../../generated/prisma/client`. Only files under `infrastructure/` may import from `generated/prisma`.

6. **Logging, validation pipe, and the exception filter.**

- **Logging.** Add `LoggerModule.forRootAsync` from nestjs-pino with `pinoHttp.redact` set to `['req.headers.authorization', 'req.headers.cookie']` so tokens never reach the logs. Use `pino-pretty` as the transport only when `NODE_ENV` is development. In `main.ts`, create the app with `{ bufferLogs: true }` and call `app.useLogger(app.get(Logger))`.
- **Validation.** In `main.ts`, add `app.useGlobalPipes(new StandardSchemaValidationPipe())` (exported from `@nestjs/common`). Controllers then declare schemas with `@Body({ schema: loginRequestSchema })`, using the Zod schemas from `@maintainly/contracts`.
- **Exception filter.** A global `@Catch()` filter converts `DomainError` into `{ statusCode, error, message, code }` with the status taken from `kind` (not\_found 404, conflict 409, unauthorized 401, forbidden 403, validation 400). It converts anything else into a generic 500 with no stack trace in the body.

7. **SharedModule.** Mark it `@Global()`. Provide `{ provide: Clock, useClass: SystemClock }`, `{ provide: FileStorage, useClass: S3FileStorage }`, `{ provide: EmailSender, useClass: SmtpEmailSender }`, and `PrismaService`. Export them all, then import `SharedModule` in `AppModule`.
8. **Unit tests (Jest).**

- `SystemClock.now()` returns a `Date` within a second of the real time.
- `S3FileStorage` with `aws-sdk-client-mock`: `putObject` sends a `PutObjectCommand` with the right bucket, key, body, and content type, and an SDK failure becomes `StorageError`.
- `SmtpEmailSender` with a fake transporter: `send` passes the right fields, and a transport failure becomes `EmailDeliveryError`.

9. **Smoke script** for the real stack, `apps/api/scripts/ports-smoke.ts`. It builds the real adapters from the environment, calls `putObject` then `getObject` for a test key, calls `send` once, and prints the results. Run it with `pnpm --filter @maintainly/api exec tsx scripts/ports-smoke.ts`, then open http://localhost:8025 and confirm the message arrived.

Done when: the adapter unit tests pass and the smoke script stores and reads back an object and delivers an email to Mailpit (E01-REQ-04). Domain code must obtain the current time only through `Clock` (INV-2).

## 9. Phase 7: The identity module (Task 6, E01-REQ-05 to 08, 10, 10a, 10b, about 4 hours)

Target layout. Note that guards and the JWT strategy sit in presentation (deviation 2) and the module file sits at the module root (deviation 3):

```
modules/identity/
  domain/           user.ts, refresh-token.ts, session-policy.ts, errors.ts, *.spec.ts
  application/      ports/ (user.repository.ts, refresh-token.repository.ts,
                    password-hasher.ts, token-service.ts, unit-of-work.ts)
                    use-cases/ (login, refresh-session, logout, create-user,
                    update-user, list-users, get-me)
  infrastructure/   prisma-user.repository.ts, prisma-refresh-token.repository.ts,
                    argon2-password-hasher.ts, jwt-token-service.ts, prisma-unit-of-work.ts
  presentation/     auth.controller.ts, users.controller.ts, jwt.strategy.ts,
                    jwt-auth.guard.ts, roles.guard.ts, roles.decorator.ts, public.decorator.ts
  identity.module.ts
```

1. **Domain model.**

- `User`: id, email (always stored lower-case), name, role, active, passwordHash. Methods such as `canSignIn()`, `deactivate()`, and `changeRole()`.
- `RefreshToken`: id, userId, tokenHash, expiresAt, revokedAt, with `isRevoked()`, `isExpired(now)`, and `revoke(now)`. Time always arrives as an argument, never from `new Date()` (INV-2).
- The refresh rule is a pure function in `session-policy.ts`, which makes reuse detection trivially testable:

```ts
export type RefreshDecision = 'rotate' | 'reuse_detected' | 'expired' | 'user_inactive';

export function decideRefresh(token: RefreshToken, user: User | null, now: Date): RefreshDecision {
  if (token.isRevoked()) return 'reuse_detected';
  if (token.isExpired(now)) return 'expired';
  if (!user || !user.active) return 'user_inactive';
  return 'rotate';
}
```

2. **Ports** (abstract classes in `application/ports/`):

- `UserRepository`: findByEmail, findById, list, save.
- `RefreshTokenRepository`: findByHash, save, `revokeAllForUser(userId, at)`.
- `PasswordHasher`: hash, verify.
- `TokenService`: `signAccessToken(claims)`, `generateRefreshToken()` (returns the raw value), `hashRefreshToken(raw)` (SHA-256 hex).
- `UnitOfWork`: `run<T>(fn: () => Promise<T>): Promise<T>`.

3. **Use cases.** The non-obvious rules:

- **Login.** Lower-case the email and look up the user. If there is no user, still run `PasswordHasher.verify` against a precomputed dummy hash so response time does not reveal whether the email exists. Wrong password, unknown email, and inactive user all raise the same `InvalidCredentialsError` (kind `unauthorized`). On success, generate a raw refresh token, store only its SHA-256 hash with a 7-day expiry, sign a 15-minute access JWT with claims `sub` and `role`, and return both tokens plus the user.
- **RefreshSession.** Hash the incoming token, load it, and call `decideRefresh`:

```ts
switch (decideRefresh(token, user, now)) {
  case 'reuse_detected':
    // Must commit on its own. Do NOT run this inside the unit of work below,
    // because throwing afterwards would roll the revocation back.
    await this.tokens.revokeAllForUser(token.userId, now);
    throw new InvalidSessionError();
  case 'expired':
  case 'user_inactive':
    throw new InvalidSessionError();
  case 'rotate':
    return this.uow.run(async () => {
      token.revoke(now);
      await this.tokens.save(token);
      // issue and save the next refresh token, then sign a new access token
    });
}
```

- **Logout.** Hash and revoke the token if it exists and is not already revoked. It must be idempotent, and the controller returns 204 either way.
- **CreateUser.** Return a conflict error (kind `conflict`, so HTTP 409) when the email already exists. Hash the password and save.
- **UpdateUser.** Handles name, role, and active. When `active` changes to `false`, do both writes in one `uow.run`: save the user, then `revokeAllForUser` (E01-REQ-10a atomicity).
- Optional hardening beyond the story: an Admin cannot deactivate or demote themselves. It prevents locking yourself out.

4. **Infrastructure.**

- `Argon2PasswordHasher` wraps `hash` and `verify` from `@node-rs/argon2`.
- `JwtTokenService` uses `JwtService` with the secret and TTL from config, generates the raw refresh token as `randomBytes(32).toString('base64url')`, and hashes with `createHash('sha256')`.
- The unit of work uses `AsyncLocalStorage` so repositories automatically join the active transaction without passing a transaction object through every method:

```ts
@Injectable()
export class PrismaUnitOfWork extends UnitOfWork {
  private readonly als = new AsyncLocalStorage<Prisma.TransactionClient>();
  constructor(private readonly prisma: PrismaService) { super(); }

  /** Repositories use this client. It is the open transaction when one exists. */
  get client() { return this.als.getStore() ?? this.prisma; }

  run<T>(fn: () => Promise<T>): Promise<T> {
    return this.prisma.$transaction((tx) => this.als.run(tx, fn));
  }
}
```

- The Prisma repositories read `this.uow.client` and map rows to domain entities in small mapper functions. Prisma types never leave `infrastructure/`.

5. **Presentation.**

- `JwtStrategy` (passport-jwt): extract the token from the `Authorization: Bearer` header, verify with `JWT_ACCESS_SECRET`, return `{ userId: sub, role }`. The BFF reads the cookie and forwards the value as a bearer header, so the API itself never touches cookies.
- `JwtAuthGuard` and `RolesGuard` registered globally through `APP_GUARD`. A route is protected unless marked `@Public()`, and role checks read `@Roles(Role.ADMIN)`.
- `AuthController`:
  - `POST /auth/login` (public) returns `{ user, accessToken, refreshToken }`. These tokens go to the BFF over localhost only. The BFF strips them before responding to the browser.
  - `POST /auth/refresh` (public) takes `{ refreshToken }` and returns the same shape.
  - `POST /auth/logout` (public) takes `{ refreshToken }`, uses `@HttpCode(204)`, and returns no body.
  - `GET /auth/me` returns the current user.
- `UsersController` (Admin only): `GET /users`, `POST /users`, `PATCH /users/:id`. Validate with `@Body({ schema })` and `@Param('id', { schema: z.uuid() })`.

Reconcile route names and payloads with contract.yaml.

The access token is stateless, so a deactivated user's existing access token keeps working until it expires (at most 15 minutes). The story accepts this: deactivation takes effect at the next refresh, which returns 401. If you ever need instant cutoff, have `JwtStrategy` check `active` on each request.

6. **`identity.module.ts`** wires it all together: `JwtModule.registerAsync` using `ConfigService`, `PassportModule`, the `{ provide: UserRepository, useClass: PrismaUserRepository }` style bindings for every port, the guards through `APP_GUARD`, and the controllers.
7. **Unit tests (Jest)** using small in-memory fakes under `test/fakes/` for every port:

| Test | Proves |
| --- | --- |
| decideRefresh returns each of its four outcomes | The refresh rule |
| Rotation | The old token ends up revoked, one new token exists, and a new access token is issued |
| Reuse detection | Replaying a revoked token revokes every active token for that user and fails |
| Deactivation | The user is inactive and all tokens are revoked inside a single unit of work |
| Login | Wrong password and an inactive user are both rejected with the same error |
| Email handling | Emails are normalized to lower-case at login and creation |
| Duplicate email | CreateUser raises a conflict |

8. **Check the API by hand** (replace the password with your `SEED_DEFAULT_PASSWORD`):

```bash
pnpm --filter @maintainly/api dev

curl -s -X POST http://127.0.0.1:3001/auth/login -H 'content-type: application/json' -d '{"email":"admin@maintainly.local","password":"<your seed password>"}'
```

Then test reuse: call `/auth/refresh` with the returned refresh token (it succeeds and returns a new one), call it again with the same old token (401), and finally try the new token (also 401, because everything was revoked).

Done when: the unit tests pass and the manual refresh and reuse sequence behaves exactly as described (E01-REQ-05, 07, 08, 10, 10a, 10b at the API level).

## 10. Phase 8: Architecture gate and CI (E01-REQ-03, INV-1, INV-3, INV-4, about 1.5 hours)

1. **Create `.dependency-cruiser.cjs`** at the repo root:

```js
const DOMAIN = '^apps/api/src/(modules/[^/]+|shared)/domain/';
const NOT_SPEC = '[.]spec[.]ts$';
const NPM = ['npm', 'npm-dev', 'npm-optional', 'npm-peer', 'npm-bundled', 'npm-no-pkg', 'npm-unknown'];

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
        pathNot: ['node_modules/luxon($|/)', '(node_modules/@maintainly/contracts|packages/contracts)/dist/enums'],
      },
    },
    {
      name: 'domain-no-io-core-modules',
      severity: 'error',
      from: { path: DOMAIN, pathNot: NOT_SPEC },
      to: { dependencyTypes: ['core'], path: '^(node:)?(fs|fs/promises|http|https|net|dns|tls|child_process|worker_threads)$' },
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
```

Two caveats. First, because the generated client is excluded from the crawl for speed, the last rule only sees direct imports, which is what we want. Second, how pnpm workspace links resolve can vary. If the contracts enums import in a domain file is wrongly flagged, run `pnpm exec depcruise apps/api/src --config .dependency-cruiser.cjs --output-type err` and adjust the second `pathNot` pattern to the resolved path it shows.

2. **Run it:** `pnpm depcruise`. It should exit 0.
3. **Self-test** (this proves the gate actually fails, which is half of E01-REQ-03). Create `tools/depcruise-selftest.mjs`:

```js
import { writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const probe = 'apps/api/src/modules/identity/domain/__arch_probe__.ts';
writeFileSync(probe, "import { PrismaClient } from '@prisma/client'; export const probe = PrismaClient;");

try {
  const run = spawnSync('pnpm', ['depcruise'], { stdio: 'inherit', shell: process.platform === 'win32' });
  if (run.status === 0) {
    console.error('SELF-TEST FAILED: the illegal domain import was not caught.');
    process.exit(1);
  }
  console.log('Self-test passed: the illegal domain import was rejected.');
} finally {
  rmSync(probe);
}
```

4. **Web storage check** (INV-3). Create `tools/check-web-storage.mjs`. It walks `apps/web/src` and exits 1 if any file contains `localStorage`, `sessionStorage`, or `document.cookie`:

```js
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = 'apps/web/src';
const banned = ['localStorage', 'sessionStorage', 'document.cookie'];
let failed = false;

if (existsSync(root)) {
  for (const entry of readdirSync(root, { recursive: true })) {
    if (!/[.](ts|tsx|js|jsx)$/.test(entry)) continue;
    const text = readFileSync(join(root, entry), 'utf8');
    for (const word of banned) {
      if (text.includes(word)) {
        console.error('INV-3 violation: ' + word + ' in ' + entry);
        failed = true;
      }
    }
  }
}
process.exit(failed ? 1 : 0);
```

5. **Let Turborepo see `DATABASE_URL`.** `prisma generate` reads `prisma.config.ts`, which calls `env('DATABASE_URL')`, and Turborepo hides undeclared environment variables from tasks. Add this at the top level of `turbo.json`:

```json
"globalPassThroughEnv": ["DATABASE_URL"],
```

6. **CI workflow** at `.github/workflows/ci.yml`. The pnpm docs pin this action by commit SHA, which is the safest form. Check that the SHA still matches the version you want, and let Dependabot keep it updated:

```yaml
name: CI

on:
  push:
    branches: [main]
  pull_request:

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true

jobs:
  verify:
    runs-on: ubuntu-24.04
    timeout-minutes: 20
    env:
      # Dummy value: prisma generate only needs the variable to exist.
      DATABASE_URL: postgresql://ci:ci@localhost:5432/ci
    steps:
      - uses: actions/checkout@v6
      - uses: pnpm/setup@fa36a5ef7dcdefc3a7cb25655c122e00cf6e636e # v3.1.2
        with:
          runtime: node@24
          cache: true
      - run: pnpm lint
      - run: pnpm typecheck
      - run: pnpm depcruise
      - run: pnpm depcruise:selftest
      - run: pnpm check:web-storage
      - run: pnpm test
      - run: pnpm build
```

`pnpm/setup` installs pnpm, installs Node 24, caches the store, and runs the install step itself, so no separate setup-node step is needed.

Done when: `pnpm depcruise` exits 0, `pnpm depcruise:selftest` prints its pass message, and the first CI run on a pull request is green (E01-REQ-03, INV-1, INV-3).

## 11. Phase 9: The web app (Task 7, E01-REQ-05 to 10b, INV-3, about 5 hours)

1. **Scaffold Next.js 16.**

```bash
cd apps
pnpm dlx create-next-app@latest web --ts --app --eslint --tailwind --src-dir --import-alias "@/*" --use-pnpm
cd ..
```

If the CLI rejects a flag, run it without flags and answer the prompts: TypeScript yes, ESLint yes, Tailwind yes, `src/` directory yes, App Router yes, import alias `@/*`. Then:

- Rename the package to `@maintainly/web` and add `"typecheck": "tsc --noEmit"`. Keep the generated `eslint.config.mjs` (Next 16 no longer has `next lint`, so the `lint` script should call `eslint` directly).
- Add the contracts package: `pnpm --filter @maintainly/web add @maintainly/contracts --workspace`.
- Add data and form libraries: `pnpm --filter @maintainly/web add @tanstack/react-query react-hook-form @hookform/resolvers`.
- Create `apps/web/.env.example` containing `API_BASE_URL=http://127.0.0.1:3001`, and copy it to `apps/web/.env.local`.

2. **Set up shadcn/ui** inside `apps/web`. Do not use its monorepo option, because the story keeps components in the web app:

```bash
cd apps/web
pnpm dlx shadcn@latest init
pnpm dlx shadcn@latest add button input label sheet alert alert-dialog table badge select
cd ../..
```

Then translate the design tokens from DESIGN.md (colors, the graphite sidebar, radii, type scale) into the CSS variables the init step added to `src/app/globals.css`. Do this before building screens, so every component picks the tokens up.

3. **Build the BFF library in `src/lib/bff/`.** Server Components cannot set cookies in Next.js. Only Route Handlers, Server Actions, and `proxy.ts` can. That is why all token rotation lives in route handlers and the proxy, and why pages never call the refresh endpoint themselves.

`cookies.ts`:

```ts
export const ACCESS_COOKIE = 'maintainly_access';
export const REFRESH_COOKIE = 'maintainly_refresh';

const base = {
  httpOnly: true,
  sameSite: 'lax' as const,
  path: '/',
  secure: process.env.NODE_ENV === 'production',
};

export const accessCookie = (value: string) => ({ name: ACCESS_COOKIE, value, ...base, maxAge: 15 * 60 });
export const refreshCookie = (value: string) => ({ name: REFRESH_COOKIE, value, ...base, maxAge: 7 * 24 * 60 * 60 });
```

The access cookie’s `maxAge` equals the JWT lifetime. When the token expires, the cookie disappears, and the proxy in step 5 notices and refreshes.

`api.ts` is a small `apiRequest(path, { method, token, body })` wrapper over `fetch` that prefixes `process.env.API_BASE_URL`.

`session.ts` holds the single-flight rotation. This is the most important piece of the BFF. Parallel requests carrying the same old refresh token would otherwise each try to rotate it, and the second one would look like token reuse and revoke the whole session:

```ts
type Tokens = { accessToken: string; refreshToken: string };

const inflight = new Map<string, Promise<Tokens | null>>();
const GRACE_MS = 15_000;

export function refreshOnce(oldRefresh: string): Promise<Tokens | null> {
  const existing = inflight.get(oldRefresh);
  if (existing) return existing;

  const promise = callApiRefresh(oldRefresh); // POST /auth/refresh, returns null on 401
  inflight.set(oldRefresh, promise);
  // Keep the result for a short grace period so requests that were already
  // in flight with the OLD cookie get the new tokens instead of a reuse error.
  setTimeout(() => inflight.delete(oldRefresh), GRACE_MS);
  return promise;
}
```

This works for a single Node process, which is what the local stack and this story need. Multiple server instances would need a shared lock.

`proxy-to-api.ts` is the helper every data route handler uses. It rotates at most once and retries at most once, which satisfies the “no infinite loop” rule:

```ts
export async function proxyToApi(path: string, init: { method?: string; body?: string } = {}) {
  const jar = await cookies();
  const access = jar.get(ACCESS_COOKIE)?.value;
  const refresh = jar.get(REFRESH_COOKIE)?.value;
  let rotated: Tokens | null = null;

  const call = (token: string) => apiRequest(path, { ...init, token });
  let upstream = access ? await call(access) : null;

  if (!upstream || upstream.status === 401) {
    if (!refresh) return sessionExpired();
    rotated = await refreshOnce(refresh);
    if (!rotated) return sessionExpired();
    upstream = await call(rotated.accessToken); // the single retry
    if (upstream.status === 401) return sessionExpired();
  }

  const res = new NextResponse(upstream.body, { status: upstream.status, headers: { 'content-type': 'application/json' } });
  if (rotated) {
    res.cookies.set(accessCookie(rotated.accessToken));
    res.cookies.set(refreshCookie(rotated.refreshToken));
  }
  return res;
}

function sessionExpired() {
  const res = NextResponse.json({ message: 'Session expired' }, { status: 401, headers: { 'x-session-expired': '1' } });
  res.cookies.delete(ACCESS_COOKIE);
  res.cookies.delete(REFRESH_COOKIE);
  return res;
}
```

Read the request body to a string once and reuse it for both attempts, because a body stream cannot be sent twice.

4. **Route handlers** under `src/app/api/`:

- `auth/login/route.ts` (POST): validate the body with `loginRequestSchema`, call the API’s `/auth/login`. On a non-2xx, return 401 with a message and set no cookies. On success, set both cookies on the response and return `{ user }` only. Never put a token in the JSON body (E01-REQ-05).
- `auth/refresh/route.ts` (POST): `refreshOnce` with the refresh cookie, set the rotated cookies, return 204. On failure, clear both cookies and return 401.
- `auth/logout/route.ts` (POST): call the API’s `/auth/logout` with the refresh cookie (ignore errors), clear both cookies, return 204.
- `auth/me/route.ts` (GET): `proxyToApi('/auth/me')`.
- `auth/continue/route.ts` (GET `?next=/path`): the refresh-then-redirect hop used by the proxy. Rotate with `refreshOnce`, set cookies, and redirect to `next`. On failure, clear cookies and redirect to `/login?expired=1`. Only accept `next` values that start with a single `/` (reject `//` and absolute URLs) to avoid an open redirect.
- `users/route.ts` (GET, POST) and `users/[id]/route.ts` (PATCH): `proxyToApi('/users', ...)`. In Next 16, route params are a promise: `{ params }: { params: Promise<{ id: string }> }` and then `const { id } = await params`.

5. **`src/proxy.ts`** (this is the Next 16 replacement for `middleware.ts`). It runs before every page request and handles the expired-access-cookie case:

```ts
import { NextResponse, type NextRequest } from 'next/server';

export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (pathname === '/login' || pathname.startsWith('/api/')) return NextResponse.next();

  if (req.cookies.has('maintainly_access')) return NextResponse.next();

  if (req.cookies.has('maintainly_refresh')) {
    const url = new URL('/api/auth/continue', req.url);
    url.searchParams.set('next', pathname + search);
    return NextResponse.redirect(url);
  }
  return NextResponse.redirect(new URL('/login', req.url));
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] };
```

The proxy only checks that a cookie exists. Real authorization happens in the API.

6. **Server-side session helper.** `getSessionUser()` reads the access cookie, calls the API’s `/auth/me` directly, and returns the user. If it gets 401, `redirect('/api/auth/continue?next=...')` when a refresh cookie exists, otherwise `redirect('/login?expired=1')`.
7. **Pages and components.**

- **`src/app/page.tsx`**: call `getSessionUser()` and redirect by role. A small shared `landingPath(role)` returns `/work-orders` for REQUESTER and TECHNICIAN, and `/dashboard` for MANAGER and ADMIN (E01-REQ-05a).
- **`src/app/(auth)/login/page.tsx`**: a client form using react-hook-form with `loginRequestSchema`. Show an inline `Alert` on 401 and keep the email field populated (clear only the password). Read `?expired=1` with `useSearchParams` (wrap the form in `Suspense`, which Next requires) and show a session-expired notice. No quick-fill buttons. After success, `router.replace(landingPath(user.role))`. The sign-in response contains no tokens (E01-REQ-05, E01-REQ-06, E01-REQ-07a).
- **`src/app/(app)/layout.tsx`** (server): `const user = await getSessionUser()`, then render `<AppShell user={user}>{children}</AppShell>`.
- **`src/components/shell/`**: `AppShell` with the layout from DESIGN.md: a 56px top bar plus a 64px bottom navigation below 768px (Tailwind `md:` is 768px), and a 240px graphite sidebar from 768px up. Navigation by role: Requester and Technician see Work orders, Manager sees Dashboard and Work orders, Admin also sees Users. Include a Sign out action that POSTs `/api/auth/logout` and then does `window.location.assign('/login')`.
- **`ForbiddenNotice`**: an inline 403 message with a link back to `/work-orders`.
- **`src/app/(app)/admin/layout.tsx`** (server): if `user.role !== Role.ADMIN`, return `<ForbiddenNotice />` and render nothing else. Do not render children or fetch any data (E01-REQ-09). The API enforces roles independently.
- **`src/app/(app)/work-orders/page.tsx`** and **`dashboard/page.tsx`**: minimal placeholders inside the shell.
- **`src/app/(app)/admin/users/page.tsx`**: a client page using TanStack Query (add a small client `Providers` component and wrap the root layout with it). Show a table of users (name, email, role badge, status). A “New user” button opens a `Sheet` with the create form (`createUserRequestSchema`). Selecting a row opens the same `Sheet` for edit (name, role, active). Deactivation goes through an `AlertDialog` confirmation, then PATCHes `{ active: false }`. A 409 response shows “A user with this email already exists” inside the sheet. Invalidate the `['users']` query after each success (E01-REQ-10, E01-REQ-10a).

8. **INV-3 check.** Run `pnpm check:web-storage`. The browser must never read tokens, never store them, and never receive them in a response body.
9. **Run everything and check by hand.**

```bash
docker compose up -d
pnpm dev
```

Then walk through these in the browser, with devtools open on the Application and Network tabs:

- Sign in as each seeded role. Both cookies are `HttpOnly` with `SameSite=Lax` and `Path=/`, the login response body is `{ user }` only, and the landing page matches the role.
- Wrong password: inline error, email still filled in, no cookies set.
- Delete only the access cookie and reload: you stay signed in and new cookies appear (rotation plus redirect).
- Delete both cookies, or sign out and use the back button: you land on `/login`. With only an invalid refresh cookie you land on `/login?expired=1` with the notice.
- As the Requester, open `/admin/users`: the inline 403 notice appears.
- As Admin: create a user, then try a duplicate email (409 message), then deactivate a user.
- Sign in as that deactivated user in a second browser before deactivating, deactivate them, delete their access cookie, and reload: you land on `/login?expired=1`.

Done when: every check above passes (E01-REQ-05, 05a, 06, 07, 07a, 09, 10, 10a, 10b, INV-3).

## 12. Phase 10: Acceptance, troubleshooting, and wrap-up

### Acceptance matrix

| Requirement | How to verify |
| --- | --- |
| E01-REQ-01 | `docker compose up -d` and `pnpm dev`. `docker compose ps` shows four healthy services. http://localhost:3000 redirects to the login page, and `curl -i http://127.0.0.1:3001/auth/me` returns 401 (the API is up). Optionally add a public `GET /health` to the API for a clearer check. |
| E01-REQ-02 | Run `pnpm db:seed` twice and compare the three counts from Phase 5, step 9. |
| E01-REQ-03 | `pnpm depcruise` exits 0, and `pnpm depcruise:selftest` passes. |
| E01-REQ-04 | Adapter unit tests pass, and the smoke script stores an object and delivers an email visible in Mailpit. |
| E01-REQ-05, 05a, 06, 07a, 09 | Browser walkthrough in Phase 9, step 9. |
| E01-REQ-07 | Delete the access cookie in devtools and reload. You stay signed in, and the Network tab shows a single rotation. |
| E01-REQ-08 | API reuse sequence in Phase 7, step 8, plus the reuse unit test. |
| E01-REQ-10, 10a, 10b | Admin create, duplicate, deactivate, and logout walkthrough. Logout returns 204 and clears both cookies. |
| INV-1 | `pnpm depcruise` plus the self-test. |
| INV-2 | \`grep -rnE "new Date\[(\]\[)\] |
| INV-3 | `pnpm check:web-storage`, plus inspect the cookies and the login response in devtools. |
| INV-4 | `git ls-files` lists `.env.example` but no `.env` or `.env.local`. |

Final gate, which should all exit 0:

```bash
pnpm lint && pnpm typecheck && pnpm depcruise && pnpm test && pnpm build
```

### Troubleshooting

- **ERR\_PNPM\_IGNORED\_BUILDS.** Open `pnpm-workspace.yaml`, set each listed package to `true` (if you recognize it) or `false`, and reinstall.
- **`pnpm` is missing or an old version.** Open a new terminal. Run `which pnpm` and remove any older npm-installed copy that shadows it.
- **Prisma prints version 8, or says it cannot read the schema.** The wrong major got installed. Run `pnpm --filter @maintainly/api add -D prisma@7` and always call it through `pnpm exec`.
- **`prisma generate` fails with a missing DATABASE\_URL.** `prisma.config.ts` requires the variable. Check the `.env` path in the config, and in CI make sure `DATABASE_URL` is set and listed in `globalPassThroughEnv`.
- **Cannot find module `generated/prisma/client`.** Run `pnpm --filter @maintainly/api db:generate`. The generated folder is gitignored, so it must be produced on every fresh clone (Turborepo’s `db:generate` task does this automatically).
- **Postgres container exits immediately.** Check the volume mount path for the 18 image (`/var/lib/postgresql`) and run `docker compose logs postgres`.
- **Compose ignores healthchecks under Podman.** Some compose providers do not honor `condition: service_healthy`. If `seaweedfs-init` ran before SeaweedFS was ready, rerun it with `docker compose run --rm seaweedfs-init`.
- **SeaweedFS healthcheck fails.** Check `docker compose logs seaweedfs`. If the image lacks `wget`, switch the healthcheck to `curl`, and confirm the endpoint from your host with `curl -i http://127.0.0.1:8333/healthz`.
- **Jest cannot import `@maintainly/contracts`.** Build it first (`pnpm --filter @maintainly/contracts build`) and make sure its `package.json` has no `"type": "module"`.
- **Next.js complains that `cookies()` should be awaited.** In Next 16 it is async everywhere: `const jar = await cookies()`.
- **Random sign-outs during development.** Two parallel requests rotated the same refresh token. Confirm every data call goes through `proxyToApi` (which uses `refreshOnce`) and that the dev server is a single process.
- **Turborepo tasks cannot see an environment variable.** Strict mode hides undeclared variables. Declare them in `globalPassThroughEnv` or the task’s `env`.

### Things I could not verify

These came from memory or secondary sources, so confirm them when you reach each step:

- The Mailpit `readyz` healthcheck command, the Postgres 18 volume path, and the newest SeaweedFS 4.x tag.
- The exact `create-next-app` flag names (`--use-pnpm` in particular).
- That `@hookform/resolvers` supports Zod 4 in the version npm installs, and that `@nestjs/passport` and `nestjs-pino` already declare Nest 12 support.
- How dependency-cruiser reports pnpm workspace links (the enums `pathNot` pattern in Phase 8).
- Whether `z.enum(Role)` accepts the const object in your installed Zod 4 version. If not, use `z.enum(Object.values(Role) as [Role, ...Role[]])`.

### When you finish

1. Fill in the story’s “Implementation Notes” and add the seven deviations from section 2 to its “Plan Change Log”.
2. Set the story status, and tick each Task checkbox.
3. Merge the first green CI run, and tag the commit so Story 1.2 (locations and assets) starts from a known point.
