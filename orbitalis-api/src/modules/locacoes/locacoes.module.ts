import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { LocacoesController, LocacoesService } from './locacoes.controller';

@Module({ imports: [PrismaModule], controllers: [LocacoesController], providers: [LocacoesService] })
export class LocacoesModule {}
