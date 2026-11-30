import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { loginSchema } from '@dashboard/contracts';
import { Public } from '../../common/auth.guard';
import { parse } from '../../common/zod';
import { AuthService } from './auth.service';

@Controller()
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('auth/login')
  @HttpCode(200)
  login(@Body() body: unknown) {
    const { email, password } = parse(loginSchema, body);
    return this.auth.login(email, password);
  }

  @Public()
  @Get('health')
  health() {
    return { status: 'ok' };
  }
}
