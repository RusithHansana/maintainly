import { writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const probe = 'apps/api/src/modules/identity/domain/__arch_probe__.ts';
writeFileSync(
  probe,
  "import { PrismaClient } from '@prisma/client'; export const probe = PrismaClient;\n",
);

try {
  const run = spawnSync('pnpm', ['depcruise'], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (run.status === 0) {
    console.error('SELF-TEST FAILED: the illegal domain import was not caught.');
    process.exit(1);
  }
  console.log('Self-test passed: the illegal domain import was rejected.');
} finally {
  rmSync(probe, { force: true });
}
