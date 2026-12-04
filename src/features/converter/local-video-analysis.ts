/**
 * Browser-local video inspection and conservative codec suggestions.
 * MP4 atom parsing reads bounded metadata, including video codec and track FPS.
 * No file is sent to the network, R2 or D1.
 */
import {probeMp4} from './mp4-probe.ts';
import type {Mp4Probe} from './mp4-probe.ts';
export type EngineId='mp4-h264'|'webm-vp9'|'webm-vp8';
export type LocalEngine={
  id:EngineId;
  label:string;
  mime:string;
  extension:'mp4'|'webm';
  compatibility:string;
};
export type VideoInspection={
  name:string;
  bytes:number;
  duration:number;
  width:number;
  height:number;
  sourceBitrate:number;
  highQualityBitrate:number;
  worthwhile:boolean;
  streamingRecommended:boolean;
  warning:string;
  codec:string|null;
  frameRate:number|null;
  variableFrameRate:boolean;
  bitDepth:number|null;
  hdr:Mp4Probe['hdr'];
  colorPrimaries:string|null;
  transfer:string|null;
  verified:boolean;
};
const candidates:LocalEngine[]=[
  {id:'mp4-h264',label:'MP4 · H.264',mime:'video/mp4;codecs="avc1.42E01E,mp4a.40.2"',extension:'mp4',compatibility:'Mayor compatibilidad'},
  {id:'mp4-h264',label:'MP4 · H.264',mime:'video/mp4',extension:'mp4',compatibility:'Mayor compatibilidad'},
  {id:'webm-vp9',label:'WebM · VP9',mime:'video/webm;codecs=vp9,opus',extension:'webm',compatibility:'Compresión moderna; compatibilidad variable'},
  {id:'webm-vp8',label:'WebM · VP8',mime:'video/webm;codecs=vp8,opus',extension:'webm',compatibility:'Alternativa web'},
];
export function supportedEngines(supports:(mime:string)=>boolean):LocalEngine[]{
  const found=new Set<EngineId>();
  return candidates.filter(engine=>{
    if(found.has(engine.id)||!supports(engine.mime))return false;
    found.add(engine.id);return true;
  });
}
export function formatBytes(bytes:number):string{
  if(!Number.isFinite(bytes)||bytes<=0)return '0 MB';
  const unit=bytes>=1024**3?'GB':'MB';
  return (bytes/(unit==='GB'?1024**3:1024**2)).toFixed(2)+' '+unit;
}
export function highQualityBitrate(width:number,height:number,fps:number):number{
  // Reference envelope, NOT a guarantee or a prescriptive fixed quality setting.
  const pixels=width*height;
  const base=pixels>=7680*4320?120_000_000:
    pixels>=3840*2160?45_000_000:
    pixels>=2560*1440?26_000_000:
    pixels>=1920*1080?15_000_000:
    pixels>=1280*720?8_000_000:4_000_000;
  return fps>=48?Math.round(base*1.65):base;
}
export function videoRecommendation(bytes:number,duration:number,width:number,height:number,fps:number){
  const sourceBitrate=duration>0?bytes*8/duration:0;
  const highQuality=highQualityBitrate(width,height,fps);
  const worthwhile=sourceBitrate>highQuality*1.35;
  return {sourceBitrate,highQualityBitrate:highQuality,worthwhile};
}
export function recommendedEngine(engines:LocalEngine[],inspection:VideoInspection):EngineId|null{
  if(!engines.length||!inspection.worthwhile)return null;
  // For demanding master content, none of these MediaRecorder encoders is certified.
  if(Math.max(inspection.width,inspection.height)>4096||
     inspection.hdr==='hdr-pq'||inspection.hdr==='hdr-hlg'||
     (inspection.bitDepth!==null&&inspection.bitDepth>8)||
     /^(hvc1|hev1|av01)$/.test(inspection.codec??''))return null;
  return engines.find(engine=>engine.id==='mp4-h264')?.id??engines[0].id;
}
export function inspectLocalVideo(file:File):Promise<VideoInspection>{
  if(!file.size||(!file.type.startsWith('video/')&&!/\.(mov|mp4|m4v|webm|mkv)$/i.test(file.name)))
    return Promise.reject(new Error('Selecciona un video válido del dispositivo.'));
  return (async()=>{
    const probe=await probeMp4(file).catch(()=>null);
    const url=URL.createObjectURL(file);
    const video=document.createElement('video');
    video.preload='metadata';video.muted=true;video.playsInline=true;
    const metadata=await new Promise<{duration:number;width:number;height:number}>((resolve,reject)=>{
      let done=false;
      const timer=setTimeout(()=>finish(new Error('No se pudo analizar el video en este navegador.')),35000);
      const cleanup=()=>{
        clearTimeout(timer);
        video.onloadedmetadata=null;video.onerror=null;
        video.removeAttribute('src');video.load();URL.revokeObjectURL(url);
      };
      const finish=(error?:Error)=>{
        if(done)return;done=true;cleanup();
        if(error)reject(error);
      };
      video.onloadedmetadata=()=>{
        const duration=video.duration,width=video.videoWidth,height=video.videoHeight;
        if(!Number.isFinite(duration)||duration<=0||width<=0||height<=0){
          finish(new Error('Duración o resolución inválida.'));return;
        }
        if(done)return;
        done=true;cleanup();resolve({duration,width,height});
      };
      video.onerror=()=>finish(new Error('El teléfono no puede abrir este formato de video. El original no se modificó.'));
      video.src=url;
    });
    const data=videoRecommendation(file.size,metadata.duration,metadata.width,metadata.height,
      (probe?.frameRate??30)>45?60:30);
    return {
      name:file.name,bytes:file.size,...metadata,...data,
      streamingRecommended:file.size>=1024**3,
      codec:probe?.codec??null,
      frameRate:probe?.frameRate??null,
      variableFrameRate:probe?.variableFrameRate??false,
      bitDepth:probe?.bitDepth??null,
      hdr:probe?.hdr??'unknown',
      colorPrimaries:probe?.colorPrimaries??null,
      transfer:probe?.transfer??null,
      verified:probe?.verified??false,
      warning:probe?
        'Metadatos del contenedor analizados localmente. Pueden faltar perfiles de cámara o información HDR; la calidad debe verificarse antes de usar el convertido.':
        'Formato o metadatos no verificables. Este navegador no permite certificar FPS, HDR o profundidad de color; no se debe forzar una conversión profesional.',
    } satisfies VideoInspection;
  })();
}
