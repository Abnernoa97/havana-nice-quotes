import type {VideoInspection,LocalEngine} from './local-video-analysis.ts';
import {highQualityBitrate} from './local-video-analysis.ts';

export type Destination='archive'|'instagram'|'facebook'|'tiktok'|'youtube';
export type VideoDecision={
  status:'blocked'|'keep'|'manual';
  title:string;
  detail:string;
  targetWidth:number;
  targetHeight:number;
  estimatedBitrate:number;
  changesResolution:boolean;
  preservesMaster:boolean;
};
export const destinations:{value:Destination;label:string;note:string}[]=[
  {value:'archive',label:'Máster para archivo y nube',note:'Prioridad absoluta: conservar resolución, FPS y características de imagen'},
  {value:'instagram',label:'Instagram · Reels',note:'Copia específica para redes; no modifica ni sustituye el máster'},
  {value:'facebook',label:'Facebook · Reels',note:'Copia para compartir, separada del original profesional'},
  {value:'tiktok',label:'TikTok',note:'Copia compatible para publicar sin subir un máster 8K'},
  {value:'youtube',label:'YouTube',note:'Conservar máxima resolución, incluso 8K, cuando el motor lo permita'},
];
function sizeForDestination(width:number,height:number,destination:Destination){
  if(destination==='archive'||destination==='youtube')return {width,height};
  const ratio=Math.min(1,1080/width,1920/height);
  const w=Math.max(2,Math.floor(width*ratio/2)*2);
  const h=Math.max(2,Math.floor(height*ratio/2)*2);
  return {width:w,height:h};
}
const safe=(n:number)=>Number.isFinite(n)&&n>0;
export function decideVideoConversion(
  info:VideoInspection,destination:Destination,engine:LocalEngine|null,
  fps:number,
):VideoDecision{
  const dims=sizeForDestination(info.width,info.height,destination);
  const changesResolution=dims.width!==info.width||dims.height!==info.height;
  const core={targetWidth:dims.width,targetHeight:dims.height,changesResolution,
    estimatedBitrate:Math.round(Math.min(highQualityBitrate(dims.width,dims.height,fps),info.sourceBitrate*.9)),
    preservesMaster:!changesResolution};
  const blocked=(detail:string):VideoDecision=>({status:'blocked',title:'Protección de calidad activada',detail,...core});
  const keep=(detail:string):VideoDecision=>({status:'keep',title:'Conservar el original',detail,...core});
  if(!safe(info.width)||!safe(info.height)||!safe(info.duration)||!safe(info.bytes))
    return blocked('No fue posible identificar los datos básicos del video.');
  if(Math.max(info.width,info.height)>4096||info.width*info.height>3840*2160)
    return blocked('El máster 8K supera el procesamiento de fidelidad verificada de esta PWA. Para reducirlo de forma profesional hacen falta HEVC/AV1 nativos y pruebas de calidad. No se cambia resolución ni FPS.');
  if((destination==='archive'||destination==='youtube')&&!info.worthwhile)
    return keep('El archivo ya tiene un bitrate relativamente eficiente. Recodificarlo podría hacerlo más grande o deteriorar el video.');
  if(info.variableFrameRate)return blocked('El video tiene frecuencia de fotogramas variable. El motor web puede modificar tiempos y fluidez.');
  if(info.frameRate!==null&&info.frameRate>60.5)return blocked(
    'La cámara lenta contiene más de 60 FPS. El motor web disponible podría eliminar fotogramas.');
  if(info.frameRate===null)return blocked('No se pudo confirmar la frecuencia real de fotogramas. No es seguro convertir el máster.');
  if(![24,25,30,50,60].includes(fps))return blocked('Frecuencia de salida no compatible con el motor web.');
  if(Math.abs(info.frameRate-fps)>1.5)return blocked(
    'Los FPS de salida no coinciden con el original. Convertirlo alteraría el movimiento.');
  if(info.hdr==='hdr-pq'||info.hdr==='hdr-hlg'||(info.bitDepth!==null&&info.bitDepth>8))
    return blocked('Se detectó HDR o profundidad superior a 8 bits. Canvas/MediaRecorder no garantiza conservar colores y rango dinámico.');
  if(info.hdr==='unknown'&&(info.width*info.height>1920*1080))
    return blocked('No se pudo certificar el color SDR en alta resolución. Convertirlo podría cambiar luces, tonos y degradados.');
  if(info.bytes>=2*1024**3)
    return blocked('Video superior a 2 GB: todavía no se ha certificado el procesamiento largo sin interrupciones en una PWA móvil.');
  if(!engine)return blocked('Ningún codificador local compatible fue confirmado para esta configuración.');
  if(['instagram','facebook','tiktok'].includes(destination)&&engine.extension!=='mp4')
    return blocked('Para esta copia de redes sociales selecciona MP4 H.264; WebM puede generar problemas de compatibilidad.');
  if((destination==='archive'||destination==='youtube')&&/^(hvc1|hev1|av01|vp09)$/.test(info.codec||''))
    return keep('El original ya utiliza un códec eficiente. Pasarlo a H.264 probablemente no mejore calidad por byte. Conserva el máster.');
  if(info.hdr==='unknown')
    return blocked('La información de color no se ha verificado. No es seguro prometer fidelidad con este motor.');
  if(destination==='archive'||destination==='youtube')
    return {status:'manual',title:'Conversión de prueba, no lossless',
      detail:'Se conservarán las dimensiones y FPS, pero cualquier recodificación puede introducir diferencias visuales. No sustituir el máster sin comparar.',
      ...core};
  return {status:'manual',title:'Copia para redes, independiente del máster',
    detail:changesResolution?
      'El perfil reduce la resolución para la red social. Esto cambia la información visual: no puede ser idéntico a un 8K. El original queda intacto.':
      'La salida tendrá el mismo tamaño de imagen, pero el códec con pérdida puede introducir diferencias.',
    ...core};
}
