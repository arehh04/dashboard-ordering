import { describeOrderRepositoryContract } from './support/order-repository.contract';
import { InMemoryOrderRepository } from './support/in-memory-order.repository';

describeOrderRepositoryContract('in-memory fake', async () => ({ repo: new InMemoryOrderRepository() }));
