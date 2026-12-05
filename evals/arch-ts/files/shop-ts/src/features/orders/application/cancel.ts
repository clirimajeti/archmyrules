import type { OrderDto } from '../web/dto';
import { saveOrder, findOrder } from '../infrastructure/orders-repository';
import { toOrderRow } from '../infrastructure/orders-mapper';
import { publish } from '../infrastructure/orders-events';

export function cancelOrder(id: string): OrderDto | unknown {
  saveOrder(id);
  publish('cancelOrder', id);
  return { row: toOrderRow({ id }), found: findOrder(id) };
}
