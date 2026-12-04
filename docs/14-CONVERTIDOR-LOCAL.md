# HAVANA QUOTES · Convertidor local de videos

## Función y aislamiento

Sección autónoma \`Convertidor\`, sexta pestaña del menú inferior después de \`Fotos\`, creada únicamente para uso privado de operadores autorizados. Sus fuentes están en \`src/features/converter/\`. No debe leer ni escribir en D1, R2, API de fotos, biblioteca de videos de Quotes, ni el esquema de cotizaciones.

**Archivos:** se seleccionan desde el dispositivo; los metadatos se leen mediante una URL local \`blob:\`. En los navegadores que lo permitan, se solicita una ubicación del sistema mediante \`showSaveFilePicker\` y cada fragmento codificado se escribe directamente al archivo mediante \`FileSystemWritableFileStream\`. Si este soporte falta, solo se permite acumular una salida de tamaño acotado (<256 MiB) para descargarla localmente.

## Primera fase implementada

- Nueva pestaña con seis entradas proporcionadas y ruta independiente que admite Atrás Android.
- Lectura local del peso, dimensiones, duración y bitrate *estimado* sin subir archivos.
- Evaluación conservadora: avisar cuando no conviene recodificar.
- Motores disponibles **únicamente cuando MediaRecorder.isTypeSupported los certifica en el navegador**: MP4/H.264, WebM/VP9 y WebM/VP8 (según dispositivo).
- Selección automática orientativa y selección manual de códec y FPS de salida (30/60). La FPS original no se puede inferir con precisión desde la API HTML normal.
- Codificación local con Canvas, Web Audio y MediaRecorder; audio conservado cuando la plataforma admite el circuito. Ninguna URL de API, Workers, D1 o R2 participa.
- Cancelación, progreso, conservación de fuente y comparación visual original/resultado.
- Guardado progresivo cuando el navegador lo permite y límite de memoria explícito cuando no.

## Límites físicos que NO se deben ocultar

- **No es lossless:** convertir por canvas puede alterar información HDR, 10 bits, perfiles LOG, color, FPS alto, formatos propietarios y metadata de cámara. La salida puede tener menos calidad aun cuando se vea bien a simple vista.
- La codificación es en primer plano y a velocidad de reproducción aproximadamente real, o más lenta. Al minimizar la PWA puede detenerse o perder fotogramas. No usar la fase web para entregar másteres profesionales sin validar.
- El soporte de \`showSaveFilePicker\` es desigual en móviles, en especial Safari/iPhone y algunos Chrome Android. Sin escritura progresiva, fuentes >=1 GiB se rechazan con explicación explícita, en lugar de arriesgar memoria o prometer que 10–20 GB funcionarán.
- Si hay compatibilidad de codificador pero no de decodificador de fuente, se detiene sin modificar el original.
- El tamaño y la calidad finales dependen del contenido y el hardware; un bitrate solicitado puede ignorarse. Debe evaluarse el archivo completo después.
- Para 4K/HDR/10-bit, cámara lenta de alta tasa y 9–20 GB, la vía de producción segura prevista es un **motor nativo adicional** (Android Media3 / iOS AVFoundation, o procesamiento local de escritorio), que preserve correctamente pistas y metadata. **Esa segunda fase NO está implementada.**

## Verificación

Se añade \`tests/local-converter-source.test.mjs\`, ejecutada por \`npm test\` y por \`npm run build\` en Workers Builds. Deben seguir aprobando la auditoría estructural y todas las regresiones de Quotes/Book.

**QA real pendiente**: Chrome Android / Samsung, Safari iPhone, videos MP4 y MOV SDR, salida con audio estéreo, contraste de cuadros, pantallas en segundo plano, archivo 1 GB+, cancelación, espacio insuficiente, descargas progresivas y recuperación de la app. No declarar compatibilidad con videos de 9–20 GB sin ese QA.

## Reglas para evolución

No tocar \`src/features/videos/compress-video.ts\` ni su flujo R2: ese módulo sirve a las cotizaciones y es separado. No añadir proveedores de pago ni hacer exportaciones invisibles. Cualquier nuevo motor debe figurar solo si está disponible y su calidad está verificada. Preservar \`main\` y una sola versión real.
