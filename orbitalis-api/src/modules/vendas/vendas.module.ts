import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { OrcamentosModule } from '../orcamentos/orcamentos.module';
import { VendasController } from './vendas.controller';
import { VendasService } from './vendas.service';

@Module({ imports: [PrismaModule, OrcamentosModule], controllers: [VendasController], providers: [VendasService] })
export class VendasModule {}
