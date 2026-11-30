import { Global, Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { ArmazenamentoService } from './armazenamento.service';
import { ArquivosManutencaoService } from './arquivos-manutencao.service';

@Global()
@Module({
  imports: [PrismaModule],
  providers: [ArmazenamentoService, ArquivosManutencaoService],
  exports: [ArmazenamentoService, ArquivosManutencaoService],
})
export class ArmazenamentoModule {}
