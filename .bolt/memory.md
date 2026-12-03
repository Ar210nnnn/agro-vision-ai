# Project memory

## Product intent & audience

- App de jardinería/plantas con funciones de IA: análisis de plantas, escáner de etiquetas, chat experto botánico y comparación de evolución de plantas (funciones serverless conectadas a Gemini).
- Usuario final autenticado; cuenta de prueba activa: pinedamarilesd@gmail.com con escaneos ilimitados habilitados.

## Brand personality & voice

- Comunicación con el usuario en español, tono claro y no técnico.

## Visual design & UX direction

- App web con vista previa que debe arrancar con valores de conexión de respaldo embebidos para nunca fallar al iniciar.

## Decisions, constraints & rationale

- API key de Gemini guardada de forma segura en una tabla privada de la base de datos; las funciones serverless la leen de ahí si la variable de entorno no existe.
- Clave suministrada comienza con "AQ." (no es formato estándar AIza de Google AI Studio): parece token temporal/de otro servicio. Funciona hoy, pero puede expirar; plan de reemplazo con clave nueva de aistudio.google.com.
- Funciones desplegadas y verificadas de punta a punta (rechazo con sesión inválida confirma que corren y protegen acceso; ya no hay error de clave faltante).

## Open questions & assumptions

- ¿Caducará la clave "AQ…"? Pendiente vigilar fallos de escaneo y pedir clave nueva si ocurre.
- ¿La UI del producto debe estar íntegramente en español o solo la conversación?