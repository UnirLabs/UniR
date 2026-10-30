import { StrKey } from '@stellar/stellar-sdk';
import { registerDecorator, type ValidationOptions } from 'class-validator';

export function IsStellarAddress(
  validationOptions?: ValidationOptions,
): PropertyDecorator {
  return (object: object, propertyName: string) => {
    registerDecorator({
      propertyName,
      name: 'isStellarAddress',
      target: object.constructor,
      constraints: [],
      options: validationOptions,
      validator: {
        validate(value: unknown) {
          return (
            typeof value === 'string' && StrKey.isValidEd25519PublicKey(value)
          );
        },
        defaultMessage() {
          return '$property must be a valid Stellar public address';
        },
      },
    });
  };
}
