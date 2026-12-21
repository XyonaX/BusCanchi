# Backlog Backend (`apps/api` y `packages/shared`) — Canchi

> **Convenciones:**
> - **Prioridad:** `P0` (Bloqueante MVP), `P1` (Core MVP), `P2` (Post-MVP / V1 / Escala).
> - **Fases:** `MVP` (Lanzamiento), `V1` (Expansión funcional), `Escala` (Optimización nacional).
> - **Patrón:** Todo módulo en `apps/api/src/modules/<dominio>` implementa `routes → controller → service → repository` + esquemas Zod/DTO en `packages/shared`.

---

## Resumen de Épicas

| Épica | Nombre | Fase principal | Issues |
| --- | --- | --- | --- |
| `BE-01` | Bootstrap Monorepo, Infraestructura Local y Base API | `MVP` | `BE-001` – `BE-005` |
| `BE-02` | Autenticación, Sesiones (`httpOnly`) y RBAC Multi-Sede | `MVP` | `BE-006` – `BE-010` |
| `BE-03` | Organizaciones, Onboarding de Clubes, Sedes y Canchas | `MVP` | `BE-011` – `BE-015` |
| `BE-04` | Horarios Operativos y Motor de Precios Dinámicos | `MVP` | `BE-016` – `BE-018` |
| `BE-05` | Búsqueda Geoespacial Nacional (PostGIS) y Disponibilidad | `MVP` | `BE-019` – `BE-021` |
| `BE-06` | Motor de Reservas, Locks Redis y Agenda B2B | `MVP` | `BE-022` – `BE-026` |
| `BE-07` | Pagos con Seña Mercado Pago, Webhooks y Saldo en Sede | `MVP` | `BE-027` – `BE-030` |
| `BE-08` | Procesamiento de Imágenes (`sharp`) y Comprobantes (`pdfkit`) | `MVP` | `BE-031` – `BE-033` |
| `BE-09` | Workers BullMQ, Emails (`nodemailer`) y Web Push | `MVP` | `BE-034` – `BE-036` |
| `BE-10` | Motor de KPIs B2B, Auditoría, CI/CD y Escalado Fase 2 | `MVP` / `V1` / `Escala` | `BE-037` – `BE-042` |
| `BE-11` | Canal Conversacional WhatsApp y Automatizaciones (`n8n`) | `MVP+` / `V1` | `BE-043` – `BE-046` |

---

## Épica BE-01: Bootstrap Monorepo, Infraestructura Local y Base API

### `BE-001` — Inicializar Monorepo `pnpm` + `Turborepo` y paquetes base
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Configurar la raíz del monorepo con `pnpm-workspace.yaml`, `turbo.json`, `packages/config` (ESLint, Prettier, `tsconfig.base.json`) y `packages/shared` (enums, tipos y esquemas Zod compartidos).
- **Criterios de Aceptación:**
  - `pnpm install` resuelve `apps/api`, `apps/web`, `packages/shared` y `packages/config`.
  - `pnpm lint`, `pnpm format:check` y `pnpm typecheck` ejecutan en paralelo vía Turborepo.
  - `@canchi/shared` exporta enums (`SportType`, `SurfaceType`, `BookingStatus`, `BookingSource`, `PlatformRole`, `VenueRole`, `PaymentStatus`, `PaymentMethod`) y utilidades de moneda ARS en centavos.
- **Dependencias:** Ninguna.

### `BE-002` — Entorno local Docker Compose (PostGIS 16, Redis 7, Mailhog, MinIO)
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `S`
- **Descripción:** Crear `docker-compose.yml` y `.env.example` para levantar toda la infraestructura local necesaria para desarrollo y pruebas de integración.
- **Criterios de Aceptación:**
  - Servicio `postgres` usando imagen `postgis/postgis:16-3.4-alpine` con healthcheck y volumen persistente.
  - Servicio `redis` (`redis:7-alpine`) con healthcheck.
  - Servicio `mailhog` (SMTP `:1025`, UI `:8025`).
  - Servicio `minio` (S3 `:9000`, Console `:9001`) con script/init de creación automática del bucket `canchi-media`.
- **Dependencias:** Ninguna.

### `BE-003` — Bootstrap Express 5, `pino`, `helmet`, CORS y Error Handling tipado
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Crear la factoría `createApp()` en `apps/api/src/app.ts` separada de `server.ts`, validando variables de entorno con Zod (`src/config/env.ts`) y configurando logging estructurado con `pino`.
- **Endpoints:** `GET /v1/health`, `GET /v1/health/ready` (verifica DB + Redis).
- **Criterios de Aceptación:**
  - Middleware global de errores (`AppError`, `ZodError`, `PrismaClientKnownRequestError`) devuelve JSON consistente `{ error: { code, message, details? } }`.
  - `pino-http` asigna `requestId` en cada request y oculta headers sensibles (`authorization`, `cookie`).
  - `GET /v1/health/ready` responde `200` si PostgreSQL y Redis están activos y `503` si alguno falla.
- **Dependencias:** `BE-001`, `BE-002`.

