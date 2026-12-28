import type { MaintenanceScheduleDto } from '@maintainly/contracts';
import {
  AssetStatus,
  IntervalUnit,
  Priority,
} from '@maintainly/contracts/enums';
import {
  AssetNotFoundError,
  AssetRetiredError,
  ScheduleNotFoundError,
} from '../errors';
import type { MaintenanceScheduleRepository } from '../ports/maintenance-schedule.repository';
import {
  CreateScheduleUseCase,
  DeactivateScheduleUseCase,
  GetScheduleUseCase,
  ListSchedulesUseCase,
  UpdateScheduleUseCase,
} from './manage-schedules.use-cases';

const SCHEDULE_DTO: MaintenanceScheduleDto = {
  id: '00000000-0000-4000-8000-000000000001',
  assetId: '00000000-0000-4000-8000-000000000010',
  assetName: 'AHU-02',
  assetStatus: AssetStatus.ACTIVE,
  locationId: '00000000-0000-4000-8000-000000000020',
  locationName: 'North Wing',
  title: 'Monthly AHU Filter Inspection',
  description: 'Inspect and replace filters.',
  priority: Priority.MEDIUM,
  intervalValue: 1,
  intervalUnit: IntervalUnit.MONTH,
  leadTimeDays: 7,
  nextDueDate: '2027-01-04',
  checklistTemplate: [{ label: 'Inspect pre-filters', required: true }],
  active: true,
  createdAt: '2026-12-28T00:00:00.000Z',
  updatedAt: '2026-12-28T00:00:00.000Z',
};

function makeRepo(
  overrides: Partial<jest.Mocked<MaintenanceScheduleRepository>> = {},
): jest.Mocked<MaintenanceScheduleRepository> {
  return {
    findDueActiveSchedules: jest.fn(),
    advanceNextDueDate: jest.fn(),
    list: jest.fn().mockResolvedValue({
      items: [SCHEDULE_DTO],
      total: 1,
      page: 1,
      pageSize: 20,
    }),
    findById: jest.fn().mockResolvedValue(SCHEDULE_DTO),
    findAssetForSchedule: jest.fn().mockResolvedValue({
      id: SCHEDULE_DTO.assetId,
      status: AssetStatus.ACTIVE,
    }),
    create: jest.fn().mockResolvedValue(SCHEDULE_DTO),
    update: jest.fn().mockResolvedValue(SCHEDULE_DTO),
    softDeactivate: jest
      .fn()
      .mockResolvedValue({ ...SCHEDULE_DTO, active: false }),
    ...overrides,
  } as unknown as jest.Mocked<MaintenanceScheduleRepository>;
}

describe('ManageSchedulesUseCases', () => {
  it('lists schedules by delegating to repository', async () => {
    const repo = makeRepo();
    const useCase = new ListSchedulesUseCase(repo);
    const result = await useCase.execute({ page: 1, pageSize: 20 });
    expect(repo.list).toHaveBeenCalledWith({ page: 1, pageSize: 20 });
    expect(result.items).toHaveLength(1);
  });

  it('gets a schedule or throws ScheduleNotFoundError when missing', async () => {
    const repo = makeRepo();
    const useCase = new GetScheduleUseCase(repo);
    await expect(useCase.execute(SCHEDULE_DTO.id)).resolves.toEqual(
      SCHEDULE_DTO,
    );

    repo.findById.mockResolvedValueOnce(null);
    await expect(useCase.execute('missing-id')).rejects.toBeInstanceOf(
      ScheduleNotFoundError,
    );
  });

  it('creates a schedule when asset exists and is not retired', async () => {
    const repo = makeRepo();
    const useCase = new CreateScheduleUseCase(repo);
    const input = {
      assetId: SCHEDULE_DTO.assetId,
      title: SCHEDULE_DTO.title,
      priority: Priority.MEDIUM,
      intervalValue: 1,
      intervalUnit: IntervalUnit.MONTH,
      leadTimeDays: 7,
      nextDueDate: '2027-01-04',
      checklistTemplate: [{ label: 'Inspect pre-filters', required: true }],
      active: true,
    };

    const result = await useCase.execute(input);
    expect(repo.create).toHaveBeenCalledWith(input);
    expect(result).toEqual(SCHEDULE_DTO);
  });

  it('throws AssetNotFoundError when creating a schedule for a missing asset', async () => {
    const repo = makeRepo({
      findAssetForSchedule: jest.fn().mockResolvedValue(null),
    });
    const useCase = new CreateScheduleUseCase(repo);
    await expect(
      useCase.execute({
        assetId: '00000000-0000-4000-8000-000000000999',
        title: 'Test',
        priority: Priority.LOW,
        intervalValue: 7,
        intervalUnit: IntervalUnit.DAY,
        leadTimeDays: 2,
        nextDueDate: '2027-01-04',
        checklistTemplate: [],
        active: true,
      }),
    ).rejects.toBeInstanceOf(AssetNotFoundError);
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('throws AssetRetiredError (ASSET_RETIRED) when creating a schedule for a retired asset', async () => {
    const repo = makeRepo({
      findAssetForSchedule: jest.fn().mockResolvedValue({
        id: SCHEDULE_DTO.assetId,
        status: AssetStatus.RETIRED,
      }),
    });
    const useCase = new CreateScheduleUseCase(repo);
    await expect(
      useCase.execute({
        assetId: SCHEDULE_DTO.assetId,
        title: 'Test',
        priority: Priority.LOW,
        intervalValue: 7,
        intervalUnit: IntervalUnit.DAY,
        leadTimeDays: 2,
        nextDueDate: '2027-01-04',
        checklistTemplate: [],
        active: true,
      }),
    ).rejects.toMatchObject({
      code: 'ASSET_RETIRED',
      kind: 'conflict',
    });
    await expect(
      useCase.execute({
        assetId: SCHEDULE_DTO.assetId,
        title: 'Test',
        priority: Priority.LOW,
        intervalValue: 7,
        intervalUnit: IntervalUnit.DAY,
        leadTimeDays: 2,
        nextDueDate: '2027-01-04',
        checklistTemplate: [],
        active: true,
      }),
    ).rejects.toBeInstanceOf(AssetRetiredError);
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('updates a schedule or throws ScheduleNotFoundError when missing', async () => {
    const repo = makeRepo();
    const useCase = new UpdateScheduleUseCase(repo);
    await expect(
      useCase.execute(SCHEDULE_DTO.id, { title: 'Updated' }),
    ).resolves.toEqual(SCHEDULE_DTO);

    repo.update.mockResolvedValueOnce(null);
    await expect(
      useCase.execute('missing-id', { title: 'Updated' }),
    ).rejects.toBeInstanceOf(ScheduleNotFoundError);
  });

  it('soft-deactivates a schedule or throws ScheduleNotFoundError when missing', async () => {
    const repo = makeRepo();
    const useCase = new DeactivateScheduleUseCase(repo);
    const result = await useCase.execute(SCHEDULE_DTO.id);
    expect(result.active).toBe(false);

    repo.softDeactivate.mockResolvedValueOnce(null);
    await expect(useCase.execute('missing-id')).rejects.toBeInstanceOf(
      ScheduleNotFoundError,
    );
  });
});
