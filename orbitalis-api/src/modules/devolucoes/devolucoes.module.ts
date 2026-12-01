import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { ProdutosModule } from '../produtos/produtos.module';
import { DevolucoesController } from './devolucoes.controller';
import { DevolucoesService } from './devolucoes.service';

@Module({ imports: [PrismaModule, ProdutosModule], controllers: [DevolucoesController], providers: [DevolucoesService] })
export class DevolucoesModule {}