### `BE-004` — Schema Prisma 6 inicial + migración SQL con PostGIS y `EXCLUDE` constraint
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `L`
- **Descripción:** Modelar en `apps/api/prisma/schema.prisma` todas las entidades core (`User`, `RefreshToken`, `Organization`, `Venue`, `VenueMember`, `VenuePhoto`, `OperatingHours`, `Court`, `PricingRule`, `Booking`, `Payment`, `PushSubscription`, `AuditLog`) y añadir migración custom SQL para PostGIS, `btree_gist` y restricción anti-solapamiento en `Booking`.
- **Criterios de Aceptación:**
  - `prisma migrate dev` crea extensiones `postgis` y `btree_gist`.
  - `Venue.location` usa `Unsupported("geography(Point, 4326)")` con índice `GIST`.
  - Restricción `booking_no_overlap_active` impide insertar dos reservas activas (`PENDING_PAYMENT`, `CONFIRMED`, `CHECKED_IN`) solapadas en la misma `courtId`.
  - Seed (`prisma/seed.ts`) carga datos realistas de prueba (2 provincias, 3 sedes, canchas de pádel y fútbol, usuarios de cada rol).
- **Dependencias:** `BE-002`.

### `BE-005` — Rate Limiting distribuido con Redis y utilidades de paginación/DTO
- **Prioridad:** `P1` | **Fase:** `MVP` | **Tamaño:** `S`
- **Descripción:** Implementar rate limiter respaldado por Redis (`rate-limit-redis` o sliding window Lua) y middlewares reutilizables de validación Zod (`validateBody`, `validateQuery`, `validateParams`).
- **Criterios de Aceptación:**
  - Límites diferenciados: estricto en `/v1/auth/*` (ej. 10 req/min por IP) y `/v1/bookings/hold`, estándar en endpoints públicos.
  - Respuestas `429 Too Many Requests` incluyen header `Retry-After`.
- **Dependencias:** `BE-003`.

---

## Épica BE-02: Autenticación, Sesiones (`httpOnly`) y RBAC Multi-Sede

### `BE-006` — Registro, Hashing `argon2id` y Verificación de Email
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Implementar registro de usuarios con hash `argon2id`, generación de token de verificación con expiración y encolado de email de bienvenida/verificación.
- **Endpoints:** `POST /v1/auth/register`, `POST /v1/auth/verify-email`, `POST /v1/auth/resend-verification`.
- **Criterios de Aceptación:**
  - Password validado con política mínima (8+ chars) y almacenado únicamente como hash `argon2id`.
  - Email normalizado en minúsculas; emails duplicados devuelven `409 Conflict`.
  - En dev, el enlace de verificación llega a Mailhog vía worker/Nodemailer.
- **Dependencias:** `BE-004`, `BE-034`.

### `BE-007` — Login JWT en memoria + Refresh Token Rotation en cookie `httpOnly`
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `L`
- **Descripción:** Implementar login, emisión de `accessToken` JWT (TTL 15 min) en body y `refreshToken` opaco (TTL 30 días) en cookie `httpOnly; SameSite=Lax; Path=/api/v1/auth` con almacenamiento hasheado (SHA-256) y rotación por familia en PostgreSQL.
- **Endpoints:** `POST /v1/auth/login`, `POST /v1/auth/refresh`, `POST /v1/auth/logout`, `GET /v1/auth/me`.
- **Criterios de Aceptación:**
  - Cada llamada a `/refresh` revoca el token previo y emite uno nuevo dentro de la misma `familyId`.
  - Si se detecta reuso de un `refreshToken` ya rotado, se revoca toda la familia de sesiones y se devuelve `401`.
  - `POST /logout` revoca el refresh token actual y limpia la cookie.
- **Dependencias:** `BE-006`.

### `BE-008` — Recuperación de contraseña (Forgot / Reset Password)
- **Prioridad:** `P1` | **Fase:** `MVP` | **Tamaño:** `S`
- **Descripción:** Permitir solicitar restablecimiento de contraseña mediante token temporal de un solo uso enviado por email.
- **Endpoints:** `POST /v1/auth/forgot-password`, `POST /v1/auth/reset-password`.
- **Criterios de Aceptación:**
  - `/forgot-password` siempre responde `200` (no revela si el email existe).
  - Al resetear password, se revocan todos los `RefreshToken` activos del usuario.
- **Dependencias:** `BE-007`.

### `BE-009` — Google OAuth 2.0 para Jugadores
- **Prioridad:** `P1` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Integrar autenticación con Google (verificación de `id_token` / Authorization Code Flow PKCE) enlazando cuentas existentes por email verificado o creando nuevos `PLAYER`.
- **Endpoints:** `POST /v1/auth/google` (o `GET /v1/auth/google/callback`).
- **Criterios de Aceptación:**
  - Usuarios nuevos vía Google quedan con `emailVerified: true` y `platformRole: PLAYER`.
  - Emite el mismo par `accessToken` + cookie `httpOnly` `refreshToken` que el login clásico.
- **Dependencias:** `BE-007`.

