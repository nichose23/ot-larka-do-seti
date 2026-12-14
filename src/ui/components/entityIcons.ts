// Иконки игровых сущностей (поставщики, форматы, сотрудники, локации) вместо эмодзи из каталога.
import type { FormatId, StaffRole } from '../../engine/types';
import type { IconName } from './Icon';

export const SUPPLIER_ICON: Record<string, IconName> = {
  market: 'cart',
  sibopt: 'building',
  farm: 'box',
  mega: 'truck',
};

export const FORMAT_ICON: Record<FormatId, IconName> = {
  kiosk: 'store',
  shop: 'store',
  chain: 'building',
};

export const STAFF_ICON: Record<StaffRole, IconName> = {
  cashier: 'cash',
  consultant: 'user',
  stockkeeper: 'box',
  buyer: 'cart',
};

export const LOCATION_ICON: IconName = 'pin';
