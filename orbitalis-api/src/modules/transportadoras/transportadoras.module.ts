import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { TransportadorasController } from './transportadoras.controller';
import { TransportadorasService } from './transportadoras.service';

@Module({ imports: [PrismaModule], controllers: [TransportadorasController], providers: [TransportadorasService] })
export class TransportadorasModule {}