### `BE-010` — Middleware RBAC de Plataforma y Multi-Sede (`VenueMember`)
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Implementar guards `requireAuth`, `requirePlatformRole(...roles)` y `requireVenueRole(venueIdParam, ...roles)` validando pertenencia del usuario a la sede u organización (`OWNER` hereda permisos sobre todas las sedes de su `Organization`).
- **Criterios de Aceptación:**
  - `RECEPTIONIST` no puede modificar reglas de precios ni invitar miembros (`403 Forbidden`).
  - `MANAGER` solo opera sobre las sedes asignadas en `VenueMember`.
  - Tests unitarios y Supertest cubren intentos de acceso cruzado entre clubes (IDOR prevention).
- **Dependencias:** `BE-007`.

---

## Épica BE-03: Organizaciones, Onboarding de Clubes, Sedes y Canchas

### `BE-011` — Registro de Organización/Club y Solicitud de Alta de Sede
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Permitir que un usuario cree su `Organization` (razón social, CUIT) y su primera `Venue` (dirección, provincia, localidad, barrio, coordenadas lat/lng, teléfono WhatsApp, porcentaje de seña, horas de aviso para cancelación). La sede nace en estado `PENDING_REVIEW`.
- **Endpoints:** `POST /v1/organizations`, `POST /v1/venues`, `GET /v1/venues/mine`, `PATCH /v1/venues/:venueId`.
- **Criterios de Aceptación:**
  - Al crear una `Organization`, el usuario creador recibe `VenueMember` con rol `OWNER`.
  - Se valida formato de CUIT argentino y rango geográfico válido dentro de Argentina (o coordenadas válidas WGS84).
  - La sede `PENDING_REVIEW` no aparece en búsquedas públicas del marketplace.
- **Dependencias:** `BE-010`.

### `BE-012` — Flujo de Moderación y Aprobación de Clubes (`PLATFORM_ADMIN`)
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Endpoints administrativos para listar sedes pendientes, aprobar (`APPROVED`), rechazar con motivo (`REJECTED`) o suspender (`SUSPENDED`), registrando acción en `AuditLog` y notificando por email al dueño.
- **Endpoints:** `GET /v1/admin/venues?status=PENDING_REVIEW`, `PATCH /v1/admin/venues/:venueId/status`.
- **Criterios de Aceptación:**
  - Solo usuarios con `platformRole = PLATFORM_ADMIN` pueden acceder.
  - Al aprobar, la sede queda indexable para búsquedas públicas e invalida caché si corresponde.
  - Se guarda registro en `AuditLog` con `actorId`, `previousStatus`, `newStatus` y `reason`.
- **Dependencias:** `BE-011`, `BE-034`.

### `BE-013` — Gestión de Miembros e Invitaciones por Sede (`OWNER` → Staff)
- **Prioridad:** `P1` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Permitir al `OWNER` invitar encargados (`MANAGER`) o recepcionistas (`RECEPTIONIST`) por email para sedes específicas, cambiar roles o revocar accesos.
- **Endpoints:** `GET /v1/venues/:venueId/members`, `POST /v1/venues/:venueId/members`, `PATCH /v1/venues/:venueId/members/:memberId`, `DELETE /v1/venues/:venueId/members/:memberId`.
- **Criterios de Aceptación:**
  - No se puede eliminar al último `OWNER` de la organización.
  - Al revocar un miembro, pierde acceso inmediato en el próximo request.
- **Dependencias:** `BE-011`.

### `BE-014` — CRUD de Canchas (`Court`) por Sede
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Crear, editar, activar/desactivar canchas dentro de una sede con deporte (`PADEL`, `FUTBOL_5`, `FUTBOL_7`, `FUTBOL_9`, `FUTBOL_11`), superficie (`CRISTAL`, `CEMENTO`, `SINTETICO`, `CESPED_NATURAL`, `PARQUET`), techado, iluminación, duración estándar de turno (`60` / `90` min) y precio base en centavos.
- **Endpoints:** `GET /v1/venues/:venueId/courts`, `POST /v1/venues/:venueId/courts`, `PATCH /v1/courts/:courtId`, `DELETE /v1/courts/:courtId` (soft-disable si tiene historial).
- **Criterios de Aceptación:**
  - No se permite eliminar físicamente una cancha con reservas asociadas (se desactiva con `isActive = false`).
  - Al modificar cancha, se invalida caché de disponibilidad de la sede en Redis.
- **Dependencias:** `BE-011`.

### `BE-015` — Subida y Reordenamiento de Fotos de Sedes (`sharp` + S3/MinIO)
- **Prioridad:** `P1` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Endpoint multipart para subir imágenes de sedes/canchas, delegando a `BE-031` la validación, redimensionado WebP y subida a S3.
- **Endpoints:** `POST /v1/venues/:venueId/photos`, `PATCH /v1/venues/:venueId/photos/reorder`, `DELETE /v1/venues/:venueId/photos/:photoId`.
- **Criterios de Aceptación:**
  - Máximo 10 fotos por sede, 5 MB por archivo, solo JPEG/PNG/WebP reales (magic bytes).
  - Devuelve URLs públicas/CDN de variantes `thumb`, `card` y `full`.
- **Dependencias:** `BE-011`, `BE-031`.

---

