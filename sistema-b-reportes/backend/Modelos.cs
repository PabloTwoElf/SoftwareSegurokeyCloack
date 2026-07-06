namespace ReportesApi;

/// <summary>Mismo contrato que envía el Sistema A. Todo en Base64, nada legible.</summary>
public record PaqueteCifrado(
    string ClaveCifrada,
    string Nonce,
    string Tag,
    string DatosCifrados,
    string Remitente,
    DateTime FechaEnvio);

/// <summary>Cómo se ALMACENA el reporte en el Sistema B: cifrado en reposo.
/// Solo se descifra bajo demanda y solo para el rol autorizado.</summary>
public class ReporteRecibido
{
    public int Id { get; set; }
    public PaqueteCifrado Paquete { get; set; } = default!;
    public DateTime FechaRecepcion { get; set; } = DateTime.UtcNow;
    public string RecibidoDe { get; set; } = "";
}
