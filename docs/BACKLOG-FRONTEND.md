# Backlog Frontend (`apps/web` — Next.js 16 PWA & Panel B2B) — Canchi

> **Convenciones:**
> - **Stack:** Next.js 16 (App Router, Turbopack) · React 19 · TypeScript · Tailwind CSS 4 (`@theme` tokens) · `lucide-react`.
> - **Sesión:** `accessToken` JWT almacenado solo en memoria + `refreshToken` en cookie `httpOnly` vía rewrites `/api/*` del mismo origen.
> - **Prioridad:** `P0` (Bloqueante MVP), `P1` (Core MVP), `P2` (Post-MVP / V1 / Escala).

---

## Resumen de Épicas

| Épica | Nombre | Fase principal | Issues |
| --- | --- | --- | --- |
| `FE-01` | Setup Next.js 16, Tailwind 4 Tokens, Rewrites y Layout Shell | `MVP` | `FE-001` – `FE-004` |
| `FE-02` | Cliente HTTP, Auth en Memoria + Refresh Silencioso y Auth UI | `MVP` | `FE-005` – `FE-008` |
| `FE-03` | Marketplace Discovery (Búsqueda Geoespacial, Filtros y Mapa) | `MVP` | `FE-009` – `FE-012` |
| `FE-04` | Ficha de Sede, Grilla Horaria en Vivo y Checkout Mercado Pago | `MVP` | `FE-013` – `FE-016` |
| `FE-05` | Experiencia del Jugador (Mis Reservas, QR, PDF y WhatsApp) | `MVP` | `FE-017` – `FE-019` |
| `FE-06` | Capacidades PWA (Manifest, Service Worker Offline y Web Push) | `MVP` | `FE-020` – `FE-022` |
| `FE-07` | Panel B2B — Onboarding, Canchas, Precios y Agenda Operativa | `MVP` | `FE-023` – `FE-028` |
| `FE-08` | Panel B2B — Dashboard de KPIs y Exportación de Reportes | `MVP` | `FE-029` – `FE-031` |
| `FE-09` | Admin Plataforma, Testing (Vitest + Playwright E2E) y Amplify Deploy | `MVP` / `V1` | `FE-032` – `FE-036` |

---

## Épica FE-01: Setup Next.js 16, Tailwind 4 Tokens, Rewrites y Layout Shell

### `FE-001` — Inicializar `apps/web` con Next.js 16 (App Router + Turbopack) y React 19
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Configurar `apps/web` dentro del monorepo conectada a `@canchi/shared` y `@canchi/config`, con `next dev` usando Turbopack y configuración estricta de TypeScript.
- **Archivos clave:** `apps/web/package.json`, `apps/web/tsconfig.json`, `apps/web/next.config.ts`.
- **Criterios de Aceptación:**
  - `pnpm --filter web dev` inicia con Turbopack sin errores.
  - Importa esquemas y tipos desde `@canchi/shared` sin paso de build manual en desarrollo.
  - Configura `images.remotePatterns` para MinIO local y S3/CloudFront producción.
- **Dependencias:** `BE-001`.

### `FE-002` — Rewrites `/api/*` Same-Origin hacia `apps/api`
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `S`
- **Descripción:** Configurar `rewrites()` en `next.config.ts` para reenviar `/api/:path*` hacia `process.env.API_INTERNAL_URL/:path*` (ej. `http://localhost:4000/:path*` en dev y URL de la API en producción).
- **Criterios de Aceptación:**
  - Peticiones del navegador a `/api/v1/auth/login` mantienen el mismo origen y reciben/envían la cookie `httpOnly` `refresh_token`.
  - No se expone `API_INTERNAL_URL` al bundle del cliente (`NEXT_PUBLIC_*`).
- **Dependencias:** `FE-001`, `BE-003`.

