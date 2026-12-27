import { config } from 'dotenv';
import { PrismaPg } from '@prisma/adapter-pg';
import { hash } from '@node-rs/argon2';
import {
    CalendarKind,
    LocationType,
    Priority,
    Role,
} from '@maintainly/contracts/enums';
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

    await prisma.businessCalendarSetting.upsert({
        where: { id: 1 },
        update: {},
        create: {
            id: 1,
            workingDays: [1, 2, 3, 4, 5],
            startMinute: 480,
            endMinute: 1020,
            timeZone: 'UTC',
        },
    });

    const slaPolicies = [
        {
            priority: Priority.CRITICAL,
            responseMinutes: 60,
            resolutionMinutes: 240,
            calendar: CalendarKind.ALWAYS_ON,
            atRiskThresholdPercent: 80,
        },
        {
            priority: Priority.HIGH,
            responseMinutes: 240,
            resolutionMinutes: 1440,
            calendar: CalendarKind.BUSINESS_HOURS,
            atRiskThresholdPercent: 80,
        },
        {
            priority: Priority.MEDIUM,
            responseMinutes: 480,
            resolutionMinutes: 2880,
            calendar: CalendarKind.BUSINESS_HOURS,
            atRiskThresholdPercent: 80,
        },
        {
            priority: Priority.LOW,
            responseMinutes: 1440,
            resolutionMinutes: 7200,
            calendar: CalendarKind.BUSINESS_HOURS,
            atRiskThresholdPercent: 80,
        },
    ];
    for (const policy of slaPolicies) {
        await prisma.slaPolicy.upsert({
            where: { priority: policy.priority },
            update: {},
            create: policy,
        });
    }
}

main().finally(() => prisma.$disconnect());