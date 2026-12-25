# Sincronización privada de altas de socios

La tarea de GitHub Actions `sync-data.yml` prepara una bandeja de revisión en `/admin/socios/`. No importa automáticamente a nadie a la lista de invitaciones, no cambia cuotas ni publica fichas. Para incorporar altas hay que seleccionarlas y confirmar con la passkey existente. El envío del email sigue siendo una operación separada.

## Configuración (solo la persona responsable)
- Crear o elegir una hoja privada de proyección con los datos mínimos, sin DNI, dirección, teléfono ni aceptación de condiciones. Debe conservar la estructura B: nombre, C: apellidos, E: correo electrónico, J: número de socio, K: pagado, con cabeceras en la fila 1 (NOMBRE, APELLIDOS, Correo electrónico, Socio, Pagado). No compartir la hoja original de formularios con datos adicionales si no es necesario.
- Dar acceso de lector a la cuenta de servicio de sincronización de River Guide (`river-guide-sync@river-guide-517907.iam.gserviceaccount.com`) solo a esa proyección, y configurar en Settings → Secrets and variables → Actions → Variables `MEMBERS_SHEET_ID` y, si difiere del nombre por defecto, `MEMBERS_SHEET_TAB` (por defecto, Respuestas de formulario 1).
- Activar tras desplegar el código de Pages; ejecutar manualmente Sincronizar datos de la hoja si se quiere acelerar. La revisión también se refresca con la sincronización periódica sin depender de modificaciones de la hoja de rutas.

El workflow solo lee B:C, E y J:K. Nunca escribe datos de altas en el repositorio ni los imprime. Envía los datos mediante OIDC con audiencia específica y únicamente desde main. El servidor almacena la bandeja cifrada con EMAIL_SECRET; solo el responsable autenticado puede consultarla. Los registros ya presentes se excluyen por huella del email, y una bandeja de más de siete días no se ofrece para importar. Si la lectura falla se conserva la última bandeja. La passkey, comprobación de cuenta y el proceso de envío existentes no se modifican.
