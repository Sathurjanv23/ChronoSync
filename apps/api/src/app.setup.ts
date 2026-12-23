import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { createOriginCheckMiddleware } from './security/origin-check.middleware';

export function configureApp(app: INestApplication): void {
  const configService = app.get(ConfigService);

  const corsOriginRaw = configService.get<string>('CORS_ORIGIN', 'http://localhost:3000');
  const allowedOrigins = corsOriginRaw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(helmet());
  app.use(cookieParser());
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: true, limit: '100kb' }));
  app.use(createOriginCheckMiddleware(allowedOrigins));

  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Accept'],
    exposedHeaders: ['Content-Disposition'],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      forbidUnknownValues: true,
    }),
  );

  const nodeEnv = configService.get<string>('NODE_ENV', 'development');
  const swaggerEnabledRaw = configService.get<string>('SWAGGER_ENABLED');
  const swaggerEnabled =
    swaggerEnabledRaw !== undefined
      ? swaggerEnabledRaw.toLowerCase() === 'true'
      : nodeEnv !== 'production';

  if (swaggerEnabled) {
    const cookieName = configService.get<string>('COOKIE_NAME', 'chronosync_token');
    const swaggerConfig = new DocumentBuilder()
      .setTitle('ChronoSync API')
      .setDescription(
        'ChronoSync attendance, break tracking, correction workflow, and reporting API. Authentication uses an HttpOnly signed JWT cookie.',
      )
      .setVersion('0.1.0')
      .addCookieAuth(cookieName)
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }
}