## Épica BE-04: Horarios Operativos y Motor de Precios Dinámicos

### `BE-016` — Configuración de Horarios Operativos por Sede
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `S`
- **Descripción:** Definir días y franjas horarias de apertura/cierre por sede (incluyendo horarios que cruzan la medianoche, ej. 08:00 a 01:00, muy común en Argentina) y feriados/cierres excepcionales.
- **Endpoints:** `GET /v1/venues/:venueId/hours`, `PUT /v1/venues/:venueId/hours`.
- **Criterios de Aceptación:**
  - Valida que no haya franjas superpuestas en el mismo día.
  - Soporta cierre después de las `24:00` (ej. `01:00` del día siguiente operativo).
- **Dependencias:** `BE-011`.

### `BE-017` — CRUD de Reglas de Precios Dinámicos (`PricingRule`)
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Configurar precios específicos por cancha según día de la semana y franja horaria (ej. turno nocturno con iluminación o tarifa fin de semana) con nivel de prioridad.
- **Endpoints:** `GET /v1/courts/:courtId/pricing-rules`, `POST /v1/courts/:courtId/pricing-rules`, `DELETE /v1/pricing-rules/:ruleId`.
- **Criterios de Aceptación:**
  - Validación de rango horario (`startTime < endTime`) y monto `priceCents > 0`.
  - Si no aplica ninguna regla a una franja, se utiliza `court.basePriceCents`.
- **Dependencias:** `BE-014`.

### `BE-018` — Servicio Calculador de Tarifa y Seña (`PriceQuoteService`)
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Servicio determinístico que, dada una `courtId` y un rango `[startsAt, endsAt)` en zona horaria `America/Argentina/Buenos_Aires`, calcula precio total exacto, monto de seña (`depositPercent` de la sede) y saldo restante en club.
- **Criterios de Aceptación:**
  - Maneja correctamente zona horaria `America/Argentina/Buenos_Aires` (UTC-3).
  - Si un turno abarca dos franjas tarifarias distintas (opcional prorrateo o regla de inicio), el cálculo es determinístico y testeado unitariamente.
  - Retorna breakdown `{ totalPriceCents, depositAmountCents, remainingAtClubCents, appliedRuleId }`.
- **Dependencias:** `BE-016`, `BE-017`.

---

## Épica BE-05: Búsqueda Geoespacial Nacional (PostGIS) y Disponibilidad

### `BE-019` — Búsqueda Geoespacial de Sedes con Filtros y Paginación
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `L`
- **Descripción:** Implementar endpoint de búsqueda pública usando consultas parametrizadas PostGIS (`ST_DWithin`, `ST_Distance`) combinadas con filtros por provincia, localidad, deporte, superficie, techado, rango de precio, texto libre y ordenamiento (`distance`, `price_asc`, `price_desc`).
- **Endpoints:** `GET /v1/search/venues`.
- **Criterios de Aceptación:**
  - Solo retorna sedes con estado `APPROVED` y al menos una cancha activa que cumpla los filtros.
  - Con `lat`/`lng`/`radiusKm`, calcula distancia exacta en metros/km usando índice GIST.
  - Sin coordenadas, filtra por `province`/`city` con paginación cursor/offset y respuesta `< 150ms` en dataset de prueba.
- **Dependencias:** `BE-004`, `BE-014`.

### `BE-020` — Detalle Público de Sede y Grilla de Disponibilidad Horaria en Tiempo Real
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `L`
- **Descripción:** Devolver ficha completa de la sede (`GET /v1/venues/:slug`) y disponibilidad de slots por fecha (`GET /v1/venues/:venueId/availability?date=YYYY-MM-DD&sport=...`), cruzando horarios operativos, reglas de precio y reservas/holds activos.
- **Endpoints:** `GET /v1/venues/:slug`, `GET /v1/venues/:venueId/availability`.
- **Criterios de Aceptación:**
  - Cada slot retornado incluye `{ courtId, startsAt, endsAt, status: 'AVAILABLE' | 'UNAVAILABLE', priceCents, depositCents }`.
  - No expone datos privados de otros jugadores ni detalles de bloqueos internos.
  - Slots pasados respecto a la hora actual en Argentina se marcan no disponibles.
- **Dependencias:** `BE-018`, `BE-019`.

### `BE-021` — Caché Redis de Disponibilidad e Invalidación por Eventos
- **Prioridad:** `P1` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Cachear la respuesta de disponibilidad por `(venueId, date)` en Redis (`TTL 60s`) e invalidar proactivamente la clave ante cualquier cambio (nuevo hold, confirmación, cancelación, bloqueo manual o cambio de precio).
- **Criterios de Aceptación:**
  - Cache hit evita queries SQL repetitivas de grilla en picos de tráfico.
  - Inmediatamente tras crear un hold o bloqueo, la clave afectada en Redis se elimina (`DEL`).
- **Dependencias:** `BE-020`.

---

## Épica BE-06: Motor de Reservas, Locks Redis y Agenda B2B

