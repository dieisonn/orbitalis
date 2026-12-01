import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { NfseModule } from '../nfse/nfse.module';
import { ProdutosModule } from '../produtos/produtos.module';
import { NotasCompraController } from './notas-compra.controller';
import { NotasCompraService } from './notas-compra.service';
import { SefazClient, SefazHttpClient } from './sefaz-client';
import { SefazComprasService } from './sefaz-compras.service';

@Module({
  imports: [PrismaModule, ProdutosModule, NfseModule],
  controllers: [NotasCompraController],
  providers: [NotasCompraService, SefazComprasService, { provide: SefazClient, useClass: SefazHttpClient }],
})
export class NotasCompraModule {}