### `FE-003` — Sistema de Diseño con Tailwind CSS 4 (`@theme` Tokens) y Primitives UI
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Definir design tokens en `src/styles/globals.css` usando `@theme` de Tailwind CSS 4 (colores primarios deportivos, superficies, estados semánticos, radios, tipografía, espaciado) y componentes base accesibles con `lucide-react` (`Button`, `Input`, `Select`, `Badge`, `Card`, `Modal`, `Toast`, `Skeleton`).
- **Criterios de Aceptación:**
  - Paleta soporta alto contraste WCAG AA en texto y badges de disponibilidad.
  - Todos los íconos provienen exclusivamente de `lucide-react`.
  - Estados focus-visible y soporte móvil (`min-h-11` en touch targets) implementados en botones e inputs.
- **Dependencias:** `FE-001`.

### `FE-004` — Shells de Navegación: Marketplace (Mobile-first) y Panel B2B
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Crear layouts diferenciados por route group: `(marketplace)` (Navbar + Bottom Tab Bar en móvil para Buscar / Mis Reservas / Perfil) y `(dashboard)` (Sidebar colapsable + Topbar con selector de sede activa y rol).
- **Criterios de Aceptación:**
  - Navegación fluida en móvil (360px+) y desktop (1280px+) sin overflow horizontal.
  - Enlace directo visible "Publicá tu complejo" que guía al onboarding B2B.
- **Dependencias:** `FE-003`.

---

## Épica FE-02: Cliente HTTP, Auth en Memoria + Refresh Silencioso y Auth UI

### `FE-005` — Cliente API (`apiClient`) con Token en Memoria y Refresh Queue
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `L`
- **Descripción:** Construir wrapper tipado sobre `fetch` hacia `/api/v1/*` que inyecta el `accessToken` desde memoria, intercepta respuestas `401`, ejecuta una única llamada `POST /api/v1/auth/refresh` compartida (cola de promesas concurrentes) y reintenta la petición original.
- **Criterios de Aceptación:**
  - Nunca almacena `accessToken` ni `refreshToken` en `localStorage` o `sessionStorage`.
  - Múltiples requests simultáneos que reciben `401` disparan un solo `/refresh` y se resuelven limpiamente al obtener el nuevo token.
  - Si `/refresh` falla, limpia sesión en memoria y redirige a `/login` preservando `returnUrl`.
- **Dependencias:** `FE-002`, `BE-007`.

### `FE-006` — `AuthProvider`, Hidratación Inicial y Guards de Rutas por Rol
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Contexto React 19 que intenta hidratar sesión silenciosamente al montar la app vía `/refresh`, expone `user`, `login`, `logout`, `venues` del usuario y protege `(dashboard)` y `(admin)`.
- **Criterios de Aceptación:**
  - Recargar la página en `/mis-reservas` o `/gestion` mantiene la sesión autenticada sin parpadeo abrupto (muestra skeleton mientras hidrata).
  - Un `PLAYER` que intenta entrar a `/gestion` es redirigido con mensaje claro.
- **Dependencias:** `FE-005`, `BE-010`.

### `FE-007` — Pantallas de Login, Registro y Botón Google OAuth
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Implementar `/login` y `/registro` con validación React/Zod (`@canchi/shared`), feedback de errores por campo e integración del botón "Continuar con Google".
- **Rutas:** `/login`, `/registro`.
- **Criterios de Aceptación:**
  - Redirige automáticamente a `returnUrl` (ej. volver al checkout de una cancha tras iniciar sesión).
  - Muestra estado claro si la cuenta aún requiere verificación de email.
- **Dependencias:** `FE-006`, `BE-006`, `BE-009`.

### `FE-008` — Verificación de Email y Recuperación de Contraseña
- **Prioridad:** `P1` | **Fase:** `MVP` | **Tamaño:** `S`
- **Descripción:** Pantallas `/verificar-email`, `/olvide-contrasena` y `/restablecer-contrasena` consumiendo tokens desde query params.
- **Criterios de Aceptación:**
  - Botón de "Reenviar email de verificación" con cooldown visual.
  - Confirmación clara tras restablecer contraseña y enlace a `/login`.
