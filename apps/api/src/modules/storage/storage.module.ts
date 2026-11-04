import { Module } from '@nestjs/common';
import { StorageService } from './storage.service.js';
import { VirusScannerService } from './virus-scanner.service.js';
import { StorageController } from './storage.controller.js';

@Module({
  controllers: [StorageController],
  providers: [VirusScannerService, StorageService],
  exports: [StorageService, VirusScannerService],
})
export class StorageModule {}
