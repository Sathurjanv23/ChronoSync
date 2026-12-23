import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

/**
 * Rejects any unexpected fields in mutation endpoints that accept no client body
 * (prevents injection of employeeId, role, teamId, or client timestamps).
 */
@Injectable()
export class EmptyBodyPipe implements PipeTransform<unknown, Record<string, never>> {
  transform(value: unknown): Record<string, never> {
    if (value === undefined || value === null) {
      return {};
    }
    if (typeof value !== 'object' || Array.isArray(value)) {
      throw new BadRequestException(['Request body must be empty']);
    }
    const keys = Object.keys(value as Record<string, unknown>);
    if (keys.length > 0) {
      throw new BadRequestException(keys.map((k) => `property ${k} should not exist`));
    }
    return {};
  }
}
