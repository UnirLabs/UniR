import { ClassConstructor, plainToClass } from 'class-transformer';
import { validateSync } from 'class-validator';

function validateConfig<T extends object>(
  config: Record<string, unknown>,
  envVariablesClass: ClassConstructor<T>,
) {
  const validatedConfig = plainToClass(envVariablesClass, config, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(validatedConfig, {
    skipMissingProperties: false,
    validationError: { target: false, value: false },
  });

  if (errors.length > 0) {
    const errorMsg = errors
      .map(
        (error) =>
          `\nError in ${error.property}:\n` +
          Object.keys(error.constraints ?? {})
            // Custom constraint messages may interpolate $value or contain secrets.
            .map((key) => `+ ${key}: validation failed (value withheld)`)
            .join('\n'),
      )
      .join('\n');

    throw new Error(errorMsg);
  }
  return validatedConfig;
}

export default validateConfig;
