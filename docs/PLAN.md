# Canchi — Plan Maestro de Arquitectura e Implementación

> **Propósito:** Documento de referencia técnica y funcional para construir **Canchi**, una plataforma Web y PWA a escala nacional (Argentina) para la búsqueda, reserva y pago de seña de canchas de **pádel y fútbol**, junto con un **panel B2B multi-sede de gestión operativa y KPIs**.

---

## 1. Visión del Producto y Actores

**Canchi** conecta jugadores que buscan disponibilidad real de canchas cerca de su ubicación con complejos deportivos que necesitan centralizar su agenda, reducir el ausentismo mediante señas online y medir la rentabilidad de cada cancha.

### Roles del Sistema (RBAC)

| Rol | Ámbito | Responsabilidades principales |
| --- | --- | --- |
| `PLAYER` | Marketplace (Web / PWA) | Buscar canchas por ubicación/horario, reservar con seña (Mercado Pago), ver comprobante PDF/QR offline, cancelar/reprogramar dentro de política. |
| `RECEPTIONIST` | Sede asignada (B2B) | Consultar grilla diaria, cargar turnos de mostrador/WhatsApp (`WALK_IN`), bloquear canchas (`BLOCKED`), registrar cobro de saldo en sede y marcar `CHECK_IN` / `NO_SHOW`. |
| `MANAGER` | Sedes asignadas (B2B) | Todo lo de `RECEPTIONIST` + configurar canchas, horarios de apertura, reglas de precios dinámicos y consultar KPIs de sus sedes. |
| `OWNER` | Organización completa (B2B) | Todo lo de `MANAGER` + crear/editar sedes, invitar/revocar personal (`MANAGER`, `RECEPTIONIST`), configurar credenciales/payouts, exportar reportes globales. |
| `PLATFORM_ADMIN` | Plataforma global | Aprobar o rechazar solicitudes de nuevos clubes (`PENDING_REVIEW → APPROVED`), suspender sedes, auditar incidentes y métricas globales. |

---

## 2. Arquitectura General y Justificación de Escalabilidad

### Decisión Arquitectónica: Monorepo + Monolito Modular + Cola Asíncrona

Para escalar a nivel nacional en Argentina sin sobredimensionar la operación desde el día 1, se adopta un **Monorepo (`pnpm` + `Turborepo`)** con un **Monolito Modular por dominios** en `apps/api` respaldado por **Redis 7 + BullMQ** para procesamiento asíncrono.

**¿Por qué Monolito Modular en lugar de Microservicios desde el inicio?**
1. **Atomicidad transaccional:** Una reserva involucra verificar disponibilidad, crear `Booking`, registrar `BookingHold`, invalidar caché y emitir eventos. En PostgreSQL con Prisma, esto ocurre en una sola transacción ACID con cero latencia de red entre servicios.
2. **Aislamiento de dominios sin fricción:** Cada módulo (`search`, `bookings`, `payments`, `kpis`, etc.) expone interfaces de servicio explícitas y no consulta directamente tablas privadas de otro módulo, permitiendo extraer un módulo (ej. `search` o `kpis`) a un servicio independiente en Fase 3 si el tráfico lo justifica.
3. **Procesamiento pesado fuera del request HTTP:** La generación de PDFs (`pdfkit`), optimización de imágenes (`sharp`), envío de emails (`nodemailer`), Web Push y recálculo de agregados KPI corren en workers de **BullMQ** desacoplados del ciclo request-response.

```mermaid
flowchart LR
    U["Jugador / Club (Web & PWA)"] -->|HTTPS Same-Origin| WEB["apps/web (Next.js 16 + React 19 + Turbopack)"]
    WEB -->|"/api/* rewrite"| API["apps/api (Express 5 Modular Monolith)"]
    API --> PG[("PostgreSQL 16 + PostGIS + Prisma 6")]
    API --> REDIS[("Redis 7: Locks, Cache, BullMQ")]
    REDIS --> WORKER["apps/api Worker (BullMQ)"]
    WORKER --> MAIL["Nodemailer (Mailhog dev / SES prod)"]
    WORKER --> S3["S3 / MinIO (sharp WebP + pdfkit PDF)"]
    API <-->|"Checkout Pro + Webhook"| MP["Mercado Pago"]
    N8N["n8n (AI Agent + Automatizaciones)"] -->|"HTTP + X-Service-Key"| API
    WORKER -->|"Webhook firmado"| N8N
    WA["WhatsApp Business Cloud API"] <-->|"Mensajes"| N8N
```

