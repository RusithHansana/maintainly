import { Role } from '@maintainly/contracts/enums';
import {
  FakeClock,
  FakePasswordHasher,
  FakeTokenService,
  FakeUnitOfWork,
  InMemoryRefreshTokenRepository,
  InMemoryUserRepository,
} from '../../../../../test/fakes/identity.fakes';
import {
  DuplicateEmailError,
  InvalidCredentialsError,
  InvalidSessionError,
  SelfActionForbiddenError,
} from '../../domain/errors';
import { User } from '../../domain/user';
import { CreateUserUseCase } from './create-user.use-case';
import { LoginUseCase } from './login.use-case';
import { LogoutUseCase } from './logout.use-case';
import { RefreshSessionUseCase } from './refresh-session.use-case';
import { UpdateUserUseCase } from './update-user.use-case';

describe('identity use cases', () => {
  let users: InMemoryUserRepository;
  let tokens: InMemoryRefreshTokenRepository;
  let hasher: FakePasswordHasher;
  let tokenService: FakeTokenService;
  let uow: FakeUnitOfWork;
  let clock: FakeClock;

  let login: LoginUseCase;
  let refresh: RefreshSessionUseCase;
  let logout: LogoutUseCase;
  let createUser: CreateUserUseCase;
  let updateUser: UpdateUserUseCase;

  beforeEach(() => {
    users = new InMemoryUserRepository();
    tokens = new InMemoryRefreshTokenRepository();
    hasher = new FakePasswordHasher();
    tokenService = new FakeTokenService();
    uow = new FakeUnitOfWork();
    clock = new FakeClock();

    login = new LoginUseCase(users, tokens, hasher, tokenService, clock);
    refresh = new RefreshSessionUseCase(users, tokens, tokenService, uow, clock);
    logout = new LogoutUseCase(tokens, tokenService, clock);
    createUser = new CreateUserUseCase(users, hasher);
    updateUser = new UpdateUserUseCase(users, tokens, uow, clock);
  });

  async function seedUser(overrides?: Partial<{ id: string; email: string; role: Role; active: boolean }>) {
    const user = new User({
      id: overrides?.id ?? 'u-1',
      email: overrides?.email ?? 'Admin@Maintainly.Local',
      name: 'Demo Admin',
      role: overrides?.role ?? Role.ADMIN,
      active: overrides?.active ?? true,
      passwordHash: await hasher.hash('secret123'),
    });
    await users.save(user);
    return user;
  }

  it('normalizes email to lower-case at creation and login', async () => {
    const created = await createUser.execute({
      email: '  Alice@Maintainly.Local ',
      name: 'Alice',
      role: Role.REQUESTER,
      password: 'password123',
    });
    expect(created.email).toBe('alice@maintainly.local');

    const session = await login.execute({
      email: 'ALICE@maintainly.local',
      password: 'password123',
    });
    expect(session.user.email).toBe('alice@maintainly.local');
    expect(session.accessToken).toContain('access:');
    expect(session.refreshToken).toBeTruthy();
  });

  it('rejects duplicate email with DuplicateEmailError', async () => {
    await seedUser({ email: 'dup@maintainly.local' });

    await expect(
      createUser.execute({
        email: 'DUP@maintainly.local',
        name: 'Another',
        role: Role.REQUESTER,
        password: 'password123',
      }),
    ).rejects.toThrow(DuplicateEmailError);
  });

  it('rejects unknown email, wrong password, and inactive user with the same InvalidCredentialsError', async () => {
    await seedUser({ id: 'u-active', email: 'active@maintainly.local', active: true });
    await seedUser({ id: 'u-inactive', email: 'inactive@maintainly.local', active: false });

    await expect(
      login.execute({ email: 'missing@maintainly.local', password: 'secret123' }),
    ).rejects.toThrow(InvalidCredentialsError);
    expect(hasher.verifyCalls).toBe(1);

    await expect(
      login.execute({ email: 'active@maintainly.local', password: 'wrong' }),
    ).rejects.toThrow(InvalidCredentialsError);

    await expect(
      login.execute({ email: 'inactive@maintainly.local', password: 'secret123' }),
    ).rejects.toThrow(InvalidCredentialsError);
  });

  it('rotates refresh token: revokes old, stores one new token, issues new access token', async () => {
    await seedUser();
    const initial = await login.execute({ email: 'admin@maintainly.local', password: 'secret123' });

    const rotated = await refresh.execute({ refreshToken: initial.refreshToken });

    const oldStored = await tokens.findByHash(tokenService.hashRefreshToken(initial.refreshToken));
    const newStored = await tokens.findByHash(tokenService.hashRefreshToken(rotated.refreshToken));
    expect(oldStored?.isRevoked()).toBe(true);
    expect(newStored?.isRevoked()).toBe(false);
    expect(rotated.accessToken).not.toBe(initial.accessToken);
    expect(uow.runCalls).toBe(1);
  });

  it('revokes all active tokens for a user when a revoked refresh token is replayed', async () => {
    await seedUser();
    const initial = await login.execute({ email: 'admin@maintainly.local', password: 'secret123' });
    const rotated = await refresh.execute({ refreshToken: initial.refreshToken });

    await expect(refresh.execute({ refreshToken: initial.refreshToken })).rejects.toThrow(
      InvalidSessionError,
    );

    const latestStored = await tokens.findByHash(tokenService.hashRefreshToken(rotated.refreshToken));
    expect(latestStored?.isRevoked()).toBe(true);
    expect(tokens.revokeAllCalls).toBe(1);

    await expect(refresh.execute({ refreshToken: rotated.refreshToken })).rejects.toThrow(
      InvalidSessionError,
    );
  });

  it('deactivates user and revokes all tokens inside a single unit of work', async () => {
    await seedUser({ id: 'u-admin', email: 'admin@maintainly.local', role: Role.ADMIN });
    await seedUser({ id: 'u-target', email: 'tech@maintainly.local', role: Role.TECHNICIAN });

    const techSession = await login.execute({
      email: 'tech@maintainly.local',
      password: 'secret123',
    });

    const updated = await updateUser.execute({
      id: 'u-target',
      actorId: 'u-admin',
      active: false,
    });

    expect(updated.active).toBe(false);
    expect(uow.runCalls).toBe(1);
    const stored = await tokens.findByHash(tokenService.hashRefreshToken(techSession.refreshToken));
    expect(stored?.isRevoked()).toBe(true);
  });

  it('prevents an admin from deactivating or demoting themselves', async () => {
    await seedUser({ id: 'u-admin', email: 'admin@maintainly.local', role: Role.ADMIN });

    await expect(
      updateUser.execute({ id: 'u-admin', actorId: 'u-admin', active: false }),
    ).rejects.toThrow(SelfActionForbiddenError);

    await expect(
      updateUser.execute({ id: 'u-admin', actorId: 'u-admin', role: Role.MANAGER }),
    ).rejects.toThrow(SelfActionForbiddenError);
  });

  it('logout is idempotent and revokes existing refresh token', async () => {
    await seedUser();
    const session = await login.execute({ email: 'admin@maintainly.local', password: 'secret123' });

    await logout.execute({ refreshToken: session.refreshToken });
    await logout.execute({ refreshToken: session.refreshToken });
    await logout.execute({ refreshToken: 'does-not-exist' });

    const stored = await tokens.findByHash(tokenService.hashRefreshToken(session.refreshToken));
    expect(stored?.isRevoked()).toBe(true);
  });
});