- **Dependencias:** `FE-007`, `BE-008`.

---

## Épica FE-03: Marketplace Discovery (Búsqueda Geoespacial, Filtros y Mapa)

### `FE-009` — Home del Marketplace con Buscador Rápido (Ubicación + Deporte + Fecha)
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Landing / Home principal en `/` optimizada para conversión rápida: barra de búsqueda ("¿Dónde y cuándo jugás?"), selector de deporte (Pádel / Fútbol 5 / 7 / 9 / 11), botón "Cerca mío" (Geolocation API), accesos rápidos a zonas populares de Argentina y sedes destacadas.
- **Rutas:** `/`.
- **Criterios de Aceptación:**
  - Al enviar búsqueda, navega a `/buscar?...` con query params sincronizados y compartibles por URL.
  - Carga inicial SSR rápida con buenas métricas LCP.
- **Dependencias:** `FE-004`, `BE-019`.

### `FE-010` — Página de Resultados `/buscar` con Panel de Filtros y Cards de Sedes
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `L`
- **Descripción:** Vista de resultados con filtros laterales (desktop) / drawer (mobile): distancia (radio km), provincia/localidad, deporte, superficie, techado, iluminación, rango de precio y ordenamiento. Cada card muestra foto WebP optimizada, distancia en km, deportes disponibles, precio "desde $X" y chips de próximos horarios libres.
- **Rutas:** `/buscar`.
- **Criterios de Aceptación:**
  - Todos los filtros reflejados en URL (`searchParams`) para soportar botón atrás y compartir enlaces.
  - Estado vacío amigable con sugerencia de ampliar radio de búsqueda.
- **Dependencias:** `FE-009`, `BE-019`.

### `FE-011` — Vista de Mapa Interactivo (Leaflet / MapLibre) Sincronizada con Listado
- **Prioridad:** `P1` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Toggle Lista / Mapa (y split-view en desktop) mostrando pines de complejos con precio mínimo y popup resumen al hacer click o hover sincronizado con las cards.
- **Criterios de Aceptación:**
  - Botón "Buscar en esta zona" al mover/hacer zoom en el mapa recalcula coordenadas centrales y radio.
  - Mapa cargado con dynamic import (`ssr: false`) para no penalizar el bundle inicial.
- **Dependencias:** `FE-010`.

### `FE-012` — Selector Autocompletado de Provincias y Localidades de Argentina
- **Prioridad:** `P1` | **Fase:** `MVP` | **Tamaño:** `S`
- **Descripción:** Combobox accesible con provincias y localidades principales de Argentina + soporte de geolocalización browser para usuarios que prefieren no compartir GPS.
- **Criterios de Aceptación:**
  - Permite buscar por barrio/localidad (ej. "Palermo", "Córdoba Capital", "Rosario", "Mendoza") y centra coordenadas de búsqueda.
- **Dependencias:** `FE-010`.

---

## Épica FE-04: Ficha de Sede, Grilla Horaria en Vivo y Checkout Mercado Pago

### `FE-013` — Ficha Pública de Sede (`/canchas/[slug]`)
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Página SSR/SEO-friendly del complejo con galería de fotos, dirección + mini-mapa, servicios (estacionamiento, vestuarios, buffet, iluminación), reglas de seña y cancelación, y listado de canchas.
- **Rutas:** `/canchas/[slug]`.
- **Criterios de Aceptación:**
  - Metadata dinámica OpenGraph (`title`, `description`, imagen principal) por sede.
  - Botón de compartir enlace directo de la sede.
- **Dependencias:** `FE-004`, `BE-020`.

