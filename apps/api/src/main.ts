import { NestFactory } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { createLogger } from '@hiravo/logger';
import * as dotenv from 'dotenv';
import * as fs from 'node:fs';

const envPaths = ['.env', '../../.env', '../.env'];
for (const p of envPaths) {
  if (fs.existsSync(p)) {
    dotenv.config({ path: p });
    break;
  }
}

const logger = createLogger('hiravo-api');

export async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  const allowedOrigins = (process.env.CORS_ALLOWED_ORIGINS || 'http://localhost:3000,http://localhost:3001').split(',');
  app.enableCors({
    origin: allowedOrigins,
    credentials: true,
  });

  // Swagger OpenAPI 3.1 Documentation
  const config = new DocumentBuilder()
    .setTitle('Hiravo ATS API')
    .setDescription('Multi-tenant enterprise applicant tracking system API')
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document);

  const port = process.env.PORT || 4000;
  await app.listen(port);
  logger.info(`Hiravo API listening on http://localhost:${port}`);
  logger.info(`OpenAPI documentation available on http://localhost:${port}/docs`);

  return app;
}

bootstrap().catch((err) => {
  logger.error({ err }, 'Fatal error during API bootstrap');
  process.exit(1);
});
