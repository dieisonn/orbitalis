import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { ProdutosModule } from '../produtos/produtos.module';
import { NotasCompraController } from './notas-compra.controller';
import { NotasCompraService } from './notas-compra.service';

@Module({ imports: [PrismaModule, ProdutosModule], controllers: [NotasCompraController], providers: [NotasCompraService] })
export class NotasCompraModule {}