### `FE-014` — Selector de Fecha y Grilla Horaria Interactiva por Cancha
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `L`
- **Descripción:** Componente de selección de fecha (hoy + próximos 14 días) y filtro por deporte que consulta `GET /v1/venues/:venueId/availability`, renderizando slots disponibles con su tarifa dinámica exacta y resumen de seña requerida.
- **Criterios de Aceptación:**
  - Muestra claramente precio total y monto de seña antes de iniciar el checkout.
  - Slots ocupados o pasados aparecen deshabilitados visualmente (no solo por color, sino con etiqueta/ícono).
- **Dependencias:** `FE-013`, `BE-020`.

### `FE-015` — Modal / Flujo de Checkout de Reserva (Hold + Elección Seña/Total + Mercado Pago)
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `L`
- **Descripción:** Al elegir un turno, dispara `POST /v1/bookings/hold` (requiere login; si no está autenticado guarda intención y vuelve tras login), muestra temporizador regresivo de 12 minutos del hold, permite elegir pagar **Seña (ej. 30%)** o **100% online**, y redirige a Mercado Pago Checkout Pro.
- **Rutas:** `/checkout/[bookingId]`.
- **Criterios de Aceptación:**
  - Si el hold devuelve `409 Conflict`, refresca automáticamente la grilla y avisa al jugador.
  - Temporizador visible sincronizado con `expiresAt` del servidor.
- **Dependencias:** `FE-007`, `FE-014`, `BE-022`, `BE-027`.

### `FE-016` — Páginas de Retorno de Mercado Pago (`/reservas/retorno`)
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Pantalla post-pago (`success`, `pending`, `failure`) que realiza polling corto (o escucha actualización) del estado real de la reserva hasta que el webhook confirme `CONFIRMED`, mostrando el ticket confirmado o permitiendo reintentar pago si falló.
- **Rutas:** `/reservas/retorno`.
- **Criterios de Aceptación:**
  - No asume confirmación solo por query param `status=approved` de la URL; verifica estado real contra `GET /v1/bookings/:id`.
- **Dependencias:** `FE-015`, `BE-028`.

---

## Épica FE-05: Experiencia del Jugador (Mis Reservas, QR, PDF y WhatsApp)

### `FE-017` — Listado "Mis Reservas" (Próximas, Historial y Canceladas)
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Dashboard personal del jugador en `/mis-reservas` con pestañas de próximas reservas e historial, mostrando estado de pago (seña pagada / saldo en club) y acciones rápidas.
- **Rutas:** `/mis-reservas`.
- **Criterios de Aceptación:**
  - Permite cancelar una reserva mostrando advertencia explícita si está dentro o fuera de la ventana de cancelación sin cargo (`cancelNoticeHours`).
- **Dependencias:** `FE-006`, `BE-023`.

### `FE-018` — Ticket Digital con Código QR, Descarga PDF (`pdfkit`) y Botón WhatsApp
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Vista de detalle `/mis-reservas/[id]` con tarjeta tipo pase/entrada: código de reserva, QR grande para presentar en recepción, desglose seña/saldo, botón "Descargar Comprobante PDF" y botón "Enviar WhatsApp al club" (`wa.me` pre-rellenado).
- **Rutas:** `/mis-reservas/[id]`.
- **Criterios de Aceptación:**
  - QR renderizado nítidamente y legible en modo claro/oscuro.
  - Descarga PDF funcional consumiendo `/api/v1/bookings/:id/receipt.pdf`.
- **Dependencias:** `FE-017`, `BE-032`.

### `FE-019` — Perfil de Jugador y Preferencias de Notificación
- **Prioridad:** `P1` | **Fase:** `MVP` | **Tamaño:** `S`
- **Descripción:** Edición de nombre, teléfono y toggle de notificaciones Email / Web Push en `/perfil`.
- **Rutas:** `/perfil`.
- **Criterios de Aceptación:**
  - Cambios persistidos contra API con feedback toast inmediato.
- **Dependencias:** `FE-006`, `FE-022`.

