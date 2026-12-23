import type { Role } from '@prisma/client';

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  teamId: string;
  teamName: string;
}

export interface JwtPayload {
  sub: string;
  iss?: string;
  aud?: string;
  iat?: number;
  exp?: number;
}
