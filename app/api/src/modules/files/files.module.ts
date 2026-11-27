import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CatalogModule } from '../catalog/catalog.module';
import { SettingsModule } from '../settings/settings.module';
import { FilesController } from './files.controller';
import { FilesService } from './files.service';
import { FileStorageService } from './file-storage.service';
import { ImportExportService } from './import-export.service';
import { RemoteFetchService } from './remote-fetch.service';

@Module({
  imports: [AuthModule, CatalogModule, SettingsModule],
  controllers: [FilesController],
  providers: [
    FilesService,
    FileStorageService,
    ImportExportService,
    RemoteFetchService,
  ],
})
export class FilesModule {}
