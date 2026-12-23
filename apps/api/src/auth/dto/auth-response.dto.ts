import { ApiProperty } from '@nestjs/swagger';
import { Role } from '@prisma/client';

export class AuthUserDto {
  @ApiProperty({ example: '7b7f5a3e-9a4e-4b3c-8f1d-1b2c3d4e5f6a' })
  id!: string;

  @ApiProperty({ example: 'kasun.emp@chronosync.demo' })
  email!: string;

  @ApiProperty({ example: 'Kasun Silva' })
  name!: string;

  @ApiProperty({ enum: Role, example: Role.EMPLOYEE })
  role!: Role;

  @ApiProperty({ example: '3e2f1a0b-5c4d-4e6f-9a8b-7c6d5e4f3a2b' })
  teamId!: string;

  @ApiProperty({ example: 'Engineering' })
  teamName!: string;
}

export class AuthProfileResponseDto {
  @ApiProperty({ type: AuthUserDto })
  user!: AuthUserDto;
}

export class LogoutResponseDto {
  @ApiProperty({ example: 'Logged out' })
  message!: string;
}