### `BE-022` — Creación de Hold Temporal en Redis + `Booking` `PENDING_PAYMENT`
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `L`
- **Descripción:** Reservar temporalmente un slot durante 12 minutos usando lock distribuido en Redis (`SET NX EX 720`) y transacción PostgreSQL protegida por el constraint `EXCLUDE USING gist`.
- **Endpoints:** `POST /v1/bookings/hold`.
- **Criterios de Aceptación:**
  - Dos requests simultáneos para el mismo `(courtId, startsAt)` resultan en exactamente un `201 Created` y un `409 Conflict`.
  - Calcula y congela `totalPriceCents` y `depositAmountCents` al momento del hold (no cambia si el club edita tarifas luego).
  - Soporta `payFull: boolean` (seña parcial vs 100% online).
- **Dependencias:** `BE-018`, `BE-021`.

### `BE-023` — Mis Reservas (Jugador) y Cancelación con Reglas de Anticipación
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Permitir al jugador listar sus reservas (próximas, pasadas, canceladas), ver detalle con código/QR y cancelar respetando `venue.cancelNoticeHours`.
- **Endpoints:** `GET /v1/bookings/mine`, `GET /v1/bookings/:bookingId`, `POST /v1/bookings/:bookingId/cancel`.
- **Criterios de Aceptación:**
  - Jugador solo puede ver/cancelar sus propias reservas (`403` en caso contrario).
  - Si cancela dentro de `cancelNoticeHours` previas al turno, marca si aplica retención de seña según política de sede (y dispara notificación al club).
  - Al cancelar, libera el slot e invalida caché de disponibilidad.
- **Dependencias:** `BE-022`.

### `BE-024` — Agenda Operativa B2B: Turnos de Mostrador (`WALK_IN`) y Bloqueos (`BLOCKED`)
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Permitir a `OWNER`/`MANAGER`/`RECEPTIONIST` consultar la agenda completa de una sede por fecha/rango y crear reservas telefónicas/WhatsApp (`WALK_IN`, con nombre/teléfono del cliente) o bloqueos internos (`BLOCKED`, mantenimiento/lluvia/torneo).
- **Endpoints:** `GET /v1/venues/:venueId/agenda`, `POST /v1/venues/:venueId/bookings/manual`, `DELETE /v1/venues/:venueId/bookings/:bookingId/block`.
- **Criterios de Aceptación:**
  - Respeta la misma restricción anti-solapamiento `EXCLUDE` (no permite pisar un hold o reserva online activa).
  - Permite registrar opcionalmente una seña cobrada en mostrador al momento de crear el `WALK_IN`.
- **Dependencias:** `BE-010`, `BE-022`.

### `BE-025` — Cambio de Estado Operativo en Sede (`CHECKED_IN`, `NO_SHOW`, Cancelación Club)
- **Prioridad:** `P1` | **Fase:** `MVP` | **Tamaño:** `S`
- **Descripción:** Permitir al personal del club marcar llegada del jugador (`CHECKED_IN`), inasistencia (`NO_SHOW`) o cancelar un turno por fuerza mayor (ej. lluvia), dejando registro en `AuditLog`.
- **Endpoints:** `PATCH /v1/venues/:venueId/bookings/:bookingId/status`.
- **Criterios de Aceptación:**
  - Valida transiciones de estado válidas (ej. no pasar de `CANCELLED` a `CHECKED_IN`).
  - Cancelación por el club habilita estado para gestión de reembolso o reprogramación y notifica al jugador.
- **Dependencias:** `BE-024`.

### `BE-026` — Job de Expiración Automática de Holds Impagos (`BullMQ`)
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Implementar job delayed/repetitivo en BullMQ que expira reservas en `PENDING_PAYMENT` cuyo `expiresAt <= NOW()`, pasando a `EXPIRED`, liberando Redis e invalidando caché.
- **Criterios de Aceptación:**
  - Un hold no pagado queda liberado automáticamente en <= 60 segundos tras vencer sus 12 minutos.
  - Si un pago llega en simultáneo al borde de expiración, la transacción respeta atomicidad y no deja estado inconsistente.
- **Dependencias:** `BE-022`, `BE-034`.

---

## Épica BE-07: Pagos con Seña Mercado Pago, Webhooks y Saldo en Sede

### `BE-027` — Integración Mercado Pago Checkout Pro (Creación de Preferencia)
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Integrar SDK oficial de Mercado Pago (`mercadopago`) en `payments/mercadopago.adapter.ts` para generar preferencias de Checkout Pro con `external_reference = booking.id`, `expires = true`, `expiration_date_to = booking.expiresAt`, y URLs de retorno (`success`, `pending`, `failure`).
- **Endpoints:** `POST /v1/bookings/:bookingId/checkout`.
- **Criterios de Aceptación:**
  - Monto enviado coincide exactamente con `depositAmountCents` (o `totalPriceCents` si eligió pago completo) convertido a ARS decimal.
  - Modo sandbox/mock habilitado mediante env var para tests de integración sin red externa.
- **Dependencias:** `BE-022`.

