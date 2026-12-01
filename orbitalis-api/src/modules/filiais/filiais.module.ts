import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { FiliaisController, FiliaisService } from './filiais.controller';

@Module({ imports: [PrismaModule], controllers: [FiliaisController], providers: [FiliaisService] })
export class FiliaisModule {}
