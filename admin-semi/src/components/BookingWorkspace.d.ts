import type { ComponentType } from 'react';
import type { useFulfillment } from './useFulfillment';
type Editor = ReturnType<typeof useFulfillment>;
export const Agenda: ComponentType<Editor & { activate: (id: string) => void }>;
export const BookingBuyer: ComponentType<
  Editor & { expanded: boolean; setExpanded: (flag: boolean) => void; active: string }
>;
