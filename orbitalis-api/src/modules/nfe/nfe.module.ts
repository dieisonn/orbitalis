import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { NfseModule } from '../nfse/nfse.module';
import { NfeClient, NfeHttpClient } from './nfe-client';
import { NfeEmissaoService } from './nfe-emissao.service';
import { NfeConfigController, NotasProdutoController } from './nfe.controller';

@Module({
  imports: [PrismaModule, NfseModule],
  controllers: [NfeConfigController, NotasProdutoController],
  providers: [NfeEmissaoService, { provide: NfeClient, useClass: NfeHttpClient }],
})
export class NfeModule {}
