using System.Collections.Concurrent;
using System.Net.Http.Headers;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using ReportesApi;

var builder = WebApplication.CreateBuilder(args);

// ── AUTENTICACIÓN ─────────────────────────────────────────────────────────────
// Idéntica al Sistema A: mismo realm, misma Authority. El Sistema B NO confía
// ciegamente en el Sistema A: valida por su cuenta la firma y el rol de cada
// token que recibe (principio de confianza cero entre servicios).
builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.Authority = builder.Configuration["Keycloak:Authority"];
        options.RequireHttpsMetadata = false; // SOLO desarrollo local
        options.TokenValidationParameters = new()
        {
            ValidateAudience = false,
            NameClaimType = "preferred_username",
            RoleClaimType = ClaimTypes.Role
        };
        options.Events = new JwtBearerEvents
        {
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

builder.Services.AddHttpClient("sistemaA", cliente =>
    cliente.BaseAddress = new Uri(builder.Configuration["SistemaA:BaseUrl"]!));

var app = builder.Build();

app.UseCors();
app.UseAuthentication();
app.UseAuthorization();

var reportes = new ConcurrentDictionary<int, ReporteRecibido>();
var siguienteId = 0;

// ── ENDPOINTS ─────────────────────────────────────────────────────────────────

// Recibe el paquete cifrado del Sistema A y lo guarda TAL CUAL (cifrado en reposo).
// No se descifra aquí: descifrar solo cuando alguien autorizado lo pida
// minimiza el tiempo que el dato vive en claro.
app.MapPost("/api/reportes/recibir", (PaqueteCifrado paquete) =>
{
    if (string.IsNullOrWhiteSpace(paquete.DatosCifrados) ||
        string.IsNullOrWhiteSpace(paquete.ClaveCifrada))
        return Results.BadRequest(new { error = "Paquete incompleto." });

    var id = Interlocked.Increment(ref siguienteId);
    reportes[id] = new ReporteRecibido
    {
        Id = id,
        Paquete = paquete,
        RecibidoDe = paquete.Remitente
    };
    return Results.Created($"/api/reportes/{id}", new { id, mensaje = "Reporte cifrado almacenado." });
})
.RequireAuthorization(politica => politica.RequireRole("administrador"));

// Cualquier usuario autenticado LISTA los reportes, pero solo ve metadatos
// y el contenido cifrado: sin la llave privada eso no revela nada.
app.MapGet("/api/reportes", () =>
    Results.Ok(reportes.Values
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
// Un docente autenticado recibe 403 aunque su token sea válido:
// autenticación (quién eres) ≠ autorización (qué puedes hacer).
app.MapGet("/api/reportes/{id:int}/descifrado", async (int id, IConfiguration config) =>
{
    if (!reportes.TryGetValue(id, out var reporte))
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
        // Tag GCM inválido: el paquete fue alterado o cifrado con otra llave.
        return Results.Problem(
            title: "Integridad comprometida",
            detail: "El paquete no pasó la verificación de autenticidad (tag GCM inválido).",
            statusCode: StatusCodes.Status422UnprocessableEntity);
    }
})
.RequireAuthorization(politica => politica.RequireRole("administrador"));

// ── FLUJO INVERSO: CIFRAR Y ENVIAR UN REPORTE DE SISTEMA B A SISTEMA A ───────

// Solo el administrador cifra y envía un resumen de los reportes almacenados en B
// hacia Sistema A. Mismo esquema híbrido (AES-256-GCM + RSA-OAEP), pero con la
// llave pública de Sistema A como destinatario.
app.MapPost("/api/reportes/enviar-a-sistema-a",
    async (ClaimsPrincipal usuario, IHttpClientFactory httpFactory, IConfiguration config, HttpContext http) =>
{
    if (reportes.IsEmpty)
        return Results.BadRequest(new { error = "No hay reportes para enviar." });

    // 1. Construir el resumen (esto es lo que viajará cifrado). No se reenvía contenido
    //    ya descifrado de terceros: solo metadatos de lo que B tiene almacenado.
    var resumen = JsonSerializer.Serialize(new
    {
        titulo = "Resumen de reportes - Sistema B",
        generadoPor = usuario.Identity!.Name,
        fecha = DateTime.UtcNow,
        totalReportes = reportes.Count,
        reportes = reportes.Values
            .OrderBy(r => r.Id)
            .Select(r => new { r.Id, r.RecibidoDe, r.FechaRecepcion })
    });

    // 2. Cifrado híbrido con la llave PÚBLICA de Sistema A
    var llavePublica = await File.ReadAllTextAsync(config["SistemaA:LlavePublicaPath"]!);
    var (claveCifrada, nonce, tag, datosCifrados) = CifradoHibrido.Cifrar(resumen, llavePublica);

    var paquete = new PaqueteCifrado(
        claveCifrada, nonce, tag, datosCifrados,
        Remitente: "sistema-b-reportes",
        FechaEnvio: DateTime.UtcNow);

    // 3. Enviar a Sistema A reutilizando el token del usuario (confianza cero entre sistemas).
    var cliente = httpFactory.CreateClient("sistemaA");
    var tokenOriginal = http.Request.Headers.Authorization.ToString().Replace("Bearer ", "");
    cliente.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", tokenOriginal);

    var respuesta = await cliente.PostAsJsonAsync("/api/reportes/recibir", paquete);
    return respuesta.IsSuccessStatusCode
        ? Results.Ok(new { mensaje = "Reporte cifrado y enviado al Sistema A.", paqueteEnviado = paquete })
        : Results.Problem($"El Sistema A respondió {(int)respuesta.StatusCode}.");
})
.RequireAuthorization(politica => politica.RequireRole("administrador"));

app.Run();
