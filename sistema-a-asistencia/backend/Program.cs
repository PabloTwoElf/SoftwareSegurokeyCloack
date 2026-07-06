using System.Collections.Concurrent;
using System.Net.Http.Headers;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text.Json;
using AsistenciaApi;
using Microsoft.AspNetCore.Authentication.JwtBearer;

var builder = WebApplication.CreateBuilder(args);

// ── AUTENTICACIÓN ─────────────────────────────────────────────────────────────
// Este sistema NO maneja contraseñas. Solo valida tokens JWT emitidos por Keycloak:
// descarga las llaves públicas del realm (JWKS) desde Authority y verifica la firma
// de cada token. Si la firma es válida y no expiró, el usuario es quien dice ser.
builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.Authority = builder.Configuration["Keycloak:Authority"];
        options.RequireHttpsMetadata = false; // SOLO desarrollo local; en producción siempre HTTPS
        options.TokenValidationParameters = new()
        {
            ValidateAudience = false, // los clientes públicos de Keycloak no incluyen aud propio por defecto
            NameClaimType = "preferred_username",
            RoleClaimType = ClaimTypes.Role
        };
        options.Events = new JwtBearerEvents
        {
            // Keycloak entrega los roles en el claim JSON realm_access.roles.
            // Aquí se mapean a claims de rol estándar de .NET para poder usar RequireRole().
            OnTokenValidated = contexto =>
            {
                var identidad = (ClaimsIdentity)contexto.Principal!.Identity!;
                var realmAccess = contexto.Principal.FindFirst("realm_access")?.Value;
                if (realmAccess is not null)
                {
                    using var json = JsonDocument.Parse(realmAccess);
                    if (json.RootElement.TryGetProperty("roles", out var roles))
                        foreach (var rol in roles.EnumerateArray())
                            identidad.AddClaim(new Claim(ClaimTypes.Role, rol.GetString()!));
                }
                return Task.CompletedTask;
            }
        };
    });

builder.Services.AddAuthorization();

builder.Services.AddCors(opciones => opciones.AddDefaultPolicy(politica => politica
    .WithOrigins(builder.Configuration["Cors:Frontend"]!)
    .AllowAnyHeader()
    .AllowAnyMethod()));

builder.Services.AddHttpClient("sistemaB", cliente =>
    cliente.BaseAddress = new Uri(builder.Configuration["SistemaB:BaseUrl"]!));

var app = builder.Build();

app.UseCors();
app.UseAuthentication();
app.UseAuthorization();

// Almacén en memoria para la demo (en producción: base de datos tras un repositorio)
var asistencias = new ConcurrentDictionary<int, Asistencia>();
var siguienteId = 0;

// Reportes cifrados recibidos desde Sistema B (flujo inverso B→A)
var reportesDeB = new ConcurrentDictionary<int, ReporteRecibido>();
var siguienteIdReporte = 0;

// ── ENDPOINTS ─────────────────────────────────────────────────────────────────

// Cualquier usuario autenticado registra SU asistencia.
// El usuario sale del token, no del body: el cliente jamás decide su propia identidad.
app.MapPost("/api/asistencias", (NuevaAsistenciaDto dto, ClaimsPrincipal usuario) =>
{
    var estadosValidos = new[] { "presente", "atraso", "falta" };
    if (string.IsNullOrWhiteSpace(dto.Materia) || dto.Materia.Length > 100)
        return Results.BadRequest(new { error = "Materia requerida (máx. 100 caracteres)." });
    if (!estadosValidos.Contains(dto.Estado))
        return Results.BadRequest(new { error = "Estado inválido. Use: presente, atraso o falta." });

    var id = Interlocked.Increment(ref siguienteId);
    var asistencia = new Asistencia
    {
        Id = id,
        Usuario = usuario.Identity!.Name!,
        Materia = dto.Materia.Trim(),
        Estado = dto.Estado
    };
    asistencias[id] = asistencia;
    return Results.Created($"/api/asistencias/{id}", asistencia);
}).RequireAuthorization();

// Autorización por rol A NIVEL DE DATOS: el administrador ve todo,
// el docente solo lo suyo. El filtro ocurre en el servidor, nunca en la UI.
app.MapGet("/api/asistencias", (ClaimsPrincipal usuario) =>
{
    var todas = asistencias.Values.OrderByDescending(a => a.FechaRegistro);
    return usuario.IsInRole("administrador")
        ? Results.Ok(todas)
        : Results.Ok(todas.Where(a => a.Usuario == usuario.Identity!.Name));
}).RequireAuthorization();

