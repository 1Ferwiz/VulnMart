
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';

import { AppModule } from './app.module';
import { setupOpenApi } from './openapi/setup';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  if (process.env.TRUST_REVERSE_PROXY === 'true') app.set('trust proxy', 1);

  app.use(cookieParser());

  // Reject unexpected fields and invalid request DTOs.
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: false,
      },
    }),
  );

  app.setGlobalPrefix('api');
  setupOpenApi(app);

  await app.listen(process.env.PORT ?? 3000, '0.0.0.0');
}

bootstrap();