---

## 3. Estructura del Monorepo

```text
canchi/
├── .github/
│   └── workflows/
│       └── ci.yml                  # Lint, Prettier, Typecheck, Vitest, Prisma+PG, Audit, Playwright
├── apps/
│   ├── api/                        # Express 5 + TypeScript + Prisma 6 + BullMQ Worker
│   │   ├── prisma/
│   │   │   ├── schema.prisma
│   │   │   ├── migrations/         # Incluye extensiones postgis/btree_gist y EXCLUDE constraint
│   │   │   └── seed.ts
│   │   └── src/
│   │       ├── config/             # env (Zod), logger (pino), redis, s3, mercadopago
│   │       ├── shared/             # middlewares (auth, rbac, validate, rateLimit, error), errors, pagination
│   │       ├── jobs/               # BullMQ queues & workers (email, pdf, push, hold-expiration, kpi-rollup)
│   │       ├── modules/
│   │       │   ├── auth/           # register, login, refresh rotation, verify email, google oauth
│   │       │   ├── organizations/  # orgs, venue members, invites
│   │       │   ├── venues/         # sedes, geocoding, horarios, fotos (sharp)
│   │       │   ├── courts/         # canchas (padel/futbol), superficies, reglas de precio
│   │       │   ├── search/         # búsqueda geoespacial PostGIS + disponibilidad cacheada
│   │       │   ├── bookings/       # holds Redis, reservas online, mostrador, bloqueos, cancelación
│   │       │   ├── payments/       # Mercado Pago Checkout Pro, webhooks, saldo en sede
│   │       │   ├── receipts/       # generación PDF (pdfkit) + QR + almacenamiento S3
│   │       │   ├── notifications/  # nodemailer + Web Push (VAPID)
│   │       │   ├── kpis/           # métricas B2B, ocupación, franjas pico, exportación CSV/PDF
│   │       │   └── admin/          # aprobación de clubes, moderación, auditoría
│   │       ├── app.ts              # Express app factory (testeable con Supertest)
│   │       ├── server.ts           # HTTP server entrypoint
│   │       └── worker.ts           # BullMQ worker entrypoint
│   └── web/                        # Next.js 16 (App Router, Turbopack) + React 19 + Tailwind CSS 4 PWA
│       ├── public/
│       │   ├── manifest.webmanifest
│       │   ├── sw.js               # Service Worker (App Shell + Offline QR/Reservas + Push)
│       │   └── icons/
│       └── src/
│           ├── app/
│           │   ├── (marketplace)/  # Home, /buscar, /canchas/[slug], /mis-reservas
│           │   ├── (auth)/         # /login, /registro, /verificar-email
│           │   ├── (dashboard)/    # /gestion (multi-sede, agenda, canchas, precios, kpis)
│           │   └── (admin)/        # /admin (aprobación clubes, auditoría)
│           ├── components/         # UI primitives (tokens), mapas, grillas horarias, charts KPI
│           ├── lib/                # api-client (memory token + auto refresh), auth-context, pwa
│           └── styles/             # globals.css con @theme design tokens Tailwind 4
├── packages/
│   ├── shared/                     # Zod schemas, DTOs, enums (SportType, BookingStatus), constantes ARS
│   └── config/                     # eslint-config, tsconfig bases, prettier config
├── docker/
│   ├── api.Dockerfile
│   ├── worker.Dockerfile
│   └── nginx/                      # Opcional para reverse proxy local/VPS
├── docs/
│   ├── PLAN.md
│   ├── BACKLOG-BACKEND.md
│   └── BACKLOG-FRONTEND.md
├── docker-compose.yml              # PostGIS 16, Redis 7, Mailhog, MinIO
├── package.json
├── pnpm-workspace.yaml
└── turbo.json
```

### Patrón Interno de `apps/api` (DTO + Repository)

