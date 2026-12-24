import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import {
  loginRequestSchema,
  logoutRequestSchema,
  refreshRequestSchema,
  type LoginRequest,
  type LogoutRequest,
  type RefreshRequest,
} from '@maintainly/contracts';
import { GetMeUseCase } from '../application/use-cases/get-me.use-case';
import { LoginUseCase } from '../application/use-cases/login.use-case';
import { LogoutUseCase } from '../application/use-cases/logout.use-case';
import { RefreshSessionUseCase } from '../application/use-cases/refresh-session.use-case';
import type { AuthenticatedUser } from './authenticated-user';
import { Public } from './public.decorator';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly loginUseCase: LoginUseCase,
    private readonly refreshSessionUseCase: RefreshSessionUseCase,
    private readonly logoutUseCase: LogoutUseCase,
    private readonly getMeUseCase: GetMeUseCase,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  login(@Body({ schema: loginRequestSchema }) body: LoginRequest) {
    return this.loginUseCase.execute(body);
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  refresh(@Body({ schema: refreshRequestSchema }) body: RefreshRequest) {
    return this.refreshSessionUseCase.execute(body);
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Body({ schema: logoutRequestSchema }) body: LogoutRequest): Promise<void> {
    await this.logoutUseCase.execute(body);
  }

  @Get('me')
  me(@Req() req: { user: AuthenticatedUser }) {
    return this.getMeUseCase.execute(req.user.userId);
  }
}
