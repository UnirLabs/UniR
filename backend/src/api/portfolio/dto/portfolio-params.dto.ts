import { StellarAddressField } from '@/decorators/field.decorators';

export class PortfolioParamsDto {
  @StellarAddressField({
    description: 'Stellar G-address of the investor.',
  })
  address: string;
}
