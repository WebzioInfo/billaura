import { ArgumentMetadata, Injectable, PipeTransform } from '@nestjs/common';
import { PROTECTED_FIELDS } from './confidential-access.service';

const PROTECTED_SET = new Set<string>(PROTECTED_FIELDS);

@Injectable()
export class StripMaskedPlaceholderPipe implements PipeTransform {
  transform(value: any, metadata: ArgumentMetadata) {
    if (metadata.type !== 'body' || !value || typeof value !== 'object') {
      return value;
    }
    return this.sanitize(value);
  }

  private sanitize(obj: any): any {
    if (Array.isArray(obj)) {
      return obj.map((item) => this.sanitize(item));
    }
    if (!obj || typeof obj !== 'object') return obj;

    const out: Record<string, any> = {};
    for (const [key, val] of Object.entries(obj)) {
      if (PROTECTED_SET.has(key) && val === 'Restricted') {
        // Strip masked placeholder so it never overwrites real DB values
        continue;
      }
      out[key] = typeof val === 'object' && val !== null ? this.sanitize(val) : val;
    }
    return out;
  }
}
