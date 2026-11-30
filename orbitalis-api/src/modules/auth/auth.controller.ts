import { RateLimit } from '../../common/guards/rate-limit.guard';
import { PermiteSemAssinatura } from '../../common/decorators/assinatura.decorator';
import { Body, Controller, Get, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { EsqueciSenhaDto, RedefinirSenhaDto, TrocarSenhaDto } from './dto/senha.dto';
import { AuthService } from './auth.service';
import { DoisFatoresService } from './dois-fatores.service';
import { IsString, MaxLength } from 'class-validator';

class CodigoDto { @IsString() @MaxLength(20) codigo: string }
class EntrarDoisFatoresDto { @IsString() @MaxLength(2000) desafio: string; @IsString() @MaxLength(20) codigo: string }
class DesativarDto { @IsString() @MaxLength(200) senha: string; @IsString() @MaxLength(20) codigo: string }
import { LoginDto } from './dto/login.dto';
import { RegistrarDto } from './dto/registrar.dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService, private readonly doisFatores: DoisFatoresService) {}

  // POST /api/v1/auth/login
  @Post('login')
  @RateLimit(10, 60)
  @HttpCode(HttpStatus.OK)
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  // POST /api/v1/auth/login/2fa — segunda etapa do login (desafio recebido após a senha + código)
  @Post('login/2fa')
  @RateLimit(10, 300)
  @HttpCode(HttpStatus.OK)
  entrarComDoisFatores(@Body() dto: EntrarDoisFatoresDto) {
    return this.authService.entrarComDoisFatores(dto.desafio, dto.codigo);
  }

  // Gestão da própria verificação em duas etapas
  @Get('2fa')
  @UseGuards(JwtAuthGuard)
  statusDoisFatores(@CurrentUser() user: AuthUser) { return this.doisFatores.status(user.id); }

  @Post('2fa/iniciar')
  @UseGuards(JwtAuthGuard)
  @RateLimit(10, 600)
  @HttpCode(HttpStatus.OK)
  iniciarDoisFatores(@CurrentUser() user: AuthUser) { return this.doisFatores.iniciar(user.id); }

  @Post('2fa/ativar')
  @UseGuards(JwtAuthGuard)
  @RateLimit(10, 600)
  @HttpCode(HttpStatus.OK)
  ativarDoisFatores(@CurrentUser() user: AuthUser, @Body() dto: CodigoDto) { return this.doisFatores.ativar(user.id, dto.codigo); }

  @Post('2fa/desativar')
  @UseGuards(JwtAuthGuard)
  @RateLimit(10, 600)
  @HttpCode(HttpStatus.OK)
  desativarDoisFatores(@CurrentUser() user: AuthUser, @Body() dto: DesativarDto) { return this.doisFatores.desativar(user.id, dto.senha, dto.codigo); }

  // POST /api/v1/auth/trocar-senha — quem está logado troca a própria senha
  @Post('trocar-senha')
  @PermiteSemAssinatura()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  trocarSenha(@CurrentUser() user: AuthUser, @Body() dto: TrocarSenhaDto) {
    return this.authService.trocarSenha(user.id, dto);
  }

  // POST /api/v1/auth/esqueci-senha — pública: envia o link por e-mail (a resposta é sempre a mesma)
  @Post('esqueci-senha')
  @RateLimit(5, 600)
  @HttpCode(HttpStatus.OK)
  esqueciSenha(@Body() dto: EsqueciSenhaDto) {
    return this.authService.esqueciSenha(dto.email);
  }

  // POST /api/v1/auth/redefinir-senha — pública: troca a senha com o token recebido por e-mail
  @Post('redefinir-senha')
  @RateLimit(10, 600)
  @HttpCode(HttpStatus.OK)
  redefinirSenha(@Body() dto: RedefinirSenhaDto) {
    return this.authService.redefinirSenha(dto);
  }

  // POST /api/v1/auth/registrar — cria empresa + primeiro admin
  @Post('registrar')
  @RateLimit(5, 3600)
  @HttpCode(HttpStatus.CREATED)
  registrar(@Body() dto: RegistrarDto) {
    return this.authService.registrar(dto);
  }
}
