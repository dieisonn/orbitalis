import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { getJwtSecret } from '../../common/jwt-secret';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { DoisFatoresService } from './dois-fatores.service';
import { JwtStrategy } from './jwt.strategy';
import { ModelosChecklistModule } from '../modelos-checklist/modelos-checklist.module';
import { NotificacoesModule } from '../notificacoes/notificacoes.module';

@Module({
  imports: [
    PassportModule,
    ModelosChecklistModule,
    NotificacoesModule,
    JwtModule.register({
      secret: getJwtSecret(),
      signOptions: { expiresIn: (process.env.SESSAO_DURACAO ?? '30d') as any },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, DoisFatoresService, JwtStrategy],
  exports: [JwtModule, DoisFatoresService],
})
export class AuthModule {}
