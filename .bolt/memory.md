# Project memory

## Product intent & audience

- App de jardinería/plantas con funciones de IA: análisis de plantas, escáner de etiquetas, chat experto botánico y comparación de evolución de plantas (funciones serverless conectadas a Gemini).
- Usuario final autenticado; cuenta de prueba activa: pinedamarilesd@gmail.com con escaneos ilimitados habilitados.
- Tiene orientación comercial: el usuario comparte la app con clientes (QR, precios, planes de producto).

## Brand personality & voice

- Comunicación con el usuario en español, tono claro y no técnico.

## Visual design & UX direction

- App web con vista previa que debe arrancar con valores de conexión de respaldo embebidos para nunca fallar al iniciar.
- Página principal incluye sección de "Herramientas Pro" (escáner de etiquetas, reportes, compartir app).

## Decisions, constraints & rationale

- API key de Gemini guardada de forma segura en una tabla privada de la base de datos; las funciones serverless la leen de ahí si la variable de entorno no existe.
- Clave suministrada comienza con "AQ." (no es formato estándar AIza de Google AI Studio): parece token temporal/de otro servicio. Funciona hoy, pero puede expirar; plan de reemplazo con clave nueva de aistudio.google.com.
- Funciones desplegadas y verificadas de punta a punta (rechazo con sesión inválida confirma que corren y protegen acceso).
- Generador de QR añadido vía librería en "Herramientas Pro": QR grande que apunta a la URL actual de la app, con descarga como imagen y copia de enlace; se actualiza solo al cambiar el dominio de publicación.

## Open questions & assumptions

- ¿Caducará la clave "AQ…"? Pendiente vigilar fallos de escaneo y pedir clave nueva si ocurre.
- ¿La UI del producto debe estar íntegramente en español o solo la conversación?
- App aún no publicada con dominio propio; el QR apunta a la URL de vista previa actual.