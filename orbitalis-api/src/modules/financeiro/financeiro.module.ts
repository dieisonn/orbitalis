import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { FinanceiroController } from './financeiro.controller';
import { FinanceiroService } from './financeiro.service';
import { RecorrenciasService } from './recorrencias.service';
import { ConciliacaoService } from './conciliacao.service';
import { CobrancaService } from './cobranca.service';
import { CobrancaBancariaService } from './cobranca-bancaria.service';

@Module({
  imports: [PrismaModule],
  controllers: [FinanceiroController],
  providers: [FinanceiroService, RecorrenciasService, ConciliacaoService, CobrancaService, CobrancaBancariaService],
})
export class FinanceiroModule {}
