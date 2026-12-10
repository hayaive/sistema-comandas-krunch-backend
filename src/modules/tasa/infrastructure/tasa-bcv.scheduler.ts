import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../../config/env.validation';
import { TasaService } from '../application/tasa.service';
import { proximoCorte, ultimoCorte } from '../domain/bcv';

/**
 * Sincroniza la tasa con el BCV a las 00:00 y 12:00 de Caracas. Al arrancar,
 * si la vigente es anterior al último corte, sincroniza una vez.
 * ponytail: timer en memoria de UN solo proceso; con varias réplicas cada una
 * sincronizaría (inofensivo: la segunda ve la misma tasa y no inserta, pero
 * hay carrera), así que en ese caso usar un cron externo o pg_advisory_lock.
 */
@Injectable()
export class TasaBcvScheduler
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger('TasaBCV');
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly tasa: TasaService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.get('NODE_ENV', { infer: true }) === 'test') return;
    void this.alArrancar();
  }

  onModuleDestroy(): void {
    clearTimeout(this.timer);
  }

  private async alArrancar(): Promise<void> {
    try {
      const vigente = await this.tasa.vigente().catch(() => null);
      if (!vigente || new Date(vigente.creadoEl) < ultimoCorte(new Date()))
        await this.sincronizar();
    } finally {
      this.programar();
    }
  }

  private programar(): void {
    const espera = proximoCorte(new Date()).getTime() - Date.now();
    this.timer = setTimeout(() => {
      void this.sincronizar().finally(() => this.programar());
    }, espera);
    this.timer.unref();
  }

  private async sincronizar(): Promise<void> {
    try {
      await this.tasa.sincronizarBcv();
    } catch (e) {
      // Sanidad o red: ya quedó en log; se reintenta en el próximo corte.
      this.logger.warn(`Sincronización fallida: ${(e as Error).message}`);
    }
  }
}