Cada módulo sigue estrictamente 4 capas con responsabilidades acotadas:
1. **Routes + Validation Middleware:** Valida `body`, `query` y `params` contra esquemas Zod importados desde `@canchi/shared`.
2. **Controller:** Extrae el DTO validado y el contexto de usuario (`req.auth`), delega al Service y serializa la respuesta HTTP semántica (`200`, `201`, `204`, etc.).
3. **Service:** Orquesta reglas de negocio, coordina locks en Redis, transacciones Prisma, y despacha jobs BullMQ. No conoce `req`/`res`.
4. **Repository:** Encapsula queries Prisma 6 (y SQL parametrizado con `Prisma.sql` para PostGIS), devolviendo entidades de dominio limpias.

---

## 4. Diseño de Base de Datos (PostgreSQL 16 + PostGIS + Prisma 6)

### Diagrama Entidad-Relación

```mermaid
erDiagram
    User ||--o{ RefreshToken : "has"
    User ||--o{ VenueMember : "assigned"
    User ||--o{ Booking : "creates"
    User ||--o{ PushSubscription : "registers"
    Organization ||--o{ Venue : "owns"
    Organization ||--o{ VenueMember : "employs"
    Venue ||--o{ VenueMember : "scoped_to"
    Venue ||--o{ Court : "contains"
    Venue ||--o{ OperatingHours : "defines"
    Venue ||--o{ VenuePhoto : "displays"
    Court ||--o{ PricingRule : "priced_by"
    Court ||--o{ Booking : "reserved_in"
    Booking ||--o{ Payment : "settled_by"

    User {
        uuid id PK
        string email UK
        string passwordHash
        string googleId UK
        string fullName
        string phone
        enum platformRole
        boolean emailVerified
    }
    Organization {
        uuid id PK
        string name
        string cuit
        uuid ownerId FK
        enum status
    }
    Venue {
        uuid id PK
        uuid organizationId FK
        string slug UK
        string name
        string province
        string city
        string neighborhood
        string address
        geography location "PostGIS Point 4326"
        int depositPercent
        int cancelNoticeHours
        enum status
    }
    Court {
        uuid id PK
        uuid venueId FK
        string name
        enum sport
        enum surface
        boolean isIndoor
        boolean hasLighting
        int slotDurationMin
        int basePriceCents
        boolean isActive
    }
    PricingRule {
        uuid id PK
        uuid courtId FK
        int dayOfWeek
        string startTime
        string endTime
        int priceCents
        int priority
    }
    Booking {
        uuid id PK
        string code UK
        uuid courtId FK
        uuid playerId FK
        datetime startsAt
        datetime endsAt
        enum source
        enum status
        int totalPriceCents
        int depositAmountCents
        int paidOnlineCents
        int paidAtClubCents
        string receiptPdfKey
    }
    Payment {
        uuid id PK
        uuid bookingId FK
        enum provider
        enum method
        string externalPaymentId UK
        int amountCents
        enum status
        jsonb rawPayload
    }
```

### Decisiones Críticas de Datos y Concurrencia

1. **Extensiones PostgreSQL obligatorias en la migración inicial:**
   - `CREATE EXTENSION IF NOT EXISTS postgis;`
   - `CREATE EXTENSION IF NOT EXISTS btree_gist;`
2. **Prevención de doble reserva a nivel de motor DB:**
   Además del lock distribuido en Redis durante el checkout (`TTL 12 min`), la tabla `Booking` define un rango temporal `[starts_at, ends_at)` con una restricción de exclusión en PostgreSQL:
   ```sql
   ALTER TABLE "Booking"
   ADD CONSTRAINT "booking_no_overlap_active"
   EXCLUDE USING gist (
     "courtId" WITH =,
     tstzrange("startsAt", "endsAt", '[)') WITH &&
   )
   WHERE (status IN ('PENDING_PAYMENT', 'CONFIRMED', 'CHECKED_IN'));
   ```
   Esto garantiza matemáticamente que ni dos requests concurrentes ni un webhook tardío ni una carga simultánea en mostrador puedan solapar turnos en una misma cancha.
