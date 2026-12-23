import { Body, Controller, Get, HttpCode, HttpStatus, Post, Res, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { LoginRateLimitGuard } from '../security/login-rate-limit.guard';
import type { Response } from 'express';
import { AuthService } from './auth.service';
import type { AuthenticatedUser } from './auth.types';
import { CurrentUser } from './decorators/current-user.decorator';
import { Public } from './decorators/public.decorator';
import { AuthProfileResponseDto, LogoutResponseDto } from './dto/auth-response.dto';
import { LoginDto } from './dto/login.dto';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @UseGuards(LoginRateLimitGuard)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Authenticate with email and password',
    description:
      'Verifies credentials and sets an HttpOnly signed JWT cookie. Rate-limited per IP (default 10 requests per 60s).',
  })
  @ApiResponse({
    status: 200,
    description: 'Login succeeded; HttpOnly authentication cookie set.',
    type: AuthProfileResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Validation failed (malformed payload or unexpected fields)',
    schema: {
      example: {
        statusCode: 400,
        message: ['email must be an email'],
        error: 'Bad Request',
      },
    },
  })
  @ApiUnauthorizedResponse({
    description: 'Invalid email or password',
    schema: {
      example: {
        statusCode: 401,
        message: 'Invalid email or password',
        error: 'Unauthorized',
      },
    },
  })
  @ApiTooManyRequestsResponse({
    description: 'Too many login attempts; retry after the rate-limit window.',
    schema: {
      example: {
        statusCode: 429,
        message: 'ThrottlerException: Too Many Requests',
      },
    },
  })
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthProfileResponseDto> {
    const { accessToken, user } = await this.authService.login(dto);
    res.cookie(this.authService.getCookieName(), accessToken, this.authService.getCookieOptions());
    return { user };
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Clear authentication cookie',
    description:
      'Clears the HttpOnly authentication cookie with matching attributes. Stateless JWT: does not maintain a server-side token revocation list.',
  })
  @ApiResponse({
    status: 200,
    description: 'Authentication cookie cleared.',
    type: LogoutResponseDto,
  })
  logout(@Res({ passthrough: true }) res: Response): LogoutResponseDto {
    res.clearCookie(this.authService.getCookieName(), this.authService.getClearCookieOptions());
    return { message: 'Logged out' };
  }

  @Get('me')
  @ApiCookieAuth()
  @ApiOperation({
    summary: 'Get current authenticated employee profile',
    description:
      'Validates the HttpOnly JWT cookie and resolves current employee role and team from PostgreSQL.',
  })
  @ApiResponse({
    status: 200,
    description: 'Current authenticated user profile.',
    type: AuthProfileResponseDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Missing, invalid, or expired authentication cookie.',
    schema: {
      example: {
        statusCode: 401,
        message: 'Authentication cookie is missing',
        error: 'Unauthorized',
      },
    },
  })
  me(@CurrentUser() user: AuthenticatedUser): AuthProfileResponseDto {
    return { user };
  }
}
