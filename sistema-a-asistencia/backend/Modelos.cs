namespace AsistenciaApi;

/// <summary>Registro de asistencia. Entidad del dominio del Sistema A.</summary>
public class Asistencia
{
    public int Id { get; set; }
    public string Usuario { get; set; } = "";
    public string Materia { get; set; } = "";
    public string Estado { get; set; } = "presente"; // presente | atraso | falta
    public DateTime FechaRegistro { get; set; } = DateTime.UtcNow;
}

/// <summary>DTO de entrada: nunca se aceptan campos que el servidor puede derivar (usuario, fecha).</summary>
public record NuevaAsistenciaDto(string Materia, string Estado);

/// <summary>
/// Sobre digital que viaja entre sistemas (cifrado híbrido).
/// Todos los campos van en Base64. Ninguno revela el contenido.
/// </summary>
public record PaqueteCifrado(
    string ClaveCifrada,   // clave AES-256 cifrada con RSA-OAEP (llave pública del destinatario)
    string Nonce,          // nonce de 12 bytes de AES-GCM (único por mensaje)
    string Tag,            // etiqueta de autenticación GCM (integridad)
    string DatosCifrados,  // el reporte JSON cifrado con AES-256-GCM
    string Remitente,      // metadato en claro: quién envía (no sensible)
    DateTime FechaEnvio);

/// <summary>Cómo se ALMACENA en Sistema A un reporte cifrado recibido desde Sistema B:
/// cifrado en reposo. Solo se descifra bajo demanda y solo para el rol autorizado.</summary>
public class ReporteRecibido
{
    public int Id { get; set; }
    public PaqueteCifrado Paquete { get; set; } = default!;
    public DateTime FechaRecepcion { get; set; } = DateTime.UtcNow;
    public string RecibidoDe { get; set; } = "";
}