3. **Montos en centavos enteros (`Int` / ARS):** Todos los precios (`basePriceCents`, `depositAmountCents`, etc.) se almacenan en centavos ARS para evitar errores de punto flotante.
4. **Geolocalización Nacional (PostGIS):**
   La columna `location` en `Venue` usa `geography(Point, 4326)` con índice `GIST`. Las búsquedas por radio usan `ST_DWithin(location, ST_SetSRID(ST_MakePoint($lng, $lat), 4326)::geography, $radiusMeters)` y ordenan por `ST_Distance`.

---

## 5. Flujos Críticos de Negocio

### A. Sesión Segura Same-Origin (`accessToken` en memoria + `refreshToken` `httpOnly`)

```mermaid
sequenceDiagram
    participant C as "apps/web (Browser)"
    participant N as "Next.js Rewrite (/api/*)"
    participant A as "apps/api (Express 5)"
    participant R as "Redis / Postgres"

    C->>N: POST /api/v1/auth/login (email, password)
    N->>A: Proxy interno POST /v1/auth/login
    A->>R: Verifica Argon2id hash + guarda RefreshToken hash (familyId)
    A-->>N: 200 { accessToken, user } + Set-Cookie: refresh_token (httpOnly, SameSite=Lax, Path=/api/v1/auth)
    N-->>C: Respuesta same-origin (Browser guarda cookie httpOnly, JS guarda accessToken en memoria)
    Note over C: Al recargar la página o vencer accessToken (15m)
    C->>N: POST /api/v1/auth/refresh (cookie enviada automáticamente)
    N->>A: Proxy interno POST /v1/auth/refresh
    A->>R: Valida y rota RefreshToken (si detecta reuso, revoca toda la familia)
    A-->>C: 200 { accessToken } + nueva cookie refresh_token
```

### B. Reserva con Seña Mercado Pago, Bloqueo Anti-Colisión y Emisión de Comprobante

```mermaid
sequenceDiagram
    participant P as "Jugador (PWA)"
    participant API as "apps/api"
    participant RD as "Redis 7"
    participant DB as "PostgreSQL (EXCLUDE)"
    participant MP as "Mercado Pago"
    participant Q as "BullMQ Worker"

    P->>API: POST /api/v1/bookings/hold (courtId, startsAt, endsAt, payFull)
    API->>RD: SET lock:court:{courtId}:{slot} NX EX 720
    alt Slot ya bloqueado
        API-->>P: 409 Conflict (Turno reservado temporalmente por otro usuario)
    else Lock adquirido
        API->>DB: Insert Booking (status=PENDING_PAYMENT, expiresAt=+12m)
        API->>MP: Crear Preferencia Checkout Pro (seña o 100%, external_reference=bookingId)
        API-->>P: 201 { bookingId, checkoutUrl, expiresAt }
    end
    P->>MP: Paga seña en Checkout Pro
    MP->>API: POST /api/v1/payments/webhooks/mercadopago (x-signature HMAC)
    API->>API: Verifica firma HMAC + idempotencia (Payment.externalPaymentId)
    API->>DB: Tx: Booking -> CONFIRMED, Payment -> APPROVED
    API->>RD: Invalida caché de disponibilidad + libera lock
    API->>Q: Encola job "booking.confirmed" (bookingId)
    Q->>Q: Genera PDF con QR (pdfkit) + sube a S3 + envía Email (nodemailer) + Web Push
```

> **Expiración automática:** Un job repetitivo / delayed en BullMQ (`expire-booking-hold`) revisa `Booking` en `PENDING_PAYMENT` cuyo `expiresAt < NOW()` y los pasa a `EXPIRED`, liberando el slot automáticamente si el usuario abandonó Mercado Pago.

### C. Canal Conversacional WhatsApp + n8n

> **Principio arquitectónico:** **n8n** actúa exclusivamente como interfaz/agente conversacional conectado a **WhatsApp Business Cloud API (Meta)** y consume `apps/api` por HTTP. **Nunca** lee ni escribe directamente en PostgreSQL ni en Redis: si n8n cae o entra en mantenimiento, el marketplace y el panel B2B siguen reservando y cobrando normalmente.

