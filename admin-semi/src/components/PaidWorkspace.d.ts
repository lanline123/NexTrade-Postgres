import type { ComponentType } from 'react';
import type { useFulfillment } from './useFulfillment';
type Editor = ReturnType<typeof useFulfillment>;
export const Paid: ComponentType<Editor & { activate: (id: string) => void }>;
export const PaidBuyer: ComponentType<
  Editor & { expanded: boolean; setExpanded: (flag: boolean) => void; active: string }
>;
