import type { Request } from 'express';
import { Paginated } from '../../domain/pagination';

export interface PageMetadata {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  /** true si quedan registros fuera de esta respuesta (hay más páginas o
   * el histórico se cortó en su tope): el frontend debe avisar. */
  truncado: boolean;
}

/** Forma única de TODAS las respuestas, también las de error. */
export interface ApiResponse<T = unknown> {
  status: number;
  path: string;
  data: T;
  metadata: PageMetadata | null;
}

export const requestPath = (req: Request): string =>
  req.originalUrl.split('?')[0];

export function envelope(
  status: number,
  path: string,
  body: unknown,
): ApiResponse {
  if (body instanceof Paginated) {
    return {
      status,
      path,
      data: body.items,
      metadata: {
        page: body.page,
        limit: body.limit,
        total: body.total,
        totalPages: body.totalPages,
        truncado: body.total > (body.page - 1) * body.limit + body.items.length,
      },
    };
  }
  return { status, path, data: body ?? null, metadata: null };
}
