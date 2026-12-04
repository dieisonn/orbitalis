import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { getJwtSecret } from '../../common/jwt-secret';
import { ConvitesController } from './convites.controller';
import { ConvitesService } from './convites.service';

@Module({
  imports: [
    JwtModule.register({
      secret: getJwtSecret(),
      signOptions: { expiresIn: (process.env.SESSAO_DURACAO ?? '30d') as any },
    }),
  ],
  controllers: [ConvitesController],
  providers: [ConvitesService],
})
export class ConvitesModule {}
