import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { API_PREFIX, configureApp } from './app.setup';
import { port } from './config';
import { SpacesService } from './spaces/spaces.service';

async function bootstrap() {
  const app = configureApp(await NestFactory.create(AppModule));
  app.enableShutdownHooks();
  await app.listen(port());
  app.get(SpacesService).startPurgeSchedule();
  new Logger('Bootstrap').log(`API listening on http://localhost:${port()}/${API_PREFIX}`);
}

void bootstrap();
