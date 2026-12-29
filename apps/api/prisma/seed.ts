import { config } from 'dotenv';
import { PrismaPg } from '@prisma/adapter-pg';
import { hash } from '@node-rs/argon2';
import {
    AssetStatus,
    CalendarKind,
    IntervalUnit,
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

    const assetTypeNames = ['HVAC', 'Electrical', 'Plumbing', 'General'];
    const assetTypes = new Map<string, string>();
    for (const name of assetTypeNames) {
        const assetType = await prisma.assetType.upsert({
            where: { name },
            update: {},
            create: { name },
        });
        assetTypes.set(name, assetType.id);
    }

    const demoAssets = [
        {
            serialNumber: 'DEMO-HVAC-001',
            name: 'Tower A Rooftop Air Handler #1',
            assetTypeName: 'HVAC',
            installDate: new Date('2023-03-15T00:00:00.000Z'),
        },
        {
            serialNumber: 'DEMO-ELEC-001',
            name: 'Tower A Backup Generator #1',
            assetTypeName: 'Electrical',
            installDate: new Date('2022-08-01T00:00:00.000Z'),
        },
        {
            serialNumber: 'DEMO-PLMB-001',
            name: 'Tower A Domestic Booster Pump #1',
            assetTypeName: 'Plumbing',
            installDate: new Date('2024-01-10T00:00:00.000Z'),
        },
    ];
    const assetsBySerial = new Map<string, string>();
    for (const a of demoAssets) {
        const asset = await prisma.asset.upsert({
            where: { serialNumber: a.serialNumber },
            update: {},
            create: {
                name: a.name,
                serialNumber: a.serialNumber,
                assetTypeId: assetTypes.get(a.assetTypeName)!,
                locationId: tower.id,
                installDate: a.installDate,
                status: AssetStatus.ACTIVE,
            },
        });
        assetsBySerial.set(a.serialNumber, asset.id);
    }

    const demoSchedules = [
        {
            id: '00000000-0000-4000-8000-000000000401',
            assetId: assetsBySerial.get('DEMO-HVAC-001')!,
            title: 'Monthly HVAC Filter Replacement & Coil Check',
            description: 'Inspect and replace air handler filters and verify condensate drain flow.',
            priority: Priority.MEDIUM,
            intervalValue: 1,
            intervalUnit: IntervalUnit.MONTH,
            leadTimeDays: 7,
            nextDueDate: new Date('2026-01-15T00:00:00.000Z'),
            checklistTemplate: [
                { label: 'Inspect and replace MERV-13 supply filters', required: true },
                { label: 'Check evaporator coil for debris or frosting', required: true },
                { label: 'Clear condensate drain pan and line', required: true },
                { label: 'Log supply/return temperature differential', required: false },
            ],
        },
        {
            id: '00000000-0000-4000-8000-000000000402',
            assetId: assetsBySerial.get('DEMO-ELEC-001')!,
            title: 'Quarterly Backup Generator Load Test',
            description: 'Perform transfer switch exercise and inspect battery and coolant levels.',
            priority: Priority.HIGH,
            intervalValue: 3,
            intervalUnit: IntervalUnit.MONTH,
            leadTimeDays: 14,
            nextDueDate: new Date('2026-02-01T00:00:00.000Z'),
            checklistTemplate: [
                { label: 'Check oil, coolant, and fuel reserve levels', required: true },
                { label: 'Inspect battery terminals and voltage', required: true },
                { label: 'Run 30-minute load test via transfer switch', required: true },
                { label: 'Verify auto-transfer reset to standby mode', required: true },
            ],
        },
        {
            id: '00000000-0000-4000-8000-000000000403',
            assetId: assetsBySerial.get('DEMO-PLMB-001')!,
            title: 'Bi-Weekly Booster Pump Pressure Inspection',
            description: 'Verify discharge pressure, check mechanical seals, and listen for cavitation.',
            priority: Priority.LOW,
            intervalValue: 14,
            intervalUnit: IntervalUnit.DAY,
            leadTimeDays: 3,
            nextDueDate: new Date('2026-01-10T00:00:00.000Z'),
            checklistTemplate: [
                { label: 'Verify suction and discharge pressure gauges', required: true },
                { label: 'Inspect mechanical seals for leaks', required: true },
                { label: 'Check motor temperature and vibration', required: false },
            ],
        },
    ];
    for (const schedule of demoSchedules) {
        await prisma.maintenanceSchedule.upsert({
            where: { id: schedule.id },
            update: {},
            create: {
                ...schedule,
                active: true,
            },
        });
    }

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