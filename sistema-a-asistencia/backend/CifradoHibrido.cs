using System.Security.Cryptography;
using System.Text;

namespace AsistenciaApi;

/// <summary>
/// Cifrado híbrido: AES-256-GCM para los datos + RSA-OAEP-SHA256 para transportar la clave AES.
///
/// ¿Por qué híbrido?
///  - RSA solo puede cifrar bloques pequeños (~190 bytes con OAEP-SHA256 y llave de 2048 bits)
///    y es órdenes de magnitud más lento que AES.
///  - AES es rápido y cifra cualquier tamaño, pero ambas partes necesitarían la misma clave.
///  - Solución: se genera una clave AES efímera POR MENSAJE, se cifra el dato con AES-GCM
///    y la clave se cifra con la llave pública RSA del destinatario. Solo el destinatario,
///    con su llave privada, puede recuperarla. Es el mismo esquema que usa TLS.
///
/// ¿Por qué GCM y no CBC? GCM es cifrado autenticado (AEAD): además de confidencialidad
/// produce un tag que detecta cualquier alteración del mensaje (integridad + autenticidad).
/// </summary>
public static class CifradoHibrido
{
    private const int TamanoClaveAesBytes = 32; // AES-256
    private const int TamanoNonceBytes = 12;    // recomendado para GCM
    private const int TamanoTagBytes = 16;      // tag de autenticación completo

    public static (string ClaveCifrada, string Nonce, string Tag, string DatosCifrados)
        Cifrar(string textoPlano, string llavePublicaPem)
    {
        // 1. Clave AES efímera: nueva en cada mensaje. Si una se compromete, no afecta a las demás.
        byte[] claveAes = RandomNumberGenerator.GetBytes(TamanoClaveAesBytes);
        byte[] nonce = RandomNumberGenerator.GetBytes(TamanoNonceBytes);
        byte[] datos = Encoding.UTF8.GetBytes(textoPlano);
        byte[] cifrado = new byte[datos.Length];
        byte[] tag = new byte[TamanoTagBytes];

        // 2. Cifrar los datos con AES-256-GCM
        using (var aes = new AesGcm(claveAes, TamanoTagBytes))
            aes.Encrypt(nonce, datos, cifrado, tag);

        // 3. Cifrar la clave AES con la llave PÚBLICA del destinatario (RSA-OAEP-SHA256)
        using var rsa = RSA.Create();
        rsa.ImportFromPem(llavePublicaPem);
        byte[] claveCifrada = rsa.Encrypt(claveAes, RSAEncryptionPadding.OaepSHA256);

        // 4. La clave AES en claro se elimina de memoria: ya no se necesita
        CryptographicOperations.ZeroMemory(claveAes);

        return (
            Convert.ToBase64String(claveCifrada),
            Convert.ToBase64String(nonce),
            Convert.ToBase64String(tag),
            Convert.ToBase64String(cifrado));
    }

    public static string Descifrar(
        string claveCifradaB64, string nonceB64, string tagB64, string datosCifradosB64,
        string llavePrivadaPem)
    {
        // 1. Recuperar la clave AES con la llave PRIVADA (solo el destinatario la tiene)
        using var rsa = RSA.Create();
        rsa.ImportFromPem(llavePrivadaPem);
        byte[] claveAes = rsa.Decrypt(Convert.FromBase64String(claveCifradaB64), RSAEncryptionPadding.OaepSHA256);

        // 2. Descifrar con AES-GCM. Si el tag no coincide (mensaje alterado), lanza excepción:
        //    la integridad se verifica ANTES de entregar un solo byte en claro.
        byte[] cifrado = Convert.FromBase64String(datosCifradosB64);
        byte[] descifrado = new byte[cifrado.Length];
        using (var aes = new AesGcm(claveAes, TamanoTagBytes))
            aes.Decrypt(
                Convert.FromBase64String(nonceB64),
                cifrado,
                Convert.FromBase64String(tagB64),
                descifrado);

        CryptographicOperations.ZeroMemory(claveAes);
        return Encoding.UTF8.GetString(descifrado);
    }
}