---

## Épica FE-06: Capacidades PWA (Manifest, Service Worker Offline y Web Push)

### `FE-020` — Web App Manifest, Íconos Maskables y Banner de Instalación
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `S`
- **Descripción:** Configurar `manifest.webmanifest` (o `app/manifest.ts` en Next.js 16), íconos `192x192` / `512x512` / maskable, meta tags Apple iOS PWA y banner sutil para instalar Canchi interceptando `beforeinstallprompt` (y guía breve para iOS Safari).
- **Criterios de Aceptación:**
  - Pasa checks de instalabilidad PWA en Lighthouse.
  - Shortcuts configurados hacia `/buscar` y `/mis-reservas`.
- **Dependencias:** `FE-001`.

### `FE-021` — Service Worker (`sw.js`): App Shell + Caché Offline de "Mis Reservas" y QR
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `L`
- **Descripción:** Implementar Service Worker que cachea el app shell, página `/offline` de respaldo y almacena los datos esenciales de las reservas confirmadas del usuario (en Cache Storage / IndexedDB) para poder abrir `/mis-reservas/[id]` y mostrar el QR sin conexión a internet en el complejo.
- **Criterios de Aceptación:**
  - En modo Offline (DevTools), el usuario puede abrir la PWA instalada y visualizar su reserva confirmada y código QR.
  - Nunca cachea rutas `/api/v1/auth/*`, `/api/v1/payments/*` ni mutaciones `POST`/`PATCH`/`DELETE`.
- **Dependencias:** `FE-018`, `FE-020`.

### `FE-022` — Registro y Recepción de Notificaciones Web Push (VAPID)
- **Prioridad:** `P1` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Flujo opt-in amigable (no intrusivo al primer load; activable tras reservar o en el panel del club) para suscribirse vía `PushManager.subscribe` con la clave pública VAPID y mostrar notificaciones en `sw.js` con deep-link al hacer click.
- **Criterios de Aceptación:**
  - Click en la notificación push abre directamente `/mis-reservas/[id]` o `/gestion/agenda`.
- **Dependencias:** `FE-021`, `BE-035`.

---

## Épica FE-07: Panel B2B — Onboarding, Canchas, Precios y Agenda Operativa

### `FE-023` — Wizard de Onboarding de Club / Nueva Sede (`/gestion/onboarding`)
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Formulario guiado en pasos para dueños de clubes: 1) Datos de Organización (Nombre, CUIT), 2) Datos de Sede y ubicación con pin draggable en mapa para lat/lng exactos, 3) Políticas de seña (%) y cancelación, mostrando estado `PENDING_REVIEW` hasta aprobación.
- **Rutas:** `/gestion/onboarding`, `/gestion/sedes`.
- **Criterios de Aceptación:**
  - Valida CUIT y permite ajustar manualmente el pin en el mapa para precisión PostGIS.
  - Soporta crear sedes adicionales para organizaciones ya existentes (`multi-sede`).
- **Dependencias:** `FE-006`, `BE-011`.

### `FE-024` — Gestión de Canchas y Subida Drag & Drop de Fotos (`sharp`)
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Pantalla `/gestion/canchas` para crear/editar canchas (Pádel/Fútbol, superficie, techado, iluminación, duración, tarifa base) y galería de fotos de sede con drag & drop, preview optimista, barra de progreso y reordenamiento.
- **Rutas:** `/gestion/canchas`.
- **Criterios de Aceptación:**
  - Valida tamaño (< 5 MB) y formato antes de subir al endpoint.
  - Switch rápido de activar/desactivar cancha.
- **Dependencias:** `FE-023`, `BE-014`, `BE-015`.

