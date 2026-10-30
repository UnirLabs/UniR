import { Transform } from 'class-transformer';

/**
 * @description trim spaces from start and end, replace multiple spaces with one.
 *
 * @example
 * @ApiProperty()
 * @IsString()
 * @Trim()
 * name: string;
 *
 * @returns PropertyDecorator
 * @constructor
 */
export function Trim(): PropertyDecorator {
  return Transform((params) => {
    const value = params.value as string[] | string;

    if (Array.isArray(value)) {
      return value.map((v) => v.trim().replaceAll(/\s\s+/g, ' '));
    }

    return value.trim().replaceAll(/\s\s+/g, ' ');
  });
}

export function ToBoolean(): PropertyDecorator {
  return Transform(
    (params) => {
      switch (params.value) {
        case 'true': {
          return true;
        }

        case 'false': {
          return false;
        }

        default: {
          return params.value;
        }
      }
    },
    { toClassOnly: true },
  );
}

export function ToNumber(): PropertyDecorator {
  return Transform(
    (params) => {
      if (params.value === undefined) {
        return undefined;
      }

      return Number(params.value);
    },
    { toClassOnly: true },
  );
}

export function ToArray(): PropertyDecorator {
  return Transform(
    (params) => {
      if (params.value === undefined) {
        return undefined;
      }

      return Array.isArray(params.value) ? params.value : [params.value];
    },
    { toClassOnly: true },
  );
}

export function ToLowerCase(): PropertyDecorator {
  return Transform(
    (params) => {
      const value = params.value;

      if (value === null || value === undefined) {
        return;
      }

      if (!Array.isArray(value)) {
        return value.toLowerCase();
      }

      return value.map((v) => v.toLowerCase());
    },
    {
      toClassOnly: true,
    },
  );
}

export function ToUpperCase(): PropertyDecorator {
  return Transform(
    (params) => {
      const value = params.value;

      if (value === null || value === undefined) {
        return;
      }

      if (!Array.isArray(value)) {
        return value.toUpperCase();
      }

      return value.map((v) => v.toUpperCase());
    },
    {
      toClassOnly: true,
    },
  );
}

export function ToNumberArray(): PropertyDecorator {
  return Transform(
    (params) => {
      const value = params.value;

      if (value === undefined || value === null) {
        return value;
      }

      if (typeof value === 'string') {
        return value.split(',').map((v) => Number(v.trim()));
      }

      if (Array.isArray(value)) {
        return value.map((v) => Number(v));
      }

      return [Number(value)];
    },
    {
      toClassOnly: true,
    },
  );
}
