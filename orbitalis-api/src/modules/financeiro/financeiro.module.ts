import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { FinanceiroController } from './financeiro.controller';
import { FinanceiroService } from './financeiro.service';
import { RecorrenciasService } from './recorrencias.service';
import { ConciliacaoService } from './conciliacao.service';

@Module({
  imports: [PrismaModule],
  controllers: [FinanceiroController],
  providers: [FinanceiroService, RecorrenciasService, ConciliacaoService],
})
export class FinanceiroModule {}