```mermaid
flowchart LR
    U["Jugador (WhatsApp)"] <-->|"Mensajes"| WA["WhatsApp Business Cloud API"]
    WA <-->|"Webhook / Envío"| N8N["n8n (AI Agent + HTTP)"]
    N8N -->|"HTTP + X-Service-Key / HMAC"| API["apps/api (Express 5)"]
    API --> PG[("PostgreSQL + PostGIS + EXCLUDE")]
    API --> REDIS[("Redis Locks + Caché")]
    API <-->|"Checkout Pro + Webhook"| MP["Mercado Pago"]
    API --> Q["BullMQ Worker"]
    Q -->|"Webhook firmado"| N8N
```

**Flujo completo:**
1. **Consultas libres (FAQs y búsqueda):** El jugador escribe *"¿Tenés cancha de pádel techada mañana a las 20?"* o *"¿Cuánto sale el turno y dónde quedan?"*. n8n (con un nodo **AI Agent** + herramientas HTTP) consulta a `apps/api`:
   - `GET /api/v1/venues/:slug/availability` (horarios libres reales y precios dinámicos).
   - `GET /api/v1/venues/:slug` (dirección, superficie, techo, política de cancelación).
2. **Reserva sin colisiones:** Cuando el jugador confirma (*"Dale, reservame la cancha 2 a las 20"*), n8n llama a `POST /api/v1/bookings/hold` con `source: "WHATSAPP_BOT"` y el teléfono del jugador (`+549...`).
   - `apps/api` aplica exactamente los mismos **locks de Redis (12 min)** y el constraint **`EXCLUDE USING gist`** que la web y el mostrador.
   - Devuelve el link de **Mercado Pago Checkout Pro** y n8n se lo manda por WhatsApp.
3. **Confirmación y comprobante automático:** El jugador paga en Mercado Pago → webhook entra a `apps/api` → pasa a `CONFIRMED` y genera el PDF/QR → `apps/api` (desde BullMQ) dispara un webhook firmado a n8n → **n8n le envía al mismo chat de WhatsApp la confirmación + PDF/QR**.
4. **Derivación a humano (*Handoff*):** Si surge algo fuera de libreto (ej. *"quiero reservar 4 canchas para un cumpleaños"* o un reclamo), n8n marca el chat en modo humano y avisa al recepcionista/encargado del club.

**Requisitos técnicos y de seguridad del canal:**
- **Nuevo origen `BookingSource`:** incorporar `WHATSAPP_BOT` al enum (`ONLINE`, `WALK_IN`, `BLOCKED`, `WHATSAPP_BOT`) en `@canchi/shared` y Prisma para medir en KPIs cuántos turnos ingresan por WhatsApp vs Web/Mostrador.
- **Autenticación máquina-a-máquina:** header `X-Service-Key` + firma HMAC para llamadas de n8n hacia endpoints de bot, acotado por permisos y separado del JWT de usuarios.
- **Resolución rápida de jugador por teléfono:** permitir crear/asociar un perfil en `User` a partir del número de WhatsApp (`+549...`) sin obligarlo a registrarse con contraseña para reservar su primer turno.
- **Webhooks salientes firmados (BullMQ → n8n):** eventos `booking.confirmed` (incluye enlace de comprobante PDF/QR), `booking.expiring_soon` (recordatorio a los 8 min si aún no pagó la seña), `booking.reminder_2h` y `booking.cancelled_rain`.
- **Guardrail del AI Agent en n8n:** prohibido inventar horarios, disponibilidad o precios; debe responder siempre con datos en vivo de `apps/api` y pedir confirmación explícita antes de ejecutar `POST /api/v1/bookings/hold`.
- **Entornos de mensajería:** **WhatsApp Business Cloud API oficial (Meta)** en producción (evita bloqueos de número y mantiene bajo costo en conversaciones iniciadas por el usuario); Evolution API / Baileys solo para pruebas locales.

---

## 6. Panel B2B Multi-Sede, Agenda y Motor de KPIs

### Capacidades Operativas (`/gestion`)
- **Multi-sede y RBAC:** Selector de sede activa en el header. Un `OWNER` gestiona todas sus sedes; un `MANAGER` o `RECEPTIONIST` ve solo las sedes donde posee `VenueMember`.
- **Agenda Diaria y Semanal Interactiva:**
  - Grilla visual por cancha × franja horaria con código de colores por estado (`CONFIRMED`, `PENDING_PAYMENT`, `WALK_IN`, `BLOCKED`, `CHECKED_IN`, `NO_SHOW`).
  - Creación rápida de **turno de mostrador/WhatsApp** (`source: WALK_IN`) o **bloqueo por mantenimiento/torneo** (`source: BLOCKED`).
  - **Liquidación en sede:** Botón para registrar el pago del saldo restante (`paidAtClubCents`) indicando medio (`CASH`, `TRANSFER`, `CARD`), dejando la reserva saldada al 100%.
