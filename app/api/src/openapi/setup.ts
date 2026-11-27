import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { sessionCookie } from '../modules/auth/auth-http';

export function setupOpenApi(app: INestApplication) {
  const config = new DocumentBuilder()
    .setTitle('VulnMart API')
    .setDescription(
      'Local lab API. Sign in on the same host and port to use session-protected operations. ' +
        'Browsers manage the session cookie and Origin. HTTP clients must supply a trusted Origin on operations marked as requiring one.',
    )
    .setVersion('1.0')
    .addServer('/')
    .addCookieAuth(sessionCookie, { type: 'apiKey' }, 'session')
    .build();

  SwaggerModule.setup(
    'docs',
    app,
    () => {
      const document = SwaggerModule.createDocument(app, config);
      for (const schema of Object.values(document.components?.schemas ?? {})) {
        if ('properties' in schema) schema.additionalProperties = false;
      }
      return document;
    },
    {
      useGlobalPrefix: true,
      raw: ['json'],
      swaggerOptions: { persistAuthorization: false, validatorUrl: null },
    },
  );
}
