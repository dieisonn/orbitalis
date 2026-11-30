import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { CobrancaController } from './cobranca.controller';
import { CobrancaService } from './cobranca.service';
import { AsaasGateway, PAGAMENTO_GATEWAY } from './gateway';

@Module({
  imports: [PrismaModule],
  controllers: [CobrancaController],
  providers: [CobrancaService, { provide: PAGAMENTO_GATEWAY, useClass: AsaasGateway }],
  exports: [CobrancaService],
})
export class CobrancaModule {}