- **Motor de Precios Dinámicos:** Reglas por cancha, día de la semana y franja horaria con prioridad (ej. Tarifa nocturna con iluminación + Tarifa fin de semana).

### Métricas y KPIs (`/gestion/kpis`)

| KPI | Fórmula / Definición | Desglose disponible |
| --- | --- | --- |
| **Tasa de Ocupación (%)** | `(Horas reservadas / Horas operativas disponibles) × 100` | Por sede, cancha, deporte, franja horaria |
| **Ingresos Totales (ARS)** | `Σ(paidOnlineCents + paidAtClubCents)` en reservas activas/completadas | Señas online vs cobros en sede (Efectivo/Transf/Tarjeta) |
| **Proyección / Saldo por Cobrar** | `Σ(totalPriceCents - paidOnlineCents - paidAtClubCents)` para reservas futuras | Por día / semana |
| **Franjas Pico vs Valle** | Matriz de ocupación promedio `Día × Hora` (Heatmap) | Identifica horas muertas para promociones |
| **Tasa de Cancelación y No-Show** | `(Canceladas + No-Show) / Total reservas × 100` | Comparativa Online vs Mostrador |
| **Ticket Promedio** | `Ingresos Totales / Cantidad de reservas confirmadas` | Por deporte y tipo de cancha |

Los KPIs pueden consultarse en rangos de fechas (`7d`, `30d`, `90d`, personalizado) y exportarse en **CSV** o **Reporte PDF** generado por `pdfkit`.

---

## 7. Arquitectura PWA y Experiencia Mobile

1. **Instalabilidad:** `manifest.webmanifest` con íconos maskables, `display: standalone`, `theme_color` y shortcuts ("Buscar Canchas", "Mis Reservas").
2. **Service Worker (`public/sw.js`):**
   - **App Shell & Assets:** Cache-first / Stale-while-revalidate para bundles estáticos, fuentes e íconos.
   - **Reservas Offline:** Al confirmar o consultar "Mis Reservas", la app persiste el ticket y el código QR en Cache Storage / IndexedDB para que el jugador pueda mostrar su comprobante en el complejo aunque no tenga señal 4G/Wi-Fi.
   - **No cachear mutaciones ni endpoints sensibles de Auth/Pagos** (Network-only para `/api/v1/auth/*`, `/api/v1/payments/*`, `/api/v1/bookings/hold`).
3. **Notificaciones Multi-Canal:**
   - **Email transaccional (`nodemailer`):** Confirmación con PDF adjunto/link, recordatorio 2h antes, cancelación.
   - **Web Push (`web-push` VAPID):** Notificación push en Android/Desktop para confirmaciones, recordatorios y nuevas reservas para el encargado del club.
   - **Enlace directo a WhatsApp:** Deep-link `https://wa.me/549...?text=...` con código de reserva pre-cargado para comunicación rápida jugador ↔ club.
   - **WhatsApp automatizado (`n8n` + Cloud API):** Confirmaciones con PDF/QR, recordatorio 2h antes, avisos de expiración de seña y canal conversacional de reservas consumiendo `apps/api` (ver sección 5.C).

---

## 8. Estrategia de Despliegue: Local, AWS Amplify + Docker y Escalado Nacional

### Entorno Local (`docker-compose.yml`)
- `postgres`: `postgis/postgis:16-3.4-alpine` (puerto `5432`)
- `redis`: `redis:7-alpine` (puerto `6379`)
- `mailhog`: `mailhog/mailhog` (SMTP `1025`, Web UI `8025`)
- `minio`: `minio/minio` (API S3 `9000`, Console `9001`) para probar `sharp` y `pdfkit` sin costo en desarrollo.

### Entorno Cloud AWS (Capa Gratuita Amplify + Docker `sa-east-1`)

