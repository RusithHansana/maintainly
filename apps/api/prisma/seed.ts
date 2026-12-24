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