### `BE-028` — Receptor de Webhooks Mercado Pago (Firma HMAC + Idempotencia)
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `L`
- **Descripción:** Recibir notificaciones IPN/Webhook de Mercado Pago, validar firma `x-signature` con secreto, consultar estado real del pago en API de Mercado Pago, actualizar `Payment` y confirmar `Booking` en una transacción idempotente.
- **Endpoints:** `POST /v1/payments/webhooks/mercadopago`.
- **Criterios de Aceptación:**
  - Webhooks duplicados para el mismo `externalPaymentId` responden `200 OK` sin duplicar registros ni re-disparar emails.
  - Firmas inválidas devuelven `401 Unauthorized` y loguean alerta en `pino`.
  - Al aprobarse, actualiza `paidOnlineCents`, pasa `Booking` a `CONFIRMED` y encola job `booking.confirmed`.
- **Dependencias:** `BE-027`.

### `BE-029` — Registro de Cobro de Saldo Restante en Sede
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `S`
- **Descripción:** Permitir que recepción/encargado registre el pago presencial del saldo pendiente de una reserva (`CASH`, `TRANSFER`, `CARD`), creando un registro `Payment` con `provider: CLUB_MANUAL` y sumándolo a `Booking.paidAtClubCents`.
- **Endpoints:** `POST /v1/venues/:venueId/bookings/:bookingId/settle`.
- **Criterios de Aceptación:**
  - Valida que `paidOnlineCents + paidAtClubCents + amountCents <= totalPriceCents`.
  - Refleja inmediatamente el ingreso en el módulo de KPIs.
- **Dependencias:** `BE-024`, `BE-028`.

### `BE-030` — Reembolsos Parciales/Totales vía Mercado Pago (Cancelación elegible)
- **Prioridad:** `P1` | **Fase:** `V1` | **Tamaño:** `M`
- **Descripción:** Ejecutar reembolso automático en Mercado Pago cuando un jugador cancela dentro del plazo permitido o cuando el club cancela por lluvia/fuerza mayor.
- **Endpoints:** `POST /v1/bookings/:bookingId/refund`.
- **Criterios de Aceptación:**
  - Registra `Payment` de tipo `REFUND` y actualiza `Booking.status` a `REFUNDED`.
  - Idempotente frente a reintentos.
- **Dependencias:** `BE-023`, `BE-028`.

---

## Épica BE-08: Procesamiento de Imágenes (`sharp`) y Comprobantes (`pdfkit`)

### `BE-031` — Servicio de Almacenamiento S3/MinIO y Pipeline `sharp`
- **Prioridad:** `P1` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Implementar adaptador S3 (`@aws-sdk/client-s3`) compatible con MinIO local y Amazon S3 en producción, junto a pipeline `sharp` que valida magic bytes, elimina EXIF y genera 3 variantes WebP (`thumb: 320px`, `card: 800px`, `full: 1600px`).
- **Criterios de Aceptación:**
  - Rechaza archivos que no sean imágenes válidas aunque tengan extensión `.jpg`.
  - Reduce peso promedio > 60% convirtiendo a WebP optimizado.
- **Dependencias:** `BE-002`, `BE-003`.

### `BE-032` — Generador de Comprobante PDF de Reserva con QR (`pdfkit`)
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Construir servicio en `modules/receipts` usando `pdfkit` y `qrcode` que genera un comprobante PDF profesional con: logo Canchi, nombre de sede y dirección, cancha, fecha/hora, detalle de seña pagada y saldo pendiente en club, código único y QR verificable.
- **Endpoints:** `GET /v1/bookings/:bookingId/receipt.pdf`.
- **Criterios de Aceptación:**
  - El PDF se genera asíncronamente al confirmar la reserva, se guarda en S3/MinIO y se descarga vía stream/URL firmada.
  - Si aún no fue pre-generado, el endpoint `GET` lo genera on-demand como fallback.
- **Dependencias:** `BE-028`, `BE-031`.

### `BE-033` — Exportación de Reporte Mensual de KPIs en PDF (`pdfkit`) y CSV
- **Prioridad:** `P1` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Endpoint para exportar el resumen de métricas e ingresos de una o varias sedes en formato CSV (streaming UTF-8 con BOM para Excel en Argentina) y PDF (`pdfkit`) con tablas de ingresos y ocupación.
- **Endpoints:** `GET /v1/kpis/export?format=csv|pdf&venueId=...&from=...&to=...`.
- **Criterios de Aceptación:**
  - Solo accesible para `OWNER` y `MANAGER` de las sedes incluidas.
  - Montos formateados correctamente en ARS y fechas en `America/Argentina/Buenos_Aires`.
- **Dependencias:** `BE-032`, `BE-037`.

---

## Épica BE-09: Workers BullMQ, Emails (`nodemailer`) y Web Push

### `BE-034` — Infraestructura de Colas BullMQ y Servicio `nodemailer`
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Configurar `apps/api/src/worker.ts`, conexión BullMQ sobre Redis 7, reintentos con backoff exponencial, Dead Letter logging con `pino` y transporte `nodemailer` (Mailhog en dev, SMTP/SES en prod) con plantillas HTML responsivas.
- **Criterios de Aceptación:**
  - Worker corre como proceso independiente (`pnpm --filter api worker`).
  - Plantillas para: Verificación de email, Reset password, Club aprobado/rechazado, Confirmación de reserva (con link/adjunto PDF) y Cancelación.