> **Nota de arquitectura AWS:** AWS Amplify Hosting ejecuta Next.js SSR y sirve estáticos en CDN, pero no aloja contenedores Docker persistentes ni bases de datos PostGIS. Por ello la topología óptima en AWS es híbrida dentro de la misma región (`sa-east-1`, São Paulo):

```mermaid
flowchart TB
    USR["Usuarios Argentina"] -->|HTTPS| CF["AWS Amplify Hosting (CloudFront + Next.js 16 SSR)"]
    CF -->|"/api/* rewrite"| ALB["HTTPS Endpoint API (EC2 Free Tier + Caddy/Nginx o App Runner)"]
    ALB --> API["Contenedor Docker: apps/api"]
    ALB --> WRK["Contenedor Docker: apps/api Worker"]
    API --> RDS[("Amazon RDS PostgreSQL 16 + PostGIS")]
    API --> RED[("Redis (Upstash Free / ElastiCache)")]
    WRK --> RED
    WRK --> S3[("Amazon S3 (Imágenes WebP + PDFs)")]
    WRK --> SES["Amazon SES / SMTP"]
```

### Hoja de Ruta de Escalado Nacional (Argentina)

| Etapa | Volumen estimado | Topología recomendada | Optimizaciones clave |
| --- | --- | --- | --- |
| **Fase 1: MVP** | 1–50 clubes, AMBA / 1–2 provincias | Amplify Free Tier + 1 EC2 Docker (`api` + `worker`) + RDS Free Tier + S3 + Upstash Redis | Caché Redis de grillas horarias (TTL 60s), índices PostGIS GIST, compresión WebP `sharp`. |
| **Fase 2: V1 Nacional** | 50–500 clubes, múltiples provincias | Amplify + App Runner / ECS Fargate (auto-scaling horizontal de `api` y `worker`) + RDS Multi-AZ + ElastiCache | Turnos fijos recurrentes, partidos abiertos, tablas de rollup diario para KPIs (`VenueDailyStats`) en lugar de `COUNT/SUM` sobre millones de filas en vivo. |
| **Fase 3: Escala Masiva** | 500+ clubes, picos viernes/sábado | Read Replica de PostgreSQL para `/search` y `/kpis`, CDN CloudFront delante de S3, particionamiento mensual de `AuditLog` y `Booking` histórico | Eventual extracción de `search` o `kpis` a servicio dedicado usando los límites modulares ya existentes. |

---

## 9. Seguridad, Calidad y CI/CD

### Controles de Seguridad
- **Passwords:** Hashing con `argon2id` (`memoryCost`, `timeCost` recomendados por OWASP).
- **Sesiones:** `accessToken` JWT (15 min) solo en memoria JS; `refreshToken` opaco rotado en cada uso en cookie `httpOnly`, `SameSite=Lax`, `Secure` en producción, con detección de reuso.
- **Subida de Archivos (`sharp`):** Validación de magic bytes + tamaño máx (5 MB) + re-encodificado obligatorio a WebP en 3 tamaños (`thumb`, `card`, `full`) eliminando metadatos EXIF.
- **Webhooks:** Verificación obligatoria de firma `x-signature` de Mercado Pago y registro de idempotencia.
- **Protección API:** `helmet`, `express-rate-limit` respaldado por Redis (estricto en `/auth/*` y `/bookings/hold`), validación estricta de payloads con Zod.

### Testing y Pipeline GitHub Actions (`.github/workflows/ci.yml`)
1. **Calidad estática:** `pnpm lint` (ESLint), `pnpm format:check` (Prettier), `pnpm typecheck` (`tsc --noEmit`).
2. **Seguridad de dependencias:** `pnpm audit --audit-level=high`.
3. **Backend (`apps/api`):** Vitest + Supertest ejecutándose contra servicios reales en CI (`postgis/postgis:16-3.4` + `redis:7`) corriendo `prisma migrate deploy` previo a los tests.
4. **Frontend (`apps/web`):** Vitest + React Testing Library para componentes clave (filtros, grilla horaria, estado de sesión, formularios).
5. **End-to-End:** Playwright E2E sobre el build completo cubriendo flujos críticos: búsqueda → hold/reserva → panel club (turno mostrador + KPI).
