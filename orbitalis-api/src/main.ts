import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({
      bodyLimit: 6 * 1024 * 1024, // fotos e assinaturas chegam em base64
      trustProxy: true, // atrás do proxy do Railway: req.ip passa a ser o do visitante (limite de tentativas)
    }),
  );

  app.setGlobalPrefix('api/v1');

  // O navegador nunca chama a API direto (tudo passa pelo servidor do Next), então só os domínios do próprio
  // site são aceitos. Apps nativos e chamadas servidor-a-servidor não enviam Origin e não são afetados.
  const origens = [
    process.env.FRONTEND_URL, 'https://www.orbitalis.com.br', 'https://orbitalis.com.br', 'https://orbitalis-web.vercel.app',
    ...(process.env.CORS_ORIGINS ?? '').split(','),
  ].map((o) => o?.trim().replace(/\/$/, '')).filter((o): o is string => !!o);
  app.enableCors({ origin: origens, credentials: true });

  // Cabeçalhos de segurança básicos (equivalente enxuto do helmet, sem dependência extra)
  app.getHttpAdapter().getInstance().addHook('onSend', async (_req: unknown, reply: any, payload: unknown) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'no-referrer');
    reply.header('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
    reply.header('Cross-Origin-Resource-Policy', 'same-site');
    return payload;
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const port = process.env.PORT ?? 3000;
  await app.listen(port, '0.0.0.0');
  console.log(`Orbitalis API rodando em http://localhost:${port}/api/v1`);
}

bootstrap();