- **Dependencias:** `BE-002`, `BE-003`.

### `BE-035` — Gestión de Suscripciones y Envío de Web Push (VAPID)
- **Prioridad:** `P1` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Almacenar suscripciones Web Push por usuario/dispositivo y enviar notificaciones push (confirmación de turno, recordatorio 2h antes, nueva reserva recibida para el encargado del club).
- **Endpoints:** `GET /v1/notifications/vapid-public-key`, `POST /v1/notifications/push-subscriptions`, `DELETE /v1/notifications/push-subscriptions`.
- **Criterios de Aceptación:**
  - Suscripciones vencidas (`410 Gone` del push service) se eliminan automáticamente de PostgreSQL.
- **Dependencias:** `BE-034`.

### `BE-036` — Cron Job de Recordatorios de Turnos (2 horas antes)
- **Prioridad:** `P1` | **Fase:** `MVP` | **Tamaño:** `S`
- **Descripción:** Job programado en BullMQ cada 15 minutos que detecta reservas `CONFIRMED` próximas a iniciar en 2 horas (que no tengan `reminderSentAt`) y dispara Email + Web Push.
- **Criterios de Aceptación:**
  - Marca `reminderSentAt` atómicamente para no duplicar recordatorios.
- **Dependencias:** `BE-034`, `BE-035`.

---

## Épica BE-10: Motor de KPIs B2B, Auditoría, CI/CD y Escalado Fase 2

### `BE-037` — Endpoints de KPIs B2B Multi-Sede (Ocupación, Ingresos, Heatmap Pico/Valle)
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `L`
- **Descripción:** Implementar módulo `kpis` con queries agregadas en PostgreSQL (cacheadas en Redis por 5 min) para calcular: tasa de ocupación %, ingresos totales (online vs sede por medio de pago), saldo pendiente por cobrar, ticket promedio, tasa de cancelación/no-show y matriz día × hora de ocupación.
- **Endpoints:** `GET /v1/kpis/overview`, `GET /v1/kpis/heatmap`, `GET /v1/kpis/courts-ranking`.
- **Criterios de Aceptación:**
  - Permite filtrar por `organizationId` (global), `venueId` específica, `sport` y rango de fechas.
  - Excluye reservas `EXPIRED` y `PENDING_PAYMENT` de los ingresos confirmados.
- **Dependencias:** `BE-024`, `BE-029`.

### `BE-038` — Suite de Tests de Integración (`Vitest` + `Supertest`) y Pipeline `ci.yml`
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `L`
- **Descripción:** Configurar Vitest + Supertest contra PostGIS + Redis reales y crear `.github/workflows/ci.yml` ejecutando lint, Prettier, typecheck, audit, migraciones Prisma y tests backend.
- **Criterios de Aceptación:**
  - Tests cubren al menos: auth + refresh rotation, búsqueda PostGIS por radio, concurrencia de `hold` (race condition test), webhook Mercado Pago idempotente y cálculo de KPIs.
  - `ci.yml` pasa en verde en PRs hacia `main`.
- **Dependencias:** `BE-007`, `BE-019`, `BE-022`, `BE-028`, `BE-037`.

### `BE-039` — Dockerfiles de Producción (`api` y `worker`) para AWS
- **Prioridad:** `P1` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Crear multi-stage `docker/api.Dockerfile` y `docker/worker.Dockerfile` livianos (Node 22 Alpine, usuario no-root, healthcheck, prisma generate/migrate deploy) listos para EC2 / App Runner / ECS.
- **Criterios de Aceptación:**
  - Imágenes construyen limpiamente desde la raíz del monorepo usando `pnpm deploy` o `turbo prune`.
- **Dependencias:** `BE-001`, `BE-034`.

### `BE-040` — Turnos Fijos Recurrentes Semanales (Fase 2)
- **Prioridad:** `P2` | **Fase:** `V1` | **Tamaño:** `L`
- **Descripción:** Modelo `BookingSeries` para generar y gestionar reservas semanales recurrentes (ej. todos los martes 20:00 por 12 semanas) con manejo de excepciones/feriados.
- **Endpoints:** `POST /v1/venues/:venueId/recurring-series`, `DELETE /v1/recurring-series/:seriesId`.
- **Criterios de Aceptación:**
  - Verifica conflictos futuros antes de confirmar la serie y permite cancelar una ocurrencia individual sin romper toda la serie.
- **Dependencias:** `BE-024`.

### `BE-041` — Partidos Abiertos / "Sumate a Jugar" (Fase 2)
- **Prioridad:** `P2` | **Fase:** `V1` | **Tamaño:** `L`
- **Descripción:** Permitir que un jugador que reservó una cancha abra cupos (`OpenMatch` con nivel y deporte) para que otros usuarios se postulen y paguen su parte proporcional.
- **Endpoints:** `POST /v1/bookings/:bookingId/open-match`, `GET /v1/open-matches`, `POST /v1/open-matches/:matchId/join`.
- **Criterios de Aceptación:**
  - Control de cupo máximo atómico (ej. 4 jugadores en pádel, 10 en fútbol 5).
