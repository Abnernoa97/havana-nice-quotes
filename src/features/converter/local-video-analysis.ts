/**
 * HAVANA QUOTES · Convertidor local
 * This feature neither uploads nor persists a selected video to any backend.
 * Browser metadata cannot reliably identify HDR, bit depth, exact frame rate,
 * alpha channel, camera log profiles or VFR. Never represent an encode as lossless.
 */
export type EngineId = 'mp4-h264' | 'webm-vp9' | 'webm-vp8';
export type LocalEngine = {
  id: EngineId;
  label: string;
  mime: string;
  extension: 'mp4' | 'webm';
  compatibility: string;
};
export type VideoInspection = {
  name: string;
  bytes: number;
  duration: number;
  width: number;
  height: number;
  sourceBitrate: number;
  highQualityBitrate: number;
  worthwhile: boolean;
  streamingRecommended: boolean;
  warning: string;
};
const candidates: LocalEngine[] = [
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
export function highQualityBitrate(width:number,height:number,fps:30|60):number{
  // Deliberately conservative target for H.264 SDR. Not a visual quality guarantee.
  const pixels=width*height;
  const base=pixels>=3840*2160?45_000_000:
    pixels>=2560*1440?26_000_000:
    pixels>=1920*1080?15_000_000:
    pixels>=1280*720?8_000_000:4_000_000;
  return fps===60?Math.round(base*1.65):base;
}
export function videoRecommendation(bytes:number,duration:number,width:number,height:number,fps:30|60){
  const sourceBitrate=duration>0?bytes*8/duration:0;
  const highQuality=highQualityBitrate(width,height,fps);
  // If source is already efficient, a new encode may become larger or worse.
  const worthwhile=sourceBitrate>highQuality*1.35;
  return {sourceBitrate,highQualityBitrate:highQuality,worthwhile};
}
export function recommendedEngine(engines:LocalEngine[],inspection:VideoInspection):EngineId|null{
  if(!engines.length||!inspection.worthwhile)return null;
  // H.264 is the safest commonly playable option; VP9 is an opt-in alternative.
  return engines.find(engine=>engine.id==='mp4-h264')?.id??engines[0].id;
}
export function inspectLocalVideo(file:File):Promise<VideoInspection>{
  if(!file.size||(!file.type.startsWith('video/')&&!/\.(mov|mp4|m4v|webm|mkv)$/i.test(file.name)))
    return Promise.reject(new Error('Selecciona un video válido del dispositivo.'));
  const url=URL.createObjectURL(file);
  const video=document.createElement('video');
  video.preload='metadata'; video.muted=true; video.playsInline=true;
  return new Promise((resolve,reject)=>{
    let done=false;
    const timer=setTimeout(()=>finish(new Error('No se pudo leer el video en este navegador.')),30000);
    const finish=(error?:Error)=>{
      if(done)return;done=true;clearTimeout(timer);
      video.removeAttribute('src');video.load();URL.revokeObjectURL(url);
      if(error)reject(error);
      else{
        const duration=video.duration;
        const width=video.videoWidth,height=video.videoHeight;
        // loadedmetadata does not expose trustworthy FPS or HDR. Use 30 for estimation,
        // never as an assertion about the source; user explicitly chooses output FPS.
        const estimate=videoRecommendation(file.size,duration,width,height,30);
        resolve({
          name:file.name,bytes:file.size,duration,width,height,
          ...estimate,
          streamingRecommended:file.size>=1024**3,
          warning:'El navegador no certifica HDR, 10 bits, FPS exactos ni perfiles profesionales. La recodificación tiene pérdida: compara el resultado antes de usarlo y conserva el original.',
        });
      }
    };
    video.onloadedmetadata=()=>{
      if(!Number.isFinite(video.duration)||video.duration<=0||video.videoWidth<=0||video.videoHeight<=0)
        finish(new Error('El video no tiene duración o dimensiones válidas.'));
      else{
        const data={duration:video.duration,width:video.videoWidth,height:video.videoHeight};
        // Preserve metadata before releasing the file URL.
        clearTimeout(timer);done=true;
        video.removeAttribute('src');video.load();URL.revokeObjectURL(url);
        const estimate=videoRecommendation(file.size,data.duration,data.width,data.height,30);
        resolve({
          name:file.name,bytes:file.size,...data,...estimate,
          streamingRecommended:file.size>=1024**3,
          warning:'No se puede verificar HDR, 10 bits, FPS exactos ni perfiles de color. Esta conversión NO es sin pérdida: compara original y salida y conserva el original.',
        });
      }
    };
    video.onerror=()=>finish(new Error('El teléfono no puede leer este formato de video. No se modificó el original.'));
    video.src=url;
  });
}
