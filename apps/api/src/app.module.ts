import { DynamicModule, Module } from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Clock, systemClock } from './common/clock';
import { AppConfig, isPostgresUrl } from './infrastructure/config';
import { PrismaService } from './infrastructure/prisma.service';
import { OrderService } from './modules/orders/application/order.service';
import { OrderRepository } from './modules/orders/application/ports/order.repository';
import { PrismaOrderRepository } from './modules/orders/infrastructure/prisma-order.repository';
import { OrderController } from './modules/orders/presentation/order.controller';
import { AgentController } from './modules/agent/agent.controller';
import { AgentService } from './modules/agent/agent.service';
import { MockModelProvider } from './modules/agent/mock-model.provider';
import { ModelProvider } from './modules/agent/model.provider';
import { PrismaProposalRepository } from './modules/agent/prisma-proposal.repository';
import { ProposalRepository } from './modules/agent/proposal.repository';
import { AuthController } from './modules/users/auth.controller';
import { AuthGuard } from './modules/users/auth.guard';
import { AuthService } from './modules/users/auth.service';
import { PrismaUserRepository } from './modules/users/prisma-user.repository';
import { UserRepository } from './modules/users/user.repository';

export const CLOCK = Symbol('CLOCK');

@Module({})
export class AppModule {
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [JwtModule.register({ secret: config.jwtSecret, signOptions: { expiresIn: config.jwtExpiresIn as never } })],
      controllers: [AuthController, OrderController, AgentController],
      providers: [
        { provide: CLOCK, useValue: systemClock },
        { provide: PrismaService, useFactory: () => new PrismaService({ datasourceUrl: config.databaseUrl }) },
        { provide: OrderRepository, useFactory: (p: PrismaService) => new PrismaOrderRepository(p, { caseInsensitiveSearch: isPostgresUrl(config.databaseUrl) }), inject: [PrismaService] },
        { provide: UserRepository, useFactory: (p: PrismaService) => new PrismaUserRepository(p), inject: [PrismaService] },
        { provide: ProposalRepository, useFactory: (p: PrismaService) => new PrismaProposalRepository(p), inject: [PrismaService] },
        // Swap for an LLM-backed provider here; the service validates its output either way.
        { provide: ModelProvider, useFactory: () => new MockModelProvider() },
        { provide: OrderService, useFactory: (r: OrderRepository, c: Clock) => new OrderService(r, c), inject: [OrderRepository, CLOCK] },
        {
          provide: AgentService,
          useFactory: (o: OrderService, p: ProposalRepository, m: ModelProvider, c: Clock) => new AgentService(o, p, m, c, config.proposalTtlMs),
          inject: [OrderService, ProposalRepository, ModelProvider, CLOCK],
        },
        {
          provide: AuthService,
          useFactory: (u: UserRepository, j: JwtService, c: Clock) =>
            new AuthService(u, j, c, { maxFailures: config.loginMaxFailures, windowMs: config.loginWindowMs }),
          inject: [UserRepository, JwtService, CLOCK],
        },
        { provide: APP_GUARD, useFactory: (a: AuthService, r: Reflector) => new AuthGuard(a, r), inject: [AuthService, Reflector] },
      ],
    };
  }
}