- **Dependencias:** `BE-028`.

### `BE-042` — Tablas de Rollup Diario (`VenueDailyStats`) y Soporte Read-Replica
- **Prioridad:** `P2` | **Fase:** `Escala` | **Tamaño:** `L`
- **Descripción:** Job nocturno BullMQ que pre-agrega métricas cerradas por sede/cancha/día en `VenueDailyStats` y configuración de Prisma Read Replicas para `/search` y `/kpis`.
- **Criterios de Aceptación:**
  - Consultas de KPIs de 90–365 días responden en `< 100ms` independientemente del volumen histórico de `Booking`.
- **Dependencias:** `BE-037`.

---

## Épica BE-11: Canal Conversacional WhatsApp y Automatizaciones (`n8n`)

### `BE-043` — `BookingSource.WHATSAPP_BOT`, Auth de Servicio (`X-Service-Key` + HMAC) y Resolución por Teléfono
- **Prioridad:** `P1` | **Fase:** `V1` | **Tamaño:** `M`
- **Descripción:** Agregar el valor `WHATSAPP_BOT` al enum `BookingSource` en `@canchi/shared` y Prisma (`ONLINE`, `WALK_IN`, `BLOCKED`, `WHATSAPP_BOT`), crear middleware de autenticación máquina-a-máquina para `n8n` (header `X-Service-Key` + verificación HMAC con secret rotativo) y servicio para resolver/crear perfiles rápidos de jugador a partir del teléfono de WhatsApp (`+549...`).
- **Criterios de Aceptación:**
  - Requests sin `X-Service-Key` válida o con firma HMAC inválida/expirada responden `401`.
  - La resolución por teléfono normaliza formato E.164 (`+549...`) y evita duplicados si el usuario ya existe.
  - Migración Prisma retrocompatible con reservas existentes (`ONLINE`, `WALK_IN`, `BLOCKED`).
- **Dependencias:** `BE-010`, `BE-022`.

### `BE-044` — Endpoints y Contrato para Consultas y Holds desde Bot WhatsApp
- **Prioridad:** `P1` | **Fase:** `V1` | **Tamaño:** `M`
- **Descripción:** Habilitar a `n8n` (vía `X-Service-Key`) el consumo seguro de disponibilidad, detalle de sede y creación de holds con `source: "WHATSAPP_BOT"`, reutilizando exactamente la misma lógica transaccional de precios dinámicos, locks Redis (12 min) y constraint `EXCLUDE USING gist` que el canal web.
- **Endpoints:** `GET /v1/venues/:slug`, `GET /v1/venues/:slug/availability`, `POST /v1/bookings/hold` (modo servicio).
- **Criterios de Aceptación:**
  - Rate limit dedicado en Redis por servicio/teléfono para evitar abuso desde mensajería.
  - El hold devuelve el link de Mercado Pago Checkout Pro y registra trazabilidad `source: WHATSAPP_BOT` en `Booking` y `AuditLog`.
  - Un hold concurrente desde web y WhatsApp sobre el mismo slot devuelve exactamente un `201` y un `409`.
- **Dependencias:** `BE-020`, `BE-022`, `BE-027`, `BE-043`.

### `BE-045` — Webhooks Salientes Firmados desde BullMQ hacia `n8n`
- **Prioridad:** `P1` | **Fase:** `V1` | **Tamaño:** `M`
- **Descripción:** Implementar dispatcher asíncrono en BullMQ que envíe eventos HTTP firmados (`X-Canchi-Signature` HMAC + `eventId` idempotente) hacia `n8n` para disparar mensajes de WhatsApp sin bloquear el flujo principal de pagos/reservas.
- **Eventos:** `booking.confirmed` (incluye URL firmada de comprobante PDF/QR), `booking.expiring_soon` (8 min sin pago de seña), `booking.reminder_2h`, `booking.cancelled_rain`.
- **Criterios de Aceptación:**
  - Reintentos exponenciales en BullMQ ante fallas/timeouts de `n8n`; la caída de `n8n` nunca revierte ni bloquea una reserva confirmada.
  - Feature flag/env para habilitar o deshabilitar webhooks salientes por entorno.
- **Dependencias:** `BE-032`, `BE-034`, `BE-043`.

### `BE-046` — Derivación a Humano (*Handoff*) y Workflows Base de `n8n`
- **Prioridad:** `P2` | **Fase:** `V1` | **Tamaño:** `M`
- **Descripción:** Exponer endpoint para registrar solicitudes de derivación a humano desde el bot (ej. reservas grupales, eventos o reclamos), notificando al `RECEPTIONIST`/`MANAGER` de la sede, y documentar los JSON exportables de referencia del flujo `n8n` (con guardrail anti-alucinación de precios/horarios).
- **Endpoints:** `POST /v1/integrations/whatsapp/handoff`.
- **Criterios de Aceptación:**
  - Registra el evento en `AuditLog` y notifica al staff asignado a la sede (Web Push / email).
  - Incluye documentación de configuración para WhatsApp Business Cloud API (producción) y notas de pruebas locales (Evolution API / Baileys).
- **Dependencias:** `BE-044`, `BE-045`.
