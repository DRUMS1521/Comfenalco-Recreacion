# MCP de Comfenalco Recreación (v2, por rol)

La v1 Super Admin sigue vigente. Además, Super Admin puede emitir tokens MCP por rol desde el panel **MCP / IA**. Cada token autentica `/mcp` y solo ve las herramientas y los datos de su rol.

Solo `super_admin` crea, rota o revoca tokens y habilita el MCP de cada rol. El resto de usuarios consulta **Conectar mi IA** para ver su estado, sus herramientas y el instructivo.

Los tokens se guardan como hash SHA-256. El valor en claro se muestra una sola vez.

# MCP Super Admin de Sistemas (v1)

Servidor MCP embebido en el backend FastAPI. Expone Streamable HTTP en `/mcp` y es compatible con clientes MCP estándar (Grok Bot, Cursor, Claude Desktop).

El SDK oficial `mcp` no importa con las versiones fijadas del proyecto (`pydantic==2.10.0`, `fastapi==0.115.0`). Esta v1 implementa JSON-RPC 2.0 según MCP 2025-03-26 sobre Streamable HTTP, sin cambiar esas dependencias.

## Configurar el token

El endpoint **queda cerrado por defecto**. Si `MCP_SUPERADMIN_TOKEN` está vacío o ausente, `/mcp` responde `503`.

### `.env` local

En `backend/.env`:

```env
MCP_SUPERADMIN_TOKEN=cambia-esto-por-un-secreto-largo
# Opcional: actor de auditoría. Si se omite, se usa el primer Super Admin activo.
MCP_SUPERADMIN_EMAIL=adriana.barbosa@comfenalcotolima.com
```

### systemd

```ini
[Service]
Environment=MCP_SUPERADMIN_TOKEN=cambia-esto-por-un-secreto-largo
Environment=MCP_SUPERADMIN_EMAIL=adriana.barbosa@comfenalcotolima.com
```

Reinicia el servicio después de cambiar las variables.

## Endpoint y autenticación

- URL: `https://<host-del-backend>/mcp`
- Header obligatorio: `Authorization: Bearer <TOKEN>`
- Sin header o con token incorrecto: `401 Unauthorized`
- El token se compara con `hmac.compare_digest`

Las operaciones de escritura (`create_user`, `set_user_active`, `update_user_roles`, `create_empresa`, `create_sucursal`, `create_db_backup`) exigen un Super Admin activo. Si no existe ninguno, se rechazan con un error claro.

## Configuración de clientes MCP

Sustituye `https://tu-backend.example/mcp` y `<TOKEN>`.

### Cursor (`mcp.json`)

```json
{
  "mcpServers": {
    "comfenalco-superadmin": {
      "url": "https://tu-backend.example/mcp",
      "headers": {
        "Authorization": "Bearer <TOKEN>"
      }
    }
  }
}
```

### Claude Desktop

```json
{
  "mcpServers": {
    "comfenalco-superadmin": {
      "url": "https://tu-backend.example/mcp",
      "headers": {
        "Authorization": "Bearer <TOKEN>"
      }
    }
  }
}
```

### Grok Bot

```json
{
  "mcpServers": {
    "comfenalco-superadmin": {
      "transport": "streamable-http",
      "url": "https://tu-backend.example/mcp",
      "headers": {
        "Authorization": "Bearer <TOKEN>"
      }
    }
  }
}
```

Handshake mínimo:

1. `initialize`
2. `notifications/initialized`
3. `tools/list`
4. `tools/call`

## Herramientas

### Lectura y diagnóstico

| Herramienta | Uso |
|---|---|
| `system_health` | DB, tamaño SQLite, usuarios activos/inactivos, empresas, sucursales y solicitudes por estado |
| `list_users` | Busca usuarios por rol, `is_active` y texto. Nunca devuelve `hashed_password` |
| `list_solicitudes` | Filtra por estado, fechas, `empresa_id`, `recreador_id`, `promotor_id`, `limit` (máx. 100) y `offset` |
| `list_reprogramaciones` | Pendientes (`en reprogramacion comercial`, `reprogramacion por aprobar`) e historial versionado |
| `list_empresas` | Busca por nombre, NIT o municipio, con conteo de sucursales |
| `get_empresa_detail` | Sede principal, sucursales y resumen de actividades |
| `get_estadisticas` | Totales por estado, tasa de cumplimiento, horas finalizadas y desglose por tipo de servicio |
| `list_mcp_audit_logs` | Últimas entradas de la bitácora (`limit` máx. 100) |

Los estados reales del backend son `pendiente`, `programado`, `por corregir` y `finalizado`. Las herramientas aceptan también los alias `programada`, `por_corregir` y `finalizada`.

### Escritura controlada

| Herramienta | Uso |
|---|---|
| `create_user` | Crea un usuario con roles explícitos. Hashea la contraseña con el bcrypt del proyecto. Crear `is_super_admin` exige `allow_super_admin=True` |
| `set_user_active` | Activa o desactiva (`is_active`). No permite desactivar al último Super Admin activo |
| `update_user_roles` | Actualiza flags de rol, `cargo` y/o `gestor_id` |
| `create_empresa` | Crea empresa con nombre, NIT, dirección, municipio, contacto, celular y observación |
| `create_sucursal` | Agrega una sucursal a una empresa existente |
| `create_db_backup` | Backup SQLite con `sqlite3.Connection.backup()` en `backend/backups/comfenalco_backup_YYYYMMDD_HHMMSS.db` |

## Auditoría y límites de seguridad

- Cada `tools/call` se registra en `mcp_audit_logs` (`tool_name`, `arguments_json`, `status`, `result_summary`, `actor_email`, `client_ip`, `created_at`).
- Antes de guardar, se redactan campos sensibles (`password`, `hashed_password`, tokens).
- Ninguna herramienta acepta SQL arbitrario.
- No hay borrados masivos ni `DELETE` de usuarios: la baja es siempre `is_active = False`.
- `create_db_backup` solo aplica cuando `DATABASE_URL` es SQLite.

## Pruebas

```bash
cd backend
python -m pytest tests/test_mcp_superadmin.py -v
```
