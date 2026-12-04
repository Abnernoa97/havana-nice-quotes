# HAVANA QUOTES · Convertidor profesional (segunda fase)

## Principio irreversible: la imagen vale más que la reducción

Máster y derivados son productos distintos. **Cero pérdida de calidad garantizada** no es compatible de manera universal con una disminución grande de tamaño; ninguna API web puede garantizar indistinguibilidad visual tras recodificar. El convertidor no debe etiquetar una salida con pérdida como "idéntica".

No se sobrescribe el original ni se envían videos a R2, D1, Cloudflare Stream ni otros servicios. El módulo es independiente del editor, galería, cotizaciones y PageFlip 3D.

## Implementado en esta fase

- Inspección local MP4/MOV sin cargar un archivo entero: salta mdat y lee moov con límite 32 MiB.
- Identifica códec (HEVC/H.265 etc.), FPS y variabilidad, profundidad HEVC y HDR PQ/HLG/SDR cuando los metadatos lo permiten. Si no se confirma, dice "no verificado".
- Cinco destinos: máster/nube, Instagram, Facebook, TikTok y YouTube. El original permanece intacto.
- Perfiles sociales: derivados proporcionales de hasta 1080 × 1920 cuando se permite salida SDR. La resolución cambia; no son copias visualmente idénticas al máster.
- YouTube/máster: preservar dimensiones originales; el 8K queda protegido frente a la ruta web actual.
- Bloqueo de ruta PWA para 8K, HDR, 10 bits, FPS >60 o variables, metadatos esenciales desconocidos y archivos gigantes.
- El máster HEVC original no se transforma por defecto en H.264.
- Para SDR de riesgo acotado, copia local con autorización explícita, controles y comparación visual. Las salidas MediaRecorder siguen siendo H.264, VP9, VP8 según disponibilidad.
- Ningún motor HEVC, AV1 o codificación nativa 8K está implementado todavía.

## Por qué no prometemos 80% de ahorro en Samsung 8K

Un original HEVC 8K de 96 Mbps puede estar bien comprimido. El ahorro seguro depende del contenido, el hardware, el destino y una comparación visual y técnica. YouTube recomienda para SDR 8K de 24–30 FPS 80–160 Mbps (referencia del servicio, no objetivo universal). Las redes sociales vuelven a procesar el archivo.

## Siguientes fases pendientes

1. Motor local nativo Android Media3/MediaCodec: verificación real de soporte 8K, HEVC de alta calidad, audio, color, metadata, gestión de almacenamiento y trabajos largos.
2. Alternativa local de escritorio FFmpeg completo para x265/AV1 cuando el teléfono no pueda procesar el original, sin nube.
3. Análisis de escenas difíciles y pruebas comparativas de muestras con SSIM/VMAF si hay soporte, más inspección manual.
4. Exportaciones sociales probadas en dispositivos reales, dentro de los requisitos vigentes. Ninguna plataforma garantiza conservar el resultado original.
5. Videos de 9–20 GB: trabajo largo, escritura por partes, reanudación y pruebas reales de memoria, batería, almacenamiento y cancelación.

## Pruebas y límites

Se añadieron tests de lectura de MP4 sintético y políticas de bloqueo de 8K/HDR/FPS alto. Las pruebas automáticas no certifican calidad visual ni estabilidad con archivos reales. No sustituir un original profesional hasta comparar el derivado en un dispositivo real.