// Solo el administrador envía el reporte consolidado, CIFRADO, al Sistema B.
app.MapPost("/api/asistencias/enviar-reporte",
    async (ClaimsPrincipal usuario, IHttpClientFactory httpFactory, IConfiguration config, HttpContext http) =>
{
    if (asistencias.IsEmpty)
        return Results.BadRequest(new { error = "No hay asistencias para reportar." });

    // 1. Construir el reporte (esto es lo que viajará cifrado)
    var reporte = JsonSerializer.Serialize(new
    {
        titulo = "Reporte de asistencias - Sistema A",
        generadoPor = usuario.Identity!.Name,
        fecha = DateTime.UtcNow,
        totalRegistros = asistencias.Count,
        asistencias = asistencias.Values.OrderBy(a => a.Id)
    });

    // 2. Cifrado híbrido con la llave PÚBLICA del Sistema B
    var llavePublica = await File.ReadAllTextAsync(config["SistemaB:LlavePublicaPath"]!);
    var (claveCifrada, nonce, tag, datosCifrados) = CifradoHibrido.Cifrar(reporte, llavePublica);

    var paquete = new PaqueteCifrado(
        claveCifrada, nonce, tag, datosCifrados,
        Remitente: "sistema-a-asistencia",
        FechaEnvio: DateTime.UtcNow);

    // 3. Enviar al Sistema B reutilizando el token del usuario:
    //    el Sistema B validará por su cuenta firma y rol (confianza cero entre sistemas).
    var cliente = httpFactory.CreateClient("sistemaB");
    var tokenOriginal = http.Request.Headers.Authorization.ToString().Replace("Bearer ", "");
    cliente.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", tokenOriginal);

    var respuesta = await cliente.PostAsJsonAsync("/api/reportes/recibir", paquete);
    return respuesta.IsSuccessStatusCode
        ? Results.Ok(new { mensaje = "Reporte cifrado y enviado al Sistema B.", paqueteEnviado = paquete })
        : Results.Problem($"El Sistema B respondió {(int)respuesta.StatusCode}.");
})
.RequireAuthorization(politica => politica.RequireRole("administrador"));

// ── FLUJO INVERSO: RECEPCIÓN DE REPORTES CIFRADOS DESDE SISTEMA B ────────────

// Recibe el paquete cifrado del Sistema B y lo guarda TAL CUAL (cifrado en reposo).
app.MapPost("/api/reportes/recibir", (PaqueteCifrado paquete) =>
{
    if (string.IsNullOrWhiteSpace(paquete.DatosCifrados) ||
        string.IsNullOrWhiteSpace(paquete.ClaveCifrada))
        return Results.BadRequest(new { error = "Paquete incompleto." });

    var id = Interlocked.Increment(ref siguienteIdReporte);
    reportesDeB[id] = new ReporteRecibido
    {
        Id = id,
        Paquete = paquete,
        RecibidoDe = paquete.Remitente
    };
    return Results.Created($"/api/reportes/{id}", new { id, mensaje = "Reporte cifrado almacenado." });
})
.RequireAuthorization(politica => politica.RequireRole("administrador"));

// Cualquier usuario autenticado LISTA los reportes recibidos, pero solo ve metadatos
// y el contenido cifrado: sin la llave privada eso no revela nada.
app.MapGet("/api/reportes", () =>
    Results.Ok(reportesDeB.Values
        .OrderByDescending(r => r.FechaRecepcion)
        .Select(r => new
        {
            r.Id,
            r.RecibidoDe,
            r.FechaRecepcion,
            r.Paquete.FechaEnvio,
            VistaPrevia = r.Paquete.DatosCifrados[..Math.Min(80, r.Paquete.DatosCifrados.Length)] + "…"
        })))
.RequireAuthorization();

// Descifrar es una operación PRIVILEGIADA: solo el administrador.
app.MapGet("/api/reportes/{id:int}/descifrado", async (int id, IConfiguration config) =>
{
    if (!reportesDeB.TryGetValue(id, out var reporte))
        return Results.NotFound();

    var llavePrivada = await File.ReadAllTextAsync(config["Cifrado:LlavePrivadaPath"]!);
    try
    {
        var textoPlano = CifradoHibrido.Descifrar(
            reporte.Paquete.ClaveCifrada,
            reporte.Paquete.Nonce,
            reporte.Paquete.Tag,
            reporte.Paquete.DatosCifrados,
            llavePrivada);

        return Results.Ok(new
        {
            reporte.Id,
            reporte.RecibidoDe,
            contenido = JsonSerializer.Deserialize<JsonElement>(textoPlano)
        });
    }
    catch (CryptographicException)
    {
        return Results.Problem(
            title: "Integridad comprometida",
            detail: "El paquete no pasó la verificación de autenticidad (tag GCM inválido).",
            statusCode: StatusCodes.Status422UnprocessableEntity);
    }
})
.RequireAuthorization(politica => politica.RequireRole("administrador"));

app.Run();
