export interface PageRequest {
  page: number;
  limit: number;
}

export const MAX_PAGE_LIMIT = 100;

/** Página de resultados. El interceptor de respuesta la convierte en `data` + `metadata`. */
export class Paginated<T> {
  constructor(
    readonly items: T[],
    readonly total: number,
    readonly page: number,
    readonly limit: number,
  ) {}

  static of<T>(items: T[], total: number, req: PageRequest): Paginated<T> {
    return new Paginated(items, total, req.page, req.limit);
  }

  get totalPages(): number {
    return Math.ceil(this.total / this.limit);
  }
}

export const offsetOf = (req: PageRequest): number =>
  (req.page - 1) * req.limit;
