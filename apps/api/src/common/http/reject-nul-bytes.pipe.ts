import {
  ArgumentMetadata,
  BadRequestException,
  Injectable,
  PipeTransform,
} from '@nestjs/common';

const NUL = '\u0000';

/**
 * TTW-373: Postgres refuses a NUL byte in a text, which used to surface as a 500. A NUL byte is never
 * valid text here, so any request carrying one (path value, query value, body string or key, at any depth)
 * is refused with 400 before a service or the database sees it. The input is never echoed back.
 * Runs on `param`, `query` and `body` arguments only.
 */
@Injectable()
export class RejectNulBytesPipe implements PipeTransform {
  transform(value: unknown, metadata: ArgumentMetadata): unknown {
    if (metadata.type === 'custom') return value;
    if (containsNul(value)) {
      throw new BadRequestException(
        'The request contains a character that is not allowed',
      );
    }
    return value;
  }
}

/** Iterative on purpose: a very deep body must not overflow the stack. Cyclic values are visited once. */
function containsNul(root: unknown): boolean {
  const stack: unknown[] = [root];
  const seen = new Set<object>();
  while (stack.length > 0) {
    const value = stack.pop();
    if (typeof value === 'string') {
      if (value.includes(NUL)) return true;
    } else if (typeof value === 'object' && value !== null) {
      if (seen.has(value)) continue;
      seen.add(value);
      if (Array.isArray(value)) {
        for (const item of value as unknown[]) stack.push(item);
      } else {
        for (const [key, item] of Object.entries(value)) {
          if (key.includes(NUL)) return true;
          stack.push(item);
        }
      }
    }
  }
  return false;
}
