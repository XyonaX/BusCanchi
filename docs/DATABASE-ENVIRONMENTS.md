# Entornos de Base de Datos y Configuración (`dev` / `test` / `prod`)

Canchi mantiene paridad **100% PostgreSQL + PostGIS** entre local, CI y producción:

| Entorno | Base de datos | `NODE_ENV` | Origen de variables |
| :--- | :--- | :--- | :--- |
| **Local (dev)** | Docker `postgis/postgis:16-3.4-alpine` (`docker compose up -d`) | `development` | Archivo `.env` local (ignorado en git) |
| **CI / Testing** | Service container `postgis/postgis:16-3.4-alpine` + Redis 7 | `test` | `env:` en `.github/workflows/ci.yml` |
| **Staging / Producción** | **Supabase** (PostgreSQL + PostGIS + `btree_gist`, región `sa-east-1`) | `production` | Secretos del proveedor de hosting (Railway / Render / Fly.io / Vercel / GitHub Secrets) |

## Configuración de Prisma con Supabase

`apps/api/prisma/schema.prisma` declara tanto `url` (`DATABASE_URL`) como `directUrl` (`DIRECT_URL`):

- **Local / CI:** ambas variables apuntan al mismo PostgreSQL local (`localhost:5432`).
- **Producción (Supabase):**
  - `DATABASE_URL`: URL del **Transaction Pooler** (puerto `6543`) con `?pgbouncer=true&connection_limit=1` para queries en runtime.
  - `DIRECT_URL`: URL de **conexión directa / Session** (puerto `5432`) para `prisma migrate deploy`.

## Seguridad OWASP en Supabase (RLS)

Como todo el acceso a datos de Canchi pasa exclusivamente por `apps/api` (Express + Prisma) y no desde el cliente browser con la `anon` key:

1. Activar **Row Level Security (RLS)** en todas las tablas de `public` sin crear políticas abiertas para `anon`/`authenticated`.
2. Alternativamente, deshabilitar la exposición del schema `public` en la Data API (PostgREST) desde el dashboard de Supabase.
3. **Nunca** subir `.env`, contraseñas de Postgres ni keys privadas al repositorio. Usar `.env.example` solo con valores placeholder.

## Cómo saber si estás en `development` o `production`

- **`apps/api`:** `env.ts` valida `NODE_ENV` (`development` | `test` | `production`) con Zod. En `production`, la app **falla al arrancar** si faltan `DATABASE_URL`, `REDIS_URL` o un `JWT_ACCESS_SECRET` de al menos 32 caracteres, y activa `COOKIE_SECURE=true` automáticamente.
- **Migraciones:**
  - En local: `pnpm --filter api exec prisma migrate dev`
  - En CI / producción: `pnpm --filter api exec prisma migrate deploy` (usa `DIRECT_URL` automáticamente).
