import { Body, Controller, Get, Headers, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { changeStatusSchema, createOrderSchema, listOrdersQuerySchema } from '@dashboard/contracts';
import { Ctx } from '../../../common/ctx.decorator';
import { AppError } from '../../../common/errors';
import { RequestContext } from '../../../common/request-context';
import { parse } from '../../../common/zod';
import { OrderService } from '../application/order.service';

/** Accepts `1`, `"1"` and `W/"1"`. */
function parseIfMatch(header: string | undefined): number {
  const value = header?.replace(/^W\//, '').replace(/"/g, '').trim();
  if (!value || !/^\d+$/.test(value)) {
    throw new AppError('VALIDATION_ERROR', 'If-Match header with the current order version is required', [{ path: 'If-Match', message: 'required' }]);
  }
  return Number(value);
}

@Controller('orders')
export class OrderController {
  constructor(private readonly orders: OrderService) {}

  @Get()
  list(@Ctx() ctx: RequestContext, @Query() query: unknown) {
    return this.orders.list(ctx, parse(listOrdersQuerySchema, query));
  }

  @Post()
  @HttpCode(201)
  create(@Ctx() ctx: RequestContext, @Body() body: unknown) {
    return this.orders.create(ctx, parse(createOrderSchema, body));
  }

  // Declared before ':id' so "summary" is never read as an order id.
  @Get('summary')
  summary(@Ctx() ctx: RequestContext) {
    return this.orders.summary(ctx);
  }

  @Get(':id')
  get(@Ctx() ctx: RequestContext, @Param('id') id: string) {
    return this.orders.get(ctx, id);
  }

  @Patch(':id')
  changeStatus(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown, @Headers('if-match') ifMatch?: string) {
    const { status } = parse(changeStatusSchema, body);
    return this.orders.changeStatus(ctx, id, status, parseIfMatch(ifMatch));
  }

  @Get(':id/events')
  events(@Ctx() ctx: RequestContext, @Param('id') id: string) {
    return this.orders.events(ctx, id);
  }
}
