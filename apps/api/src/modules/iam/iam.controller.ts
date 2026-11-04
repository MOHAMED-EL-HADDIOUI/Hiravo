import {
  Controller,
  Post,
  Get,
  Body,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
  Inject,
} from '@nestjs/common';
import { Request } from 'express';
import { IamService } from './iam.service.js';
import {
  RegisterUserSchema,
  LoginSchema,
  SelectTenantSchema,
  RefreshTokenSchema,
  TotpVerifySchema,
  AuthSessionResponse,
  AuthTokens,
} from '@hiravo/contracts';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { AuthenticatedUserPayload } from '../../common/guards/jwt-auth.guard.js';

@Controller('api/v1/auth')
export class IamController {
  constructor(@Inject(IamService) private readonly iamService: IamService) {}

  @Post('register')
  async register(
    @Body() body: unknown,
    @Req() req: Request
  ): Promise<AuthSessionResponse> {
    const validated = RegisterUserSchema.parse(body);
    const ip = req.ip || req.socket.remoteAddress || '127.0.0.1';
    const userAgent = req.headers['user-agent'];
    return await this.iamService.register(validated, ip, userAgent);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() body: unknown,
    @Req() req: Request
  ): Promise<AuthSessionResponse> {
    const validated = LoginSchema.parse(body);
    const ip = req.ip || req.socket.remoteAddress || '127.0.0.1';
    const userAgent = req.headers['user-agent'];
    return await this.iamService.login(validated, ip, userAgent);
  }

  @Post('select-tenant')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async selectTenant(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUserPayload,
    @Req() req: Request
  ): Promise<AuthSessionResponse> {
    const validated = SelectTenantSchema.parse(body);
    const ip = req.ip || req.socket.remoteAddress || '127.0.0.1';
    const userAgent = req.headers['user-agent'];
    return await this.iamService.selectTenant(user.sub, validated.tenantId, ip, userAgent);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Body() body: unknown,
    @Req() req: Request
  ): Promise<AuthTokens> {
    const validated = RefreshTokenSchema.parse(body);
    const ip = req.ip || req.socket.remoteAddress || '127.0.0.1';
    const userAgent = req.headers['user-agent'];
    return await this.iamService.refreshToken(validated.refreshToken, ip, userAgent);
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(@Body() body: unknown): Promise<{ success: boolean }> {
    const validated = RefreshTokenSchema.parse(body);
    return await this.iamService.logout(validated.refreshToken);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  getProfile(@CurrentUser() user: AuthenticatedUserPayload) {
    return { user };
  }

  @Post('mfa/setup')
  @UseGuards(JwtAuthGuard)
  async setupMfa(@CurrentUser() user: AuthenticatedUserPayload) {
    return await this.iamService.setupTotp(user.sub);
  }

  @Post('mfa/verify')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async verifyMfa(
    @CurrentUser() user: AuthenticatedUserPayload,
    @Body() body: unknown
  ) {
    const validated = TotpVerifySchema.parse(body);
    return await this.iamService.verifyTotp(user.sub, validated.totpCode);
  }
}
