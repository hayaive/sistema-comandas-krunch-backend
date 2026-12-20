import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import type { Response } from 'express';
import type { Observable } from 'rxjs';

/** Lo mínimo de la app Express que necesitamos tocar (testeable sin Nest). */
export interface AppHttpMinima {
  disable(setting: string): void;
}

/** Sin x-powered-by: no anunciar el framework en cada respuesta. */
export function aplicarSeguridadHttp(app: AppHttpMinima): void {
  app.disable('x-powered-by');
}

/**
 * Headers de seguridad en cada respuesta (auditoría 2026-12-20). HSTS y
 * CSP solo en producción (en desarrollo Swagger necesita sus scripts).
 * Se ponen antes de ejecutar el handler: también salen en los errores.
 */
@Injectable()
export class SeguridadInterceptor implements NestInterceptor {
  constructor(private readonly produccion: boolean) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const res = ctx.switchToHttp().getResponse<Response>();
    res.removeHeader('X-Powered-By');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (this.produccion) {
      res.setHeader(
        'Strict-Transport-Security',
        'max-age=31536000; includeSubDomains',
      );
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; frame-ancestors 'none'",
      );
    }
    return next.handle();
  }
}
