import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Request, Response } from 'express';
import crypto from 'node:crypto';
import { ZodError } from 'zod';
import { ProblemDetails } from '@hiravo/contracts';

@Catch()
export class Rfc9457ExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let title = 'Internal Server Error';
    let code = 'INTERNAL_SERVER_ERROR';
    let detail = 'An unexpected error occurred processing your request.';
    let invalidParams: { name: string; reason: string }[] | undefined;

    if (exception instanceof ZodError || (exception as any)?.name === 'ZodError') {
      const zodErr = exception as ZodError;
      status = HttpStatus.BAD_REQUEST;
      title = 'Bad Request';
      code = 'VALIDATION_FAILED';
      detail = 'One or more request parameters failed schema validation.';
      invalidParams = zodErr.errors?.map((e) => ({
        name: e.path.join('.'),
        reason: e.message,
      })) || [];
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();
      title = exception.name;

      if (typeof res === 'string') {
        detail = res;
      } else if (typeof res === 'object' && res !== null) {
        const obj = res as Record<string, unknown>;
        detail = (obj.message as string) || exception.message;
        code = (obj.code as string) || exception.name.toUpperCase().replace(/EXCEPTION$/, '');
      }
    } else if (exception instanceof Error) {
      detail = exception.message;
      console.error('Unhandled Server Error:', exception);
    }

    const correlationId = (request.headers['x-correlation-id'] as string) || crypto.randomUUID();

    const problem: ProblemDetails = {
      type: `https://api.hiravo.com/v1/errors/${code}`,
      title,
      status,
      detail,
      instance: request.originalUrl || request.url,
      code,
      timestamp: new Date().toISOString(),
      correlation_id: correlationId,
      invalid_params: invalidParams,
    };

    response.setHeader('Content-Type', 'application/problem+json');
    response.status(status).json(problem);
  }
}
