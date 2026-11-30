import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { confirmSchema, proposeSchema } from '@dashboard/contracts';
import { Ctx } from '../../common/ctx.decorator';
import { RequestContext } from '../../common/request-context';
import { parse } from '../../common/zod';
import { AgentService } from './agent.service';

@Controller('agent')
export class AgentController {
  constructor(private readonly agent: AgentService) {}

  @Post('propose')
  @HttpCode(201)
  propose(@Ctx() ctx: RequestContext, @Body() body: unknown) {
    return this.agent.propose(ctx, parse(proposeSchema, body).text);
  }

  @Post('confirm')
  @HttpCode(200)
  confirm(@Ctx() ctx: RequestContext, @Body() body: unknown) {
    return this.agent.confirm(ctx, parse(confirmSchema, body).proposalId);
  }
}
