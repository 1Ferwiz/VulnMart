
import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ApiContract, responseSchemas } from './openapi/response-schemas';
import { AppService } from './app.service';

@ApiTags('Diagnostic')
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @ApiContract({
    summary: 'Get the database diagnostic',
    schema: responseSchemas.diagnostic,
  })
  @Get()
  async getHello(): Promise<{ message: string; userCount: number }> {
    return this.appService.getHello();
  }
}