### `FE-025` — Configurador de Horarios Operativos y Matriz de Precios Dinámicos
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Interfaz visual para configurar horarios de apertura por día y reglas de tarifas por franja horaria/día de la semana con vista previa de cómo queda el precio hora por hora.
- **Rutas:** `/gestion/precios`.
- **Criterios de Aceptación:**
  - Detecta y advierte en UI si una regla solapa franjas o tiene formato inválido antes de enviar.
- **Dependencias:** `FE-024`, `BE-016`, `BE-017`.

### `FE-026` — Agenda Interactiva B2B (Vista Grilla Diaria/Semanal por Cancha)
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `L`
- **Descripción:** Pantalla principal operativa `/gestion/agenda`: grilla tipo calendario con columnas por cancha y filas horarias, filtros de fecha, código de color por estado (`CONFIRMED`, `WALK_IN`, `PENDING_PAYMENT`, `BLOCKED`, `CHECKED_IN`, `NO_SHOW`) y panel lateral de detalle de turno.
- **Rutas:** `/gestion/agenda`.
- **Criterios de Aceptación:**
  - Al cambiar de sede en el selector global, recarga instantáneamente canchas y turnos de esa sede.
  - Muestra claramente cuánto falta cobrar en sede de cada turno.
- **Dependencias:** `FE-024`, `BE-024`.

### `FE-027` — Modales Operativos: Cargar Turno Mostrador (`WALK_IN`), Bloqueo y Cobro en Sede
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Acciones desde la grilla al hacer click en un slot libre (crear reserva manual de WhatsApp/mostrador o bloquear horario) o sobre una reserva activa (registrar pago de saldo `CASH`/`TRANSFER`/`CARD`, marcar `CHECKED_IN` o `NO_SHOW`, cancelar).
- **Criterios de Aceptación:**
  - Operación en <= 3 clicks para recepcionistas en hora pico.
  - Actualiza la grilla inmediatamente tras la mutación.
- **Dependencias:** `FE-026`, `BE-024`, `BE-025`, `BE-029`.

### `FE-028` — Gestión de Equipo y Roles por Sede (`OWNER` → Staff)
- **Prioridad:** `P1` | **Fase:** `MVP` | **Tamaño:** `S`
- **Descripción:** Pantalla `/gestion/equipo` exclusiva para `OWNER` donde invita a encargados (`MANAGER`) y recepcionistas (`RECEPTIONIST`), asigna sedes y revoca accesos.
- **Rutas:** `/gestion/equipo`.
- **Criterios de Aceptación:**
  - Oculta la ruta en navegación y bloquea acceso si el rol no es `OWNER`.
- **Dependencias:** `FE-023`, `BE-013`.

---

## Épica FE-08: Panel B2B — Dashboard de KPIs y Exportación de Reportes

### `FE-029` — Dashboard Principal de KPIs (`/gestion/kpis`)
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `L`
- **Descripción:** Tablero analítico con tarjetas resumen (Ocupación %, Ingresos Totales, Señas Online vs Cobros en Sede, Saldo Pendiente, Ticket Promedio, Tasa No-Show/Cancelación), gráfico de barras/líneas de evolución temporal y comparativa por cancha/deporte.
- **Rutas:** `/gestion/kpis`, `/gestion`.
- **Criterios de Aceptación:**
  - Selector de rango (`Hoy`, `7 días`, `30 días`, `Personalizado`) y selector de sede (`Todas las sedes` para `OWNER` o sede individual).
  - Gráficos responsivos y accesibles con tooltips formateados en ARS (`$ 45.000`).
- **Dependencias:** `FE-026`, `BE-037`.

### `FE-030` — Heatmap de Franjas Horarias Pico vs Valle y Ranking de Canchas
- **Prioridad:** `P1` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Matriz visual `Día de semana × Hora` que resalta horarios de mayor y menor ocupación junto al ranking de rentabilidad/ocupación por cancha.
- **Criterios de Aceptación:**
  - Muestra porcentaje exacto y cantidad de turnos por celda al hacer hover/tap.
- **Dependencias:** `FE-029`, `BE-037`.

