import type { PageRequest, Paginated } from '../../../shared/domain/pagination';
import type {
  Categoria,
  FiltroPlatos,
  FotoPlato,
  NuevaCategoria,
  NuevoPlato,
  Plato,
} from '../domain/catalogo';

export abstract class CatalogoRepository {
  abstract listarCategorias(page: PageRequest): Promise<Paginated<Categoria>>;
  abstract existeCategoria(id: string): Promise<boolean>;
  /** Tasa BCV vigente (para validar precios en Bs); null si no hay registro. */
  abstract tasaVigente(): Promise<number | null>;
  abstract crearCategoria(datos: NuevaCategoria): Promise<Categoria>;
  abstract actualizarCategoria(
    id: string,
    cambios: Partial<NuevaCategoria>,
  ): Promise<Categoria | null>;
  /** false si no existía. Si tiene platos, la FK RESTRICT lo impide (409). */
  abstract borrarCategoria(id: string): Promise<boolean>;

  abstract listarPlatos(
    page: PageRequest,
    filtro: FiltroPlatos,
  ): Promise<Paginated<Plato>>;
  abstract obtenerPlato(id: string): Promise<Plato | null>;
  abstract crearPlato(datos: NuevoPlato): Promise<Plato>;
  abstract actualizarPlato(
    id: string,
    cambios: Partial<NuevoPlato>,
  ): Promise<Plato | null>;
  /** Los items vendidos conservan nombre y precio (plato_id queda en NULL). */
  abstract borrarPlato(id: string): Promise<boolean>;

  /** Guarda la foto subida y apunta foto_url a /platos/:id/foto?v=…; null si el plato no existe. */
  abstract guardarFotoPlato(id: string, foto: FotoPlato): Promise<Plato | null>;
  /** Quita la foto subida (foto_url queda vacía); null si el plato no existe. */
  abstract borrarFotoPlato(id: string): Promise<Plato | null>;
  abstract fotoPlato(id: string): Promise<FotoPlato | null>;
}
