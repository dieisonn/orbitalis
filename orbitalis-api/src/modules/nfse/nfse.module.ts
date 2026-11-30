import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { GovClient, GovHttpClient } from './gov-client';
import { FiscalController, NotasFiscaisController } from './nfse.controller';
import { NfseService } from './nfse.service';

@Module({
  imports: [PrismaModule],
  controllers: [FiscalController, NotasFiscaisController],
  providers: [NfseService, { provide: GovClient, useClass: GovHttpClient }],
  exports: [NfseService],
})
export class NfseModule {}