### `FE-031` — Botones de Exportación de Reportes (PDF `pdfkit` y CSV)
- **Prioridad:** `P1` | **Fase:** `MVP` | **Tamaño:** `S`
- **Descripción:** Acciones en `/gestion/kpis` para descargar el reporte del período filtrado en CSV o PDF generado por el backend.
- **Criterios de Aceptación:**
  - Muestra estado de descarga (`loading`) y maneja errores con toast claro.
- **Dependencias:** `FE-029`, `BE-033`.

---

## Épica FE-09: Admin Plataforma, Testing (Vitest + Playwright E2E) y Amplify Deploy

### `FE-032` — Consola Admin de Moderación de Clubes (`/admin`)
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Panel para `PLATFORM_ADMIN` con cola de sedes `PENDING_REVIEW`, revisión de datos/CUIT/ubicación en mapa, botones Aprobar / Rechazar con motivo y visor básico de `AuditLog`.
- **Rutas:** `/admin/clubes`, `/admin/auditoria`.
- **Criterios de Aceptación:**
  - Requiere rol `PLATFORM_ADMIN`; cualquier otro usuario recibe pantalla `403`.
- **Dependencias:** `FE-006`, `BE-012`.

### `FE-033` — Tests Unitarios y de Componentes (`Vitest` + `Testing Library`)
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Suite de tests para `apiClient` (refresh queue), grilla de disponibilidad, cálculo visual de seña/saldo, formulario de login/registro y filtros de búsqueda.
- **Criterios de Aceptación:**
  - `pnpm --filter web test` ejecuta en CI sin warnings de act/async no manejados.
- **Dependencias:** `FE-005`, `FE-014`, `FE-027`.

### `FE-034` — Suite E2E con `Playwright` en CI (`ci.yml`)
- **Prioridad:** `P0` | **Fase:** `MVP` | **Tamaño:** `L`
- **Descripción:** Tests End-to-End completos levantando PostgreSQL/PostGIS, Redis, `apps/api` y `apps/web` cubriendo: 1) Búsqueda + selección de turno + checkout (mock Mercado Pago) + ver ticket QR en `/mis-reservas`; 2) Login dueño + carga turno mostrador + registro saldo en sede + verificación de KPIs.
- **Criterios de Aceptación:**
  - Integrado en `.github/workflows/ci.yml` con captura de traces/screenshots en caso de fallo.
- **Dependencias:** `BE-038`, `FE-016`, `FE-027`, `FE-029`.

### `FE-035` — Configuración `amplify.yml` y Optimización SEO / Core Web Vitals
- **Prioridad:** `P1` | **Fase:** `MVP` | **Tamaño:** `M`
- **Descripción:** Crear `amplify.yml` en la raíz del monorepo para compilar y desplegar `apps/web` (Next.js 16 SSR) en AWS Amplify Hosting, más `sitemap.xml` dinámico de sedes aprobadas, `robots.txt` y verificación de CWV (LCP/CLS/INP).
- **Criterios de Aceptación:**
  - `amplify.yml` configura correctamente `monorepo` (`appRoot: apps/web`) con `pnpm` y variables `API_INTERNAL_URL`.
  - `/sitemap.xml` incluye automáticamente todas las sedes `APPROVED`.
- **Dependencias:** `FE-002`, `FE-013`.

### `FE-036` — UI Fase 2: Turnos Fijos Recurrentes y Partidos Abiertos
- **Prioridad:** `P2` | **Fase:** `V1` | **Tamaño:** `L`
- **Descripción:** Extender la agenda B2B con modal de series recurrentes semanales y añadir en el marketplace la sección `/partidos-abiertos` para unirse a partidos con cupos disponibles.
- **Criterios de Aceptación:**
  - Vista previa de fechas conflictivas al crear un turno fijo desde el panel del club.
- **Dependencias:** `BE-040`, `BE-041`.
